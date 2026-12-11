import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, hashPassword, formatUser } from '~/server/utils/db'
import { requireAuth, notFound, badRequest, conflict } from '~/server/utils/auth'
import type { Role } from '~/types'

export default defineEventHandler(async (event) => {
  const actor = requireAuth(event, ['ADMIN'])
  const userId = Number(getRouterParam(event, 'userId'))
  const db = getDb()

  const user = db.users.find((u) => u.id === userId)
  if (!user) throw notFound('User not found.')
  const profile = db.profiles.find((p) => p.user_id === userId)

  const body = await readBody(event)
  const nextActive = body?.is_active !== undefined ? Boolean(body.is_active) : user.is_active
  if (userId === actor.id && !nextActive) {
    throw badRequest('You cannot deactivate your own administrator account.')
  }

  const nextRole = body?.role ? (String(body.role).toUpperCase() as Role) : user.role
  if (!['ADMIN', 'INSTRUCTOR', 'STUDENT'].includes(nextRole)) {
    throw badRequest('Invalid role.')
  }

  const nextInstId =
    body?.institutional_id !== undefined
      ? body.institutional_id
        ? String(body.institutional_id).trim()
        : null
      : profile?.institutional_id ?? null

  if (
    nextInstId &&
    db.profiles.some(
      (p) =>
        p.user_id !== userId &&
        p.institutional_id &&
        p.institutional_id.toLowerCase() === nextInstId.toLowerCase()
    )
  ) {
    throw conflict(`Institutional ID "${nextInstId}" is already assigned to another user.`)
  }

  if (body?.password && String(body.password).trim().length > 0) {
    const pwd = String(body.password)
    if (pwd.length < 8 || !/[A-Z]/.test(pwd) || !/[0-9]/.test(pwd)) {
      throw badRequest('Password must be at least 8 characters with one uppercase letter and one number.')
    }
    user.password_hash = hashPassword(pwd)
  }

  user.role = nextRole
  user.is_active = nextActive
  user.updated_at = new Date().toISOString()

  if (!nextActive) {
    db.refresh_tokens.forEach((rt) => {
      if (rt.user_id === userId && !rt.revoked_at) {
        rt.revoked_at = user.updated_at
      }
    })
  }

  if (profile) {
    if (body?.first_name !== undefined) profile.first_name = String(body.first_name).trim()
    if (body?.last_name !== undefined) profile.last_name = String(body.last_name).trim()
    profile.institutional_id = nextInstId
    if (body?.department !== undefined) {
      profile.department = body.department ? String(body.department).trim() : null
    }
    if (body?.program_or_title !== undefined) {
      profile.program_or_title = body.program_or_title ? String(body.program_or_title).trim() : null
    }
    if (body?.contact_number !== undefined) {
      profile.contact_number = body.contact_number ? String(body.contact_number).trim() : null
    }
  }

  const formatted = formatUser(userId)!
  if (formatted.role !== 'INSTRUCTOR') return formatted

  const links = db.course_instructors.filter((ci) => ci.instructor_id === userId)
  const assigned_courses = db.courses
    .filter((c) => c.instructor_id === userId || links.some((ci) => ci.course_id === c.id))
    .map((c) => {
      const link = links.find((ci) => ci.course_id === c.id)
      return {
        course_id: c.id,
        course_code: c.course_code,
        title: c.title,
        is_primary: link ? link.is_primary : c.instructor_id === userId,
      }
    })

  return { ...formatted, assigned_courses }
})
