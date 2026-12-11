import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, getUserFullName, isCourseInstructor } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['INSTRUCTOR'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const annId = Number(getRouterParam(event, 'annId'))
  const db = getDb()

  if (!db.courses.some((c) => c.id === courseId)) throw notFound('Course not found.')
  if (!isCourseInstructor(courseId, user.id)) {
    throw forbidden('Only an assigned course instructor can edit announcements.')
  }

  const ann = db.course_announcements.find((a) => a.id === annId && a.course_id === courseId)
  if (!ann) throw notFound('Announcement not found.')

  const body = await readBody(event)
  const title = body?.title !== undefined ? String(body.title).trim() : ann.title
  const content = body?.content !== undefined ? String(body.content).trim() : ann.content
  if (title.length < 3) throw badRequest('Announcement title must be at least 3 characters.')
  if (content.length < 5) throw badRequest('Announcement content must be at least 5 characters.')

  ann.title = title
  ann.content = content
  if (body?.is_pinned !== undefined) ann.is_pinned = Boolean(body.is_pinned)
  ann.updated_at = new Date().toISOString()

  const author = db.users.find((u) => u.id === ann.author_id)
  return {
    ...ann,
    author_name: getUserFullName(ann.author_id),
    author_role: author?.role,
  }
})
