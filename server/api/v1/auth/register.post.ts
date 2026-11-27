import { defineEventHandler, readBody } from 'h3'
import { getDb, hashPassword, nextId, formatUser } from '~/server/utils/db'
import { signAccessToken, issueRefreshToken, badRequest, conflict } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const first_name = String(body?.first_name || '').trim()
  const last_name = String(body?.last_name || '').trim()
  const email = String(body?.email || '').trim().toLowerCase()
  const password = String(body?.password || '')
  const institutional_id = body?.institutional_id ? String(body.institutional_id).trim() : null
  const department = body?.department ? String(body.department).trim() : 'CCIS'
  const program_or_title = body?.program_or_title ? String(body.program_or_title).trim() : 'BSIT - AIEM1'

  const errors: string[] = []
  if (first_name.length < 2) errors.push('First name must be at least 2 characters.')
  if (last_name.length < 2) errors.push('Last name must be at least 2 characters.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Enter a valid email address.')
  if (password.length < 8 || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    errors.push('Password must be at least 8 characters with one uppercase letter and one number.')
  }
  if (body?.role && body.role !== 'STUDENT') {
    errors.push('Public registration is restricted to STUDENT accounts. Administrators provision faculty/admin accounts.')
  }
  if (errors.length) throw badRequest(errors)

  const db = getDb()
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    throw conflict('Email is already registered.')
  }

  const now = new Date().toISOString()
  const userId = nextId('users')
  const user = {
    id: userId,
    email,
    password_hash: hashPassword(password),
    role: 'STUDENT' as const,
    is_active: true,
    created_at: now,
    updated_at: now,
  }
  db.users.push(user)
  db.profiles.push({
    id: nextId('profiles'),
    user_id: userId,
    first_name,
    last_name,
    institutional_id: institutional_id || `2026-0${1200 + userId}`,
    department,
    program_or_title,
    contact_number: body?.contact_number ? String(body.contact_number).trim() : null,
  })

  const access_token = signAccessToken(user)
  const refresh_token = issueRefreshToken(user.id)

  return {
    access_token,
    refresh_token,
    user: formatUser(user.id),
  }
})
