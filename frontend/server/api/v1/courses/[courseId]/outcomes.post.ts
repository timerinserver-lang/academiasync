import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, nextId } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest, conflict } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['ADMIN', 'INSTRUCTOR'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const db = getDb()

  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')
  if (user.role === 'INSTRUCTOR' && course.instructor_id !== user.id) {
    throw forbidden('Only the assigned course instructor or an administrator can define Course Outcomes.')
  }

  const body = await readBody(event)
  const co_code = String(body?.co_code || '').trim().toUpperCase()
  const description = String(body?.description || '').trim()
  const target_pct = Number(body?.target_pct ?? 60)

  const errors: string[] = []
  if (co_code.length < 2 || co_code.length > 20) errors.push('CO code is required (e.g., CO1, CO2).')
  if (description.length < 5) errors.push('CO description must be at least 5 characters.')
  if (Number.isNaN(target_pct) || target_pct < 1 || target_pct > 100) {
    errors.push('Target attainment percentage must be between 1 and 100.')
  }
  if (errors.length) throw badRequest(errors)

  if (db.course_outcomes.some((c) => c.course_id === courseId && c.co_code.toUpperCase() === co_code)) {
    throw conflict(`Course Outcome "${co_code}" already exists for this course.`)
  }

  const co = {
    id: nextId('course_outcomes'),
    course_id: courseId,
    co_code,
    description,
    target_pct,
  }
  db.course_outcomes.push(co)
  return { ...co, assignment_count: 0 }
})
