import { defineEventHandler, getRouterParam } from 'h3'
import { getDb } from '~/server/utils/db'
import { requireAuth, notFound } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  requireAuth(event)
  const courseId = Number(getRouterParam(event, 'courseId'))
  const db = getDb()
  if (!db.courses.some((c) => c.id === courseId)) throw notFound('Course not found.')

  return db.course_outcomes
    .filter((co) => co.course_id === courseId)
    .map((co) => ({
      ...co,
      assignment_count: db.assignments.filter((a) => a.co_id === co.id).length,
    }))
})
