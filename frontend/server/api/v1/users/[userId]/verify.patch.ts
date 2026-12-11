import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, formatUser, createNotification } from '~/server/utils/db'
import { requireAuth, notFound, badRequest } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const actor = requireAuth(event, ['ADMIN'])
  const userId = Number(getRouterParam(event, 'userId'))
  const db = getDb()

  const user = db.users.find((u) => u.id === userId)
  if (!user) throw notFound('User not found.')
  if (user.role !== 'STUDENT') {
    throw badRequest('Only student accounts require identity verification.')
  }

  const body = await readBody(event)
  const status = String(body?.status || '').toUpperCase()
  if (status !== 'VERIFIED' && status !== 'REJECTED') {
    throw badRequest('Verification status must be VERIFIED or REJECTED.')
  }
  const notes = body?.notes ? String(body.notes).trim() : null
  if (status === 'REJECTED' && (!notes || notes.length < 3)) {
    throw badRequest('Please provide a reason when rejecting a student verification.')
  }

  const now = new Date().toISOString()
  user.verification_status = status
  user.verification_notes = notes
  user.verified_by_id = actor.id
  user.verified_at = now
  user.updated_at = now

  createNotification(userId, {
    type: 'VERIFICATION_RESULT',
    title:
      status === 'VERIFIED'
        ? 'Your student identity has been verified!'
        : 'Student identity verification requires updates',
    subtitle:
      status === 'VERIFIED'
        ? 'You can now browse courses, join with a course code, and message faculty.'
        : notes,
    link: status === 'VERIFIED' ? '/courses' : '/pending-verification',
  })

  return formatUser(userId)
})
