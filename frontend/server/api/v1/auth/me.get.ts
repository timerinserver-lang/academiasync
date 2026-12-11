import { defineEventHandler } from 'h3'
import { formatUser } from '~/server/utils/db'
import { requireAuth } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event, undefined, { allowUnverified: true })
  return formatUser(user.id)
})
