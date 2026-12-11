import { defineEventHandler, getRouterParam } from 'h3'
import { getDb } from '~/server/utils/db'
import { requireAuth, notFound, forbidden } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const courseId = Number(getRouterParam(event, 'courseId'))
  const db = getDb()
  if (!db.courses.some((c) => c.id === courseId)) throw notFound('Course not found.')

  if (user.role === 'STUDENT') {
    const enr = db.enrollments.find((e) => e.course_id === courseId && e.student_id === user.id)
    if (!enr || enr.enrollment_status !== 'APPROVED') {
      throw forbidden('You must have an APPROVED enrollment in this course to view modules.')
    }
  }

  return db.course_modules
    .filter((m) => m.course_id === courseId && (user.role !== 'STUDENT' || m.is_published))
    .sort((a, b) => a.sequence_order - b.sequence_order)
})
