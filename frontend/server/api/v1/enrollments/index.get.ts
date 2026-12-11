import { defineEventHandler, getQuery } from 'h3'
import { getDb, getUserFullName, isCourseInstructor } from '~/server/utils/db'
import { requireAuth } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const query = getQuery(event)
  const courseIdFilter = query.course_id ? Number(query.course_id) : null
  const db = getDb()

  let rows = db.enrollments
  if (user.role === 'STUDENT') {
    rows = rows.filter((e) => e.student_id === user.id)
  } else if (user.role === 'INSTRUCTOR') {
    const myCourseIds = db.courses.filter((c) => isCourseInstructor(c.id, user.id)).map((c) => c.id)
    rows = rows.filter((e) => myCourseIds.includes(e.course_id) || e.faculty_in_charge_id === user.id)
  }

  if (courseIdFilter) {
    rows = rows.filter((e) => e.course_id === courseIdFilter)
  }

  return rows.map((e) => {
    const student = db.users.find((u) => u.id === e.student_id)
    const studentProfile = db.profiles.find((p) => p.user_id === e.student_id)
    const course = db.courses.find((c) => c.id === e.course_id)
    return {
      ...e,
      student_name: getUserFullName(e.student_id),
      student_email: student?.email,
      student_institutional_id: studentProfile?.institutional_id || null,
      student_program: studentProfile?.program_or_title || null,
      course_code: course?.course_code,
      course_title: course?.title,
      faculty_name: e.faculty_in_charge_id ? getUserFullName(e.faculty_in_charge_id) : null,
    }
  })
})
