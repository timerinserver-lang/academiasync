import { defineEventHandler, getRouterParam } from 'h3'
import { getDb } from '~/server/utils/db'
import { requireAuth, notFound } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const courseId = Number(getRouterParam(event, 'courseId'))
  const db = getDb()
  if (!db.courses.some((c) => c.id === courseId)) throw notFound('Course not found.')

  return db.course_modules
    .filter((m) => m.course_id === courseId && (user.role !== 'STUDENT' || m.is_published))
    .sort((a, b) => a.sequence_order - b.sequence_order)
})
