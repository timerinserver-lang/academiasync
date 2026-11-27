import { defineEventHandler } from 'h3'
import { getDb, getUserFullName } from '~/server/utils/db'
import { requireAuth } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const db = getDb()

  const list = db.messages
    .filter((m) => m.sender_id === user.id || m.recipient_id === user.id)
    .sort((a, b) => new Date(b.sent_at).getTime() - new Date(a.sent_at).getTime())

  return list.map((m) => {
    const sender = db.users.find((u) => u.id === m.sender_id)
    const recipient = db.users.find((u) => u.id === m.recipient_id)
    const course = m.course_id ? db.courses.find((c) => c.id === m.course_id) : null
    return {
      ...m,
      sender_name: getUserFullName(m.sender_id),
      sender_role: sender?.role,
      recipient_name: getUserFullName(m.recipient_id),
      recipient_role: recipient?.role,
      course_code: course?.course_code || null,
    }
  })
})
