import { defineEventHandler, getRouterParam } from 'h3'
import {
  getDb,
  getUserFullName,
  getCourseSectionById,
  getCourseSectionForInstructor,
  enrollmentMatchesInstructorSection,
} from '~/server/utils/db'
import { requireAuth, notFound, forbidden } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const id = Number(getRouterParam(event, 'id'))
  const db = getDb()

  const assignment = db.assignments.find((a) => a.id === id)
  if (!assignment) throw notFound('Assignment not found.')

  let instructorSectionId: number | null = null
  if (user.role === 'INSTRUCTOR') {
    const owned = getCourseSectionForInstructor(
      assignment.course_id,
      user.id,
      assignment.section_id ?? undefined
    )
    if (!owned || (assignment.section_id && assignment.section_id !== owned.id)) {
      throw forbidden('Access denied: this assignment belongs to another instructor section.')
    }
    instructorSectionId = owned.id
  } else if (user.role === 'STUDENT') {
    const enr = db.enrollments.find(
      (e) => e.course_id === assignment.course_id && e.student_id === user.id
    )
    if (!enr || enr.enrollment_status !== 'APPROVED') {
      throw forbidden('You must have an APPROVED enrollment in this course to view this assignment.')
    }
    if (assignment.section_id && enr.section_id && assignment.section_id !== enr.section_id) {
      throw forbidden('Access denied: this assignment belongs to another section.')
    }
    if (assignment.section_id && !enr.section_id) {
      const sec = getCourseSectionById(assignment.course_id, assignment.section_id)
      if (sec && !sec.is_primary) {
        throw forbidden('Access denied: this assignment belongs to another section.')
      }
    }
  }

  const course = db.courses.find((c) => c.id === assignment.course_id)
  const co = db.course_outcomes.find((c) => c.id === assignment.co_id)
  const mod = assignment.module_id ? db.course_modules.find((m) => m.id === assignment.module_id) : null
  const rubrics = db.assignment_rubrics.filter((r) => r.assignment_id === id)
  const subs = db.submissions.filter((s) => s.assignment_id === id)
  const visibleSubs =
    user.role === 'INSTRUCTOR' && instructorSectionId
      ? subs.filter((s) => {
          const enr = db.enrollments.find(
            (e) => e.course_id === assignment.course_id && e.student_id === s.student_id
          )
          return enr ? enrollmentMatchesInstructorSection(enr, user.id, instructorSectionId) : false
        })
      : subs

  const mySubRaw = user.role === 'STUDENT' ? subs.find((s) => s.student_id === user.id) || null : null
  const my_submission = mySubRaw
    ? {
        ...mySubRaw,
        graded_by_name: mySubRaw.graded_by_id ? getUserFullName(mySubRaw.graded_by_id) : null,
        attachments: db.submission_attachments.filter((att) => att.submission_id === mySubRaw.id),
        histories: db.submission_histories
          .filter((h) => h.submission_id === mySubRaw.id)
          .sort((a, b) => a.version_number - b.version_number)
          .map((h) => ({
            ...h,
            acted_by_name: getUserFullName(h.acted_by_id),
            acted_by_role: db.users.find((u) => u.id === h.acted_by_id)?.role,
          })),
      }
    : null

  return {
    ...assignment,
    course_code: course?.course_code,
    course_title: course?.title,
    course_instructor_id: course?.instructor_id,
    co_code: co?.co_code,
    co_description: co?.description,
    co_target_pct: co?.target_pct,
    final_weight_pct: co?.weight_pct
      ? Number(((co.weight_pct * assignment.weight_percentage) / 100).toFixed(2))
      : null,
    module_title: mod?.title || null,
    rubrics,
    my_submission,
    submission_count: visibleSubs.length,
    ungraded_count: visibleSubs.filter((s) => s.submission_status !== 'GRADED').length,
  }
})
