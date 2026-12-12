import { defineEventHandler, getQuery, getRouterParam } from 'h3'
import {
  getDb,
  getCourseSectionById,
  getCourseSectionForInstructor,
  enrollmentMatchesInstructorSection,
} from '~/server/utils/db'
import { requireAuth, notFound, forbidden } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const courseId = Number(getRouterParam(event, 'courseId'))
  const query = getQuery(event)
  const requestedSectionId = query.section_id ? Number(query.section_id) : undefined
  const db = getDb()

  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')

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
      throw forbidden('You must have an APPROVED enrollment in this course to view assignments.')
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

  return db.assignments
    .filter(
      (a) =>
        a.course_id === courseId &&
        (!activeSectionId || a.section_id === activeSectionId || (!a.section_id && isPrimarySection))
    )
    .map((a) => {
      const co = db.course_outcomes.find((c) => c.id === a.co_id)
      const mod = a.module_id ? db.course_modules.find((m) => m.id === a.module_id) : null
      const rubrics = db.assignment_rubrics.filter((r) => r.assignment_id === a.id)
      const subs = db.submissions.filter((s) => s.assignment_id === a.id)
      const visibleSubs =
        user.role === 'INSTRUCTOR' && activeSectionId
          ? subs.filter((s) => {
              const enr = db.enrollments.find(
                (e) => e.course_id === courseId && e.student_id === s.student_id
              )
              return enr ? enrollmentMatchesInstructorSection(enr, user.id, activeSectionId) : false
            })
          : subs
      const mySub =
        user.role === 'STUDENT' ? subs.find((s) => s.student_id === user.id) || null : null
      return {
        ...a,
        course_code: course.course_code,
        course_title: course.title,
        co_code: co?.co_code,
        co_description: co?.description,
        co_target_pct: co?.target_pct,
        final_weight_pct: co?.weight_pct
          ? Number(((co.weight_pct * a.weight_percentage) / 100).toFixed(2))
          : null,
        module_title: mod?.title || null,
        rubrics,
        my_submission: mySub
          ? {
              ...mySub,
              attachments: db.submission_attachments.filter((att) => att.submission_id === mySub.id),
            }
          : null,
        submission_count: visibleSubs.length,
        ungraded_count: visibleSubs.filter((s) => s.submission_status !== 'GRADED').length,
      }
    })
})
