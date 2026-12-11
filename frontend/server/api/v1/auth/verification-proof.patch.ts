import { defineEventHandler, readBody } from 'h3'
import { getDb, formatUser, createNotificationsForMany } from '~/server/utils/db'
import { requireAuth, badRequest, conflict, forbidden } from '~/server/utils/auth'

const STUDENT_ID_REGEX = /^[A-Za-z0-9-]{4,30}$/

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['STUDENT'], { allowUnverified: true })
  const db = getDb()

  if (user.role !== 'STUDENT') {
    throw forbidden('Only student accounts can submit student verification proofs.')
  }
  if (user.verification_status === 'VERIFIED') {
    throw badRequest('Your student account is already verified.')
  }

  const body = await readBody(event)
  const nextId = String(body?.institutional_id ?? '').trim()
  const profile = db.profiles.find((p) => p.user_id === user.id)

  if (nextId) {
    if (!STUDENT_ID_REGEX.test(nextId)) {
      throw badRequest(
        'Student ID must be 4–30 letters, numbers, or hyphens (e.g. 2026-01234).'
      )
    }
    const duplicate = db.profiles.find(
      (p) =>
        p.user_id !== user.id &&
        p.institutional_id &&
        p.institutional_id.toLowerCase() === nextId.toLowerCase()
    )
    if (duplicate) {
      throw conflict(`Student ID "${nextId}" is already registered to another account.`)
    }
    if (profile) profile.institutional_id = nextId
  }

  const proofUrl = body?.verification_proof_url ? String(body.verification_proof_url).trim() : null
  const proofName = body?.verification_proof_name ? String(body.verification_proof_name).trim() : null

  user.verification_status = 'PENDING_VERIFICATION'
  if (proofUrl) user.verification_proof_url = proofUrl
  if (proofName) user.verification_proof_name = proofName
  user.verification_notes = null
  user.updated_at = new Date().toISOString()

  const adminIds = db.users.filter((u) => u.role === 'ADMIN' && u.is_active).map((u) => u.id)
  createNotificationsForMany(adminIds, {
    type: 'STUDENT_VERIFICATION',
    title: `Verification proof updated: ${profile?.first_name || ''} ${profile?.last_name || ''}`.trim(),
    subtitle: `Student ID ${profile?.institutional_id || '—'} resubmitted for review.`,
    link: '/admin/users?filter=PENDING_VERIFICATION',
  })

  return formatUser(user.id)
})
