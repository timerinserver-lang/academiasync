import { defineEventHandler, readBody } from 'h3'
import { getDb, hashPassword, nextId, formatUser } from '~/server/utils/db'
import { requireAuth, badRequest, conflict } from '~/server/utils/auth'
import type { Role } from '~/types'

export default defineEventHandler(async (event) => {
  requireAuth(event, ['ADMIN'])
  const body = await readBody(event)
  const first_name = String(body?.first_name || '').trim()
  const last_name = String(body?.last_name || '').trim()
  const email = String(body?.email || '').trim().toLowerCase()
  const password = String(body?.password || 'Password123!')
  const role = String(body?.role || 'STUDENT').toUpperCase() as Role

  const errors: string[] = []
  if (first_name.length < 2) errors.push('First name must be at least 2 characters.')
  if (last_name.length < 2) errors.push('Last name must be at least 2 characters.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Valid email is required.')
  if (!['ADMIN', 'INSTRUCTOR', 'STUDENT'].includes(role)) errors.push('Invalid role.')
  if (password.length < 8) errors.push('Password must be at least 8 characters.')
  if (errors.length) throw badRequest(errors)

  const db = getDb()
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    throw conflict('Email is already registered.')
  }

  const now = new Date().toISOString()
  const userId = nextId('users')
  db.users.push({
    id: userId,
    email,
    password_hash: hashPassword(password),
    role,
    is_active: true,
    created_at: now,
    updated_at: now,
  })
  db.profiles.push({
    id: nextId('profiles'),
    user_id: userId,
    first_name,
    last_name,
    institutional_id: body?.institutional_id ? String(body.institutional_id).trim() : null,
    department: body?.department ? String(body.department).trim() : 'CCIS',
    program_or_title: body?.program_or_title ? String(body.program_or_title).trim() : null,
    contact_number: body?.contact_number ? String(body.contact_number).trim() : null,
  })

  return formatUser(userId)
})
