import { defineEventHandler } from 'h3'
import { getDb, getUserFullName } from '~/server/utils/db'
import { requireAuth } from '~/server/utils/auth'
import type { RosterStudentStatus } from '~/types'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const db = getDb()

  return db.courses.map((c) => {
    const instructorProfile = db.profiles.find((p) => p.user_id === c.instructor_id)
    const courseEnrollments = db.enrollments.filter((e) => e.course_id === c.id)
    const myEnrollment =
      user.role === 'STUDENT'
        ? courseEnrollments.find((e) => e.student_id === user.id)
        : undefined

    const enrollment_status: RosterStudentStatus | undefined =
      user.role === 'STUDENT'
        ? myEnrollment
          ? myEnrollment.enrollment_status
          : 'UNENROLLED'
        : undefined

    // Compute student's live CO attainment % for enrolled courses (for CourseCard gauge)
    let co_attainment_pct: number | null = null
    let co_attained_count = 0
    const courseOutcomes = db.course_outcomes.filter((co) => co.course_id === c.id)
    if (user.role === 'STUDENT' && enrollment_status === 'APPROVED' && courseOutcomes.length > 0) {
      const scores: number[] = []
      for (const co of courseOutcomes) {
        const coAssigns = db.assignments.filter((a) => a.course_id === c.id && a.co_id === co.id)
        let earned = 0
        let possible = 0
        for (const a of coAssigns) {
          const sub = db.submissions.find(
            (s) => s.assignment_id === a.id && s.student_id === user.id && s.submission_status === 'GRADED' && s.raw_score !== null
          )
          if (sub && sub.raw_score !== null) {
            earned += sub.raw_score
            possible += a.max_score
          }
        }
        if (possible > 0) {
          const pct = Number(((earned / possible) * 100).toFixed(1))
          scores.push(pct)
          if (pct >= co.target_pct) co_attained_count++
        }
      }
      if (scores.length > 0) {
        co_attainment_pct = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
      }
    }

    return {
      ...c,
      instructor_name: getUserFullName(c.instructor_id),
      instructor_title: instructorProfile?.program_or_title || null,
      instructor_avatar: instructorProfile?.avatar_url || null,
      assignment_count: db.assignments.filter((a) => a.course_id === c.id).length,
      enrolled_count: courseEnrollments.filter((e) => e.enrollment_status === 'APPROVED').length,
      pending_enrollment_count: courseEnrollments.filter((e) => e.enrollment_status === 'PENDING').length,
      co_count: courseOutcomes.length,
      co_attainment_pct,
      co_attained_count,
      enrollment_status,
      enrollment_id: myEnrollment?.id ?? null,
    }
  })
})
