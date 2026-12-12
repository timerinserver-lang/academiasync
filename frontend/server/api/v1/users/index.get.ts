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
    const seenCourseIds = new Set<number>()
    const assignedCourses: Array<{
      course_id: number
      course_code: string
      title: string
      section_id?: number
      section_name?: string
      join_code: string | null
      is_primary: boolean
    }> = links
      .map((ci) => {
        const course = db.courses.find((c) => c.id === ci.course_id)
        if (!course) return null
        seenCourseIds.add(course.id)
        return {
          course_id: course.id,
          course_code: course.course_code,
          title: course.title,
          section_id: ci.id,
          section_name: ci.section_name,
          join_code: ci.join_code ?? null,
          is_primary: ci.is_primary,
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
    for (const c of db.courses) {
      if (c.instructor_id === u.id && !seenCourseIds.has(c.id)) {
        assignedCourses.push({
          course_id: c.id,
          course_code: c.course_code,
          title: c.title,
          join_code: null,
          is_primary: true,
        })
      }
    }
    return {
      ...u,
      assigned_courses: assignedCourses.sort(
        (a, b) => a.course_id - b.course_id || (a.section_id || 0) - (b.section_id || 0)
      ),
    }
  })
})
