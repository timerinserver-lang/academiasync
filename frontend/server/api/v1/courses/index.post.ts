import { defineEventHandler, readBody } from 'h3'
import { getDb, nextId, getUserFullName, getCourseInstructors, generateJoinCode } from '~/server/utils/db'
import { requireAuth, badRequest, conflict } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['ADMIN'])
  const body = await readBody(event)

  const course_code = String(body?.course_code || '').trim().toUpperCase()
  const title = String(body?.title || '').trim()
  const description = body?.description ? String(body.description).trim() : null
  const academic_term =
    String(body?.academic_term || 'AY 2025-2026 · 2nd Semester').trim() ||
    'AY 2025-2026 · 2nd Semester'
  const instructor_id =
    user.role === 'ADMIN' && body?.instructor_id ? Number(body.instructor_id) : user.id

  const errors: string[] = []
  if (course_code.length < 3 || course_code.length > 50) {
    errors.push('Course code must be between 3 and 50 characters (e.g. ITE-18-AIEM1).')
  }
  if (title.length < 3 || title.length > 200) {
    errors.push('Course title must be between 3 and 200 characters.')
  }
  if (errors.length) throw badRequest(errors)

  const db = getDb()
  if (db.courses.some((c) => c.course_code.toUpperCase() === course_code)) {
    throw conflict(`Course code "${course_code}" already exists.`)
  }

  const now = new Date().toISOString()
  const course = {
    id: nextId('courses'),
    course_code,
    title,
    description,
    academic_term,
    join_code: generateJoinCode(),
    instructor_id,
    created_at: now,
    updated_at: now,
  }
  db.courses.push(course)

  // Populate M:N course_instructors bridging table
  const assignedIds: number[] = Array.isArray(body?.instructor_ids) && body.instructor_ids.length
    ? [...new Set<number>(body.instructor_ids.map(Number))]
    : [instructor_id]
  if (!assignedIds.includes(instructor_id)) assignedIds.unshift(instructor_id)
  for (const insId of assignedIds) {
    db.course_instructors.push({
      id: nextId('course_instructors'),
      course_id: course.id,
      instructor_id: insId,
      is_primary: insId === instructor_id,
      assigned_at: now,
    })
  }

  if (Array.isArray(body?.outcomes) && body.outcomes.length > 0) {
    for (const co of body.outcomes) {
      db.course_outcomes.push({
        id: nextId('course_outcomes'),
        course_id: course.id,
        co_code: String(co.co_code || 'CO1').trim().toUpperCase(),
        description: String(co.description || '').trim(),
        target_pct: Number(co.target_pct ?? 60),
      })
    }
  }

  return {
    ...course,
    instructor_name: getUserFullName(course.instructor_id),
    instructors: getCourseInstructors(course.id),
    assignment_count: 0,
    enrolled_count: 0,
    pending_enrollment_count: 0,
    co_count: db.course_outcomes.filter((co) => co.course_id === course.id).length,
  }
})
