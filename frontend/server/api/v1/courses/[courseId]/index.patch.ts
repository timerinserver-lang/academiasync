import { defineEventHandler, getRouterParam, readBody } from 'h3'
import {
  getDb,
  getUserFullName,
  getCourseInstructors,
  formatCourseSection,
  isCourseInstructor,
  generateJoinCode,
  generateUniqueSectionJoinCode,
  getCourseSectionForInstructor,
} from '~/server/utils/db'
import { requireAuth, notFound, forbidden, badRequest, conflict } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event, ['ADMIN', 'INSTRUCTOR'])
  const courseId = Number(getRouterParam(event, 'courseId'))
  const db = getDb()

  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')
  if (user.role === 'INSTRUCTOR' && !isCourseInstructor(courseId, user.id)) {
    throw forbidden('You can only edit courses you are assigned to.')
  }

  const body = await readBody(event)
  if (user.role === 'ADMIN') {
    if (body?.course_code !== undefined) {
      const nextCode = String(body.course_code).trim().toUpperCase()
      if (nextCode.length < 3 || nextCode.length > 50) {
        throw badRequest('Course code must be between 3 and 50 characters.')
      }
      if (db.courses.some((c) => c.id !== courseId && c.course_code.toUpperCase() === nextCode)) {
        throw conflict(`Course code "${nextCode}" already exists.`)
      }
      course.course_code = nextCode
    }
    if (body?.title !== undefined) {
      const nextTitle = String(body.title).trim()
      if (nextTitle.length < 3 || nextTitle.length > 200) {
        throw badRequest('Course title must be between 3 and 200 characters.')
      }
      course.title = nextTitle
    }
    if (body?.academic_term !== undefined) {
      const nextTerm = String(body.academic_term).trim()
      if (nextTerm) course.academic_term = nextTerm
    }
  }

  if (body?.description !== undefined) {
    course.description = body.description ? String(body.description).trim() : null
  }
  if (body?.regenerate_join_code) {
    if (user.role === 'INSTRUCTOR') {
      const requestedSectionId = body?.section_id ? Number(body.section_id) : undefined
      const mySec = getCourseSectionForInstructor(courseId, user.id, requestedSectionId)
      if (!mySec) {
        throw forbidden('Access denied: this section is handled by another instructor.')
      }
      mySec.join_code = generateUniqueSectionJoinCode()
    } else if (body?.section_id) {
      const sec = db.course_instructors.find(
        (ci) => ci.id === Number(body.section_id) && ci.course_id === courseId
      )
      if (!sec) throw notFound('Target section not found in this course.')
      sec.join_code = generateUniqueSectionJoinCode()
    } else {
      course.join_code = generateJoinCode()
    }
  }
  course.updated_at = new Date().toISOString()

  const instructorProfile = db.profiles.find((p) => p.user_id === course.instructor_id)
  const sections = getCourseInstructors(course.id, user.role)
  const requestedSectionId = body?.section_id ? Number(body.section_id) : undefined
  const ownedSec =
    user.role === 'INSTRUCTOR'
      ? getCourseSectionForInstructor(courseId, user.id, requestedSectionId)
      : null
  const mySection = ownedSec ? formatCourseSection(ownedSec, user.role) : null
  const exposedSections = user.role === 'INSTRUCTOR' && mySection ? [mySection] : sections
  return {
    ...course,
    join_code: mySection?.join_code ?? course.join_code,
    instructor_id: mySection?.instructor_id ?? course.instructor_id,
    instructor_name: mySection?.name ?? getUserFullName(course.instructor_id),
    instructor_title: mySection?.title ?? (instructorProfile?.program_or_title || null),
    instructor_avatar: mySection?.avatar_url ?? (instructorProfile?.avatar_url || null),
    instructors: exposedSections,
    sections: exposedSections,
    my_section: mySection,
    section_id: mySection?.id ?? null,
    section_name: mySection?.section_name ?? null,
  }
})
