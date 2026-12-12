import { defineEventHandler, getRouterParam, readBody } from 'h3'
import {
  getDb,
  getUserFullName,
  isCourseInstructor,
  getCourseSectionForInstructor,
  enrollmentMatchesInstructorSection,
  createNotification,
} from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['INSTRUCTOR'])
  const id = Number(getRouterParam(event, 'id'))
  const db = getDb()

  const enr = db.enrollments.find((e) => e.id === id)
  if (!enr) throw notFound('Enrollment record not found.')

  const course = db.courses.find((c) => c.id === enr.course_id)
  if (!course) throw notFound('Associated course not found.')
  const mySection = getCourseSectionForInstructor(course.id, user.id, enr.section_id)
  if (
    !mySection ||
    !isCourseInstructor(course.id, user.id) ||
    !enrollmentMatchesInstructorSection(enr, user.id, mySection.id)
  ) {
    throw forbidden(
      'Only the faculty-in-charge of this student’s section can record a final grade.'
    )
  }
  if (enr.enrollment_status !== 'APPROVED') {
    throw badRequest('Final grades can only be recorded for APPROVED enrollments.')
  }

  const body = await readBody(event)
  const status = String(body?.status || body?.final_grade_status || '').toUpperCase()
  const rawGrade = body?.finalGrade ?? body?.final_grade
  const remarks = body?.gradeRemarks ?? body?.grade_remarks ?? null

  if (status !== 'GRADED' && status !== 'INC') {
    throw badRequest('status must be GRADED or INC.')
  }

  let finalGrade: number | null = null
  if (status === 'GRADED') {
    finalGrade = Number(rawGrade)
    if (
      rawGrade === undefined ||
      rawGrade === null ||
      Number.isNaN(finalGrade) ||
      finalGrade < 1.0 ||
      finalGrade > 5.0
    ) {
      throw badRequest('A numerical final grade between 1.00 and 5.00 is required for GRADED.')
    }
  } else if (rawGrade !== undefined && rawGrade !== null && rawGrade !== '') {
    throw badRequest('INC status must not include a numerical final grade.')
  }

  enr.final_grade_status = status
  enr.final_grade = finalGrade
  enr.grade_remarks = remarks ? String(remarks).trim() : null
  enr.graded_by_id = user.id
  enr.graded_at = new Date().toISOString()

  createNotification(enr.student_id, {
    type: 'FINAL_GRADE',
    title: `${course.course_code}: Official Final Grade Recorded`,
    subtitle:
      status === 'GRADED'
        ? `Final Grade: ${Number(finalGrade).toFixed(2)}`
        : 'Status: INC (Incomplete)',
    link: `/courses/${course.id}?tab=attainment`,
  })

  return {
    ...enr,
    student_name: getUserFullName(enr.student_id),
    course_code: course.course_code,
    graded_by_name: getUserFullName(user.id),
  }
})
