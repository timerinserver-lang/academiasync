import { defineEventHandler } from 'h3'
import {
  getDb,
  getUserFullName,
  getCourseInstructors,
  getInstructorSectionsForCourse,
  formatCourseSection,
  enrollmentMatchesInstructorSection,
} from '~/server/utils/db'
import { requireAuth } from '~/server/utils/auth'
import {
  computeCsuGradingSummary,
  computeWeightedCoScore,
  getDefaultCoWeight,
} from '~/utils/csuGrading'
import type { RosterStudentStatus } from '~/types'

export default defineEventHandler((event) => {
  const user = requireAuth(event)
  const db = getDb()

  return db.courses.flatMap((c) => {
    const instructorProfile = db.profiles.find((p) => p.user_id === c.instructor_id)
    const courseEnrollments = db.enrollments.filter((e) => e.course_id === c.id)
    const courseOutcomes = db.course_outcomes.filter((co) => co.course_id === c.id)

    // Google Classroom model: instructors only see their own sections (1 classroom card per owned section)
    if (user.role === 'INSTRUCTOR') {
      const ownedSections = getInstructorSectionsForCourse(c.id, user.id)
      return ownedSections.map((sec) => {
        const formatted = formatCourseSection(sec, user.role)
        const secEnrollments = courseEnrollments.filter((e) =>
          enrollmentMatchesInstructorSection(e, user.id, sec.id)
        )
        const secAssignments = db.assignments.filter(
          (a) => a.course_id === c.id && (a.section_id === sec.id || (!a.section_id && sec.is_primary))
        )
        return {
          id: c.id,
          course_code: c.course_code,
          title: c.title,
          description: c.description,
          academic_term: c.academic_term,
          instructor_id: sec.instructor_id,
          created_at: c.created_at,
          updated_at: c.updated_at,
          join_code: sec.join_code,
          instructor_name: formatted.name,
          instructor_title: formatted.title,
          instructor_avatar: formatted.avatar_url,
          instructors: [formatted],
          sections: [formatted],
          my_section: formatted,
          assignment_count: secAssignments.length,
          enrolled_count: secEnrollments.filter((e) => e.enrollment_status === 'APPROVED').length,
          pending_enrollment_count: secEnrollments.filter((e) => e.enrollment_status === 'PENDING').length,
          co_count: courseOutcomes.length,
          co_attainment_pct: null,
          co_attained_count: 0,
          enrollment_status: undefined,
          enrollment_id: null,
          section_id: sec.id,
          section_name: sec.section_name,
          status_reason: null,
          final_grade: null,
          final_grade_status: null,
          grade_remarks: null,
          graded_at: null,
        }
      })
    }

    const myEnrollment =
      user.role === 'STUDENT'
        ? courseEnrollments.find((e) => e.student_id === user.id)
        : undefined

    const enrollment_status: RosterStudentStatus | undefined =
      user.role === 'STUDENT'
        ? myEnrollment
          ? myEnrollment.enrollment_status
          : 'UNENROLLED'
        : undefined

    const sections = getCourseInstructors(c.id, user.role)
    const myStudentSection =
      user.role === 'STUDENT' && myEnrollment
        ? sections.find(
            (s) =>
              s.id === myEnrollment.section_id ||
              s.instructor_id === myEnrollment.faculty_in_charge_id
          ) || null
        : null

    let co_attainment_pct: number | null = null
    let co_attained_count = 0
    if (user.role === 'STUDENT' && enrollment_status === 'APPROVED' && courseOutcomes.length > 0 && myEnrollment) {
      const targetSectionId = myStudentSection?.id ?? myEnrollment.section_id ?? null
      const outcomeSummaries = courseOutcomes.map((co, idx) => {
        const coAssigns = db.assignments.filter(
          (a) =>
            a.course_id === c.id &&
            a.co_id === co.id &&
            (!targetSectionId || a.section_id === targetSectionId || !a.section_id)
        )
        const mapped = coAssigns.map((a) => {
          const sub = db.submissions.find(
            (s) => s.assignment_id === a.id && s.student_id === user.id
          )
          return {
            raw_score: sub?.raw_score ?? null,
            max_score: a.max_score,
            weight_percentage: a.weight_percentage,
            submission_status: sub ? sub.submission_status : 'NOT_SUBMITTED',
          }
        })
        const co_score_pct = computeWeightedCoScore(mapped)
        const attained = co_score_pct !== null && co_score_pct >= co.target_pct
        const intv = db.course_interventions.find(
          (iv) => iv.enrollment_id === myEnrollment.id && iv.co_id === co.id
        )
        const effective = attained || Boolean(intv?.passed)
        if (effective) co_attained_count++
        return {
          co_score_pct,
          attained,
          intervention_passed: Boolean(intv?.passed),
          co_weight_pct: co.weight_pct ?? getDefaultCoWeight(idx, courseOutcomes.length),
        }
      })
      const csu = computeCsuGradingSummary(outcomeSummaries)
      co_attainment_pct =
        csu.weighted_average_pct !== null ? Math.round(csu.weighted_average_pct) : null
    }

    const displayInstructor =
      myStudentSection ||
      (myEnrollment?.faculty_in_charge_id
        ? {
            instructor_id: myEnrollment.faculty_in_charge_id,
            name: getUserFullName(myEnrollment.faculty_in_charge_id),
            title:
              db.profiles.find((p) => p.user_id === myEnrollment.faculty_in_charge_id)
                ?.program_or_title || null,
            avatar_url:
              db.profiles.find((p) => p.user_id === myEnrollment.faculty_in_charge_id)
                ?.avatar_url || null,
          }
        : null)

    const studentSectionId = myStudentSection?.id ?? myEnrollment?.section_id ?? null
    const assignmentCount =
      user.role === 'STUDENT' && enrollment_status === 'APPROVED' && studentSectionId
        ? db.assignments.filter(
            (a) => a.course_id === c.id && (a.section_id === studentSectionId || !a.section_id)
          ).length
        : db.assignments.filter((a) => a.course_id === c.id).length

    const base = {
      id: c.id,
      course_code: c.course_code,
      title: c.title,
      description: c.description,
      academic_term: c.academic_term,
      instructor_id: displayInstructor?.instructor_id ?? c.instructor_id,
      created_at: c.created_at,
      updated_at: c.updated_at,
      ...(user.role !== 'STUDENT' ? { join_code: c.join_code } : {}),
      instructor_name: displayInstructor?.name ?? getUserFullName(c.instructor_id),
      instructor_title: displayInstructor?.title ?? (instructorProfile?.program_or_title || null),
      instructor_avatar: displayInstructor?.avatar_url ?? (instructorProfile?.avatar_url || null),
      instructors: sections,
      sections,
      my_section: user.role === 'STUDENT' ? myStudentSection : null,
      assignment_count: assignmentCount,
      enrolled_count: courseEnrollments.filter((e) => e.enrollment_status === 'APPROVED').length,
      pending_enrollment_count: courseEnrollments.filter((e) => e.enrollment_status === 'PENDING').length,
      co_count: courseOutcomes.length,
      co_attainment_pct,
      co_attained_count,
      enrollment_status,
      enrollment_id: myEnrollment?.id ?? null,
      section_id: studentSectionId,
      section_name: myStudentSection?.section_name ?? null,
      status_reason: myEnrollment?.status_reason ?? null,
      final_grade: myEnrollment?.final_grade ?? null,
      final_grade_status: myEnrollment?.final_grade_status ?? null,
      grade_remarks: myEnrollment?.grade_remarks ?? null,
      graded_at: myEnrollment?.graded_at ?? null,
    }

    return [base]
  })
})
