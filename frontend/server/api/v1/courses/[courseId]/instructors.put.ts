import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, nextId, getCourseInstructors, getUserFullName } from '~/server/utils/db'
import { requireAuth, notFound, badRequest } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  requireAuth(event, ['ADMIN'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const body = await readBody(event)

  const db = getDb()
  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')

  const rawIds = Array.isArray(body?.instructor_ids)
    ? body.instructor_ids
    : Array.isArray(body?.instructorIds)
      ? body.instructorIds
      : []
  const instructorIds: number[] = [...new Set<number>(rawIds.map(Number).filter((id: number) => id > 0))]
  if (instructorIds.length === 0) {
    throw badRequest('At least one instructor_id must be selected for the course.')
  }

  for (const id of instructorIds) {
    const ins = db.users.find((u) => u.id === id && u.role === 'INSTRUCTOR' && u.is_active)
    if (!ins) {
      throw badRequest(`User #${id} must be an active INSTRUCTOR.`)
    }
  }

  const requestedPrimary = Number(body?.primary_instructor_id ?? body?.primaryInstructorId ?? 0)
  const primaryId = instructorIds.includes(requestedPrimary) ? requestedPrimary : instructorIds[0]

  db.course_instructors = db.course_instructors.filter((ci) => ci.course_id !== courseId)
  const now = new Date().toISOString()
  for (const id of instructorIds) {
    db.course_instructors.push({
      id: nextId('course_instructors'),
      course_id: courseId,
      instructor_id: id,
      is_primary: id === primaryId,
      assigned_at: now,
    })
  }

  course.instructor_id = primaryId
  course.updated_at = now

  const instructorProfile = db.profiles.find((p) => p.user_id === primaryId)
  return {
    course_id: course.id,
    course_code: course.course_code,
    instructor_id: primaryId,
    instructor_name: getUserFullName(primaryId),
    instructor_avatar: instructorProfile?.avatar_url || null,
    instructors: getCourseInstructors(courseId),
  }
})
