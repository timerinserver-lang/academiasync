import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, nextId, getUserFullName } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['STUDENT'])
  const assignmentId = Number(getRouterParam(event, 'id'))
  const db = getDb()

  const assignment = db.assignments.find((a) => a.id === assignmentId)
  if (!assignment) throw notFound('Assignment not found.')

  const submission = db.submissions.find(
    (s) => s.assignment_id === assignmentId && s.student_id === user.id
  )
  if (!submission) throw notFound('No existing submission found to revise.')
  if (submission.submission_status === 'GRADED') {
    throw forbidden('Graded submissions are finalized and cannot be overwritten.')
  }

  const body = await readBody(event)
  const content_url = String(body?.content_url || '').trim()
  const remarks = body?.remarks ? String(body.remarks).trim() : 'Revised resubmission.'
  if (content_url.length < 10 || content_url.length > 5000) {
    throw badRequest('Submission content or repository URL must be between 10 and 5000 characters.')
  }

  const now = new Date()
  const isLate = now.getTime() > new Date(assignment.due_date).getTime()
  const nextStatus = isLate ? ('LATE' as const) : ('SUBMITTED' as const)

  submission.content_url = content_url
  submission.submission_status = nextStatus
  submission.submitted_at = now.toISOString()

  if (Array.isArray(body?.attachments)) {
    for (const att of body.attachments) {
      if (att?.file_name && att?.file_url) {
        db.submission_attachments.push({
          id: nextId('submission_attachments'),
          submission_id: submission.id,
          file_name: String(att.file_name).trim(),
          file_url: String(att.file_url).trim(),
          file_type: att.file_type ? String(att.file_type).trim().toUpperCase() : 'URL',
          uploaded_at: now.toISOString(),
        })
      }
    }
  }

  const prevVersions = db.submission_histories.filter((h) => h.submission_id === submission.id)
  const nextVersion = prevVersions.length + 1
  db.submission_histories.push({
    id: nextId('submission_histories'),
    submission_id: submission.id,
    acted_by_id: user.id,
    version_number: nextVersion,
    status_snapshot: nextStatus,
    content_url_snapshot: content_url,
    score_snapshot: submission.raw_score,
    remarks,
    recorded_at: now.toISOString(),
  })

  return {
    ...submission,
    attachments: db.submission_attachments.filter((a) => a.submission_id === submission.id),
    histories: db.submission_histories
      .filter((h) => h.submission_id === submission.id)
      .sort((a, b) => a.version_number - b.version_number)
      .map((h) => ({
        ...h,
        acted_by_name: getUserFullName(h.acted_by_id),
        acted_by_role: db.users.find((u) => u.id === h.acted_by_id)?.role,
      })),
  }
})
