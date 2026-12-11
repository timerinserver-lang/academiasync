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
  const course = db.courses.find((c) => c.join_code.toUpperCase() === code)
  if (!course) {
    throw notFound(`No course matches join code "${code}".`)
  }

  const now = new Date().toISOString()
  let enrollment = db.enrollments.find(
    (e) => e.student_id === user.id && e.course_id === course.id
  )

  if (enrollment) {
    if (enrollment.enrollment_status === 'APPROVED') {
      throw conflict(`You are already enrolled in ${course.course_code}.`)
    }
    if (enrollment.final_grade_status) {
      throw conflict('Enrollment status cannot be changed after a final grade is recorded.')
    }
    enrollment.enrollment_status = 'APPROVED'
    enrollment.status_reason = 'Joined via course join code.'
    enrollment.faculty_in_charge_id = course.instructor_id
    enrollment.enrolled_at = now
  } else {
    enrollment = {
      id: nextId('enrollments'),
      student_id: user.id,
      course_id: course.id,
      faculty_in_charge_id: course.instructor_id,
      enrollment_status: 'APPROVED',
      status_reason: 'Joined via course join code.',
      enrolled_at: now,
    }
    db.enrollments.push(enrollment)
  }

  createNotification(course.instructor_id, {
    type: 'ENROLLMENT_JOIN_CODE',
    title: `${getUserFullName(user.id)} joined ${course.course_code}`,
    subtitle: 'Enrolled directly using course join code.',
    link: `/courses/${course.id}?tab=roster`,
  })

  return {
    ...enrollment,
    student_name: getUserFullName(user.id),
    course_code: course.course_code,
    course_title: course.title,
  }
})
