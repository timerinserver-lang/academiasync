import { defineEventHandler, getRouterParam } from 'h3'
import {
  getDb,
  getUserFullName,
  isCourseInstructor,
  getCourseSectionForInstructor,
  enrollmentMatchesInstructorSection,
} from '~/server/utils/db'
import { requireAuth, notFound, forbidden } from '~/server/utils/auth'
import {
  computeCsuGradingSummary,
  computeWeightedCoScore,
  getDefaultCoDomain,
  getDefaultCoWeight,
} from '~/utils/csuGrading'
import type { COAttainmentItem, StudentCOAttainment } from '~/types'

export default defineEventHandler((event): StudentCOAttainment => {
  const user = requireAuth(event)
  const courseId = Number(getRouterParam(event, 'courseId'))
  const studentId = Number(getRouterParam(event, 'studentId'))
  const db = getDb()

  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')

  if (user.role === 'STUDENT') {
    if (user.id !== studentId) {
      throw forbidden('Students can only view their own Course Outcome attainment.')
    }
    const myEnr = db.enrollments.find((e) => e.course_id === courseId && e.student_id === user.id)
    if (!myEnr || myEnr.enrollment_status !== 'APPROVED') {
      throw forbidden('You must be enrolled (APPROVED) in this course to view your CO report.')
    }
  }
  if (user.role === 'INSTRUCTOR' && !isCourseInstructor(courseId, user.id)) {
    throw forbidden('Instructors can only view CO attainment for their assigned courses.')
  }

  const enr = db.enrollments.find((e) => e.course_id === courseId && e.student_id === studentId) || null
  if (user.role === 'INSTRUCTOR') {
    const owned = enr
      ? getCourseSectionForInstructor(courseId, user.id, enr.section_id)
      : getCourseSectionForInstructor(courseId, user.id)
    if (!owned || (enr && !enrollmentMatchesInstructorSection(enr, user.id, owned.id))) {
      throw forbidden(
        'Students assigned to another section are managed by that section’s faculty-in-charge.'
      )
    }
  }
  const enrSection = enr
    ? enr.section_id
      ? db.course_instructors.find((ci) => ci.id === enr.section_id) || null
      : db.course_instructors.find(
          (ci) => ci.course_id === courseId && ci.instructor_id === enr.faculty_in_charge_id
        ) || null
    : null
  const targetSectionId = enrSection?.id ?? enr?.section_id ?? null
  const outcomes = db.course_outcomes.filter((co) => co.course_id === courseId)

  let graded_tasks_count = 0
  let total_tasks_count = 0

  const items: COAttainmentItem[] = outcomes.map((co, idx) => {
    const coAssignments = db.assignments.filter(
      (a) =>
        a.course_id === courseId &&
        a.co_id === co.id &&
        (!targetSectionId ||
          a.section_id === targetSectionId ||
          (!a.section_id && Boolean(enrSection?.is_primary)))
    )
    total_tasks_count += coAssignments.length
    const co_weight_pct = co.weight_pct ?? getDefaultCoWeight(idx, outcomes.length)
    const domain_tag = co.domain_tag || getDefaultCoDomain(idx)
    let points_earned = 0
    let points_possible = 0
    let graded_count = 0

    const assignmentDetails = coAssignments.map((a) => {
      const sub = db.submissions.find((s) => s.assignment_id === a.id && s.student_id === studentId)
      if (sub && sub.submission_status === 'GRADED' && sub.raw_score !== null) {
        points_earned += sub.raw_score
        points_possible += a.max_score
        graded_count++
        graded_tasks_count++
      }
      return {
        id: a.id,
        title: a.title,
        category: a.category,
        weight_percentage: a.weight_percentage,
        final_weight_pct: Number(((co_weight_pct * a.weight_percentage) / 100).toFixed(2)),
        domain_tag: a.domain_tag || domain_tag,
        raw_score: sub?.raw_score ?? null,
        max_score: a.max_score,
        percentage_score: sub?.percentage_score ?? null,
        submission_status: sub ? sub.submission_status : ('NOT_SUBMITTED' as const),
        performance_status: sub ? sub.performance_status : ('PENDING' as const),
      }
    })

    const co_score_pct = computeWeightedCoScore(assignmentDetails)
    const attained = co_score_pct !== null && co_score_pct >= co.target_pct
    const intv = enr
      ? db.course_interventions.find((iv) => iv.enrollment_id === enr.id && iv.co_id === co.id) || null
      : null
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
      description: co.description,
      co_weight_pct,
      po_mapping: co.po_mapping ?? null,
      domain_tag,
      points_earned,
      points_possible,
      co_score_pct,
      target_pct: co.target_pct,
      attained,
      effective_attained,
      intervention,
      graded_count,
      total_assignments: coAssignments.length,
      assignments: assignmentDetails,
    }
  })

  const csu_grading = computeCsuGradingSummary(
    items.map((i) => ({
      co_score_pct: i.co_score_pct,
      attained: i.attained,
      co_weight_pct: i.co_weight_pct,
      intervention_passed: i.intervention?.passed ?? false,
    }))
  )

  return {
    course_id: course.id,
    course_code: course.course_code,
    course_title: course.title,
    enrollment_id: enr?.id ?? null,
    section_id: enrSection?.id ?? enr?.section_id ?? null,
    section_name: enrSection?.section_name ?? null,
    instructor_name: enr?.faculty_in_charge_id ? getUserFullName(enr.faculty_in_charge_id) : null,
    student_id: studentId,
    student_name: getUserFullName(studentId),
    overall_attainment_pct: csu_grading.weighted_average_pct,
    attained_count: items.filter((i) => i.effective_attained).length,
    total_outcomes: items.length,
    graded_tasks_count,
    total_tasks_count,
    final_grade: enr?.final_grade ?? null,
    final_grade_status: enr?.final_grade_status ?? null,
    grade_remarks: enr?.grade_remarks ?? null,
    graded_at: enr?.graded_at ?? null,
    csu_grading,
    outcomes: items,
  }
})
