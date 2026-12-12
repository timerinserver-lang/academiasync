import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, getCourseSectionForInstructor } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest, conflict } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['INSTRUCTOR'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const moduleId = Number(getRouterParam(event, 'moduleId'))
  const db = getDb()

  if (!db.courses.some((c) => c.id === courseId)) throw notFound('Course not found.')

  const mod = db.course_modules.find((m) => m.id === moduleId && m.course_id === courseId)
  if (!mod) throw notFound('Module not found.')

  const ownedSection = getCourseSectionForInstructor(courseId, user.id, mod.section_id ?? undefined)
  if (!ownedSection || (mod.section_id && mod.section_id !== ownedSection.id)) {
    throw forbidden('Access denied: this module belongs to another instructor section.')
  }

  const body = await readBody(event)
  const title = body?.title !== undefined ? String(body.title).trim() : mod.title
  if (title.length < 3) throw badRequest('Module title must be at least 3 characters.')

  const targetSectionId = mod.section_id ?? ownedSection.id
  const seq = body?.sequence_order !== undefined ? Number(body.sequence_order) : mod.sequence_order
  if (!Number.isInteger(seq) || seq < 1) throw badRequest('sequence_order must be an integer >= 1.')
  if (
    seq !== mod.sequence_order &&
    db.course_modules.some(
      (m) =>
        m.course_id === courseId &&
        m.id !== moduleId &&
        (m.section_id === targetSectionId || (!m.section_id && ownedSection.is_primary)) &&
        m.sequence_order === seq
    )
  ) {
    throw conflict(`Another module in this section already uses sequence order ${seq}.`)
  }

  mod.title = title
  mod.summary = body?.summary !== undefined ? (body.summary ? String(body.summary).trim() : null) : mod.summary
  mod.sequence_order = seq
  if (body?.is_published !== undefined) mod.is_published = Boolean(body.is_published)

  return mod
})
