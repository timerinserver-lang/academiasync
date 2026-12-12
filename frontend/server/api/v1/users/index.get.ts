import { defineEventHandler, getQuery } from 'h3'
import { getDb, formatUser } from '~/server/utils/db'
import { requireAuth } from '~/server/utils/auth'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const query = getQuery(event)
  const roleFilter = query.role ? String(query.role).toUpperCase() : null
  const db = getDb()

  // ADMIN sees all users; INSTRUCTOR/STUDENT can list contacts (instructors/admins or course peers) for messaging
  let list = db.users.map((u) => formatUser(u.id)!).filter(Boolean)

  if (user.role === 'STUDENT') {
    // Students can view instructors and admins (for messaging) + self
    list = list.filter((u) => u.role === 'INSTRUCTOR' || u.role === 'ADMIN' || u.id === user.id)
  } else if (user.role === 'INSTRUCTOR') {
    // Instructors can view students, admins, and other instructors
    list = list.filter((u) => u.is_active)
  }

  if (roleFilter) {
    list = list.filter((u) => u.role === roleFilter)
  }

  return list.map((u) => {
    if (u.role !== 'INSTRUCTOR') return u
    const links = db.course_instructors.filter((ci) => ci.instructor_id === u.id)
    const assignedCourses = db.courses
      .filter((c) => c.instructor_id === u.id || links.some((ci) => ci.course_id === c.id))
      .map((c) => {
        const link = links.find((ci) => ci.course_id === c.id)
        return {
          course_id: c.id,
          course_code: c.course_code,
          title: c.title,
          section_id: link?.id,
          section_name: link?.section_name,
          join_code: link?.join_code ?? null,
          is_primary: link ? link.is_primary : c.instructor_id === u.id,
        }
      })
    return { ...u, assigned_courses: assignedCourses }
  })
})
