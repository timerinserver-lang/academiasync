import { defineEventHandler, getHeader, getRouterParam, readBody, readMultipartFormData } from 'h3'
import { getDb, nextId, getUserFullName, getCourseSectionById } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest } from '~/server/utils/auth'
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
    throw forbidden('You must have an APPROVED enrollment in this course to revise coursework.')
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

  const submission = db.submissions.find(
    (s) => s.assignment_id === assignmentId && s.student_id === user.id
  )
  if (!submission) throw notFound('No existing submission found to revise.')
  if (submission.submission_status === 'GRADED') {
    throw forbidden('Graded submissions are finalized and cannot be overwritten.')
  }

  const contentType = getHeader(event, 'content-type') || ''
  let rawContentUrl = ''
  let rawRemarks = ''
  let hasAttachmentsPayload = false
  const parsedAttachments: { file_name: string; file_url: string; file_type: string }[] = []

  if (contentType.includes('multipart/form-data')) {
    const parts = (await readMultipartFormData(event)) || []
    for (const part of parts) {
      if (part.name === 'content_url' || part.name === 'contentUrl') {
        rawContentUrl = Buffer.from(part.data).toString('utf8')
      } else if (part.name === 'remarks') {
        rawRemarks = Buffer.from(part.data).toString('utf8')
      } else if (part.name === 'attachments') {
        hasAttachmentsPayload = true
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
          // ignore
        }
      } else if ((part.name === 'file' || part.name === 'files') && part.filename && part.data) {
        hasAttachmentsPayload = true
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
    if (Array.isArray(body?.attachments)) {
      hasAttachmentsPayload = true
      for (const att of body.attachments) {
        if (att?.file_name && att?.file_url) {
          parsedAttachments.push({
            file_name: String(att.file_name).trim(),
            file_url: String(att.file_url).trim(),
            file_type: att.file_type ? String(att.file_type).trim().toUpperCase() : 'URL',
          })
        }
      }
    }
  }

  let content_url = rawContentUrl.trim()
  const remarks = rawRemarks.trim() || 'Revised resubmission.'
  const existingAttachments = db.submission_attachments.filter(
    (a) => a.submission_id === submission.id
  )
  const effectiveAttachmentCount = hasAttachmentsPayload
    ? parsedAttachments.length
    : existingAttachments.length

  if (!content_url && parsedAttachments.length > 0) {
    content_url = `Uploaded submission: ${parsedAttachments.map((a) => a.file_name).join(', ')}`
  }
  if (effectiveAttachmentCount === 0 && (content_url.length < 5 || content_url.length > 5000)) {
    throw badRequest(
      'Please upload at least one submission file or provide a written response / repository URL (5 to 5000 characters).'
    )
  }

  const now = new Date()
  const isLate = now.getTime() > new Date(assignment.due_date).getTime()
  const nextStatus = isLate ? ('LATE' as const) : ('SUBMITTED' as const)

  submission.content_url = content_url || submission.content_url
  submission.submission_status = nextStatus
  submission.submitted_at = now.toISOString()

  if (hasAttachmentsPayload) {
    db.submission_attachments = db.submission_attachments.filter(
      (a) => a.submission_id !== submission.id
    )
    for (const att of parsedAttachments) {
      db.submission_attachments.push({
        id: nextId('submission_attachments'),
        submission_id: submission.id,
        file_name: att.file_name,
        file_url: att.file_url,
        file_type: att.file_type,
        uploaded_at: now.toISOString(),
      })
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
    content_url_snapshot: submission.content_url,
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
