import { defineEventHandler, readBody, createError } from 'h3'
import { getDb, hashPassword, formatUser } from '~/server/utils/db'
import { signAccessToken, issueRefreshToken, badRequest } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const email = String(body?.email || '').trim().toLowerCase()
  const password = String(body?.password || '')

  if (!email || !password) {
    throw badRequest('Email and password are required.')
  }

  const db = getDb()
  const user = db.users.find((u) => u.email.toLowerCase() === email)
  if (!user || !user.is_active || user.password_hash !== hashPassword(password)) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
      data: {
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Invalid email or password.',
        timestamp: new Date().toISOString(),
      },
    })
  }

  const access_token = signAccessToken(user)
  const refresh_token = issueRefreshToken(user.id)

  return {
    access_token,
    refresh_token,
    user: formatUser(user.id),
  }
})
