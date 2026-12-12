import { defineEventHandler } from 'h3'
import {
  getDb,
  getCourseSectionById,
  getInstructorSectionsForCourse,
} from '~/server/utils/db'
import { requireAuth } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const db = getDb()

  let filteredAssignments = db.assignments

  if (user.role === 'STUDENT') {
    const approvedEnrollments = db.enrollments.filter(
      (e) => e.student_id === user.id && e.enrollment_status === 'APPROVED'
    )
    filteredAssignments = db.assignments.filter((a) => {
      const enr = approvedEnrollments.find((e) => e.course_id === a.course_id)
      if (!enr) return false
      if (!enr.section_id) return !a.section_id
      const sec = getCourseSectionById(a.course_id, enr.section_id)
      return a.section_id === enr.section_id || (!a.section_id && Boolean(sec?.is_primary))
    })
  } else if (user.role === 'INSTRUCTOR') {
    filteredAssignments = db.assignments.filter((a) => {
      const owned = getInstructorSectionsForCourse(a.course_id, user.id)
      if (owned.length === 0) return false
      if (a.section_id) return owned.some((s) => s.id === a.section_id)
      return owned.some((s) => s.is_primary)
    })
  }

  return filteredAssignments
    .map((a) => {
      const course = db.courses.find((c) => c.id === a.course_id)
      const co = db.course_outcomes.find((c) => c.id === a.co_id)
      const mySub =
        user.role === 'STUDENT'
          ? db.submissions.find((s) => s.assignment_id === a.id && s.student_id === user.id)
          : null
      return {
        id: a.id,
        course_id: a.course_id,
        section_id: a.section_id ?? null,
        course_code: course?.course_code || '',
        course_title: course?.title || '',
        co_code: co?.co_code || '',
        title: a.title,
        category: a.category,
        max_score: a.max_score,
        due_date: a.due_date,
        submission_status: mySub ? mySub.submission_status : 'NOT_SUBMITTED',
        raw_score: mySub?.raw_score ?? null,
      }
    })
    .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime())
})
