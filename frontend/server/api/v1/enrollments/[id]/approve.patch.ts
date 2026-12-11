import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, getUserFullName, isCourseInstructor } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest } from '~/server/utils/auth'
import type { EnrollmentStatus } from '~/types'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['ADMIN', 'INSTRUCTOR'])
  const id = Number(getRouterParam(event, 'id'))
  const db = getDb()

  const enrollment = db.enrollments.find((e) => e.id === id)
  if (!enrollment) throw notFound('Enrollment record not found.')

  const course = db.courses.find((c) => c.id === enrollment.course_id)
  if (!course) throw notFound('Associated course not found.')

  if (user.role === 'INSTRUCTOR' && !isCourseInstructor(course.id, user.id)) {
    throw forbidden('Only an assigned faculty-in-charge or an administrator can approve enrollments.')
  }

  const body = await readBody(event)
  const nextStatus = String(body?.enrollment_status || 'APPROVED').toUpperCase() as EnrollmentStatus
  if (!['APPROVED', 'REJECTED', 'DROPPED', 'PENDING'].includes(nextStatus)) {
    throw badRequest('enrollment_status must be APPROVED, REJECTED, DROPPED, or PENDING.')
  }

  enrollment.enrollment_status = nextStatus
  enrollment.faculty_in_charge_id = user.role === 'INSTRUCTOR' ? user.id : course.instructor_id
  enrollment.enrolled_at = new Date().toISOString()

  return {
    ...enrollment,
    student_name: getUserFullName(enrollment.student_id),
    course_code: course.course_code,
    course_title: course.title,
    faculty_name: getUserFullName(enrollment.faculty_in_charge_id),
  }
})
