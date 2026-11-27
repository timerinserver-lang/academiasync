import { defineEventHandler, getRouterParam } from 'h3'
import { getDb, getUserFullName } from '~/server/utils/db'
import { requireAuth, notFound, forbidden } from '~/server/utils/auth'
import type { COAttainmentItem, StudentCOAttainment } from '~/types'

export default defineEventHandler((event): StudentCOAttainment => {
  const user = requireAuth(event)
  const courseId = Number(getRouterParam(event, 'courseId'))
  const studentId = Number(getRouterParam(event, 'studentId'))
  const db = getDb()

  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')

  if (user.role === 'STUDENT' && user.id !== studentId) {
    throw forbidden('Students can only view their own Course Outcome attainment.')
  }
  if (user.role === 'INSTRUCTOR' && course.instructor_id !== user.id) {
    throw forbidden('Instructors can only view CO attainment for their assigned courses.')
  }

  const outcomes = db.course_outcomes.filter((co) => co.course_id === courseId)
  const items: COAttainmentItem[] = outcomes.map((co) => {
    const coAssignments = db.assignments.filter((a) => a.course_id === courseId && a.co_id === co.id)
    let points_earned = 0
    let points_possible = 0
    let graded_count = 0

    const assignmentDetails = coAssignments.map((a) => {
      const sub = db.submissions.find((s) => s.assignment_id === a.id && s.student_id === studentId)
      if (sub && sub.submission_status === 'GRADED' && sub.raw_score !== null) {
        points_earned += sub.raw_score
        points_possible += a.max_score
        graded_count++
      }
      return {
        id: a.id,
        title: a.title,
        category: a.category,
        weight_percentage: a.weight_percentage,
        raw_score: sub?.raw_score ?? null,
        max_score: a.max_score,
        percentage_score: sub?.percentage_score ?? null,
        submission_status: sub ? sub.submission_status : ('NOT_SUBMITTED' as const),
        performance_status: sub ? sub.performance_status : ('PENDING' as const),
      }
    })

    const co_score_pct =
      points_possible > 0 ? Number(((points_earned / points_possible) * 100).toFixed(2)) : null
    const attained = co_score_pct !== null && co_score_pct >= co.target_pct

    return {
      co_id: co.id,
      co_code: co.co_code,
      description: co.description,
      points_earned,
      points_possible,
      co_score_pct,
      target_pct: co.target_pct,
      attained,
      graded_count,
      total_assignments: coAssignments.length,
      assignments: assignmentDetails,
    }
  })

  const scoredOutcomes = items.filter((i) => i.co_score_pct !== null)
  const overall_attainment_pct =
    scoredOutcomes.length > 0
      ? Number(
          (
            scoredOutcomes.reduce((acc, i) => acc + (i.co_score_pct || 0), 0) /
            scoredOutcomes.length
          ).toFixed(2)
        )
      : null

  return {
    course_id: course.id,
    course_code: course.course_code,
    course_title: course.title,
    student_id: studentId,
    student_name: getUserFullName(studentId),
    overall_attainment_pct,
    attained_count: items.filter((i) => i.attained).length,
    total_outcomes: items.length,
    outcomes: items,
  }
})
