import { defineEventHandler, readBody } from 'h3'
import {
  getDb,
  nextId,
  getUserFullName,
  isCourseInstructor,
  getCourseSectionForInstructor,
  createNotification,
} from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest, conflict } from '~/server/utils/auth'
import type { EnrollmentStatus } from '~/types'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event)
  const body = await readBody(event)
  const course_id = Number(body?.course_id)
  const student_id = user.role === 'STUDENT' ? user.id : Number(body?.student_id)
  const requestedSectionId = body?.section_id ? Number(body.section_id) : null

  if (!course_id) throw badRequest('course_id is required.')
  if (!student_id) throw badRequest('student_id is required.')

  const db = getDb()
  const course = db.courses.find((c) => c.id === course_id)
  if (!course) throw notFound('Course not found.')

  const student = db.users.find(
    (u) =>
      u.id === student_id &&
      u.role === 'STUDENT' &&
      u.is_active &&
      u.verification_status === 'VERIFIED'
  )
  if (!student) throw badRequest('Target user must be an active, verified STUDENT.')

  const courseSections = db.course_instructors.filter((ci) => ci.course_id === course_id)
  let targetSection = null as (typeof courseSections)[number] | null

  if (user.role === 'INSTRUCTOR') {
    if (!isCourseInstructor(course_id, user.id)) {
      throw forbidden('Only an assigned faculty-in-charge can enroll students in this course.')
    }
    targetSection = getCourseSectionForInstructor(course_id, user.id)
    if (requestedSectionId && targetSection && requestedSectionId !== targetSection.id) {
      throw forbidden('Instructors can only enroll students into their own assigned section.')
    }
  } else if (requestedSectionId) {
    targetSection = courseSections.find((ci) => ci.id === requestedSectionId) || null
    if (!targetSection) {
      throw badRequest('Selected section does not belong to this course.')
    }
  } else {
    targetSection = courseSections.find((ci) => ci.is_primary) || courseSections[0] || null
  }

  const targetFacultyId = targetSection?.instructor_id ?? course.instructor_id
  const existing = db.enrollments.find((e) => e.student_id === student_id && e.course_id === course_id)
  const now = new Date().toISOString()

  if (existing) {
    if (existing.final_grade_status) {
      throw conflict('Enrollment status cannot be changed after a final grade is recorded.')
    }
    if (
      existing.enrollment_status === 'REJECTED' ||
      existing.enrollment_status === 'DROPPED' ||
      existing.enrollment_status === 'WITHDRAWN'
    ) {
      existing.enrollment_status = user.role === 'STUDENT' ? 'PENDING' : 'APPROVED'
      existing.status_reason = null
      existing.section_id = targetSection?.id ?? null
      existing.faculty_in_charge_id = targetFacultyId
      existing.enrolled_at = now

      if (user.role === 'STUDENT') {
        createNotification(targetFacultyId, {
          type: 'ENROLLMENT_REQUEST',
          title: `Enrollment request: ${getUserFullName(student_id)}`,
          subtitle: `${course.course_code}${targetSection ? ` · ${targetSection.section_name}` : ''} · Awaiting your approval`,
          link: `/courses/${course_id}?tab=roster`,
        })
      } else {
        createNotification(student_id, {
          type: 'ENROLLMENT_APPROVED',
          title: `Assigned to ${course.course_code}${targetSection ? ` (${targetSection.section_name})` : ''}`,
          subtitle: `${course.title} — You now have full access to course materials.`,
          link: `/courses/${course_id}`,
        })
      }

      return {
        ...existing,
        section_name: targetSection?.section_name ?? null,
        faculty_name: getUserFullName(targetFacultyId),
        student_name: getUserFullName(existing.student_id),
        course_code: course.course_code,
        course_title: course.title,
      }
    }
    const existingSec = existing.section_id
      ? courseSections.find((s) => s.id === existing.section_id)
      : null
    const secLabel = existingSec ? ` (${existingSec.section_name})` : ''
    throw conflict(
      existing.enrollment_status === 'PENDING'
        ? `An enrollment request${secLabel} is already pending approval.`
        : `Student is already enrolled in ${course.course_code}${secLabel}. A student can only belong to one section per course.`
    )
  }

  const status: EnrollmentStatus = user.role === 'STUDENT' ? 'PENDING' : 'APPROVED'
  const enrollment = {
    id: nextId('enrollments'),
    student_id,
    course_id,
    section_id: targetSection?.id ?? null,
    faculty_in_charge_id: targetFacultyId,
    enrollment_status: status,
    status_reason: null,
    enrolled_at: now,
  }
  db.enrollments.push(enrollment)

  if (user.role === 'STUDENT') {
    createNotification(targetFacultyId, {
      type: 'ENROLLMENT_REQUEST',
      title: `Enrollment request: ${getUserFullName(student_id)}`,
      subtitle: `${course.course_code}${targetSection ? ` · ${targetSection.section_name}` : ''} · Awaiting your approval`,
      link: `/courses/${course_id}?tab=roster`,
    })
  } else {
    createNotification(student_id, {
      type: 'ENROLLMENT_APPROVED',
      title: `Assigned to ${course.course_code}${targetSection ? ` (${targetSection.section_name})` : ''}`,
      subtitle: `${course.title} — You now have full access to course materials.`,
      link: `/courses/${course_id}`,
    })
  }

  return {
    ...enrollment,
    section_name: targetSection?.section_name ?? null,
    faculty_name: getUserFullName(targetFacultyId),
    student_name: getUserFullName(student_id),
    course_code: course.course_code,
    course_title: course.title,
  }
})
