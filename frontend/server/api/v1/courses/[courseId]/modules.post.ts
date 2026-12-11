import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, nextId, isCourseInstructor } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['ADMIN', 'INSTRUCTOR'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const db = getDb()

  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')
  if (user.role === 'INSTRUCTOR' && !isCourseInstructor(courseId, user.id)) {
    throw forbidden('Only an assigned course instructor or an administrator can add modules.')
  }

  const body = await readBody(event)
  const title = String(body?.title || '').trim()
  const summary = body?.summary ? String(body.summary).trim() : null
  const existingCount = db.course_modules.filter((m) => m.course_id === courseId).length
  const sequence_order = body?.sequence_order ? Number(body.sequence_order) : existingCount + 1
  const is_published = body?.is_published !== undefined ? Boolean(body.is_published) : true

  if (title.length < 3) throw badRequest('Module title must be at least 3 characters.')
  if (!Number.isInteger(sequence_order) || sequence_order < 1) {
    throw badRequest('sequence_order must be an integer >= 1.')
  }

  const mod = {
    id: nextId('course_modules'),
    course_id: courseId,
    title,
    summary,
    sequence_order,
    is_published,
  }
  db.course_modules.push(mod)
  return mod
})
