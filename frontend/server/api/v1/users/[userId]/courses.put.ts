import { defineEventHandler, getRouterParam, readBody } from 'h3'
import {
  getDb,
  nextId,
  generateUniqueSectionJoinCode,
  nextAvailableSectionName,
  enrollmentMatchesInstructorSection,
} from '~/server/utils/db'
import { requireAuth, notFound, badRequest, conflict } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  requireAuth(event, ['ADMIN'])
  const userId = Number(getRouterParam(event, 'userId'))
  const body = await readBody(event)
  const db = getDb()

  const instructor = db.users.find((u) => u.id === userId && u.role === 'INSTRUCTOR' && u.is_active)
  if (!instructor) throw notFound('Active instructor not found.')

  const rawAssignments = Array.isArray(body?.assignments) ? body.assignments : []
  const rawCourseIds =
    rawAssignments.length > 0
      ? rawAssignments.map((a: any) => Number(a.course_id ?? a.courseId))
      : Array.isArray(body?.course_ids)
        ? body.course_ids
        : Array.isArray(body?.courseIds)
          ? body.courseIds
          : []
  const courseIds: number[] = [
    ...new Set<number>(rawCourseIds.map(Number).filter((id: number) => Number.isInteger(id) && id > 0)),
  ]

  const rawPrimaryIds = Array.isArray(body?.primary_course_ids)
    ? body.primary_course_ids
    : Array.isArray(body?.primaryCourseIds)
      ? body.primaryCourseIds
      : []
  const primarySet = new Set<number>(rawPrimaryIds.map(Number))
  const sectionNameByCourse = new Map<number, string>()
  if (body?.section_names && typeof body.section_names === 'object') {
    for (const [k, v] of Object.entries(body.section_names)) {
      const val = String(v || '').trim()
      if (val) sectionNameByCourse.set(Number(k), val)
    }
  }
  for (const a of rawAssignments) {
    const cid = Number(a.course_id ?? a.courseId)
    const val = String(a.section_name ?? a.sectionName ?? '').trim()
    if (cid > 0 && val) sectionNameByCourse.set(cid, val)
    if (cid > 0 && (a.is_primary || a.isPrimary)) primarySet.add(cid)
  }

  for (const cid of courseIds) {
    if (!db.courses.some((c) => c.id === cid)) {
      throw badRequest(`Course #${cid} does not exist.`)
    }
  }

  const currentlyAssignedCourses = db.courses.filter(
    (c) =>
      c.instructor_id === userId ||
      db.course_instructors.some((ci) => ci.course_id === c.id && ci.instructor_id === userId)
  )

  for (const course of currentlyAssignedCourses) {
    if (!courseIds.includes(course.id)) {
      const myLinks = db.course_instructors.filter(
        (ci) => ci.course_id === course.id && ci.instructor_id === userId
      )
      const otherLinks = db.course_instructors.filter(
        (ci) => ci.course_id === course.id && ci.instructor_id !== userId
      )
      if (otherLinks.length === 0) {
        throw badRequest(
          `Cannot unassign from ${course.course_code} because every course must have at least one instructor. Assign a replacement instructor first.`
        )
      }
      const activeCount = db.enrollments.filter(
        (e) =>
          e.course_id === course.id &&
          ['APPROVED', 'PENDING'].includes(e.enrollment_status) &&
          myLinks.some((ml) => enrollmentMatchesInstructorSection(e, userId, ml.id))
      ).length
      if (activeCount > 0) {
        throw conflict(
          `Cannot unassign from ${course.course_code} (${myLinks.map((m) => m.section_name).join(', ') || 'assigned section'}) while ${activeCount} active/pending student(s) remain in that section. Reassign those students first.`
        )
      }
    }
  }

  const resolvedSectionNames = new Map<number, string>()
  for (const cid of courseIds) {
    const courseLinks = db.course_instructors.filter((ci) => ci.course_id === cid)
    const existing = courseLinks.find((ci) => ci.instructor_id === userId)
    const otherNames = courseLinks
      .filter((ci) => ci.instructor_id !== userId)
      .map((ci) => ci.section_name)
    const requestedName = sectionNameByCourse.get(cid)
    if (
      requestedName &&
      otherNames.some((n) => n.trim().toLowerCase() === requestedName.toLowerCase())
    ) {
      throw conflict(`Section "${requestedName}" is already assigned to another instructor in this course.`)
    }
    resolvedSectionNames.set(
      cid,
      requestedName || existing?.section_name || nextAvailableSectionName(otherNames)
    )
  }

  const now = new Date().toISOString()

  for (const course of currentlyAssignedCourses) {
    if (!courseIds.includes(course.id)) {
      db.course_instructors = db.course_instructors.filter(
        (ci) => !(ci.course_id === course.id && ci.instructor_id === userId)
      )
      if (course.instructor_id === userId) {
        const nextPrimary = db.course_instructors.find((ci) => ci.course_id === course.id)
        if (nextPrimary) {
          nextPrimary.is_primary = true
          course.instructor_id = nextPrimary.instructor_id
          course.updated_at = now
        }
      }
    }
  }

  for (const cid of courseIds) {
    const course = db.courses.find((c) => c.id === cid)!
    const courseLinks = db.course_instructors.filter((ci) => ci.course_id === cid)
    const existing = courseLinks.find((ci) => ci.instructor_id === userId)
    const wantsPrimary = primarySet.has(cid) || courseLinks.length === 0
    const section_name = resolvedSectionNames.get(cid)!

    if (wantsPrimary) {
      courseLinks.forEach((ci) => {
        ci.is_primary = false
      })
      course.instructor_id = userId
      course.updated_at = now
    }

    if (!existing) {
      db.course_instructors.push({
        id: nextId('course_instructors'),
        course_id: cid,
        instructor_id: userId,
        section_name,
        join_code: generateUniqueSectionJoinCode(),
        is_primary: wantsPrimary,
        assigned_at: now,
      })
    } else {
      existing.section_name = section_name
      if (wantsPrimary) existing.is_primary = true
    }
  }

  const updatedLinks = db.course_instructors
    .filter((ci) => ci.instructor_id === userId)
    .sort((a, b) => a.course_id - b.course_id)
    .map((ci) => {
      const course = db.courses.find((c) => c.id === ci.course_id)
      return {
        course_id: ci.course_id,
        course_code: course?.course_code || '',
        title: course?.title || '',
        section_id: ci.id,
        section_name: ci.section_name,
        join_code: ci.join_code,
        is_primary: ci.is_primary,
      }
    })

  return {
    instructor_id: userId,
    assigned_courses: updatedLinks,
  }
})
