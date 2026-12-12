import { defineEventHandler, getQuery } from 'h3'
import {
  getDb,
  getUserFullName,
  enrollmentMatchesInstructorSection,
} from '~/server/utils/db'
import { requireAuth } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const query = getQuery(event)
  const courseId = query.course_id ? Number(query.course_id) : null
  const db = getDb()

  let list = db.enrollments
  if (courseId) {
    list = list.filter((e) => e.course_id === courseId)
  }
  if (user.role === 'STUDENT') {
    list = list.filter((e) => e.student_id === user.id)
  } else if (user.role === 'INSTRUCTOR') {
    list = list.filter((e) => enrollmentMatchesInstructorSection(e, user.id))
  }

  return list.map((e) => {
    const course = db.courses.find((c) => c.id === e.course_id)
    const stu = db.users.find((u) => u.id === e.student_id)
    const prof = db.profiles.find((p) => p.user_id === e.student_id)
    const sec = e.section_id
      ? db.course_instructors.find((ci) => ci.id === e.section_id)
      : db.course_instructors.find(
          (ci) => ci.course_id === e.course_id && ci.instructor_id === e.faculty_in_charge_id
        )
    return {
      ...e,
      section_id: sec?.id ?? e.section_id ?? null,
      section_name: sec?.section_name ?? null,
      student_name: getUserFullName(e.student_id),
      student_email: stu?.email,
      student_institutional_id: prof?.institutional_id || null,
      student_program: prof?.program_or_title || null,
      course_code: course?.course_code,
      course_title: course?.title,
      faculty_name: e.faculty_in_charge_id ? getUserFullName(e.faculty_in_charge_id) : null,
      graded_by_name: e.graded_by_id ? getUserFullName(e.graded_by_id) : null,
    }
  })
})
