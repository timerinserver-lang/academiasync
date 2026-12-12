import { defineEventHandler, readBody } from 'h3'
import { getDb, nextId, getUserFullName, createNotification } from '~/server/utils/db'
import { requireAuth, badRequest, notFound, conflict } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['STUDENT'])
  const body = await readBody(event)
  const code = String(body?.join_code ?? body?.joinCode ?? '').trim().toUpperCase()
  if (!code || code.length < 4) {
    throw badRequest('Please enter a valid course join code.')
  }

  const db = getDb()
  const matchedSection = db.course_instructors.find(
    (ci) => ci.join_code.toUpperCase() === code
  )
  const course = matchedSection
    ? db.courses.find((c) => c.id === matchedSection.course_id)
    : db.courses.find((c) => c.join_code.toUpperCase() === code)

  if (!course) {
    throw notFound(`No course or section matches join code "${code}".`)
  }

  const courseSections = db.course_instructors.filter((ci) => ci.course_id === course.id)
  const targetSection =
    matchedSection ||
    courseSections.find((ci) => ci.is_primary) ||
    courseSections[0] ||
    null
  const targetFacultyId = targetSection?.instructor_id ?? course.instructor_id

  const now = new Date().toISOString()
  let enrollment = db.enrollments.find(
    (e) => e.student_id === user.id && e.course_id === course.id
  )

  if (enrollment) {
    if (enrollment.enrollment_status === 'APPROVED') {
      const existingSec = enrollment.section_id
        ? courseSections.find((s) => s.id === enrollment!.section_id)
        : null
      const curSec = existingSec ? ` (${existingSec.section_name})` : ''
      throw conflict(
        `You are already enrolled in ${course.course_code}${curSec}. A student can only join one section per course.`
      )
    }
    if (enrollment.final_grade_status) {
      throw conflict('Enrollment status cannot be changed after a final grade is recorded.')
    }
    enrollment.enrollment_status = 'APPROVED'
    enrollment.status_reason = targetSection
      ? `Joined ${targetSection.section_name} via section join code.`
      : 'Joined via course join code.'
    enrollment.section_id = targetSection?.id ?? null
    enrollment.faculty_in_charge_id = targetFacultyId
    enrollment.enrolled_at = now
  } else {
    enrollment = {
      id: nextId('enrollments'),
      student_id: user.id,
      course_id: course.id,
      section_id: targetSection?.id ?? null,
      faculty_in_charge_id: targetFacultyId,
      enrollment_status: 'APPROVED',
      status_reason: targetSection
        ? `Joined ${targetSection.section_name} via section join code.`
        : 'Joined via course join code.',
      enrolled_at: now,
    }
    db.enrollments.push(enrollment)
  }

  createNotification(targetFacultyId, {
    type: 'ENROLLMENT_JOIN_CODE',
    title: `${getUserFullName(user.id)} joined ${course.course_code}${targetSection ? ` (${targetSection.section_name})` : ''}`,
    subtitle: 'Enrolled directly using section join code.',
    link: `/courses/${course.id}?tab=roster`,
  })

  return {
    ...enrollment,
    section_name: targetSection?.section_name ?? null,
    faculty_name: getUserFullName(targetFacultyId),
    student_name: getUserFullName(user.id),
    course_code: course.course_code,
    course_title: course.title,
  }
})
