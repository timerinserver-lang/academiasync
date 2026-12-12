import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type {
  Assignment,
  ClassCOAttainmentMatrix,
  Course,
  CourseAnnouncement,
  CourseIntervention,
  CourseModule,
  CourseOutcome,
  CourseRosterStudent,
  Enrollment,
  EnrollmentStatus,
  StudentCOAttainment,
} from '~/types'

export interface CourseDetail extends Course {
  modules: CourseModule[]
  announcements: CourseAnnouncement[]
  outcomes: CourseOutcome[]
  assignments: Assignment[]
  roster: CourseRosterStudent[]
}

export const useCoursesStore = defineStore('courses', () => {
  const { request } = useApi()

  const courses = ref<Course[]>([])
  const enrollments = ref<Enrollment[]>([])
  const current = ref<CourseDetail | null>(null)
  const currentAssignment = ref<Assignment | null>(null)
  const coAttainment = ref<StudentCOAttainment | null>(null)
  const classMatrix = ref<ClassCOAttainmentMatrix | null>(null)
  const search = ref('')
  const statusFilter = ref<string>('ALL')
  const termFilter = ref<string>('ALL')
  const loading = ref(false)
  const error = ref<string | null>(null)

  const filtered = computed(() => {
    const q = search.value.trim().toLowerCase()
    return courses.value.filter((c) => {
      const instructorNames = [
        c.instructor_name || '',
        ...(c.instructors || []).map((i) => i.name),
      ]
        .join(' ')
        .toLowerCase()
      const matchesText =
        !q ||
        c.course_code.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        instructorNames.includes(q)
      const matchesStatus =
        statusFilter.value === 'ALL' || c.enrollment_status === statusFilter.value
      const matchesTerm =
        termFilter.value === 'ALL' || (c.academic_term || '') === termFilter.value
      return matchesText && matchesStatus && matchesTerm
    })
  })

  const availableTerms = computed(() =>
    [...new Set(courses.value.map((c) => c.academic_term).filter((t): t is string => Boolean(t)))]
  )

  const enrolledCourses = computed(() =>
    courses.value.filter((c) => c.enrollment_status === 'APPROVED')
  )

  const pendingCourses = computed(() =>
    courses.value.filter((c) => c.enrollment_status === 'PENDING')
  )

  async function fetchCourses() {
    loading.value = true
    error.value = null
    try {
      courses.value = await request<Course[]>('/courses')
    } catch (err) {
      error.value = extractApiError(err)[0]
    } finally {
      loading.value = false
    }
  }

  async function fetchEnrollments(courseId?: number) {
    enrollments.value = await request<Enrollment[]>('/enrollments', {
      query: courseId ? { course_id: courseId } : undefined,
    })
  }

  async function fetchCourse(courseId: number, sectionId?: number | null) {
    loading.value = true
    error.value = null
    try {
      current.value = await request<CourseDetail>(`/courses/${courseId}`, {
        query: sectionId ? { section_id: sectionId } : undefined,
      })
    } catch (err) {
      current.value = null
      error.value = extractApiError(err)[0]
    } finally {
      loading.value = false
    }
  }

  async function fetchAssignment(assignmentId: number) {
    loading.value = true
    error.value = null
    try {
      currentAssignment.value = await request<Assignment>(`/assignments/${assignmentId}`)
    } catch (err) {
      error.value = extractApiError(err)[0]
    } finally {
      loading.value = false
    }
  }

  async function fetchCOAttainment(courseId: number, studentId: number) {
    coAttainment.value = await request<StudentCOAttainment>(
      `/courses/${courseId}/students/${studentId}/co-attainment`
    )
    return coAttainment.value
  }

  async function fetchClassCOAttainment(courseId: number, sectionId?: number | null) {
    classMatrix.value = await request<ClassCOAttainmentMatrix>(
      `/courses/${courseId}/co-attainment-matrix`,
      { query: sectionId ? { section_id: sectionId } : undefined }
    )
    return classMatrix.value
  }

  async function createCourse(payload: {
    course_code: string
    title: string
    description?: string
    academic_term?: string
    instructor_id?: number
    instructor_ids?: number[]
    section_name?: string
    section_names?: Record<number, string>
    assignments?: { instructor_id: number; section_name?: string; is_primary?: boolean }[]
  }) {
    const created = await request<Course>('/courses', { method: 'POST', body: payload })
    await fetchCourses()
    return created
  }

  async function updateCourse(
    courseId: number,
    payload: {
      course_code?: string
      title?: string
      description?: string | null
      academic_term?: string
      regenerate_join_code?: boolean
      section_id?: number
    }
  ) {
    const updated = await request<Course>(`/courses/${courseId}`, {
      method: 'PATCH',
      body: payload,
    })
    await fetchCourses()
    if (current.value?.id === courseId) {
      await fetchCourse(courseId, payload.section_id ?? current.value.section_id)
    }
    return updated
  }

  async function requestEnrollment(courseId: number, studentId?: number, sectionId?: number) {
    const res = await request<Enrollment>('/enrollments', {
      method: 'POST',
      body: {
        course_id: courseId,
        ...(studentId ? { student_id: studentId } : {}),
        ...(sectionId ? { section_id: sectionId } : {}),
      },
    })
    await fetchCourses()
    if (current.value?.id === courseId) {
      await fetchCourse(courseId)
    }
    return res
  }

  async function assignEnrollmentSection(enrollmentId: number, sectionId: number) {
    const res = await request<Enrollment>(`/enrollments/${enrollmentId}/section`, {
      method: 'PATCH',
      body: { section_id: sectionId },
    })
    if (current.value) {
      await fetchCourse(current.value.id)
    }
    await fetchCourses()
    return res
  }

  async function joinByCode(joinCode: string) {
    const res = await request<Enrollment>('/enrollments/join-code', {
      method: 'POST',
      body: { join_code: joinCode },
    })
    await fetchCourses()
    if (current.value?.id === res.course_id) {
      await fetchCourse(res.course_id)
    }
    return res
  }

  async function updateEnrollmentStatus(
    enrollmentId: number,
    enrollment_status: EnrollmentStatus,
    status_reason?: string
  ) {
    const res = await request<Enrollment>(`/enrollments/${enrollmentId}/approve`, {
      method: 'PATCH',
      body: { enrollment_status, ...(status_reason ? { status_reason } : {}) },
    })
    if (current.value) {
      await fetchCourse(current.value.id)
    }
    await fetchCourses()
    return res
  }

  async function withdrawEnrollment(enrollmentId: number, status_reason?: string) {
    const res = await request<Enrollment>(`/enrollments/${enrollmentId}/withdraw`, {
      method: 'PATCH',
      body: { ...(status_reason ? { status_reason } : {}) },
    })
    await fetchCourses()
    if (current.value) {
      await fetchCourse(current.value.id)
    }
    return res
  }

  async function recordFinalGrade(
    enrollmentId: number,
    payload: { status: 'GRADED' | 'INC'; finalGrade?: number | null; gradeRemarks?: string }
  ) {
    const res = await request<Enrollment>(`/enrollments/${enrollmentId}/final-grade`, {
      method: 'PATCH',
      body: payload,
    })
    if (current.value) {
      await fetchCourse(current.value.id)
    }
    await fetchCourses()
    return res
  }

  async function assignInstructor(
    courseId: number,
    instructorId: number,
    isPrimary = false,
    sectionName?: string
  ) {
    const res = await request(`/courses/${courseId}/instructors`, {
      method: 'POST',
      body: {
        instructor_id: instructorId,
        is_primary: isPrimary,
        ...(sectionName ? { section_name: sectionName } : {}),
      },
    })
    await fetchCourses()
    if (current.value?.id === courseId) await fetchCourse(courseId)
    return res
  }

  async function removeInstructor(courseId: number, instructorId: number) {
    const res = await request(`/courses/${courseId}/instructors/${instructorId}`, {
      method: 'DELETE',
    })
    await fetchCourses()
    if (current.value?.id === courseId) await fetchCourse(courseId)
    return res
  }

  async function syncCourseInstructors(
    courseId: number,
    payload: {
      instructor_ids?: number[]
      primary_instructor_id?: number
      assignments?: { id?: number; instructor_id: number; section_name?: string; is_primary?: boolean }[]
      sections?: { id?: number; instructor_id: number; section_name: string; is_primary?: boolean }[]
    }
  ) {
    const res = await request(`/courses/${courseId}/instructors`, {
      method: 'PUT',
      body: payload,
    })
    await fetchCourses()
    if (current.value?.id === courseId) await fetchCourse(courseId, current.value.section_id)
    return res
  }

  async function syncInstructorCourses(
    instructorId: number,
    payload: {
      course_ids: number[]
      primary_course_ids: number[]
      section_names?: Record<number, string>
      assignments?: { course_id: number; section_name?: string; is_primary?: boolean }[]
    }
  ) {
    const res = await request(`/users/${instructorId}/courses`, {
      method: 'PUT',
      body: payload,
    })
    await fetchCourses()
    if (current.value) await fetchCourse(current.value.id)
    return res
  }

  async function createModule(
    courseId: number,
    payload: { title: string; summary?: string; sequence_order?: number; is_published?: boolean; section_id?: number | null }
  ) {
    const sectionId = payload.section_id ?? current.value?.section_id ?? undefined
    const res = await request<CourseModule>(`/courses/${courseId}/modules`, {
      method: 'POST',
      body: { ...payload, ...(sectionId ? { section_id: sectionId } : {}) },
    })
    if (current.value?.id === courseId) await fetchCourse(courseId, sectionId)
    return res
  }

  async function updateModule(
    courseId: number,
    moduleId: number,
    payload: { title?: string; summary?: string | null; sequence_order?: number; is_published?: boolean }
  ) {
    const res = await request<CourseModule>(`/courses/${courseId}/modules/${moduleId}`, {
      method: 'PATCH',
      body: payload,
    })
    if (current.value?.id === courseId) await fetchCourse(courseId)
    return res
  }

  async function deleteModule(courseId: number, moduleId: number) {
    await request(`/courses/${courseId}/modules/${moduleId}`, { method: 'DELETE' })
    if (current.value?.id === courseId) await fetchCourse(courseId)
  }

  async function createAnnouncement(
    courseId: number,
    payload: { title: string; content: string; is_pinned?: boolean; section_id?: number | null }
  ) {
    const sectionId = payload.section_id ?? current.value?.section_id ?? undefined
    const res = await request<CourseAnnouncement>(`/courses/${courseId}/announcements`, {
      method: 'POST',
      body: { ...payload, ...(sectionId ? { section_id: sectionId } : {}) },
    })
    if (current.value?.id === courseId) await fetchCourse(courseId, sectionId)
    return res
  }

  async function updateAnnouncement(
    courseId: number,
    annId: number,
    payload: { title?: string; content?: string; is_pinned?: boolean }
  ) {
    const res = await request<CourseAnnouncement>(`/courses/${courseId}/announcements/${annId}`, {
      method: 'PATCH',
      body: payload,
    })
    if (current.value?.id === courseId) await fetchCourse(courseId)
    return res
  }

  async function deleteAnnouncement(courseId: number, annId: number) {
    await request(`/courses/${courseId}/announcements/${annId}`, { method: 'DELETE' })
    if (current.value?.id === courseId) await fetchCourse(courseId)
  }

  async function createOutcome(
    courseId: number,
    payload: {
      co_code: string
      description: string
      target_pct: number
      weight_pct?: number | null
      po_mapping?: string | null
      domain_tag?: string | null
    }
  ) {
    const res = await request<CourseOutcome>(`/courses/${courseId}/outcomes`, {
      method: 'POST',
      body: payload,
    })
    if (current.value?.id === courseId) await fetchCourse(courseId)
    return res
  }

  async function updateOutcome(
    courseId: number,
    coId: number,
    payload: {
      co_code?: string
      description?: string
      target_pct?: number
      weight_pct?: number | null
      po_mapping?: string | null
      domain_tag?: string | null
    }
  ) {
    const res = await request<CourseOutcome>(`/courses/${courseId}/outcomes/${coId}`, {
      method: 'PATCH',
      body: payload,
    })
    if (current.value?.id === courseId) await fetchCourse(courseId)
    return res
  }

  async function deleteOutcome(courseId: number, coId: number) {
    await request(`/courses/${courseId}/outcomes/${coId}`, { method: 'DELETE' })
    if (current.value?.id === courseId) await fetchCourse(courseId)
  }

  async function createAssignment(courseId: number, payload: any) {
    const sectionId = payload?.section_id ?? current.value?.section_id ?? undefined
    const res = await request<Assignment>(`/courses/${courseId}/assignments`, {
      method: 'POST',
      body: { ...payload, ...(sectionId ? { section_id: sectionId } : {}) },
    })
    if (current.value?.id === courseId) await fetchCourse(courseId, sectionId)
    return res
  }

  async function updateAssignment(assignmentId: number, payload: any) {
    const res = await request<Assignment>(`/assignments/${assignmentId}`, {
      method: 'PATCH',
      body: payload,
    })
    if (current.value) await fetchCourse(current.value.id)
    if (currentAssignment.value?.id === assignmentId) await fetchAssignment(assignmentId)
    return res
  }

  async function deleteAssignment(assignmentId: number) {
    await request(`/assignments/${assignmentId}`, { method: 'DELETE' })
    if (current.value) await fetchCourse(current.value.id)
  }

  async function recordIntervention(
    courseId: number,
    payload: {
      enrollment_id: number
      co_id: number
      intervention_score_pct: number
      passed: boolean
      remarks?: string
    }
  ) {
    const res = await request<CourseIntervention>(`/courses/${courseId}/interventions`, {
      method: 'POST',
      body: payload,
    })
    return res
  }

  return {
    courses,
    enrollments,
    current,
    currentAssignment,
    coAttainment,
    classMatrix,
    search,
    statusFilter,
    termFilter,
    availableTerms,
    loading,
    error,
    filtered,
    enrolledCourses,
    pendingCourses,
    fetchCourses,
    fetchEnrollments,
    fetchCourse,
    fetchAssignment,
    fetchCOAttainment,
    fetchClassCOAttainment,
    createCourse,
    updateCourse,
    requestEnrollment,
    assignEnrollmentSection,
    joinByCode,
    updateEnrollmentStatus,
    withdrawEnrollment,
    recordFinalGrade,
    assignInstructor,
    removeInstructor,
    syncCourseInstructors,
    syncInstructorCourses,
    createModule,
    updateModule,
    deleteModule,
    createAnnouncement,
    updateAnnouncement,
    deleteAnnouncement,
    createOutcome,
    updateOutcome,
    deleteOutcome,
    createAssignment,
    updateAssignment,
    deleteAssignment,
    recordIntervention,
  }
})
