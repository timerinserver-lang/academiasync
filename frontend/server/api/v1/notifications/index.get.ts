import { defineEventHandler } from 'h3'
import { getDb } from '~/server/utils/db'
import { requireAuth } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event, undefined, { allowUnverified: true })
  const db = getDb()

  const items = db.notifications
    .filter((n) => n.user_id === user.id)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 30)

  const unread_count = db.notifications.filter((n) => n.user_id === user.id && !n.is_read).length
  return { items, unread_count }
})
