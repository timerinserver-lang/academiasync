import { defineEventHandler } from 'h3'
import { getDb, getUserFullName, getCourseInstructors } from '~/server/utils/db'
import { requireAuth } from '~/server/utils/auth'
import {
  computeCsuGradingSummary,
  computeWeightedCoScore,
  getDefaultCoWeight,
} from '~/utils/csuGrading'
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

    // Compute student's live weighted CO attainment % for enrolled courses (for CourseCard gauge)
    let co_attainment_pct: number | null = null
    let co_attained_count = 0
    const courseOutcomes = db.course_outcomes.filter((co) => co.course_id === c.id)
    if (user.role === 'STUDENT' && enrollment_status === 'APPROVED' && courseOutcomes.length > 0) {
      const outcomeSummaries = courseOutcomes.map((co, idx) => {
        const coAssigns = db.assignments.filter((a) => a.course_id === c.id && a.co_id === co.id)
        const mapped = coAssigns.map((a) => {
          const sub = db.submissions.find(
            (s) => s.assignment_id === a.id && s.student_id === user.id
          )
          return {
            raw_score: sub?.raw_score ?? null,
            max_score: a.max_score,
            weight_percentage: a.weight_percentage,
            submission_status: sub ? sub.submission_status : 'NOT_SUBMITTED',
          }
        })
        const co_score_pct = computeWeightedCoScore(mapped)
        const attained = co_score_pct !== null && co_score_pct >= co.target_pct
        if (attained) co_attained_count++
        return {
          co_score_pct,
          attained,
          co_weight_pct: co.weight_pct ?? getDefaultCoWeight(idx, courseOutcomes.length),
        }
      })
      const csu = computeCsuGradingSummary(outcomeSummaries)
      co_attainment_pct =
        csu.weighted_average_pct !== null ? Math.round(csu.weighted_average_pct) : null
    }

    return {
      ...c,
      instructor_name: getUserFullName(c.instructor_id),
      instructor_title: instructorProfile?.program_or_title || null,
      instructor_avatar: instructorProfile?.avatar_url || null,
      instructors: getCourseInstructors(c.id),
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
