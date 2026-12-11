import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, getUserFullName, isCourseInstructor, createNotification } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest, conflict } from '~/server/utils/auth'
import type { EnrollmentStatus } from '~/types'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['INSTRUCTOR'])
  const id = Number(getRouterParam(event, 'id'))
  const db = getDb()

  const enrollment = db.enrollments.find((e) => e.id === id)
  if (!enrollment) throw notFound('Enrollment record not found.')

  const course = db.courses.find((c) => c.id === enrollment.course_id)
  if (!course) throw notFound('Associated course not found.')

  if (!isCourseInstructor(course.id, user.id)) {
    throw forbidden('Only an assigned faculty-in-charge can update enrollment statuses.')
  }
  if (enrollment.final_grade_status) {
    throw conflict('Enrollment status cannot be changed after a final grade is recorded.')
  }

  const body = await readBody(event)
  const nextStatus = String(body?.enrollment_status || 'APPROVED').toUpperCase() as EnrollmentStatus
  if (!['APPROVED', 'REJECTED', 'DROPPED', 'WITHDRAWN', 'PENDING'].includes(nextStatus)) {
    throw badRequest('enrollment_status must be APPROVED, REJECTED, DROPPED, WITHDRAWN, or PENDING.')
  }
  const status_reason = body?.status_reason ? String(body.status_reason).trim() : null

  enrollment.enrollment_status = nextStatus
  enrollment.status_reason = status_reason
  enrollment.faculty_in_charge_id = user.id
  enrollment.enrolled_at = new Date().toISOString()

  createNotification(enrollment.student_id, {
    type: `ENROLLMENT_${nextStatus}`,
    title: `${course.course_code}: Enrollment ${nextStatus.toLowerCase()}`,
    subtitle: status_reason || `Updated by ${getUserFullName(user.id)}`,
    link: `/courses/${course.id}`,
  })

  return {
    ...enrollment,
    student_name: getUserFullName(enrollment.student_id),
    course_code: course.course_code,
    course_title: course.title,
    faculty_name: getUserFullName(enrollment.faculty_in_charge_id),
  }
})
