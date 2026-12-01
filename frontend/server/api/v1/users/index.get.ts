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

  return list
})
