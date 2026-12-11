import { defineEventHandler, getRouterParam } from 'h3'
import { getDb, isCourseInstructor } from '~/server/utils/db'
import { requireAuth, notFound, forbidden } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event, ['INSTRUCTOR'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const annId = Number(getRouterParam(event, 'annId'))
  const db = getDb()

  if (!db.courses.some((c) => c.id === courseId)) throw notFound('Course not found.')
  if (!isCourseInstructor(courseId, user.id)) {
    throw forbidden('Only an assigned course instructor can delete announcements.')
  }

  const idx = db.course_announcements.findIndex((a) => a.id === annId && a.course_id === courseId)
  if (idx === -1) throw notFound('Announcement not found.')
  db.course_announcements.splice(idx, 1)
  return { message: 'Announcement deleted.' }
})
