import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, nextId, getCourseSectionForInstructor } from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest, conflict } from '~/server/utils/auth'
import type { AssignmentCategory } from '~/types'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['INSTRUCTOR'])
  const id = Number(getRouterParam(event, 'id'))
  const db = getDb()

  const assignment = db.assignments.find((a) => a.id === id)
  if (!assignment) throw notFound('Assignment not found.')
  const ownedSection = getCourseSectionForInstructor(
    assignment.course_id,
    user.id,
    assignment.section_id ?? undefined
  )
  if (!ownedSection || (assignment.section_id && assignment.section_id !== ownedSection.id)) {
    throw forbidden('Access denied: this assignment belongs to another instructor section.')
  }

  const course = db.courses.find((c) => c.id === assignment.course_id)
  const subs = db.submissions.filter((s) => s.assignment_id === id)
  const hasGraded = subs.some((s) => s.submission_status === 'GRADED')

  const body = await readBody(event)
  const title = body?.title !== undefined ? String(body.title).trim() : assignment.title
  if (title.length < 3 || title.length > 200) {
    throw badRequest('Title must be 3 to 200 characters.')
  }

  const co_id = body?.co_id !== undefined ? Number(body.co_id) : assignment.co_id
  const co = db.course_outcomes.find((c) => c.id === co_id && c.course_id === assignment.course_id)
  if (!co) throw badRequest('A valid Course Outcome belonging to this course is required.')

  let module_id = assignment.module_id
  if (body?.module_id !== undefined) {
    module_id = body.module_id ? Number(body.module_id) : null
    if (module_id) {
      const mod = db.course_modules.find(
        (m) => m.id === module_id && m.course_id === assignment.course_id
      )
      if (!mod || (mod.section_id && mod.section_id !== ownedSection.id)) {
        throw badRequest('Selected module does not belong to your section in this course.')
      }
    }
  }

  const category = body?.category
    ? (String(body.category).toUpperCase() as AssignmentCategory)
    : assignment.category
  if (!['QUIZ', 'ACTIVITY', 'LABORATORY', 'PROJECT', 'EXAM', 'PRESENTATION'].includes(category)) {
    throw badRequest('Invalid assignment category.')
  }

  const max_score = body?.max_score !== undefined ? Number(body.max_score) : assignment.max_score
  const passing_score =
    body?.passing_score !== undefined ? Number(body.passing_score) : assignment.passing_score
  const weight_percentage =
    body?.weight_percentage !== undefined ? Number(body.weight_percentage) : assignment.weight_percentage

  if (!Number.isInteger(max_score) || max_score < 1 || max_score > 1000) {
    throw badRequest('Max score must be a whole number between 1 and 1000.')
  }
  if (Number.isNaN(passing_score) || passing_score < 0 || passing_score > max_score) {
    throw badRequest(`Passing score must be between 0 and ${max_score}.`)
  }
  if (hasGraded && max_score !== assignment.max_score) {
    throw conflict('Cannot change max_score after submissions have been graded.')
  }

  const due_date = body?.due_date ? new Date(body.due_date) : new Date(assignment.due_date)
  if (body?.due_date && Number.isNaN(due_date.getTime())) {
    throw badRequest('A valid due date is required.')
  }

  const rawRubrics = Array.isArray(body?.rubrics) ? body.rubrics : null
  if (rawRubrics) {
    if (hasGraded) {
      throw conflict('Cannot replace rubric criteria after submissions have been graded.')
    }
    if (rawRubrics.length > 0) {
      const sumPts = rawRubrics.reduce((acc: number, r: any) => acc + Number(r.max_points || 0), 0)
      if (sumPts !== max_score) {
        throw badRequest(`Sum of rubric criteria points (${sumPts}) must equal max score (${max_score}).`)
      }
    }
    db.assignment_rubrics = db.assignment_rubrics.filter((r) => r.assignment_id !== id)
    for (const r of rawRubrics) {
      const pts = Number(r.max_points)
      db.assignment_rubrics.push({
        id: nextId('assignment_rubrics'),
        assignment_id: id,
        criterion_title: String(r.criterion_title || 'Criterion').trim(),
        criterion_desc: r.criterion_desc ? String(r.criterion_desc).trim() : null,
        max_points: pts,
        weight_pct: r.weight_pct !== undefined ? Number(r.weight_pct) : Number(((pts / max_score) * 100).toFixed(2)),
      })
    }
  }

  assignment.title = title
  if (body?.description !== undefined) {
    assignment.description = body.description ? String(body.description).trim() : null
  }
  assignment.co_id = co_id
  assignment.module_id = module_id
  assignment.category = category
  if (body?.domain_tag !== undefined) {
    assignment.domain_tag = body.domain_tag ? String(body.domain_tag).trim().toUpperCase() : 'C/P'
  }
  assignment.max_score = max_score
  assignment.passing_score = passing_score
  assignment.weight_percentage = weight_percentage
  assignment.due_date = due_date.toISOString()

  const mod = assignment.module_id
    ? db.course_modules.find((m) => m.id === assignment.module_id)
    : null
  return {
    ...assignment,
    course_code: course?.course_code,
    course_title: course?.title,
    co_code: co.co_code,
    co_description: co.description,
    co_target_pct: co.target_pct,
    final_weight_pct: co.weight_pct
      ? Number(((co.weight_pct * assignment.weight_percentage) / 100).toFixed(2))
      : null,
    module_title: mod?.title || null,
    rubrics: db.assignment_rubrics.filter((r) => r.assignment_id === id),
    submission_count: subs.length,
    ungraded_count: subs.filter((s) => s.submission_status !== 'GRADED').length,
  }
})
