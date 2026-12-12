import { defineEventHandler, readBody } from 'h3'
import {
  getDb,
  nextId,
  getUserFullName,
  getCourseInstructors,
  generateJoinCode,
  generateUniqueSectionJoinCode,
  nextAvailableSectionName,
} from '~/server/utils/db'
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

  // Populate M:N course_instructors bridging table (each instructor owns one section)
  const rawAssignments = Array.isArray(body?.assignments) ? body.assignments : []
  const assignedIds: number[] =
    Array.isArray(body?.instructor_ids) && body.instructor_ids.length
      ? [...new Set<number>(body.instructor_ids.map(Number))]
      : rawAssignments.length > 0
        ? [...new Set<number>(rawAssignments.map((a: any) => Number(a.instructor_id)))]
        : [instructor_id]
  if (!assignedIds.includes(instructor_id)) assignedIds.unshift(instructor_id)

  const sectionNameById = new Map<number, string>()
  if (body?.section_names && typeof body.section_names === 'object') {
    for (const [k, v] of Object.entries(body.section_names)) {
      const val = String(v || '').trim()
      if (val) sectionNameById.set(Number(k), val)
    }
  }
  for (const a of rawAssignments) {
    const iid = Number(a.instructor_id)
    const val = String(a.section_name || '').trim()
    if (iid > 0 && val) sectionNameById.set(iid, val)
  }
  if (body?.section_name && String(body.section_name).trim() && !sectionNameById.has(instructor_id)) {
    sectionNameById.set(instructor_id, String(body.section_name).trim())
  }

  const usedNames = new Set<string>()
  const resolvedNames = new Map<number, string>()
  for (const insId of assignedIds) {
    const explicit = sectionNameById.get(insId)
    if (explicit) {
      if (usedNames.has(explicit.toLowerCase())) {
        throw badRequest(`Duplicate section name "${explicit}" within course.`)
      }
      usedNames.add(explicit.toLowerCase())
      resolvedNames.set(insId, explicit)
    }
  }
  for (const insId of assignedIds) {
    if (!resolvedNames.has(insId)) {
      const autoName = nextAvailableSectionName(usedNames)
      usedNames.add(autoName.toLowerCase())
      resolvedNames.set(insId, autoName)
    }
  }

  for (const insId of assignedIds) {
    db.course_instructors.push({
      id: nextId('course_instructors'),
      course_id: course.id,
      instructor_id: insId,
      section_name: resolvedNames.get(insId)!,
      join_code: generateUniqueSectionJoinCode(),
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

  const sections = getCourseInstructors(course.id, user.role)
  return {
    ...course,
    instructor_name: getUserFullName(course.instructor_id),
    instructors: sections,
    sections,
    assignment_count: 0,
    enrolled_count: 0,
    pending_enrollment_count: 0,
    co_count: db.course_outcomes.filter((co) => co.course_id === course.id).length,
  }
})
