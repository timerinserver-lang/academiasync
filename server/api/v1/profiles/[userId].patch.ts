import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, formatUser } from '~/server/utils/db'
import { requireAuth, forbidden, notFound, badRequest } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const actor = requireAuth(event)
  const userId = Number(getRouterParam(event, 'userId'))
  if (actor.role !== 'ADMIN' && actor.id !== userId) {
    throw forbidden('You can only update your own profile.')
  }

  const db = getDb()
  const profile = db.profiles.find((p) => p.user_id === userId)
  if (!profile) throw notFound('Profile not found.')

  const body = await readBody(event)
  if (body?.first_name !== undefined) {
    const fn = String(body.first_name).trim()
    if (fn.length < 2) throw badRequest('First name must be at least 2 characters.')
    profile.first_name = fn
  }
  if (body?.last_name !== undefined) {
    const ln = String(body.last_name).trim()
    if (ln.length < 2) throw badRequest('Last name must be at least 2 characters.')
    profile.last_name = ln
  }
  if (body?.institutional_id !== undefined) {
    profile.institutional_id = body.institutional_id ? String(body.institutional_id).trim() : null
  }
  if (body?.department !== undefined) {
    profile.department = body.department ? String(body.department).trim() : null
  }
  if (body?.program_or_title !== undefined) {
    profile.program_or_title = body.program_or_title ? String(body.program_or_title).trim() : null
  }
  if (body?.contact_number !== undefined) {
    profile.contact_number = body.contact_number ? String(body.contact_number).trim() : null
  }

  const user = db.users.find((u) => u.id === userId)
  if (user) user.updated_at = new Date().toISOString()

  return formatUser(userId)
})
