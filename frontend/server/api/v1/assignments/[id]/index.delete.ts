import { defineEventHandler, getRouterParam } from 'h3'
import { getDb, isCourseInstructor } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, conflict } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event, ['INSTRUCTOR'])
  const id = Number(getRouterParam(event, 'id'))
  const db = getDb()

  const idx = db.assignments.findIndex((a) => a.id === id)
  if (idx === -1) throw notFound('Assignment not found.')
  const assignment = db.assignments[idx]
  if (!isCourseInstructor(assignment.course_id, user.id)) {
    throw forbidden('Only an assigned course instructor can delete assignments.')
  }

  const subCount = db.submissions.filter((s) => s.assignment_id === id).length
  if (subCount > 0) {
    throw conflict(
      `Cannot delete "${assignment.title}" because ${subCount} student submission(s) exist.`
    )
  }

  db.assignment_rubrics = db.assignment_rubrics.filter((r) => r.assignment_id !== id)
  db.assignments.splice(idx, 1)
  return { message: 'Assignment deleted.' }
})
