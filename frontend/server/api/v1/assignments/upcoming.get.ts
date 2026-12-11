import { defineEventHandler } from 'h3'
import { getDb, isCourseInstructor } from '~/server/utils/db'
import { requireAuth } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const db = getDb()

  let courseIds: number[] = []
  if (user.role === 'STUDENT') {
    courseIds = db.enrollments
      .filter((e) => e.student_id === user.id && e.enrollment_status === 'APPROVED')
      .map((e) => e.course_id)
  } else if (user.role === 'INSTRUCTOR') {
    courseIds = db.courses.filter((c) => isCourseInstructor(c.id, user.id)).map((c) => c.id)
  } else {
    courseIds = db.courses.map((c) => c.id)
  }

  return db.assignments
    .filter((a) => courseIds.includes(a.course_id))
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
