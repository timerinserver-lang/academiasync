import { defineEventHandler, getRouterParam } from 'h3'
import { getDb, isCourseInstructor } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, conflict } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event, ['INSTRUCTOR'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const coId = Number(getRouterParam(event, 'coId'))
  const db = getDb()

  if (!db.courses.some((c) => c.id === courseId)) throw notFound('Course not found.')
  if (!isCourseInstructor(courseId, user.id)) {
    throw forbidden('Only an assigned course instructor can delete Course Outcomes.')
  }

  const idx = db.course_outcomes.findIndex((c) => c.id === coId && c.course_id === courseId)
  if (idx === -1) throw notFound('Course Outcome not found.')

  const linked = db.assignments.filter((a) => a.co_id === coId).length
  if (linked > 0) {
    throw conflict(
      `Cannot delete ${db.course_outcomes[idx].co_code} because ${linked} assignment(s) are mapped to it. Reassign or delete those assignments first.`
    )
  }

  db.course_outcomes.splice(idx, 1)
  return { message: 'Course Outcome deleted.' }
})
