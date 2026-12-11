import { defineEventHandler, getRouterParam } from 'h3'
import { getDb, getCourseInstructors } from '~/server/utils/db'
import { requireAuth, notFound, badRequest } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  requireAuth(event, ['ADMIN'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const instructorId = Number(getRouterParam(event, 'instructorId'))

  const db = getDb()
  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')

  const courseLinks = db.course_instructors.filter((ci) => ci.course_id === courseId)
  const idx = db.course_instructors.findIndex(
    (ci) => ci.course_id === courseId && ci.instructor_id === instructorId
  )
  if (idx === -1) throw notFound('Instructor is not assigned to this course.')
  if (courseLinks.length <= 1) {
    throw badRequest('A course must have at least one assigned instructor. Assign another instructor first.')
  }

  const [removed] = db.course_instructors.splice(idx, 1)
  if (removed.is_primary || course.instructor_id === instructorId) {
    const next = db.course_instructors.find((ci) => ci.course_id === courseId)
    if (next) {
      next.is_primary = true
      course.instructor_id = next.instructor_id
    }
  }

  return { instructors: getCourseInstructors(courseId) }
})
