import { defineEventHandler, getRouterParam } from 'h3'
import { getDb, getCourseSectionForInstructor } from '~/server/utils/db'
import { requireAuth, notFound, forbidden } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event, ['INSTRUCTOR'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const annId = Number(getRouterParam(event, 'annId'))
  const db = getDb()

  if (!db.courses.some((c) => c.id === courseId)) throw notFound('Course not found.')

  const idx = db.course_announcements.findIndex((a) => a.id === annId && a.course_id === courseId)
  if (idx === -1) throw notFound('Announcement not found.')
  const ann = db.course_announcements[idx]
  const ownedSection = getCourseSectionForInstructor(courseId, user.id, ann.section_id ?? undefined)
  if (!ownedSection || (ann.section_id && ann.section_id !== ownedSection.id)) {
    throw forbidden('Access denied: this announcement belongs to another instructor section.')
  }
  db.course_announcements.splice(idx, 1)
  return { message: 'Announcement deleted.' }
})
