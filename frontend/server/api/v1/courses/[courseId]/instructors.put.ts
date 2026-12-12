import { defineEventHandler, getRouterParam, readBody } from 'h3'
import {
  getDb,
  nextId,
  getUserFullName,
  getCourseInstructors,
  generateUniqueSectionJoinCode,
  nextAvailableSectionName,
  enrollmentMatchesInstructorSection,
} from '~/server/utils/db'
import { requireAuth, notFound, badRequest, conflict } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['ADMIN'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const body = await readBody(event)
  const db = getDb()

  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')

  const rawAssignments = Array.isArray(body?.assignments) ? body.assignments : []
  const rawIds =
    rawAssignments.length > 0
      ? rawAssignments.map((a: any) => Number(a.instructor_id ?? a.instructorId))
      : Array.isArray(body?.instructor_ids)
        ? body.instructor_ids
        : []
  const instructorIds: number[] = [
    ...new Set<number>(rawIds.map((id: any) => Number(id)).filter((id: number) => id > 0)),
  ]
  if (instructorIds.length === 0) {
    throw badRequest('At least one instructor_id must be selected for the course.')
  }

  for (const insId of instructorIds) {
    const ins = db.users.find((u) => u.id === insId && u.role === 'INSTRUCTOR' && u.is_active)
    if (!ins) throw badRequest(`User #${insId} is not an active INSTRUCTOR.`)
  }

  const existingRows = db.course_instructors.filter((ci) => ci.course_id === courseId)
  const targetSet = new Set(instructorIds)
  for (const row of existingRows) {
    if (!targetSet.has(row.instructor_id)) {
      const activeCount = db.enrollments.filter(
        (e) =>
          e.course_id === courseId &&
          ['APPROVED', 'PENDING'].includes(e.enrollment_status) &&
          enrollmentMatchesInstructorSection(e, row.instructor_id, row.id)
      ).length
      if (activeCount > 0) {
        throw conflict(
          `Cannot remove ${getUserFullName(row.instructor_id)} (${row.section_name}) while ${activeCount} active/pending student(s) are assigned to this section. Reassign those students first.`
        )
      }
    }
  }

  const primaryFromAssignments = rawAssignments.find((a: any) => a.is_primary || a.isPrimary)
  const requestedPrimary = Number(
    body?.primary_instructor_id ?? primaryFromAssignments?.instructor_id ?? 0
  )
  const primaryId = instructorIds.includes(requestedPrimary)
    ? requestedPrimary
    : instructorIds[0]

  const sectionNameByInstructor = new Map<number, string>()
  for (const entry of rawAssignments) {
    const iid = Number(entry.instructor_id ?? entry.instructorId)
    const secName = String(entry.section_name ?? entry.sectionName ?? '').trim()
    if (iid > 0 && secName) sectionNameByInstructor.set(iid, secName)
  }

  const existingByInstructor = new Map(existingRows.map((ci) => [ci.instructor_id, ci]))
  const resolvedNames = new Map<number, string>()
  const usedNames = new Set<string>()

  for (const iid of instructorIds) {
    const explicit = sectionNameByInstructor.get(iid)
    const current = existingByInstructor.get(iid)?.section_name
    const candidate = explicit || current
    if (candidate) {
      const key = candidate.toLowerCase()
      if (usedNames.has(key)) {
        throw conflict(`Duplicate section name "${candidate}" within the same course.`)
      }
      usedNames.add(key)
      resolvedNames.set(iid, candidate)
    }
  }
  for (const iid of instructorIds) {
    if (!resolvedNames.has(iid)) {
      const autoName = nextAvailableSectionName(usedNames)
      usedNames.add(autoName.toLowerCase())
      resolvedNames.set(iid, autoName)
    }
  }

  // Delete only removed links; update remaining links in-place so section IDs & join codes persist
  db.course_instructors = db.course_instructors.filter(
    (ci) => ci.course_id !== courseId || targetSet.has(ci.instructor_id)
  )

  const now = new Date().toISOString()
  for (const insId of instructorIds) {
    const existing = existingByInstructor.get(insId)
    const section_name = resolvedNames.get(insId)!
    const is_primary = insId === primaryId
    if (existing) {
      existing.section_name = section_name
      existing.is_primary = is_primary
    } else {
      db.course_instructors.push({
        id: nextId('course_instructors'),
        course_id: courseId,
        instructor_id: insId,
        section_name,
        join_code: generateUniqueSectionJoinCode(),
        is_primary,
        assigned_at: now,
      })
    }
  }

  course.instructor_id = primaryId
  course.updated_at = now

  const sections = getCourseInstructors(courseId, user.role)
  return {
    course_id: courseId,
    instructor_id: primaryId,
    instructors: sections,
    sections,
  }
})
