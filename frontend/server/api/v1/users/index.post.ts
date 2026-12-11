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
  const instId = body?.institutional_id ? String(body.institutional_id).trim() : null
  if (
    instId &&
    db.profiles.some(
      (p) => p.institutional_id && p.institutional_id.toLowerCase() === instId.toLowerCase()
    )
  ) {
    throw conflict(`Institutional ID "${instId}" is already in use.`)
  }

  const rawCourseIds = Array.isArray(body?.course_ids)
    ? body.course_ids
    : Array.isArray(body?.courseIds)
      ? body.courseIds
      : []
  const courseIds: number[] =
    role === 'INSTRUCTOR'
      ? [...new Set<number>(rawCourseIds.map(Number).filter((id: number) => Number.isInteger(id) && id > 0))]
      : []

  const rawPrimaryIds = Array.isArray(body?.primary_course_ids)
    ? body.primary_course_ids
    : Array.isArray(body?.primaryCourseIds)
      ? body.primaryCourseIds
      : []
  const primarySet = new Set<number>(rawPrimaryIds.map(Number))

  for (const cid of courseIds) {
    if (!db.courses.some((c) => c.id === cid)) {
      throw badRequest(`Course #${cid} does not exist.`)
    }
  }

  const now = new Date().toISOString()
  const userId = nextId('users')
  db.users.push({
    id: userId,
    email,
    password_hash: hashPassword(password),
    role,
    is_active: true,
    verification_status: 'VERIFIED',
    verified_at: now,
    created_at: now,
    updated_at: now,
  })
  db.profiles.push({
    id: nextId('profiles'),
    user_id: userId,
    first_name,
    last_name,
    institutional_id: instId,
    department: body?.department ? String(body.department).trim() : 'CCIS',
    program_or_title: body?.program_or_title ? String(body.program_or_title).trim() : null,
    contact_number: body?.contact_number ? String(body.contact_number).trim() : null,
  })

  if (role === 'INSTRUCTOR' && courseIds.length > 0) {
    for (const cid of courseIds) {
      const course = db.courses.find((c) => c.id === cid)!
      const courseLinks = db.course_instructors.filter((ci) => ci.course_id === cid)
      const wantsPrimary = primarySet.has(cid) || courseLinks.length === 0

      if (wantsPrimary) {
        courseLinks.forEach((ci) => {
          ci.is_primary = false
        })
        course.instructor_id = userId
        course.updated_at = now
      }

      db.course_instructors.push({
        id: nextId('course_instructors'),
        course_id: cid,
        instructor_id: userId,
        is_primary: wantsPrimary,
        assigned_at: now,
      })
    }
  }

  const user = formatUser(userId)!
  if (role !== 'INSTRUCTOR') {
    return user
  }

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

  return {
    ...user,
    assigned_courses,
  }
})
