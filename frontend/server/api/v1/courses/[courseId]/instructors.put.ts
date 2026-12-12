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

  const existingRows = db.course_instructors.filter((ci) => ci.course_id === courseId)

  // Support section-centric payload (`sections`: 1 Section -> 1 Course, allowing multiple sections per instructor)
  // while preserving backward compatibility with `assignments` / `instructor_ids`.
  type NormalizedSection = {
    id?: number
    section_name: string
    instructor_id: number
    is_primary: boolean
  }

  let targetSections: NormalizedSection[] = []
  if (Array.isArray(body?.sections) && body.sections.length > 0) {
    targetSections = body.sections.map((s: any) => ({
      id: s.id ? Number(s.id) : undefined,
      section_name: String(s.section_name ?? s.sectionName ?? '').trim(),
      instructor_id: Number(s.instructor_id ?? s.instructorId),
      is_primary: Boolean(s.is_primary ?? s.isPrimary),
    }))
  } else {
    const rawAssignments = Array.isArray(body?.assignments) ? body.assignments : []
    const rawIds =
      rawAssignments.length > 0
        ? rawAssignments.map((a: any) => Number(a.instructor_id ?? a.instructorId))
        : Array.isArray(body?.instructor_ids)
          ? body.instructor_ids
          : []
    const uniqueIds: number[] = [
      ...new Set<number>(rawIds.map((id: any) => Number(id)).filter((id: number) => id > 0)),
    ]
    const requestedPrimary = Number(
      body?.primary_instructor_id ??
        rawAssignments.find((a: any) => a.is_primary || a.isPrimary)?.instructor_id ??
        0
    )
    const primaryId = uniqueIds.includes(requestedPrimary) ? requestedPrimary : uniqueIds[0]
    targetSections = uniqueIds.map((iid) => {
      const assignment = rawAssignments.find((a: any) => Number(a.instructor_id ?? a.instructorId) === iid)
      const existing = existingRows.find((ci) => ci.instructor_id === iid)
      return {
        id: assignment?.id ? Number(assignment.id) : existing?.id,
        section_name: String(assignment?.section_name ?? assignment?.sectionName ?? existing?.section_name ?? '').trim(),
        instructor_id: iid,
        is_primary: iid === primaryId,
      }
    })
  }

  if (targetSections.length === 0) {
    throw badRequest('At least one section with an assigned instructor is required for the course.')
  }

  for (const s of targetSections) {
    if (!s.instructor_id) throw badRequest('Every section must specify a valid instructor_id.')
    const ins = db.users.find(
      (u) => u.id === s.instructor_id && u.role === 'INSTRUCTOR' && u.is_active
    )
    if (!ins) throw badRequest(`User #${s.instructor_id} is not an active INSTRUCTOR.`)
  }

  const usedNames = new Set<string>()
  for (const s of targetSections) {
    if (s.section_name) {
      const key = s.section_name.toLowerCase()
      if (usedNames.has(key)) {
        throw conflict(`Duplicate section name "${s.section_name}" within the same course.`)
      }
      usedNames.add(key)
    }
  }
  for (const s of targetSections) {
    if (!s.section_name) {
      const autoName = nextAvailableSectionName(usedNames)
      usedNames.add(autoName.toLowerCase())
      s.section_name = autoName
    }
  }

  const keptExistingIds = new Set<number>(
    targetSections.map((s) => s.id).filter((id): id is number => Boolean(id))
  )
  for (const row of existingRows) {
    if (!keptExistingIds.has(row.id)) {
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

  let primaryIndex = targetSections.findIndex((s) => s.is_primary)
  if (primaryIndex === -1) primaryIndex = 0
  targetSections = targetSections.map((s, idx) => ({ ...s, is_primary: idx === primaryIndex }))
  const primaryId = targetSections[primaryIndex].instructor_id

  const existingById = new Map(existingRows.map((ci) => [ci.id, ci]))
  db.course_instructors = db.course_instructors.filter(
    (ci) => ci.course_id !== courseId || keptExistingIds.has(ci.id)
  )

  const now = new Date().toISOString()
  for (const s of targetSections) {
    const existing = s.id ? existingById.get(s.id) : undefined
    if (existing) {
      const previousInstructorId = existing.instructor_id
      existing.section_name = s.section_name
      existing.instructor_id = s.instructor_id
      existing.is_primary = s.is_primary
      if (previousInstructorId !== s.instructor_id) {
        for (const enr of db.enrollments) {
          if (enr.course_id === courseId && enr.section_id === existing.id) {
            enr.faculty_in_charge_id = s.instructor_id
          }
        }
      }
    } else {
      db.course_instructors.push({
        id: nextId('course_instructors'),
        course_id: courseId,
        instructor_id: s.instructor_id,
        section_name: s.section_name,
        join_code: generateUniqueSectionJoinCode(),
        is_primary: s.is_primary,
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
