import { defineEventHandler, getRouterParam, readBody } from 'h3'
import {
  getDb,
  nextId,
  getCourseInstructors,
  generateUniqueSectionJoinCode,
  nextAvailableSectionName,
} from '~/server/utils/db'
import { requireAuth, notFound, badRequest, conflict } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['ADMIN'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const body = await readBody(event)
  const instructorId = Number(body?.instructor_id)
  const isPrimary = Boolean(body?.is_primary)
  const requestedSection = String(body?.section_name ?? body?.sectionName ?? '').trim()

  if (!instructorId) throw badRequest('instructor_id is required.')

  const db = getDb()
  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')

  const instructor = db.users.find(
    (u) => u.id === instructorId && u.role === 'INSTRUCTOR' && u.is_active
  )
  if (!instructor) throw badRequest('Target user must be an active INSTRUCTOR.')

  const courseLinks = db.course_instructors.filter((ci) => ci.course_id === courseId)
  const resolvedSectionName =
    requestedSection || nextAvailableSectionName(courseLinks.map((ci) => ci.section_name))

  const dup = courseLinks.some(
    (ci) => ci.section_name.trim().toLowerCase() === resolvedSectionName.toLowerCase()
  )
  if (dup) {
    throw conflict(`Section "${resolvedSectionName}" is already assigned in this course.`)
  }

  const now = new Date().toISOString()
  if (isPrimary) {
    courseLinks.forEach((ci) => {
      ci.is_primary = false
    })
    course.instructor_id = instructorId
  }
  db.course_instructors.push({
    id: nextId('course_instructors'),
    course_id: courseId,
    instructor_id: instructorId,
    section_name: resolvedSectionName,
    join_code: generateUniqueSectionJoinCode(),
    is_primary: isPrimary || courseLinks.length === 0,
    assigned_at: now,
  })
  course.updated_at = now

  const sections = getCourseInstructors(courseId, user.role)
  return { instructors: sections, sections }
})
