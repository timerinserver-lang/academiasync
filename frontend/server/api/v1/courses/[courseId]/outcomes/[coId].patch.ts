import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, isCourseInstructor } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest, conflict } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['INSTRUCTOR'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const coId = Number(getRouterParam(event, 'coId'))
  const db = getDb()

  if (!db.courses.some((c) => c.id === courseId)) throw notFound('Course not found.')
  if (!isCourseInstructor(courseId, user.id)) {
    throw forbidden('Only an assigned course instructor can edit Course Outcomes.')
  }

  const co = db.course_outcomes.find((c) => c.id === coId && c.course_id === courseId)
  if (!co) throw notFound('Course Outcome not found.')

  const body = await readBody(event)
  const co_code = body?.co_code !== undefined ? String(body.co_code).trim().toUpperCase() : co.co_code
  const description = body?.description !== undefined ? String(body.description).trim() : co.description
  const target_pct = body?.target_pct !== undefined ? Number(body.target_pct) : co.target_pct
  const weight_pct =
    body?.weight_pct !== undefined
      ? body.weight_pct !== null && body.weight_pct !== ''
        ? Number(body.weight_pct)
        : null
      : co.weight_pct ?? null

  if (co_code.length < 2 || co_code.length > 20) throw badRequest('CO code is required.')
  if (description.length < 5) throw badRequest('CO description must be at least 5 characters.')
  if (Number.isNaN(target_pct) || target_pct < 1 || target_pct > 100) {
    throw badRequest('Target attainment percentage must be between 1 and 100.')
  }
  if (weight_pct !== null && (Number.isNaN(weight_pct) || weight_pct <= 0 || weight_pct > 100)) {
    throw badRequest('CO weight percentage must be between 0.01 and 100.')
  }
  if (
    co_code !== co.co_code &&
    db.course_outcomes.some((c) => c.course_id === courseId && c.id !== coId && c.co_code.toUpperCase() === co_code)
  ) {
    throw conflict(`Course Outcome "${co_code}" already exists for this course.`)
  }

  co.co_code = co_code
  co.description = description
  co.target_pct = target_pct
  co.weight_pct = weight_pct
  if (body?.po_mapping !== undefined) co.po_mapping = body.po_mapping ? String(body.po_mapping).trim() : null
  if (body?.domain_tag !== undefined) co.domain_tag = body.domain_tag ? String(body.domain_tag).trim().toUpperCase() : null

  return {
    ...co,
    assignment_count: db.assignments.filter((a) => a.co_id === co.id).length,
  }
})
