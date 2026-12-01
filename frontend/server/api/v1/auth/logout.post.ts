import { defineEventHandler, readBody } from 'h3'
import { getDb, hashToken } from '~/server/utils/db'
import { requireAuth } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event)
  const body = await readBody(event).catch(() => ({}))
  const db = getDb()
  const now = new Date().toISOString()

  if (body?.refresh_token) {
    const hashed = hashToken(String(body.refresh_token))
    const rt = db.refresh_tokens.find((t) => t.token_hash === hashed && t.user_id === user.id)
    if (rt) rt.revoked_at = now
  } else {
    db.refresh_tokens
      .filter((t) => t.user_id === user.id && !t.revoked_at)
      .forEach((t) => (t.revoked_at = now))
  }

  return { message: 'Logged out and refresh token revoked.' }
})
