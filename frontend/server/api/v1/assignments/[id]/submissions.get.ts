import { defineEventHandler, getRouterParam } from 'h3'
import {
  getDb,
  getUserFullName,
  getCourseSectionForInstructor,
  enrollmentMatchesInstructorSection,
} from '~/server/utils/db'
import { requireAuth, notFound, forbidden } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event, ['ADMIN', 'INSTRUCTOR'])
  const id = Number(getRouterParam(event, 'id'))
  const db = getDb()

  const assignment = db.assignments.find((a) => a.id === id)
  if (!assignment) throw notFound('Assignment not found.')

  const course = db.courses.find((c) => c.id === assignment.course_id)
  let mySection = null as ReturnType<typeof getCourseSectionForInstructor>
  if (user.role === 'INSTRUCTOR') {
    mySection = course
      ? getCourseSectionForInstructor(course.id, user.id, assignment.section_id ?? undefined)
      : null
    if (!mySection || (assignment.section_id && assignment.section_id !== mySection.id)) {
      throw forbidden('Access denied: this assignment belongs to another instructor section.')
    }
  }

  return db.submissions
    .filter((s) => s.assignment_id === id)
    .filter((s) => {
      if (user.role !== 'INSTRUCTOR') return true
      const enr = db.enrollments.find(
        (e) => e.course_id === assignment.course_id && e.student_id === s.student_id
      )
      return enr ? enrollmentMatchesInstructorSection(enr, user.id, mySection?.id) : false
    })
    .map((s) => {
      const stu = db.users.find((u) => u.id === s.student_id)
      const prof = db.profiles.find((p) => p.user_id === s.student_id)
      const enr = db.enrollments.find(
        (e) => e.course_id === assignment.course_id && e.student_id === s.student_id
      )
      const sec = enr?.section_id
        ? db.course_instructors.find((ci) => ci.id === enr.section_id)
        : null
      return {
        ...s,
        section_id: sec?.id ?? enr?.section_id ?? null,
        section_name: sec?.section_name ?? null,
        student_name: getUserFullName(s.student_id),
        student_email: stu?.email,
        student_institutional_id: prof?.institutional_id || null,
        graded_by_name: s.graded_by_id ? getUserFullName(s.graded_by_id) : null,
        assignment_title: assignment.title,
        assignment_max_score: assignment.max_score,
        assignment_passing_score: assignment.passing_score,
        attachments: db.submission_attachments.filter((att) => att.submission_id === s.id),
        histories: db.submission_histories
          .filter((h) => h.submission_id === s.id)
          .sort((a, b) => a.version_number - b.version_number)
          .map((h) => ({
            ...h,
            acted_by_name: getUserFullName(h.acted_by_id),
            acted_by_role: db.users.find((u) => u.id === h.acted_by_id)?.role,
          })),
      }
    })
})
