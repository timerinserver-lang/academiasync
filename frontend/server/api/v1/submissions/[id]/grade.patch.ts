import { defineEventHandler, getRouterParam, readBody } from 'h3'
import {
  getDb,
  nextId,
  getUserFullName,
  getCourseSectionForInstructor,
  enrollmentMatchesInstructorSection,
  createNotification,
} from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest } from '~/server/utils/auth'
import type { RubricScoreInput } from '~/types'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['INSTRUCTOR'])
  const id = Number(getRouterParam(event, 'id'))
  const db = getDb()

  const submission = db.submissions.find((s) => s.id === id)
  if (!submission) throw notFound('Submission not found.')

  const assignment = db.assignments.find((a) => a.id === submission.assignment_id)
  if (!assignment) throw notFound('Associated assignment not found.')

  const course = db.courses.find((c) => c.id === assignment.course_id)
  const studentEnrollment = db.enrollments.find(
    (e) => e.course_id === assignment.course_id && e.student_id === submission.student_id
  )
  const mySection = course
    ? getCourseSectionForInstructor(
        course.id,
        user.id,
        assignment.section_id ?? studentEnrollment?.section_id ?? undefined
      )
    : null
  if (!course || !mySection) {
    throw forbidden('Only an assigned section instructor can grade submissions.')
  }
  if (assignment.section_id && assignment.section_id !== mySection.id) {
    throw forbidden('Access denied: this assignment belongs to another instructor section.')
  }
  if (
    studentEnrollment &&
    !enrollmentMatchesInstructorSection(studentEnrollment, user.id, mySection.id)
  ) {
    throw forbidden('You can only grade submissions for students assigned to your section.')
  }

  const body = await readBody(event)
  const action = String(body?.submission_status || 'GRADED').toUpperCase()
  const feedback = body?.feedback ? String(body.feedback).trim() : null
  const now = new Date().toISOString()

  if (action === 'RETURNED') {
    if (!feedback || feedback.length < 5) {
      throw badRequest('Please provide revision remarks (at least 5 characters) when returning work.')
    }
    submission.submission_status = 'RETURNED'
    submission.feedback = feedback
    submission.graded_by_id = user.id

    const prevVersions = db.submission_histories.filter((h) => h.submission_id === submission.id)
    db.submission_histories.push({
      id: nextId('submission_histories'),
      submission_id: submission.id,
      acted_by_id: user.id,
      version_number: prevVersions.length + 1,
      status_snapshot: 'RETURNED',
      content_url_snapshot: submission.content_url,
      score_snapshot: submission.raw_score,
      remarks: feedback,
      recorded_at: now,
    })

    createNotification(submission.student_id, {
      type: 'SUBMISSION_RETURNED',
      title: `Returned for revision: ${assignment.title}`,
      subtitle: feedback,
      link: `/assignments/${assignment.id}`,
    })

    return {
      ...submission,
      graded_by_name: getUserFullName(user.id),
      attachments: db.submission_attachments.filter((att) => att.submission_id === submission.id),
      histories: db.submission_histories
        .filter((h) => h.submission_id === submission.id)
        .sort((a, b) => a.version_number - b.version_number)
        .map((h) => ({
          ...h,
          acted_by_name: getUserFullName(h.acted_by_id),
          acted_by_role: db.users.find((u) => u.id === h.acted_by_id)?.role,
        })),
    }
  }

  // Handle GRADED (either via rubric breakdown or direct raw_score)
  const rubrics = db.assignment_rubrics.filter((r) => r.assignment_id === assignment.id)
  let raw_score: number
  let rubric_scores: RubricScoreInput[] | undefined

  if (Array.isArray(body?.rubric_scores) && body.rubric_scores.length > 0 && rubrics.length > 0) {
    const errors: string[] = []
    rubric_scores = []
    let sum = 0

    for (const r of rubrics) {
      const entry = body.rubric_scores.find((x: any) => Number(x.rubric_id) === r.id)
      const pts = entry !== undefined ? Number(entry.points_awarded) : 0
      if (Number.isNaN(pts) || pts < 0 || pts > r.max_points) {
        errors.push(`"${r.criterion_title}" score must be between 0 and ${r.max_points}.`)
      }
      sum += pts
      rubric_scores.push({
        rubric_id: r.id,
        criterion_title: r.criterion_title,
        max_points: r.max_points,
        points_awarded: pts,
        comment: entry?.comment ? String(entry.comment).trim() : undefined,
      })
    }
    if (errors.length) throw badRequest(errors)
    raw_score = Math.round(sum)
  } else {
    raw_score = Number(body?.raw_score ?? body?.score)
  }

  if (Number.isNaN(raw_score) || !Number.isInteger(raw_score) || raw_score < 0 || raw_score > assignment.max_score) {
    throw badRequest(`Score must be a whole number between 0 and ${assignment.max_score}.`)
  }
  if (feedback && feedback.length > 1000) {
    throw badRequest('Feedback must be 1000 characters or fewer.')
  }

  const percentage_score = Number(((raw_score / assignment.max_score) * 100).toFixed(2))
  const performance_status =
    raw_score >= assignment.passing_score ? ('PASSED' as const) : ('NEEDS_IMPROVEMENT' as const)

  submission.raw_score = raw_score
  submission.percentage_score = percentage_score
  submission.performance_status = performance_status
  submission.submission_status = 'GRADED'
  submission.feedback = feedback
  submission.rubric_scores = rubric_scores
  submission.graded_by_id = user.id
  submission.graded_at = now

  const prevVersions = db.submission_histories.filter((h) => h.submission_id === submission.id)
  db.submission_histories.push({
    id: nextId('submission_histories'),
    submission_id: submission.id,
    acted_by_id: user.id,
    version_number: prevVersions.length + 1,
    status_snapshot: 'GRADED',
    content_url_snapshot: submission.content_url,
    score_snapshot: raw_score,
    remarks: feedback || `Graded ${raw_score}/${assignment.max_score} (${percentage_score}%).`,
    recorded_at: now,
  })

  createNotification(submission.student_id, {
    type: 'SUBMISSION_GRADED',
    title: `Graded: ${assignment.title}`,
    subtitle: `${raw_score}/${assignment.max_score} (${percentage_score}%) · ${performance_status}`,
    link: `/assignments/${assignment.id}`,
  })

  return {
    ...submission,
    graded_by_name: getUserFullName(user.id),
    attachments: db.submission_attachments.filter((att) => att.submission_id === submission.id),
    histories: db.submission_histories
      .filter((h) => h.submission_id === submission.id)
      .sort((a, b) => a.version_number - b.version_number)
      .map((h) => ({
        ...h,
        acted_by_name: getUserFullName(h.acted_by_id),
        acted_by_role: db.users.find((u) => u.id === h.acted_by_id)?.role,
      })),
  }
})
