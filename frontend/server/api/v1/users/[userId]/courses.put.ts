import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, nextId } from '~/server/utils/db'
import { requireAuth, notFound, badRequest } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  requireAuth(event, ['ADMIN'])
  const userId = Number(getRouterParam(event, 'userId'))
  const body = await readBody(event)

  const db = getDb()
  const instructor = db.users.find((u) => u.id === userId && u.role === 'INSTRUCTOR' && u.is_active)
  if (!instructor) throw notFound('Active instructor not found.')

  const rawCourseIds = Array.isArray(body?.course_ids)
    ? body.course_ids
    : Array.isArray(body?.courseIds)
      ? body.courseIds
      : []
  const courseIds: number[] = [...new Set<number>(rawCourseIds.map(Number).filter((id: number) => id > 0))]
  const rawPrimaryIds = Array.isArray(body?.primary_course_ids)
    ? body.primary_course_ids
    : Array.isArray(body?.primaryCourseIds)
      ? body.primaryCourseIds
      : []
  const primarySet = new Set(rawPrimaryIds.map(Number))

  for (const cid of courseIds) {
    if (!db.courses.some((c) => c.id === cid)) {
      throw badRequest(`Course #${cid} does not exist.`)
    }
  }

  // Validate removals first: cannot leave any course with zero instructors
  const currentlyAssignedCourses = db.courses.filter(
    (c) =>
      c.instructor_id === userId ||
      db.course_instructors.some((ci) => ci.course_id === c.id && ci.instructor_id === userId)
  )

  for (const course of currentlyAssignedCourses) {
    if (!courseIds.includes(course.id)) {
      const otherLinks = db.course_instructors.filter(
        (ci) => ci.course_id === course.id && ci.instructor_id !== userId
      )
      if (otherLinks.length === 0) {
        throw badRequest(
          `Cannot unassign from ${course.course_code} because every course must have at least one instructor. Assign a replacement instructor first.`
        )
      }
    }
  }

  const now = new Date().toISOString()

  // Remove unselected courses
  for (const course of currentlyAssignedCourses) {
    if (!courseIds.includes(course.id)) {
      db.course_instructors = db.course_instructors.filter(
        (ci) => !(ci.course_id === course.id && ci.instructor_id === userId)
      )
      if (course.instructor_id === userId) {
        const nextPrimary = db.course_instructors.find((ci) => ci.course_id === course.id)
        if (nextPrimary) {
          nextPrimary.is_primary = true
          course.instructor_id = nextPrimary.instructor_id
          course.updated_at = now
        }
      }
    }
  }

  // Add or update selected courses
  for (const cid of courseIds) {
    const course = db.courses.find((c) => c.id === cid)!
    const courseLinks = db.course_instructors.filter((ci) => ci.course_id === cid)
    const existing = courseLinks.find((ci) => ci.instructor_id === userId)
    const wantsPrimary = primarySet.has(cid) || courseLinks.length === 0

    if (wantsPrimary) {
      courseLinks.forEach((ci) => {
        ci.is_primary = ci.instructor_id === userId
      })
      course.instructor_id = userId
      course.updated_at = now
    }

    if (!existing) {
      db.course_instructors.push({
        id: nextId('course_instructors'),
        course_id: cid,
        instructor_id: userId,
        is_primary: wantsPrimary,
        assigned_at: now,
      })
    } else if (wantsPrimary) {
      existing.is_primary = true
    }
  }

  const links = db.course_instructors.filter((ci) => ci.instructor_id === userId)
  const assigned_courses = db.courses
    .filter((c) => c.instructor_id === userId || links.some((ci) => ci.course_id === c.id))
    .map((c) => {
      const link = links.find((ci) => ci.course_id === c.id)
      return {
        course_id: c.id,
        course_code: c.course_code,
        title: c.title,
        is_primary: link ? link.is_primary : c.instructor_id === userId,
      }
    })

  return { instructor_id: userId, assigned_courses }
})
