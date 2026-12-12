import { defineEventHandler, getQuery, getRouterParam } from 'h3'
import {
  getDb,
  getUserFullName,
  getCourseSectionById,
  getCourseSectionForInstructor,
} from '~/server/utils/db'
import { requireAuth, notFound, forbidden } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const courseId = Number(getRouterParam(event, 'courseId'))
  const query = getQuery(event)
  const requestedSectionId = query.section_id ? Number(query.section_id) : undefined
  const db = getDb()
  if (!db.courses.some((c) => c.id === courseId)) throw notFound('Course not found.')

  let activeSectionId: number | null = null
  let isPrimarySection = false

  if (user.role === 'INSTRUCTOR') {
    const owned = getCourseSectionForInstructor(courseId, user.id, requestedSectionId)
    if (!owned) {
      throw forbidden('Access denied: this section is handled by another instructor.')
    }
    activeSectionId = owned.id
    isPrimarySection = owned.is_primary
  } else if (user.role === 'STUDENT') {
    const enr = db.enrollments.find((e) => e.course_id === courseId && e.student_id === user.id)
    if (!enr || enr.enrollment_status !== 'APPROVED') {
      throw forbidden('You must have an APPROVED enrollment in this course to view announcements.')
    }
    const sec = enr.section_id ? getCourseSectionById(courseId, enr.section_id) : null
    activeSectionId = sec?.id ?? enr.section_id ?? null
    isPrimarySection = Boolean(sec?.is_primary)
  } else if (requestedSectionId) {
    const sec = getCourseSectionById(courseId, requestedSectionId)
    if (!sec) throw notFound('Section not found in this course.')
    activeSectionId = sec.id
    isPrimarySection = sec.is_primary
  }

  return db.course_announcements
    .filter(
      (a) =>
        a.course_id === courseId &&
        (!activeSectionId || a.section_id === activeSectionId || (!a.section_id && isPrimarySection))
    )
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
