import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, getUserFullName, createNotification } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest, conflict } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['STUDENT'])
  const id = Number(getRouterParam(event, 'id'))
  const db = getDb()

  const enrollment = db.enrollments.find((e) => e.id === id)
  if (!enrollment) throw notFound('Enrollment record not found.')
  if (enrollment.student_id !== user.id) {
    throw forbidden('You can only withdraw your own enrollment.')
  }
  if (enrollment.enrollment_status !== 'APPROVED') {
    throw badRequest('Only active (APPROVED) enrollments can be withdrawn.')
  }
  if (enrollment.final_grade_status) {
    throw conflict('Cannot withdraw after a final course grade has been recorded.')
  }

  const course = db.courses.find((c) => c.id === enrollment.course_id)
  const body = await readBody(event).catch(() => ({}))
  const reason = body?.status_reason
    ? String(body.status_reason).trim()
    : 'Student initiated withdrawal.'

  enrollment.enrollment_status = 'WITHDRAWN'
  enrollment.status_reason = reason

  if (course) {
    createNotification(course.instructor_id, {
      type: 'ENROLLMENT_WITHDRAWN',
      title: `${getUserFullName(user.id)} withdrew from ${course.course_code}`,
      subtitle: reason,
      link: `/courses/${course.id}?tab=roster`,
    })
  }

  return {
    ...enrollment,
    student_name: getUserFullName(enrollment.student_id),
    course_code: course?.course_code,
    course_title: course?.title,
  }
})
