import { defineEventHandler, getRouterParam } from 'h3'
import { getDb, getUserFullName } from '~/server/utils/db'
import { requireAuth, notFound, forbidden } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const courseId = Number(getRouterParam(event, 'courseId'))
  const db = getDb()
  if (!db.courses.some((c) => c.id === courseId)) throw notFound('Course not found.')

  if (user.role === 'STUDENT') {
    const enr = db.enrollments.find((e) => e.course_id === courseId && e.student_id === user.id)
    if (!enr || enr.enrollment_status !== 'APPROVED') {
      throw forbidden('You must have an APPROVED enrollment in this course to view announcements.')
    }
  }

  return db.course_announcements
    .filter((a) => a.course_id === courseId)
    .sort((a, b) => {
      if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    })
    .map((a) => {
      const author = db.users.find((u) => u.id === a.author_id)
      return {
        ...a,
        author_name: getUserFullName(a.author_id),
        author_role: author?.role,
      }
    })
})
