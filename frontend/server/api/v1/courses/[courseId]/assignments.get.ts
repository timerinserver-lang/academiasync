import { defineEventHandler, getRouterParam } from 'h3'
import { getDb } from '~/server/utils/db'
import { requireAuth, notFound, forbidden } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const courseId = Number(getRouterParam(event, 'courseId'))
  const db = getDb()

  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')

  if (user.role === 'STUDENT') {
    const enr = db.enrollments.find((e) => e.course_id === courseId && e.student_id === user.id)
    if (!enr || enr.enrollment_status !== 'APPROVED') {
      throw forbidden('You must have an APPROVED enrollment in this course to view assignments.')
    }
  }

  return db.assignments
    .filter((a) => a.course_id === courseId)
    .map((a) => {
      const co = db.course_outcomes.find((c) => c.id === a.co_id)
      const mod = a.module_id ? db.course_modules.find((m) => m.id === a.module_id) : null
      const rubrics = db.assignment_rubrics.filter((r) => r.assignment_id === a.id)
      const subs = db.submissions.filter((s) => s.assignment_id === a.id)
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
        submission_count: subs.length,
        ungraded_count: subs.filter((s) => s.submission_status !== 'GRADED').length,
      }
    })
})
