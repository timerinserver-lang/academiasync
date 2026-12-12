import { defineEventHandler } from 'h3'
import {
  getDb,
  getUserFullName,
  isCourseInstructor,
  enrollmentMatchesInstructorSection,
} from '~/server/utils/db'
import { requireAuth } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const db = getDb()

  const list = db.submissions.filter((s) => {
    if (user.role === 'STUDENT') return s.student_id === user.id
    if (user.role === 'INSTRUCTOR') {
      const assignment = db.assignments.find((a) => a.id === s.assignment_id)
      if (!assignment || !isCourseInstructor(assignment.course_id, user.id)) return false
      const enr = db.enrollments.find(
        (e) => e.course_id === assignment.course_id && e.student_id === s.student_id
      )
      return enr ? enrollmentMatchesInstructorSection(enr, user.id) : false
    }
    return true
  })

  return list.map((s) => {
    const a = db.assignments.find((x) => x.id === s.assignment_id)
    const c = a ? db.courses.find((x) => x.id === a.course_id) : undefined
    const co = a ? db.course_outcomes.find((x) => x.id === a.co_id) : undefined
    const enr = a
      ? db.enrollments.find((e) => e.course_id === a.course_id && e.student_id === s.student_id)
      : undefined
    const sec = enr?.section_id
      ? db.course_instructors.find((ci) => ci.id === enr.section_id)
      : undefined
    const stu = db.users.find((u) => u.id === s.student_id)
    const prof = db.profiles.find((p) => p.user_id === s.student_id)
    return {
      ...s,
      student_name: getUserFullName(s.student_id),
      student_email: stu?.email,
      student_institutional_id: prof?.institutional_id || null,
      graded_by_name: s.graded_by_id ? getUserFullName(s.graded_by_id) : null,
      assignment_title: a?.title,
      assignment_max_score: a?.max_score,
      assignment_passing_score: a?.passing_score,
      assignment_co_code: co?.co_code,
      course_id: c?.id,
      course_code: c?.course_code,
      section_id: sec?.id ?? enr?.section_id ?? null,
      section_name: sec?.section_name ?? null,
      attachments: db.submission_attachments.filter((att) => att.submission_id === s.id),
    }
  })
})
