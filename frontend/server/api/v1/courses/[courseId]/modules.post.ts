import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, nextId, getCourseSectionForInstructor } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest, conflict } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['INSTRUCTOR'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const db = getDb()

  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')

  const body = await readBody(event)
  const requestedSectionId = body?.section_id ? Number(body.section_id) : undefined
  const ownedSection = getCourseSectionForInstructor(courseId, user.id, requestedSectionId)
  if (!ownedSection) {
    throw forbidden('Access denied: you do not handle this course section.')
  }

  const title = String(body?.title || '').trim()
  const summary = body?.summary ? String(body.summary).trim() : null
  const sectionModules = db.course_modules.filter(
    (m) => m.course_id === courseId && (m.section_id === ownedSection.id || (!m.section_id && ownedSection.is_primary))
  )
  const existingMax = sectionModules.reduce((mx, m) => Math.max(mx, m.sequence_order), 0)
  const sequence_order = body?.sequence_order ? Number(body.sequence_order) : existingMax + 1
  const is_published = body?.is_published !== undefined ? Boolean(body.is_published) : true

  if (title.length < 3) throw badRequest('Module title must be at least 3 characters.')
  if (!Number.isInteger(sequence_order) || sequence_order < 1) {
    throw badRequest('sequence_order must be an integer >= 1.')
  }
  if (sectionModules.some((m) => m.sequence_order === sequence_order)) {
    throw conflict(`Another module in ${ownedSection.section_name} already uses sequence order ${sequence_order}.`)
  }

  const mod = {
    id: nextId('course_modules'),
    course_id: courseId,
    section_id: ownedSection.id,
    title,
    summary,
    sequence_order,
    is_published,
  }
  db.course_modules.push(mod)
  return mod
})
