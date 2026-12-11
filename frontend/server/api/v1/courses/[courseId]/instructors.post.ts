import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, nextId, getCourseInstructors } from '~/server/utils/db'
import { requireAuth, notFound, badRequest, conflict } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  requireAuth(event, ['ADMIN'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const body = await readBody(event)
  const instructorId = Number(body?.instructor_id ?? body?.instructorId)
  const isPrimary = Boolean(body?.is_primary ?? body?.isPrimary ?? false)

  if (!instructorId) throw badRequest('instructor_id is required.')

  const db = getDb()
  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')

  const instructor = db.users.find((u) => u.id === instructorId && u.role === 'INSTRUCTOR' && u.is_active)
  if (!instructor) throw badRequest('Target user must be an active INSTRUCTOR.')

  const existing = db.course_instructors.find(
    (ci) => ci.course_id === courseId && ci.instructor_id === instructorId
  )
  if (existing) {
    if (isPrimary) {
      db.course_instructors
        .filter((ci) => ci.course_id === courseId)
        .forEach((ci) => (ci.is_primary = ci.instructor_id === instructorId))
      course.instructor_id = instructorId
      return { instructors: getCourseInstructors(courseId) }
    }
    throw conflict('Instructor is already assigned to this course.')
  }

  if (isPrimary) {
    db.course_instructors
      .filter((ci) => ci.course_id === courseId)
      .forEach((ci) => (ci.is_primary = false))
    course.instructor_id = instructorId
  }

  db.course_instructors.push({
    id: nextId('course_instructors'),
    course_id: courseId,
    instructor_id: instructorId,
    is_primary: isPrimary || db.course_instructors.filter((ci) => ci.course_id === courseId).length === 0,
    assigned_at: new Date().toISOString(),
  })

  return { instructors: getCourseInstructors(courseId) }
})
