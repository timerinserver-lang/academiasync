import { defineEventHandler, getRouterParam, readBody } from 'h3'
import {
  getDb,
  nextId,
  getCourseSectionForInstructor,
  enrollmentMatchesInstructorSection,
  createNotificationsForMany,
} from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest } from '~/server/utils/auth'
import type { AssignmentCategory } from '~/types'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['INSTRUCTOR'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const db = getDb()

  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')

  const body = await readBody(event)
  const requestedSectionId = body?.section_id ? Number(body.section_id) : undefined
  const ownedSection = getCourseSectionForInstructor(courseId, user.id, requestedSectionId)
  if (!ownedSection) {
    throw forbidden('Access denied: you do not handle this course section.')
  }

  const title = String(body?.title || '').trim()
  const description = body?.description ? String(body.description).trim() : null
  const co_id = Number(body?.co_id)
  const module_id = body?.module_id ? Number(body.module_id) : null
  const category = String(body?.category || 'ACTIVITY').toUpperCase() as AssignmentCategory
  const domain_tag = body?.domain_tag ? String(body.domain_tag).trim().toUpperCase() : 'C/P'
  const max_score = Number(body?.max_score)
  const passing_score =
    body?.passing_score !== undefined ? Number(body.passing_score) : Math.ceil(max_score * 0.6)
  const weight_percentage = Number(body?.weight_percentage ?? 25)
  const due_date = String(body?.due_date || '')

  const errors: string[] = []
  if (title.length < 3 || title.length > 200) errors.push('Title must be 3 to 200 characters.')
  const co = db.course_outcomes.find((c) => c.id === co_id && c.course_id === courseId)
  if (!co) errors.push('A valid Course Outcome (co_id) belonging to this course is required.')
  if (module_id) {
    const mod = db.course_modules.find((m) => m.id === module_id && m.course_id === courseId)
    if (!mod || (mod.section_id && mod.section_id !== ownedSection.id)) {
      errors.push('Selected module does not belong to your section in this course.')
    }
  }
  if (!['QUIZ', 'ACTIVITY', 'LABORATORY', 'PROJECT', 'EXAM', 'PRESENTATION'].includes(category)) {
    errors.push('Category must be QUIZ, ACTIVITY, LABORATORY, PROJECT, EXAM, or PRESENTATION.')
  }
  if (!Number.isInteger(max_score) || max_score < 1 || max_score > 1000) {
    errors.push('Max score must be a whole number between 1 and 1000.')
  }
  if (Number.isNaN(passing_score) || passing_score < 0 || passing_score > max_score) {
    errors.push('Passing score must be between 0 and max score.')
  }
  if (Number.isNaN(weight_percentage) || weight_percentage <= 0 || weight_percentage > 100) {
    errors.push('Weight percentage must be between 1 and 100.')
  }
  if (!due_date || Number.isNaN(Date.parse(due_date))) {
    errors.push('A valid due date is required.')
  }

  // Validate rubrics if provided
  const rawRubrics = Array.isArray(body?.rubrics) ? body.rubrics : []
  if (rawRubrics.length > 0) {
    const sumPts = rawRubrics.reduce((acc: number, r: any) => acc + Number(r.max_points || 0), 0)
    if (sumPts !== max_score) {
      errors.push(
        `Sum of rubric criteria points (${sumPts}) must equal assignment max score (${max_score}).`
      )
    }
  }

  if (errors.length) throw badRequest(errors)

  const assignmentId = nextId('assignments')
  const assignment = {
    id: assignmentId,
    course_id: courseId,
    section_id: ownedSection.id,
    co_id,
    module_id,
    title,
    description,
    category,
    domain_tag,
    max_score,
    passing_score,
    weight_percentage,
    due_date: new Date(due_date).toISOString(),
  }
  db.assignments.push(assignment)

  const savedRubrics = []
  for (const r of rawRubrics) {
    const pts = Number(r.max_points)
    const rubric = {
      id: nextId('assignment_rubrics'),
      assignment_id: assignmentId,
      criterion_title: String(r.criterion_title || 'Criterion').trim(),
      criterion_desc: r.criterion_desc ? String(r.criterion_desc).trim() : null,
      max_points: pts,
      weight_pct: r.weight_pct !== undefined ? Number(r.weight_pct) : Number(((pts / max_score) * 100).toFixed(2)),
    }
    db.assignment_rubrics.push(rubric)
    savedRubrics.push(rubric)
  }

  const studentIds = db.enrollments
    .filter(
      (e) =>
        e.course_id === courseId &&
        e.enrollment_status === 'APPROVED' &&
        enrollmentMatchesInstructorSection(e, user.id, ownedSection.id)
    )
    .map((e) => e.student_id)
  createNotificationsForMany(studentIds, {
    type: 'NEW_ASSIGNMENT',
    title: `${course.course_code} (${ownedSection.section_name}): New ${category.toLowerCase()} — ${title}`,
    subtitle: `Mapped to ${co?.co_code || 'CO'} · Due ${new Date(due_date).toLocaleDateString()}`,
    link: `/assignments/${assignmentId}`,
  })

  return {
    ...assignment,
    course_code: course.course_code,
    course_title: course.title,
    co_code: co?.co_code,
    co_description: co?.description,
    co_target_pct: co?.target_pct,
    rubrics: savedRubrics,
    submission_count: 0,
    ungraded_count: 0,
  }
})
