import { defineEventHandler, getQuery, getRouterParam } from 'h3'
import {
  getDb,
  getUserFullName,
  getCourseSectionById,
  getCourseSectionForInstructor,
  enrollmentMatchesInstructorSection,
} from '~/server/utils/db'
import { requireAuth, notFound, forbidden } from '~/server/utils/auth'
import {
  computeCsuGradingSummary,
  computeWeightedCoScore,
  getDefaultCoWeight,
} from '~/utils/csuGrading'
import type { ClassCOAttainmentMatrix } from '~/types'

export default defineEventHandler((event): ClassCOAttainmentMatrix => {
  const user = requireAuth(event, ['INSTRUCTOR', 'ADMIN'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const query = getQuery(event)
  const requestedSectionId = query.section_id ? Number(query.section_id) : undefined
  const db = getDb()

  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')

  let activeSectionId: number | null = null
  if (user.role === 'INSTRUCTOR') {
    const mySec = getCourseSectionForInstructor(courseId, user.id, requestedSectionId)
    if (!mySec) {
      throw forbidden('Access denied: you do not handle this course section.')
    }
    activeSectionId = mySec.id
  } else if (requestedSectionId) {
    const sec = getCourseSectionById(courseId, requestedSectionId)
    if (!sec) throw notFound('Section not found in this course.')
    activeSectionId = sec.id
  }

  const outcomes = db.course_outcomes.filter((co) => co.course_id === courseId)
  const outcomeHeaders = outcomes.map((co, idx) => ({
    id: co.id,
    co_code: co.co_code,
    target_pct: co.target_pct,
    weight_pct: co.weight_pct ?? getDefaultCoWeight(idx, outcomes.length),
  }))

  const approvedEnrollments = db.enrollments.filter(
    (e) =>
      e.course_id === courseId &&
      e.enrollment_status === 'APPROVED' &&
      (user.role === 'INSTRUCTOR'
        ? enrollmentMatchesInstructorSection(e, user.id, activeSectionId)
        : !activeSectionId || e.section_id === activeSectionId)
  )
  const courseAssignments = db.assignments.filter((a) => a.course_id === courseId)

  const rows = approvedEnrollments.map((enr) => {
    const profile = db.profiles.find((p) => p.user_id === enr.student_id)
    const enrSection = enr.section_id
      ? db.course_instructors.find((ci) => ci.id === enr.section_id)
      : db.course_instructors.find(
          (ci) => ci.course_id === courseId && ci.instructor_id === enr.faculty_in_charge_id
        )
    let graded_tasks_count = 0
    let total_tasks_count = 0

    const outcomeSummaries = outcomes.map((co, idx) => {
      const coAssigns = courseAssignments.filter(
        (a) =>
          a.co_id === co.id &&
          (!enr.section_id
            ? !a.section_id || Boolean(enrSection?.is_primary)
            : a.section_id === enr.section_id || (!a.section_id && Boolean(enrSection?.is_primary)))
      )
      total_tasks_count += coAssigns.length
      const mapped = coAssigns.map((a) => {
        const sub = db.submissions.find((s) => s.assignment_id === a.id && s.student_id === enr.student_id)
        if (sub && sub.submission_status === 'GRADED' && sub.raw_score !== null) {
          graded_tasks_count++
        }
        return {
          raw_score: sub?.raw_score ?? null,
          max_score: a.max_score,
          weight_percentage: a.weight_percentage,
          submission_status: sub ? sub.submission_status : 'NOT_SUBMITTED',
        }
      })
      const co_score_pct = computeWeightedCoScore(mapped)
      const attained = co_score_pct !== null && co_score_pct >= co.target_pct
      const intv =
        db.course_interventions.find((iv) => iv.enrollment_id === enr.id && iv.co_id === co.id) || null
      const intervention = intv
        ? {
            ...intv,
            recorded_by_name: getUserFullName(intv.recorded_by_id),
          }
        : null
      const effective_attained = attained || Boolean(intervention?.passed)
      return {
        co_id: co.id,
        co_code: co.co_code,
        co_score_pct,
        target_pct: co.target_pct,
        attained,
        effective_attained,
        intervention,
        co_weight_pct: co.weight_pct ?? getDefaultCoWeight(idx, outcomes.length),
      }
    })

    const csu_grading = computeCsuGradingSummary(
      outcomeSummaries.map((o) => ({
        co_score_pct: o.co_score_pct,
        attained: o.attained,
        co_weight_pct: o.co_weight_pct,
        intervention_passed: o.intervention?.passed ?? false,
      }))
    )

    return {
      enrollment_id: enr.id,
      student_id: enr.student_id,
      student_name: getUserFullName(enr.student_id),
      institutional_id: profile?.institutional_id ?? null,
      program_or_title: profile?.program_or_title ?? null,
      section_id: enrSection?.id ?? enr.section_id ?? null,
      section_name: enrSection?.section_name ?? null,
      instructor_name: enr.faculty_in_charge_id ? getUserFullName(enr.faculty_in_charge_id) : null,
      outcomes: outcomeSummaries.map(({ co_weight_pct: _w, ...rest }) => rest),
      weighted_average_pct: csu_grading.weighted_average_pct,
      attained_count: outcomeSummaries.filter((o) => o.effective_attained).length,
      total_outcomes: outcomeSummaries.length,
      graded_tasks_count,
      total_tasks_count,
      csu_grading,
      final_grade: enr.final_grade ?? null,
      final_grade_status: enr.final_grade_status ?? null,
      grade_remarks: enr.grade_remarks ?? null,
    }
  })

  return {
    course_id: course.id,
    course_code: course.course_code,
    course_title: course.title,
    academic_term: course.academic_term,
    outcomes: outcomeHeaders,
    rows,
  }
})
