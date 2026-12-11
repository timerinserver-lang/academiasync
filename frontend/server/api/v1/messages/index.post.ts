import { defineEventHandler, readBody } from 'h3'
import { getDb, nextId, getUserFullName, createNotification } from '~/server/utils/db'
import { requireAuth, badRequest, forbidden, notFound } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event)
  const body = await readBody(event)

  const recipient_id = Number(body?.recipient_id)
  const course_id = body?.course_id ? Number(body.course_id) : null
  const subject = String(body?.subject || '').trim()
  const bodyText = String(body?.body || '').trim()

  const errors: string[] = []
  if (!recipient_id) errors.push('Please select a recipient.')
  if (recipient_id === user.id) errors.push('You cannot send a message to yourself.')
  if (subject.length < 3 || subject.length > 200) errors.push('Subject must be 3 to 200 characters.')
  if (bodyText.length < 5) errors.push('Message body must be at least 5 characters.')
  if (errors.length) throw badRequest(errors)

  const db = getDb()
  const recipient = db.users.find((u) => u.id === recipient_id && u.is_active)
  if (!recipient) throw notFound('Recipient account not found.')

  // Three-role communication logic: Students message instructors and admins
  if (user.role === 'STUDENT' && recipient.role === 'STUDENT') {
    throw forbidden('Students can communicate directly with course instructors and administrators.')
  }

  const msg = {
    id: nextId('messages'),
    sender_id: user.id,
    recipient_id,
    course_id,
    subject,
    body: bodyText,
    is_read: false,
    sent_at: new Date().toISOString(),
  }
  db.messages.push(msg)

  const course = course_id ? db.courses.find((c) => c.id === course_id) : null
  createNotification(recipient_id, {
    type: 'MESSAGE',
    title: subject,
    subtitle: `From ${getUserFullName(user.id)}${course ? ` (${course.course_code})` : ''}`,
    link: '/messages',
  })

  return {
    ...msg,
    sender_name: getUserFullName(user.id),
    sender_role: user.role,
    recipient_name: getUserFullName(recipient_id),
    recipient_role: recipient.role,
    course_code: course?.course_code || null,
  }
})
