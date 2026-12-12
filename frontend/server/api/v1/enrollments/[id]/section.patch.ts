import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDb, getUserFullName, createNotification } from '~/server/utils/db'
import { requireAuth, notFound, badRequest, conflict } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  requireAuth(event, ['ADMIN'])
  const id = Number(getRouterParam(event, 'id'))
  const body = await readBody(event)
  const db = getDb()

  const enrollment = db.enrollments.find((e) => e.id === id)
  if (!enrollment) throw notFound('Enrollment record not found.')
  if (enrollment.final_grade_status) {
    throw conflict('Cannot reassign section after a final course grade is recorded.')
  }

  const course = db.courses.find((c) => c.id === enrollment.course_id)
  if (!course) throw notFound('Course not found.')

  const sectionId = Number(body?.section_id ?? body?.sectionId)
  if (!sectionId) throw badRequest('section_id is required.')

  const targetSection = db.course_instructors.find(
    (ci) => ci.id === sectionId && ci.course_id === enrollment.course_id
  )
  if (!targetSection) {
    throw badRequest('Target section does not belong to this course.')
  }

  enrollment.section_id = targetSection.id
  enrollment.faculty_in_charge_id = targetSection.instructor_id

  const instructorName = getUserFullName(targetSection.instructor_id)
  createNotification(enrollment.student_id, {
    type: 'SECTION_ASSIGNED',
    title: `${course.course_code}: Assigned to ${targetSection.section_name}`,
    subtitle: `Faculty-in-charge: ${instructorName}`,
    link: `/courses/${course.id}`,
  })
  createNotification(targetSection.instructor_id, {
    type: 'SECTION_STUDENT_ASSIGNED',
    title: `${getUserFullName(enrollment.student_id)} assigned to ${targetSection.section_name}`,
    subtitle: `${course.course_code} · Assigned by Administrator`,
    link: `/courses/${course.id}?tab=roster`,
  })

  return {
    ...enrollment,
    section_name: targetSection.section_name,
    faculty_name: instructorName,
    student_name: getUserFullName(enrollment.student_id),
    course_code: course.course_code,
    course_title: course.title,
  }
})
