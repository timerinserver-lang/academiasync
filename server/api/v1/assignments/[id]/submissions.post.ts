import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, nextId, getUserFullName } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest, conflict } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['STUDENT'])
  const assignmentId = Number(getRouterParam(event, 'id'))
  const db = getDb()

  const assignment = db.assignments.find((a) => a.id === assignmentId)
  if (!assignment) throw notFound('Assignment not found.')

  const enrollment = db.enrollments.find(
    (e) =>
      e.student_id === user.id &&
      e.course_id === assignment.course_id &&
      e.enrollment_status === 'APPROVED'
  )
  if (!enrollment) {
    throw forbidden('You must have an APPROVED enrollment in this course to submit coursework.')
  }

  const existing = db.submissions.find(
    (s) => s.assignment_id === assignmentId && s.student_id === user.id
  )
  if (existing) {
    throw conflict('You have already submitted work for this assignment. Use resubmission if returned.')
  }

  const body = await readBody(event)
  const content_url = String(body?.content_url || '').trim()
  const remarks = body?.remarks ? String(body.remarks).trim() : 'Initial coursework submission.'
  if (content_url.length < 10 || content_url.length > 5000) {
    throw badRequest('Submission content or repository URL must be between 10 and 5000 characters.')
  }

  const now = new Date()
  const isLate = now.getTime() > new Date(assignment.due_date).getTime()
  const status = isLate ? ('LATE' as const) : ('SUBMITTED' as const)

  const submissionId = nextId('submissions')
  const submission = {
    id: submissionId,
    assignment_id: assignmentId,
    student_id: user.id,
    graded_by_id: null,
    submission_status: status,
    content_url,
    raw_score: null,
    percentage_score: null,
    performance_status: 'PENDING' as const,
    feedback: null,
    submitted_at: now.toISOString(),
    graded_at: null,
  }
  db.submissions.push(submission)

  // Save attachments
  const rawAttachments = Array.isArray(body?.attachments) ? body.attachments : []
  const attachments = []
  for (const att of rawAttachments) {
    if (att?.file_name && att?.file_url) {
      const saved = {
        id: nextId('submission_attachments'),
        submission_id: submissionId,
        file_name: String(att.file_name).trim(),
        file_url: String(att.file_url).trim(),
        file_type: att.file_type ? String(att.file_type).trim().toUpperCase() : 'URL',
        uploaded_at: now.toISOString(),
      }
      db.submission_attachments.push(saved)
      attachments.push(saved)
    }
  }

  // Append version 1 to submission_histories
  const history = {
    id: nextId('submission_histories'),
    submission_id: submissionId,
    acted_by_id: user.id,
    version_number: 1,
    status_snapshot: status,
    content_url_snapshot: content_url,
    score_snapshot: null,
    remarks,
    recorded_at: now.toISOString(),
  }
  db.submission_histories.push(history)

  return {
    ...submission,
    attachments,
    histories: [{ ...history, acted_by_name: getUserFullName(user.id), acted_by_role: user.role }],
  }
})
