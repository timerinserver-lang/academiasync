import { defineEventHandler, readBody } from 'h3'
import {
  getDb,
  hashPassword,
  nextId,
  formatUser,
  createNotificationsForMany,
} from '~/server/utils/db'
import { signAccessToken, issueRefreshToken, badRequest, conflict } from '~/server/utils/auth'

const STUDENT_ID_REGEX = /^[A-Za-z0-9-]{4,30}$/

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const first_name = String(body?.first_name || '').trim()
  const last_name = String(body?.last_name || '').trim()
  const email = String(body?.email || '').trim().toLowerCase()
  const password = String(body?.password || '')
  const institutional_id = String(body?.institutional_id || '').trim()
  const department = body?.department ? String(body.department).trim() : 'CCIS'
  const program_or_title = body?.program_or_title ? String(body.program_or_title).trim() : null
  const verification_proof_url = body?.verification_proof_url
    ? String(body.verification_proof_url).trim()
    : null
  const verification_proof_name = body?.verification_proof_name
    ? String(body.verification_proof_name).trim()
    : null

  const errors: string[] = []
  if (first_name.length < 2) errors.push('First name must be at least 2 characters.')
  if (last_name.length < 2) errors.push('Last name must be at least 2 characters.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Enter a valid email address.')
  if (!institutional_id || !STUDENT_ID_REGEX.test(institutional_id)) {
    errors.push('A valid Student ID is required (4–30 letters, numbers, or hyphens, e.g. 2026-01234).')
  }
  if (password.length < 8 || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    errors.push('Password must be at least 8 characters with one uppercase letter and one number.')
  }
  if (body?.role && body.role !== 'STUDENT') {
    errors.push('Public registration is restricted to STUDENT accounts. Administrators provision faculty/admin accounts.')
  }

  const allowedDomains = (process.env.ALLOWED_STUDENT_EMAIL_DOMAINS || '')
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean)
  if (allowedDomains.length > 0 && email.includes('@')) {
    const domain = email.split('@')[1] || ''
    if (!allowedDomains.includes(domain)) {
      errors.push(
        `Student registration requires an institutional email (${allowedDomains.map((d) => '@' + d).join(', ')}).`
      )
    }
  }

  if (errors.length) throw badRequest(errors)

  const db = getDb()
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    throw conflict('Email is already registered.')
  }
  if (
    db.profiles.some(
      (p) => p.institutional_id && p.institutional_id.toLowerCase() === institutional_id.toLowerCase()
    )
  ) {
    throw conflict(`Student ID "${institutional_id}" is already registered.`)
  }

  const now = new Date().toISOString()
  const userId = nextId('users')
  const user = {
    id: userId,
    email,
    password_hash: hashPassword(password),
    role: 'STUDENT' as const,
    is_active: true,
    verification_status: 'PENDING_VERIFICATION' as const,
    verification_proof_url,
    verification_proof_name,
    verification_notes: null,
    verified_by_id: null,
    verified_at: null,
    created_at: now,
    updated_at: now,
  }
  db.users.push(user)
  db.profiles.push({
    id: nextId('profiles'),
    user_id: userId,
    first_name,
    last_name,
    institutional_id,
    department,
    program_or_title,
    contact_number: body?.contact_number ? String(body.contact_number).trim() : null,
  })

  const adminIds = db.users.filter((u) => u.role === 'ADMIN' && u.is_active).map((u) => u.id)
  createNotificationsForMany(adminIds, {
    type: 'STUDENT_VERIFICATION',
    title: `New student verification request: ${first_name} ${last_name}`,
    subtitle: `Student ID ${institutional_id} (${email}) is awaiting identity verification.`,
    link: '/admin/users?filter=PENDING_VERIFICATION',
  })

  const access_token = signAccessToken(user)
  const refresh_token = issueRefreshToken(user.id)

  return {
    message: 'Student account created. Pending administrator verification.',
    access_token,
    refresh_token,
    user: formatUser(user.id),
  }
})
