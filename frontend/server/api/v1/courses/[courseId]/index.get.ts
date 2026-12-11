import { defineEventHandler, getRouterParam } from 'h3'
import { getDb, getUserFullName, getCourseInstructors } from '~/server/utils/db'
import { requireAuth, notFound } from '~/server/utils/auth'
import type { CourseRosterStudent, RosterStudentStatus } from '~/types'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const courseId = Number(getRouterParam(event, 'courseId'))
  const db = getDb()

  const course = db.courses.find((c) => c.id === courseId)
  if (!course) throw notFound('Course not found.')

  const instructorProfile = db.profiles.find((p) => p.user_id === course.instructor_id)
  const enrollments = db.enrollments.filter((e) => e.course_id === courseId)
  const myEnrollment =
    user.role === 'STUDENT' ? enrollments.find((e) => e.student_id === user.id) : undefined
  const isApprovedStudent =
    user.role !== 'STUDENT' || myEnrollment?.enrollment_status === 'APPROVED'

  const modules = isApprovedStudent
    ? db.course_modules
        .filter((m) => m.course_id === courseId && (user.role !== 'STUDENT' || m.is_published))
        .sort((a, b) => a.sequence_order - b.sequence_order)
    : []

  const announcements = isApprovedStudent
    ? db.course_announcements
        .filter((a) => a.course_id === courseId)
        .sort((a, b) => {
          if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        })
        .map((a) => {
          const author = db.users.find((u) => u.id === a.author_id)
          return {
            ...a,
            author_name: getUserFullName(a.author_id),
            author_role: author?.role,
          }
        })
    : []

  const outcomes = db.course_outcomes
    .filter((co) => co.course_id === courseId)
    .map((co) => ({
      ...co,
      assignment_count: db.assignments.filter((a) => a.co_id === co.id).length,
    }))

  const assignments = isApprovedStudent
    ? db.assignments
        .filter((a) => a.course_id === courseId)
        .map((a) => {
          const co = db.course_outcomes.find((c) => c.id === a.co_id)
          const mod = a.module_id ? db.course_modules.find((m) => m.id === a.module_id) : null
          const rubrics = db.assignment_rubrics.filter((r) => r.assignment_id === a.id)
          const subs = db.submissions.filter((s) => s.assignment_id === a.id)
          const mySub =
            user.role === 'STUDENT' ? subs.find((s) => s.student_id === user.id) || null : null
          return {
            ...a,
            course_code: course.course_code,
            course_title: course.title,
            co_code: co?.co_code,
            co_description: co?.description,
            co_target_pct: co?.target_pct,
            final_weight_pct: co?.weight_pct
              ? Number(((co.weight_pct * a.weight_percentage) / 100).toFixed(2))
              : null,
            module_title: mod?.title || null,
            rubrics,
            my_submission: mySub
              ? {
                  ...mySub,
                  attachments: db.submission_attachments.filter((att) => att.submission_id === mySub.id),
                }
              : null,
            submission_count: subs.length,
            ungraded_count: subs.filter((s) => s.submission_status !== 'GRADED').length,
          }
        })
    : []

  let roster: CourseRosterStudent[] = []
  if (user.role === 'INSTRUCTOR' || user.role === 'ADMIN') {
    const allStudents = db.users.filter(
      (u) => u.role === 'STUDENT' && u.is_active && u.verification_status === 'VERIFIED'
    )
    roster = allStudents.map((stu) => {
      const profile = db.profiles.find((p) => p.user_id === stu.id)
      const enr = enrollments.find((e) => e.student_id === stu.id)
      let status: RosterStudentStatus = 'UNENROLLED'
      let status_label = 'Unenrolled'
      let status_note = 'Not yet enrolled in this course'

      if (enr) {
        status = enr.enrollment_status
        if (enr.enrollment_status === 'APPROVED') {
          status_label = 'Enrolled'
          status_note = 'Active student approved by faculty-in-charge'
        } else if (enr.enrollment_status === 'PENDING') {
          status_label = 'Pending Approval'
          status_note = 'Awaiting faculty-in-charge review'
        } else if (enr.enrollment_status === 'REJECTED') {
          status_label = 'Rejected (Unenrolled)'
          status_note = 'Previous request rejected — eligible to re-enroll'
        } else if (enr.enrollment_status === 'DROPPED') {
          status_label = 'Dropped (Unenrolled)'
          status_note = 'Dropped from course — eligible for re-enrollment'
        } else if (enr.enrollment_status === 'WITHDRAWN') {
          status_label = 'Withdrawn (Unenrolled)'
          status_note = 'Withdrawn from course with approval'
        }
      }

      return {
        student_id: stu.id,
        first_name: profile?.first_name || 'Student',
        last_name: profile?.last_name || '',
        email: stu.email,
        institutional_id: profile?.institutional_id || null,
        department: profile?.department || null,
        program_or_title: profile?.program_or_title || null,
        enrollment_id: enr?.id ?? null,
        status,
        status_label,
        status_note,
        status_reason: enr?.status_reason ?? null,
        enrolled_at: enr?.enrolled_at ?? null,
        faculty_in_charge_name: enr?.faculty_in_charge_id
          ? getUserFullName(enr.faculty_in_charge_id)
          : null,
        final_grade: enr?.final_grade ?? null,
        final_grade_status: enr?.final_grade_status ?? null,
        grade_remarks: enr?.grade_remarks ?? null,
        graded_at: enr?.graded_at ?? null,
      }
    })
  }

  return {
    id: course.id,
    course_code: course.course_code,
    title: course.title,
    description: course.description,
    academic_term: course.academic_term,
    ...(user.role !== 'STUDENT' ? { join_code: course.join_code } : {}),
    instructor_id: course.instructor_id,
    created_at: course.created_at,
    updated_at: course.updated_at,
    instructor_name: getUserFullName(course.instructor_id),
    instructor_title: instructorProfile?.program_or_title || null,
    instructor_avatar: instructorProfile?.avatar_url || null,
    instructors: getCourseInstructors(course.id),
    enrollment_status:
      user.role === 'STUDENT'
        ? myEnrollment
          ? myEnrollment.enrollment_status
          : 'UNENROLLED'
        : undefined,
    enrollment_id: myEnrollment?.id ?? null,
    status_reason: myEnrollment?.status_reason ?? null,
    final_grade: myEnrollment?.final_grade ?? null,
    final_grade_status: myEnrollment?.final_grade_status ?? null,
    grade_remarks: myEnrollment?.grade_remarks ?? null,
    graded_at: myEnrollment?.graded_at ?? null,
    enrolled_count: enrollments.filter((e) => e.enrollment_status === 'APPROVED').length,
    pending_enrollment_count: enrollments.filter((e) => e.enrollment_status === 'PENDING').length,
    modules,
    announcements,
    outcomes,
    assignments,
    roster,
  }
})
