import { defineEventHandler, getHeader, getRouterParam, readBody, readMultipartFormData } from 'h3'
import { getDb, nextId, getUserFullName, getCourseSectionById } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest, conflict } from '~/server/utils/auth'
import { saveUploadedFile } from '~/server/utils/uploads'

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
  if (assignment.section_id) {
    if (enrollment.section_id && assignment.section_id !== enrollment.section_id) {
      throw forbidden('Access denied: this assignment belongs to another section.')
    }
    if (!enrollment.section_id) {
      const sec = getCourseSectionById(assignment.course_id, assignment.section_id)
      if (sec && !sec.is_primary) {
        throw forbidden('Access denied: this assignment belongs to another section.')
      }
    }
  }

  const existing = db.submissions.find(
    (s) => s.assignment_id === assignmentId && s.student_id === user.id
  )
  if (existing) {
    throw conflict('You have already submitted work for this assignment. Use resubmission if returned.')
  }

  const contentType = getHeader(event, 'content-type') || ''
  let rawContentUrl = ''
  let rawRemarks = ''
  const parsedAttachments: { file_name: string; file_url: string; file_type: string }[] = []

  if (contentType.includes('multipart/form-data')) {
    const parts = (await readMultipartFormData(event)) || []
    for (const part of parts) {
      if (part.name === 'content_url' || part.name === 'contentUrl') {
        rawContentUrl = Buffer.from(part.data).toString('utf8')
      } else if (part.name === 'remarks') {
        rawRemarks = Buffer.from(part.data).toString('utf8')
      } else if (part.name === 'attachments') {
        try {
          const arr = JSON.parse(Buffer.from(part.data).toString('utf8'))
          if (Array.isArray(arr)) {
            for (const att of arr) {
              if (att?.file_name && att?.file_url) {
                parsedAttachments.push({
                  file_name: String(att.file_name).trim(),
                  file_url: String(att.file_url).trim(),
                  file_type: att.file_type ? String(att.file_type).trim().toUpperCase() : 'FILE',
                })
              }
            }
          }
        } catch {
          // ignore invalid JSON
        }
      } else if ((part.name === 'file' || part.name === 'files') && part.filename && part.data) {
        const saved = saveUploadedFile(part.filename, part.type || '', Buffer.from(part.data))
        parsedAttachments.push({
          file_name: saved.file_name,
          file_url: saved.file_url,
          file_type: saved.file_type,
        })
      }
    }
  } else {
    const body = await readBody(event)
    rawContentUrl = String(body?.content_url ?? body?.contentUrl ?? '')
    rawRemarks = body?.remarks ? String(body.remarks) : ''
    const rawAttachments = Array.isArray(body?.attachments) ? body.attachments : []
    for (const att of rawAttachments) {
      if (att?.file_name && att?.file_url) {
        parsedAttachments.push({
          file_name: String(att.file_name).trim(),
          file_url: String(att.file_url).trim(),
          file_type: att.file_type ? String(att.file_type).trim().toUpperCase() : 'URL',
        })
      }
    }
  }

  let content_url = rawContentUrl.trim()
  const remarks = rawRemarks.trim() || 'Initial coursework submission.'
  if (!content_url && parsedAttachments.length > 0) {
    content_url = `Uploaded submission: ${parsedAttachments.map((a) => a.file_name).join(', ')}`
  }
  if (parsedAttachments.length === 0 && (content_url.length < 5 || content_url.length > 5000)) {
    throw badRequest(
      'Please upload at least one submission file or provide a written response / repository URL (5 to 5000 characters).'
    )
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

  const attachments = []
  for (const att of parsedAttachments) {
    const saved = {
      id: nextId('submission_attachments'),
      submission_id: submissionId,
      file_name: att.file_name,
      file_url: att.file_url,
      file_type: att.file_type,
      uploaded_at: now.toISOString(),
    }
    db.submission_attachments.push(saved)
    attachments.push(saved)
  }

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
