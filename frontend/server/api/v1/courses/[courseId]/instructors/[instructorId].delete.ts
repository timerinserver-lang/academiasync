import { defineEventHandler, getQuery, getRouterParam } from 'h3'
import {
  getDb,
  getUserFullName,
  getCourseInstructors,
  enrollmentMatchesInstructorSection,
} from '~/server/utils/db'
import { requireAuth, notFound, badRequest, conflict } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event, ['ADMIN'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const instructorId = Number(getRouterParam(event, 'instructorId'))
  const query = getQuery(event)
  const sectionIdParam = query.section_id ? Number(query.section_id) : undefined
  const db = getDb()

  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')

  const links = db.course_instructors.filter((ci) => ci.course_id === courseId)
  const target = sectionIdParam
    ? links.find((ci) => ci.id === sectionIdParam && ci.instructor_id === instructorId)
    : links.find((ci) => ci.instructor_id === instructorId)
  if (!target) throw notFound('Instructor section is not assigned to this course.')
  if (links.length <= 1) throw badRequest('A course must have at least one assigned section.')

  const activeCount = db.enrollments.filter(
    (e) =>
      e.course_id === courseId &&
      ['APPROVED', 'PENDING'].includes(e.enrollment_status) &&
      enrollmentMatchesInstructorSection(e, target.instructor_id, target.id)
  ).length
  if (activeCount > 0) {
    throw conflict(
      `Cannot remove ${getUserFullName(target.instructor_id)} (${target.section_name}) while ${activeCount} active/pending student(s) are assigned to this section. Reassign those students first.`
    )
  }

  db.course_instructors = db.course_instructors.filter((ci) => ci.id !== target.id)
  if (target.is_primary || course.instructor_id === instructorId) {
    const next = db.course_instructors.find((ci) => ci.course_id === courseId)
    if (next) {
      next.is_primary = true
      course.instructor_id = next.instructor_id
    }
  }
  course.updated_at = new Date().toISOString()

  const sections = getCourseInstructors(courseId, user.role)
  return { instructors: sections, sections }
})
