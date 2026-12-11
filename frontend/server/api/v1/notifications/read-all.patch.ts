import { defineEventHandler } from 'h3'
import { getDb } from '~/server/utils/db'
import { requireAuth } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event, undefined, { allowUnverified: true })
  const db = getDb()

  db.notifications.forEach((n) => {
    if (n.user_id === user.id) n.is_read = true
  })

  return { message: 'All notifications marked as read.' }
})
