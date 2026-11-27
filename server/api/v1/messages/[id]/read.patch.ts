import { defineEventHandler, getRouterParam } from 'h3'
import { getDb } from '~/server/utils/db'
import { requireAuth, notFound, forbidden } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const id = Number(getRouterParam(event, 'id'))
  const db = getDb()

  const msg = db.messages.find((m) => m.id === id)
  if (!msg) throw notFound('Message not found.')
  if (msg.recipient_id !== user.id && user.role !== 'ADMIN') {
    throw forbidden('Only the recipient can mark this message as read.')
  }

  msg.is_read = true
  return msg
})
