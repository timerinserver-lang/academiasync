import { defineEventHandler, readBody, createError } from 'h3'
import { getDb, hashToken, formatUser } from '~/server/utils/db'
import { signAccessToken, issueRefreshToken, badRequest } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const token = String(body?.refresh_token || '').trim()
  if (!token) throw badRequest('refresh_token is required.')

  const db = getDb()
  const hashed = hashToken(token)
  const record = db.refresh_tokens.find((rt) => rt.token_hash === hashed)

  if (!record || record.revoked_at || new Date(record.expires_at) < new Date()) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
      data: {
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Refresh token is invalid, expired, or revoked.',
      },
    })
  }

  // Rotate refresh token
  record.revoked_at = new Date().toISOString()
  const user = db.users.find((u) => u.id === record.user_id && u.is_active)
  if (!user) throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })

  const access_token = signAccessToken(user)
  const refresh_token = issueRefreshToken(user.id)

  return {
    access_token,
    refresh_token,
    user: formatUser(user.id),
  }
})
