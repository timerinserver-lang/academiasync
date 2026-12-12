import { defineEventHandler, getRouterParam, readBody } from 'h3'
import {
  getDb,
  nextId,
  getUserFullName,
  isCourseInstructor,
  getCourseSectionForInstructor,
  enrollmentMatchesInstructorSection,
  createNotification,
} from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest } from '~/server/utils/auth'
import { computeWeightedCoScore } from '~/utils/csuGrading'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['INSTRUCTOR'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const db = getDb()

  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')
  if (!isCourseInstructor(courseId, user.id)) {
    throw forbidden('Only an assigned course instructor can record CO interventions.')
  }

  const body = await readBody(event)
  const enrollment_id = Number(body?.enrollment_id)
  const co_id = Number(body?.co_id)
  const intervention_score_pct = Number(body?.intervention_score_pct)
  const passed = Boolean(body?.passed)
  const remarks = body?.remarks ? String(body.remarks).trim() : null

  if (!enrollment_id || !co_id) {
    throw badRequest('enrollment_id and co_id are required.')
  }
  if (Number.isNaN(intervention_score_pct) || intervention_score_pct < 0 || intervention_score_pct > 100) {
    throw badRequest('intervention_score_pct must be between 0 and 100.')
  }

  const enr = db.enrollments.find(
    (e) => e.id === enrollment_id && e.course_id === courseId && e.enrollment_status === 'APPROVED'
  )
  if (!enr) throw notFound('Approved enrollment not found in this course.')
  const mySection = getCourseSectionForInstructor(courseId, user.id, enr.section_id)
  if (!mySection || !enrollmentMatchesInstructorSection(enr, user.id, mySection.id)) {
    throw forbidden('You can only record interventions for students in your own section.')
  }

  const co = db.course_outcomes.find((c) => c.id === co_id && c.course_id === courseId)
  if (!co) throw notFound('Course Outcome not found in this course.')

  const coAssigns = db.assignments.filter(
    (a) =>
      a.course_id === courseId &&
      a.co_id === co_id &&
      (a.section_id === mySection.id || (!a.section_id && mySection.is_primary))
  )
  const originalScore = computeWeightedCoScore(
    coAssigns.map((a) => {
      const sub = db.submissions.find((s) => s.assignment_id === a.id && s.student_id === enr.student_id)
      return {
        raw_score: sub?.raw_score ?? null,
        max_score: a.max_score,
        weight_percentage: a.weight_percentage,
        submission_status: sub ? sub.submission_status : 'NOT_SUBMITTED',
      }
    })
  )

  const now = new Date().toISOString()
  let record = db.course_interventions.find(
    (iv) => iv.enrollment_id === enrollment_id && iv.co_id === co_id
  )
  if (record) {
    record.recorded_by_id = user.id
    record.original_score_pct = originalScore ?? 0
    record.intervention_score_pct = intervention_score_pct
    record.passed = passed
    record.remarks = remarks
    record.recorded_at = now
  } else {
    record = {
      id: nextId('course_interventions'),
      enrollment_id,
      co_id,
      recorded_by_id: user.id,
      original_score_pct: originalScore ?? 0,
      intervention_score_pct,
      passed,
      remarks,
      recorded_at: now,
    }
    db.course_interventions.push(record)
  }

  createNotification(enr.student_id, {
    type: 'INTERVENTION',
    title: `${course.course_code} ${co.co_code} Intervention ${passed ? 'Passed' : 'Recorded'}`,
    subtitle: `Intervention score: ${intervention_score_pct}%${remarks ? ` — ${remarks}` : ''}`,
    link: `/courses/${courseId}?tab=attainment`,
  })

  return {
    ...record,
    recorded_by_name: getUserFullName(user.id),
  }
})
