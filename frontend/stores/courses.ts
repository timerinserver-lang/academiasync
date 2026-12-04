import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type {
  Assignment,
  Course,
  CourseAnnouncement,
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
  const search = ref('')
  const statusFilter = ref<string>('ALL')
  const loading = ref(false)
  const error = ref<string | null>(null)

  const filtered = computed(() => {
    const q = search.value.trim().toLowerCase()
    return courses.value.filter((c) => {
      const matchesText =
        !q ||
        c.course_code.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        (c.instructor_name || '').toLowerCase().includes(q)
      const matchesStatus =
        statusFilter.value === 'ALL' || c.enrollment_status === statusFilter.value
      return matchesText && matchesStatus
    })
  })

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

  async function fetchCourse(courseId: number) {
    loading.value = true
    error.value = null
    try {
      current.value = await request<CourseDetail>(`/courses/${courseId}`)
    } catch (err) {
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

  async function createCourse(payload: {
    course_code: string
    title: string
    description?: string
    instructor_id?: number
  }) {
    const created = await request<Course>('/courses', { method: 'POST', body: payload })
    await fetchCourses()
    return created
  }

  async function requestEnrollment(courseId: number, studentId?: number) {
    const res = await request<Enrollment>('/enrollments', {
      method: 'POST',
      body: { course_id: courseId, ...(studentId ? { student_id: studentId } : {}) },
    })
    await fetchCourses()
    if (current.value?.id === courseId) {
      await fetchCourse(courseId)
    }
    return res
  }

  async function updateEnrollmentStatus(enrollmentId: number, enrollment_status: EnrollmentStatus) {
    const res = await request<Enrollment>(`/enrollments/${enrollmentId}/approve`, {
      method: 'PATCH',
      body: { enrollment_status },
    })
    if (current.value) {
      await fetchCourse(current.value.id)
    }
    await fetchCourses()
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

  async function createModule(
    courseId: number,
    payload: { title: string; summary?: string; sequence_order?: number; is_published?: boolean }
  ) {
    const res = await request<CourseModule>(`/courses/${courseId}/modules`, {
      method: 'POST',
      body: payload,
    })
    if (current.value?.id === courseId) await fetchCourse(courseId)
    return res
  }

  async function createAnnouncement(
    courseId: number,
    payload: { title: string; content: string; is_pinned?: boolean }
  ) {
    const res = await request<CourseAnnouncement>(`/courses/${courseId}/announcements`, {
      method: 'POST',
      body: payload,
    })
    if (current.value?.id === courseId) await fetchCourse(courseId)
    return res
  }

  async function createOutcome(
    courseId: number,
    payload: { co_code: string; description: string; target_pct: number }
  ) {
    const res = await request<CourseOutcome>(`/courses/${courseId}/outcomes`, {
      method: 'POST',
      body: payload,
    })
    if (current.value?.id === courseId) await fetchCourse(courseId)
    return res
  }

  async function createAssignment(courseId: number, payload: any) {
    const res = await request<Assignment>(`/courses/${courseId}/assignments`, {
      method: 'POST',
      body: payload,
    })
    if (current.value?.id === courseId) await fetchCourse(courseId)
    return res
  }

  return {
    courses,
    enrollments,
    current,
    currentAssignment,
    coAttainment,
    search,
    statusFilter,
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
    createCourse,
    requestEnrollment,
    updateEnrollmentStatus,
    recordFinalGrade,
    createModule,
    createAnnouncement,
    createOutcome,
    createAssignment,
  }
})
