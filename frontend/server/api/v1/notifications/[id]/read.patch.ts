import { defineEventHandler, getRouterParam } from 'h3'
import { getDb } from '~/server/utils/db'
import { requireAuth, notFound, forbidden } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event, undefined, { allowUnverified: true })
  const id = Number(getRouterParam(event, 'id'))
  const db = getDb()

  const item = db.notifications.find((n) => n.id === id)
  if (!item) throw notFound('Notification not found.')
  if (item.user_id !== user.id) throw forbidden('Access denied.')
  item.is_read = true
  return item
})
