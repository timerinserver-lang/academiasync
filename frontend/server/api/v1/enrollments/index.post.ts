import { defineEventHandler, readBody } from 'h3'
import { getDb, nextId, getUserFullName, isCourseInstructor } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest, conflict } from '~/server/utils/auth'
import type { EnrollmentStatus } from '~/types'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event)
  const body = await readBody(event)
  const course_id = Number(body?.course_id)
  const student_id = user.role === 'STUDENT' ? user.id : Number(body?.student_id)

  if (!course_id) throw badRequest('course_id is required.')
  if (!student_id) throw badRequest('student_id is required.')

  const db = getDb()
  const course = db.courses.find((c) => c.id === course_id)
  if (!course) throw notFound('Course not found.')

  const student = db.users.find((u) => u.id === student_id && u.role === 'STUDENT')
  if (!student) throw badRequest('Target user must be an active STUDENT.')

  if (user.role === 'INSTRUCTOR' && !isCourseInstructor(course_id, user.id)) {
    throw forbidden('Only an assigned faculty-in-charge or an administrator can enroll students in this course.')
  }

  const existing = db.enrollments.find((e) => e.student_id === student_id && e.course_id === course_id)
  const now = new Date().toISOString()

  if (existing) {
    // Allow re-requesting or re-enrolling if previously REJECTED or DROPPED
    if (existing.enrollment_status === 'REJECTED' || existing.enrollment_status === 'DROPPED') {
      existing.enrollment_status = user.role === 'STUDENT' ? 'PENDING' : 'APPROVED'
      existing.faculty_in_charge_id = course.instructor_id
      existing.enrolled_at = now
      return {
        ...existing,
        student_name: getUserFullName(existing.student_id),
        course_code: course.course_code,
        course_title: course.title,
      }
    }
    throw conflict(
      existing.enrollment_status === 'PENDING'
        ? 'An enrollment request is already pending approval.'
        : 'Student is already enrolled in this course.'
    )
  }

  const status: EnrollmentStatus = user.role === 'STUDENT' ? 'PENDING' : 'APPROVED'
  const enrollment = {
    id: nextId('enrollments'),
    student_id,
    course_id,
    faculty_in_charge_id: course.instructor_id,
    enrollment_status: status,
    enrolled_at: now,
  }
  db.enrollments.push(enrollment)

  return {
    ...enrollment,
    student_name: getUserFullName(student_id),
    course_code: course.course_code,
    course_title: course.title,
  }
})
