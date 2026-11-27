import { defineEventHandler, getRouterParam } from 'h3'
import { formatUser } from '~/server/utils/db'
import { requireAuth, forbidden, notFound } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const actor = requireAuth(event)
  const userId = Number(getRouterParam(event, 'userId'))
  const target = formatUser(userId)
  if (!target) throw notFound('User profile not found.')

  if (actor.role === 'STUDENT' && actor.id !== userId) {
    throw forbidden('Students can only view their own profile.')
  }

  return target
})
