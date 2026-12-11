import { defineEventHandler } from 'h3'
import { getDb, getUserFullName, isCourseInstructor } from '~/server/utils/db'
import { requireAuth } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const db = getDb()

  const subs =
    user.role === 'STUDENT'
      ? db.submissions.filter((s) => s.student_id === user.id)
      : user.role === 'INSTRUCTOR'
        ? db.submissions.filter((s) => {
            const a = db.assignments.find((x) => x.id === s.assignment_id)
            const c = a ? db.courses.find((x) => x.id === a.course_id) : null
            return Boolean(c && isCourseInstructor(c.id, user.id))
          })
        : db.submissions

  return subs.map((s) => {
    const a = db.assignments.find((x) => x.id === s.assignment_id)
    const c = a ? db.courses.find((x) => x.id === a.course_id) : null
    const co = a ? db.course_outcomes.find((x) => x.id === a.co_id) : null
    return {
      ...s,
      student_name: getUserFullName(s.student_id),
      graded_by_name: s.graded_by_id ? getUserFullName(s.graded_by_id) : null,
      assignment_title: a?.title,
      assignment_max_score: a?.max_score,
      assignment_passing_score: a?.passing_score,
      assignment_co_code: co?.co_code,
      course_id: c?.id,
      course_code: c?.course_code,
      attachments: db.submission_attachments.filter((att) => att.submission_id === s.id),
    }
  })
})
