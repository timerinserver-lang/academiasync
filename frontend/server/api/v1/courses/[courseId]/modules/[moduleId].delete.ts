import { defineEventHandler, getRouterParam } from 'h3'
import { getDb, isCourseInstructor } from '~/server/utils/db'
import { requireAuth, notFound, forbidden } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event, ['INSTRUCTOR'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const moduleId = Number(getRouterParam(event, 'moduleId'))
  const db = getDb()

  if (!db.courses.some((c) => c.id === courseId)) throw notFound('Course not found.')
  if (!isCourseInstructor(courseId, user.id)) {
    throw forbidden('Only an assigned course instructor can delete modules.')
  }

  const idx = db.course_modules.findIndex((m) => m.id === moduleId && m.course_id === courseId)
  if (idx === -1) throw notFound('Module not found.')

  db.assignments.forEach((a) => {
    if (a.module_id === moduleId) a.module_id = null
  })
  db.course_modules.splice(idx, 1)
  return { message: 'Module deleted.' }
})
