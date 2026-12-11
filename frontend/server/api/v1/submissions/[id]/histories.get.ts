import { defineEventHandler, getRouterParam } from 'h3'
import { getDb, getUserFullName, isCourseInstructor } from '~/server/utils/db'
import { requireAuth, notFound, forbidden } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const id = Number(getRouterParam(event, 'id'))
  const db = getDb()

  const submission = db.submissions.find((s) => s.id === id)
  if (!submission) throw notFound('Submission not found.')

  const assignment = db.assignments.find((a) => a.id === submission.assignment_id)
  const course = assignment ? db.courses.find((c) => c.id === assignment.course_id) : null

  if (user.role === 'STUDENT' && submission.student_id !== user.id) {
    throw forbidden('You can only view your own submission history.')
  }
  if (user.role === 'INSTRUCTOR' && (!course || !isCourseInstructor(course.id, user.id))) {
    throw forbidden('You can only view submission histories for your assigned courses.')
  }

  const attachments = db.submission_attachments.filter((att) => att.submission_id === id)
  const histories = db.submission_histories
    .filter((h) => h.submission_id === id)
    .sort((a, b) => a.version_number - b.version_number)
    .map((h) => ({
      ...h,
      acted_by_name: getUserFullName(h.acted_by_id),
      acted_by_role: db.users.find((u) => u.id === h.acted_by_id)?.role,
    }))

  return {
    submission_id: submission.id,
    current_status: submission.submission_status,
    attachments,
    histories,
  }
})
