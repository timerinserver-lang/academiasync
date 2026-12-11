import { defineEventHandler, getRouterParam, readBody } from 'h3'
import {
  getDb,
  nextId,
  getUserFullName,
  isCourseInstructor,
  createNotificationsForMany,
} from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['INSTRUCTOR'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const db = getDb()

  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')
  if (!isCourseInstructor(courseId, user.id)) {
    throw forbidden('Only an assigned course instructor can post announcements.')
  }

  const body = await readBody(event)
  const title = String(body?.title || '').trim()
  const content = String(body?.content || '').trim()
  const is_pinned = Boolean(body?.is_pinned)

  const errors: string[] = []
  if (title.length < 3) errors.push('Announcement title must be at least 3 characters.')
  if (content.length < 5) errors.push('Announcement content must be at least 5 characters.')
  if (errors.length) throw badRequest(errors)

  const now = new Date().toISOString()
  const ann = {
    id: nextId('course_announcements'),
    course_id: courseId,
    author_id: user.id,
    title,
    content,
    is_pinned,
    created_at: now,
    updated_at: now,
  }
  db.course_announcements.push(ann)

  const studentIds = db.enrollments
    .filter((e) => e.course_id === courseId && e.enrollment_status === 'APPROVED')
    .map((e) => e.student_id)
  createNotificationsForMany(studentIds, {
    type: 'ANNOUNCEMENT',
    title: `${course.course_code}: ${title}`,
    subtitle: `Posted by ${getUserFullName(user.id)}`,
    link: `/courses/${courseId}?tab=announcements`,
  })

  return {
    ...ann,
    author_name: getUserFullName(user.id),
    author_role: user.role,
  }
})
