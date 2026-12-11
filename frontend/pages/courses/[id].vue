<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useCoursesStore } from '~/stores/courses'
import { getDefaultCoDomain, getDefaultCoWeight } from '~/utils/csuGrading'
import type { AssignmentCategory, CourseRosterStudent, EnrollmentStatus, RosterStudentStatus } from '~/types'

definePageMeta({ middleware: ['auth'] })

const auth = useAuthStore()
const coursesStore = useCoursesStore()
const toast = useToast()
const route = useRoute()

const courseId = computed(() => Number(route.params.id))
const activeTab = ref<string>(String(route.query.tab || 'assignments'))

const tabLabels: Record<string, string> = {
  assignments: 'Assignments',
  outcomes: 'Outcomes',
  attainment: 'CO Report',
  modules: 'Modules',
  announcements: 'Announcements',
  roster: 'Roster',
}

const showAssignModal = ref(false)

const canManage = computed(() => {
  if (!coursesStore.current || !auth.user) return false
  if (auth.isAdmin) return true
  if (auth.isInstructor) {
    return (
      coursesStore.current.instructor_id === auth.user.id ||
      Boolean(coursesStore.current.instructors?.some((i) => i.instructor_id === auth.user?.id))
    )
  }
  return false
})

// Roster filtering, search & bulk selection
const rosterFilter = ref<'ALL' | 'ENROLLED_GROUP' | 'UNENROLLED_GROUP' | RosterStudentStatus>('ALL')
const rosterSearch = ref('')
const selectedRosterIds = ref<number[]>([])
const bulkBusy = ref(false)

// Destructive action confirmation modal
const confirmModal = reactive<{
  open: boolean
  title: string
  message: string
  actionLabel: string
  enrollmentId: number | null
  targetStatus: EnrollmentStatus | null
  studentName: string
  reason: string
}>({
  open: false,
  title: '',
  message: '',
  actionLabel: 'Confirm',
  enrollmentId: null,
  targetStatus: null,
  studentName: '',
  reason: '',
})

// Course-level Final Grade / INC modal (Endpoint #29: PATCH /enrollments/:id/final-grade)
const finalGradeModal = reactive<{
  open: boolean
  enrollmentId: number | null
  studentName: string
  status: 'GRADED' | 'INC'
  finalGrade: string
  gradeRemarks: string
  saving: boolean
  errors: string[]
}>({
  open: false,
  enrollmentId: null,
  studentName: '',
  status: 'GRADED',
  finalGrade: '1.75',
  gradeRemarks: '',
  saving: false,
  errors: [],
})

function openFinalGradeModal(stu: CourseRosterStudent) {
  finalGradeModal.open = true
  finalGradeModal.enrollmentId = stu.enrollment_id
  finalGradeModal.studentName = `${stu.first_name} ${stu.last_name}`
  finalGradeModal.status = stu.final_grade_status || 'GRADED'
  finalGradeModal.finalGrade = stu.final_grade ? String(stu.final_grade) : '1.75'
  finalGradeModal.gradeRemarks = stu.grade_remarks || ''
  finalGradeModal.errors = []
}

async function submitFinalGrade() {
  if (!finalGradeModal.enrollmentId) return
  finalGradeModal.errors = []
  finalGradeModal.saving = true
  try {
    await coursesStore.recordFinalGrade(finalGradeModal.enrollmentId, {
      status: finalGradeModal.status,
      finalGrade: finalGradeModal.status === 'GRADED' ? Number(finalGradeModal.finalGrade) : undefined,
      gradeRemarks: finalGradeModal.gradeRemarks.trim() || undefined,
    })
    finalGradeModal.open = false
    toast.success(`Course final grade (${finalGradeModal.status}) recorded for ${finalGradeModal.studentName}.`)
  } catch (err) {
    finalGradeModal.errors = extractApiError(err)
  } finally {
    finalGradeModal.saving = false
  }
}

const selectedStudentId = ref<number | null>(null)
const actionErr = ref<string[]>([])
const busyId = ref<number | null>(null)

// Creation Modals
const showModuleModal = ref(false)
const showAnnModal = ref(false)
const showCOModal = ref(false)
const showAssignmentModal = ref(false)

const moduleForm = reactive({ title: '', summary: '', sequence_order: 1, is_published: true })
const annForm = reactive({ title: '', content: '', is_pinned: false })
const coForm = reactive({
  co_code: '',
  description: '',
  target_pct: 60,
  weight_pct: '' as string | number,
  po_mapping: '',
  domain_tag: 'C/P/A',
})
const assignmentForm = reactive({
  title: '',
  description: '',
  co_id: 0,
  module_id: '' as string | number,
  category: 'LABORATORY' as AssignmentCategory,
  domain_tag: 'C/P',
  max_score: 100,
  passing_score: 60,
  weight_percentage: 25,
  due_date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16),
  rubrics: [
    { criterion_title: 'Technical Accuracy & Implementation', criterion_desc: 'Meets all functional and architectural requirements.', max_points: 50 },
    { criterion_title: 'Code Quality & Documentation', criterion_desc: 'Clean, modular, and well-documented deliverables.', max_points: 50 },
  ],
})

const modalErr = ref<string[]>([])
const submittingModal = ref(false)

async function loadAll() {
  await coursesStore.fetchCourse(courseId.value)
  const c = coursesStore.current
  if (c) {
    moduleForm.sequence_order = (c.modules?.length || 0) + 1
    if (c.outcomes?.length && !assignmentForm.co_id) {
      assignmentForm.co_id = c.outcomes[0].id
    }
    if (auth.isStudent && auth.user) {
      await coursesStore.fetchCOAttainment(c.id, auth.user.id).catch(() => {})
    } else if (c.roster?.length) {
      const firstEnrolled = c.roster.find((r) => r.status === 'APPROVED') || c.roster[0]
      if (firstEnrolled) {
        selectedStudentId.value = firstEnrolled.student_id
        await coursesStore.fetchCOAttainment(c.id, firstEnrolled.student_id).catch(() => {})
      }
    }
  }
}

onMounted(loadAll)
watch(courseId, loadAll)

async function onSelectStudentCO(studentId: number) {
  selectedStudentId.value = studentId
  await coursesStore.fetchCOAttainment(courseId.value, studentId)
}

const filteredRoster = computed(() => {
  const list = coursesStore.current?.roster || []
  const q = rosterSearch.value.trim().toLowerCase()

  return list.filter((r) => {
    let matchesStatus = true
    if (rosterFilter.value === 'ENROLLED_GROUP') {
      matchesStatus = r.status === 'APPROVED' || r.status === 'PENDING'
    } else if (rosterFilter.value === 'UNENROLLED_GROUP') {
      matchesStatus = r.status === 'UNENROLLED' || r.status === 'DROPPED' || r.status === 'REJECTED'
    } else if (rosterFilter.value !== 'ALL') {
      matchesStatus = r.status === rosterFilter.value
    }

    const matchesSearch =
      !q ||
      `${r.first_name} ${r.last_name}`.toLowerCase().includes(q) ||
      (r.institutional_id || '').toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      (r.program_or_title || '').toLowerCase().includes(q)

    return matchesStatus && matchesSearch
  })
})

const unenrolledCount = computed(() =>
  (coursesStore.current?.roster || []).filter(
    (r) => r.status === 'UNENROLLED' || r.status === 'DROPPED' || r.status === 'REJECTED'
  ).length
)

const allVisibleSelected = computed(
  () =>
    filteredRoster.value.length > 0 &&
    filteredRoster.value.every((s) => selectedRosterIds.value.includes(s.student_id))
)

function toggleSelectAll() {
  if (allVisibleSelected.value) {
    selectedRosterIds.value = []
  } else {
    selectedRosterIds.value = filteredRoster.value.map((s) => s.student_id)
  }
}

function toggleStudentSelection(studentId: number) {
  const idx = selectedRosterIds.value.indexOf(studentId)
  if (idx === -1) selectedRosterIds.value.push(studentId)
  else selectedRosterIds.value.splice(idx, 1)
}

const selectedStudents = computed(() =>
  (coursesStore.current?.roster || []).filter((s) => selectedRosterIds.value.includes(s.student_id))
)

const rubricSum = computed(() =>
  assignmentForm.rubrics.reduce((sum, r) => sum + (Number(r.max_points) || 0), 0)
)

function addRubricRow() {
  assignmentForm.rubrics.push({ criterion_title: '', criterion_desc: '', max_points: 10 })
}
function removeRubricRow(idx: number) {
  assignmentForm.rubrics.splice(idx, 1)
}

async function handleStudentRequestEnroll() {
  actionErr.value = []
  try {
    await coursesStore.requestEnrollment(courseId.value)
    toast.success('Enrollment request sent! Awaiting faculty-in-charge approval.')
  } catch (err) {
    actionErr.value = extractApiError(err)
  }
}

function openConfirmDestructive(stu: CourseRosterStudent, status: 'REJECTED' | 'DROPPED') {
  confirmModal.open = true
  confirmModal.enrollmentId = stu.enrollment_id
  confirmModal.targetStatus = status
  confirmModal.studentName = `${stu.first_name} ${stu.last_name}`
  confirmModal.reason = ''
  if (status === 'DROPPED') {
    confirmModal.title = 'Drop Student from Course?'
    confirmModal.message = `This will change ${confirmModal.studentName}'s status to Dropped (Unenrolled). They can be re-enrolled later if needed.`
    confirmModal.actionLabel = 'Confirm Drop'
  } else {
    confirmModal.title = 'Reject Enrollment Request?'
    confirmModal.message = `This will reject ${confirmModal.studentName}'s pending enrollment request and move them to Rejected (Unenrolled).`
    confirmModal.actionLabel = 'Confirm Reject'
  }
}

async function confirmDestructiveAction() {
  if (!confirmModal.enrollmentId || !confirmModal.targetStatus) return
  const enrId = confirmModal.enrollmentId
  const target = confirmModal.targetStatus
  const name = confirmModal.studentName
  confirmModal.open = false
  await handleEnrollStatus(enrId, target, name)
}

async function handleEnrollStatus(enrollmentId: number, status: EnrollmentStatus, studentName?: string) {
  busyId.value = enrollmentId
  actionErr.value = []
  try {
    await coursesStore.updateEnrollmentStatus(enrollmentId, status)
    toast.show(
      `${studentName ? studentName + ' — ' : ''}Enrollment updated to ${status}.`,
      status === 'APPROVED' ? 'success' : 'warning'
    )
  } catch (err) {
    actionErr.value = extractApiError(err)
    toast.error(actionErr.value[0])
  } finally {
    busyId.value = null
  }
}

async function handleDirectEnrollStudent(studentId: number, studentName?: string) {
  busyId.value = studentId
  actionErr.value = []
  try {
    await coursesStore.requestEnrollment(courseId.value, studentId)
    toast.success(`${studentName || 'Student'} has been enrolled (APPROVED) in this course.`)
  } catch (err) {
    actionErr.value = extractApiError(err)
    toast.error(actionErr.value[0])
  } finally {
    busyId.value = null
  }
}

async function handleBulkApproveOrEnroll() {
  if (!selectedStudents.value.length) return
  bulkBusy.value = true
  actionErr.value = []
  let count = 0
  try {
    for (const stu of selectedStudents.value) {
      if (stu.status === 'PENDING' && stu.enrollment_id) {
        await coursesStore.updateEnrollmentStatus(stu.enrollment_id, 'APPROVED')
        count++
      } else if (stu.status === 'UNENROLLED' || stu.status === 'DROPPED' || stu.status === 'REJECTED') {
        await coursesStore.requestEnrollment(courseId.value, stu.student_id)
        count++
      }
    }
    selectedRosterIds.value = []
    if (count > 0) {
      toast.success(`Successfully enrolled/approved ${pluralize(count, 'student')}.`)
    } else {
      toast.info('Selected students are already enrolled.')
    }
  } catch (err) {
    actionErr.value = extractApiError(err)
    toast.error(actionErr.value[0])
  } finally {
    bulkBusy.value = false
  }
}

async function submitModule() {
  modalErr.value = []
  submittingModal.value = true
  try {
    await coursesStore.createModule(courseId.value, { ...moduleForm })
    showModuleModal.value = false
    moduleForm.title = ''
    moduleForm.summary = ''
    toast.success('Course module added.')
  } catch (err) {
    modalErr.value = extractApiError(err)
  } finally {
    submittingModal.value = false
  }
}

async function submitAnnouncement() {
  modalErr.value = []
  submittingModal.value = true
  try {
    await coursesStore.createAnnouncement(courseId.value, { ...annForm })
    showAnnModal.value = false
    annForm.title = ''
    annForm.content = ''
    annForm.is_pinned = false
    toast.success('Announcement published.')
  } catch (err) {
    modalErr.value = extractApiError(err)
  } finally {
    submittingModal.value = false
  }
}

const totalCoWeight = computed(() => {
  const outcomes = coursesStore.current?.outcomes || []
  return Number(
    outcomes
      .reduce(
        (sum, co, idx) => sum + (co.weight_pct ?? getDefaultCoWeight(idx, outcomes.length)),
        0
      )
      .toFixed(2)
  )
})

const syllabusMatrixRows = computed(() => {
  const c = coursesStore.current
  if (!c) return []
  const outcomes = c.outcomes || []
  const rows: {
    id: number
    co_code: string
    co_weight_pct: number
    title: string
    category: string
    task_weight_pct: number
    final_weight_pct: number
    max_score: number
    domain_tag: string
  }[] = []
  outcomes.forEach((co, idx) => {
    const coWeight = co.weight_pct ?? getDefaultCoWeight(idx, outcomes.length)
    const assigns = c.assignments.filter((a) => a.co_id === co.id)
    for (const a of assigns) {
      rows.push({
        id: a.id,
        co_code: co.co_code,
        co_weight_pct: coWeight,
        title: a.title,
        category: a.category,
        task_weight_pct: a.weight_percentage,
        final_weight_pct:
          a.final_weight_pct ?? Number(((coWeight * a.weight_percentage) / 100).toFixed(2)),
        max_score: a.max_score,
        domain_tag: a.domain_tag || co.domain_tag || getDefaultCoDomain(idx),
      })
    }
  })
  return rows
})

function prefillCsuPreset() {
  const existingCount = coursesStore.current?.outcomes?.length || 0
  const presets = [
    {
      co_code: 'CO1',
      weight_pct: 31.25,
      target_pct: 60,
      domain_tag: 'C/P/A',
      po_mapping: 'PO-1: E, PO-2: E, PO-4: E, PO-6: D',
      description:
        'Comprehend and Evaluate the role of database management systems in information technology applications within organizations/industry.',
    },
    {
      co_code: 'CO2',
      weight_pct: 43.75,
      target_pct: 60,
      domain_tag: 'C/P/A',
      po_mapping: 'PO-1: E, PO-2: E, PO-3: E, PO-4: E, PO-6: D',
      description:
        'Demonstrate and Analyze an existing organization/industry process flow to design and implement a more structured database model that matches the standards based under realistic constraints and conditions.',
    },
    {
      co_code: 'CO3',
      weight_pct: 25.0,
      target_pct: 60,
      domain_tag: 'C/P/A',
      po_mapping: 'PO-1: E, PO-2: E, PO-3: E, PO-4: E, PO-6: D',
      description:
        'Construct complex queries including subqueries and join operations, implement triggers, set user authorization & privileges for database security.',
    },
  ]
  const pick = presets[Math.min(existingCount, presets.length - 1)]
  coForm.co_code = pick.co_code
  coForm.weight_pct = pick.weight_pct
  coForm.target_pct = pick.target_pct
  coForm.domain_tag = pick.domain_tag
  coForm.po_mapping = pick.po_mapping
  coForm.description = pick.description
}

async function submitOutcome() {
  modalErr.value = []
  submittingModal.value = true
  try {
    await coursesStore.createOutcome(courseId.value, {
      co_code: coForm.co_code,
      description: coForm.description,
      target_pct: Number(coForm.target_pct),
      weight_pct: coForm.weight_pct !== '' ? Number(coForm.weight_pct) : null,
      po_mapping: coForm.po_mapping.trim() || null,
      domain_tag: coForm.domain_tag || null,
    })
    showCOModal.value = false
    coForm.co_code = ''
    coForm.description = ''
    coForm.target_pct = 60
    coForm.weight_pct = ''
    coForm.po_mapping = ''
    coForm.domain_tag = 'C/P/A'
    toast.success('Course Outcome (CO) defined.')
  } catch (err) {
    modalErr.value = extractApiError(err)
  } finally {
    submittingModal.value = false
  }
}

async function submitAssignment() {
  modalErr.value = []
  if (assignmentForm.rubrics.length > 0 && rubricSum.value !== Number(assignmentForm.max_score)) {
    modalErr.value = [
      `Rubric points sum (${rubricSum.value}) must equal Max Score (${assignmentForm.max_score}).`,
    ]
    return
  }
  submittingModal.value = true
  try {
    await coursesStore.createAssignment(courseId.value, {
      ...assignmentForm,
      module_id: assignmentForm.module_id ? Number(assignmentForm.module_id) : null,
      due_date: new Date(assignmentForm.due_date).toISOString(),
    })
    showAssignmentModal.value = false
    assignmentForm.title = ''
    assignmentForm.description = ''
    toast.success('CO-mapped assignment & rubrics published.')
  } catch (err) {
    modalErr.value = extractApiError(err)
  } finally {
    submittingModal.value = false
  }
}
</script>

<template>
  <div>
    <!-- Dynamic Breadcrumb Trail -->
    <nav class="breadcrumb" aria-label="Breadcrumb">
      <NuxtLink to="/courses">Courses</NuxtLink>
      <template v-if="coursesStore.current">
        <span class="breadcrumb-sep" aria-hidden="true">›</span>
        <span>{{ coursesStore.current.course_code }}</span>
        <span class="breadcrumb-sep" aria-hidden="true">›</span>
        <span class="breadcrumb-current">{{ tabLabels[activeTab] || 'Overview' }}</span>
      </template>
    </nav>

    <SkeletonLoader v-if="coursesStore.loading && !coursesStore.current" variant="rows" :count="4" />
    <AlertBanner v-else-if="coursesStore.error" type="error" :messages="coursesStore.error" />

    <template v-else-if="coursesStore.current">
      <!-- Course Hero Banner -->
      <section class="hero-banner">
        <div class="hero-row">
          <div>
            <div class="flex items-center gap-2 flex-wrap mb-2">
              <span class="badge badge-accent">{{ coursesStore.current.course_code }}</span>
              <StatusBadge
                v-if="coursesStore.current.enrollment_status"
                :status="coursesStore.current.enrollment_status"
              />
            </div>
            <h1>{{ coursesStore.current.title }}</h1>
            <div class="course-faculty-row mt-3">
              <div class="course-faculty-avatar">
                <img
                  v-if="coursesStore.current.instructor_avatar"
                  :src="coursesStore.current.instructor_avatar"
                  :alt="`Portrait of ${coursesStore.current.instructor_name}`"
                  class="faculty-avatar-img"
                />
                <span v-else class="faculty-avatar-fallback">
                  {{ getInitials(coursesStore.current.instructor_name || 'IN') }}
                </span>
              </div>
              <div>
                <div class="fw-700" style="color: #fff">
                  {{
                    coursesStore.current.instructors?.length
                      ? coursesStore.current.instructors.map((i) => i.name).join(', ')
                      : coursesStore.current.instructor_name
                  }}
                </div>
                <div class="text-xs" style="color: rgba(255, 255, 255, 0.85)">
                  {{
                    (coursesStore.current.instructors?.length || 1) > 1
                      ? `${coursesStore.current.instructors?.length} Assigned Instructors`
                      : 'Faculty-in-Charge'
                  }}<span v-if="coursesStore.current.instructor_title"> · {{ coursesStore.current.instructor_title }}</span>
                </div>
              </div>
            </div>
            <p v-if="coursesStore.current.description" class="mt-3 text-sm">
              {{ coursesStore.current.description }}
            </p>
          </div>
          <div class="flex items-center gap-2 flex-wrap">
            <button
              v-if="auth.isStudent && ['UNENROLLED', 'REJECTED', 'DROPPED'].includes(coursesStore.current.enrollment_status || '')"
              type="button"
              class="btn btn-hero"
              @click="handleStudentRequestEnroll"
            >
              Request Enrollment
            </button>
            <button
              v-if="auth.isAdmin"
              type="button"
              class="btn btn-accent"
              @click="showAssignModal = true"
            >
              Manage Instructors ({{ coursesStore.current.instructors?.length || 1 }})
            </button>
            <button
              v-if="canManage"
              type="button"
              class="btn btn-hero"
              @click="modalErr = []; showAssignmentModal = true"
            >
              + New Assignment
            </button>
          </div>
        </div>
      </section>

      <AlertBanner v-if="actionErr.length" type="error" :messages="actionErr" />

      <!-- Compact, Zero-Scrollbar Course Tabs -->
      <div class="tabs-bar" role="tablist" aria-label="Course sections">
        <button
          type="button"
          role="tab"
          class="tab-btn"
          :class="{ 'is-active': activeTab === 'assignments' }"
          @click="activeTab = 'assignments'"
        >
          <span>Assignments</span>
          <span class="tab-count">{{ coursesStore.current.assignments.length }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="tab-btn"
          :class="{ 'is-active': activeTab === 'outcomes' }"
          @click="activeTab = 'outcomes'"
        >
          <span>Outcomes</span>
          <span class="tab-count">{{ coursesStore.current.outcomes.length }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="tab-btn"
          :class="{ 'is-active': activeTab === 'attainment' }"
          @click="activeTab = 'attainment'"
        >
          <span>CO Report</span>
        </button>
        <button
          type="button"
          role="tab"
          class="tab-btn"
          :class="{ 'is-active': activeTab === 'modules' }"
          @click="activeTab = 'modules'"
        >
          <span>Modules</span>
          <span class="tab-count">{{ coursesStore.current.modules.length }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="tab-btn"
          :class="{ 'is-active': activeTab === 'announcements' }"
          @click="activeTab = 'announcements'"
        >
          <span>Announcements</span>
          <span class="tab-count">{{ coursesStore.current.announcements.length }}</span>
        </button>
        <button
          v-if="auth.isInstructor || auth.isAdmin"
          type="button"
          role="tab"
          class="tab-btn"
          :class="{ 'is-active': activeTab === 'roster' }"
          @click="activeTab = 'roster'"
        >
          <span>Roster</span>
          <span class="tab-count">{{ coursesStore.current.roster.length }}</span>
        </button>
      </div>

      <!-- TAB 1: ASSIGNMENTS & RUBRICS -->
      <section v-if="activeTab === 'assignments'" class="stack">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2>CO-Mapped Assignments & Rubrics</h2>
            <p class="text-sm text-muted">Every activity maps directly to a Course Outcome and structured rubric criteria.</p>
          </div>
          <button
            v-if="canManage"
            type="button"
            class="btn btn-primary btn-sm"
            @click="modalErr = []; showAssignmentModal = true"
          >
            + Add Assignment & Rubric
          </button>
        </div>

        <EmptyState
          v-if="!coursesStore.current.assignments.length"
          title="No assignments published yet"
          description="Assignments mapped to Course Outcomes will appear here."
        />

        <article
          v-for="a in coursesStore.current.assignments"
          :key="a.id"
          class="card card-interactive assignment-row"
        >
          <div class="assignment-main">
            <div class="flex items-center gap-2 flex-wrap mb-1">
              <span class="badge badge-brand">{{ a.co_code }}</span>
              <StatusBadge :status="a.category" />
              <span class="text-xs text-muted fw-600">{{ a.weight_percentage }}% of {{ a.co_code }}</span>
              <span v-if="a.module_title" class="text-xs text-muted">· {{ a.module_title }}</span>
            </div>
            <h3>
              <NuxtLink :to="`/assignments/${a.id}`">{{ a.title }}</NuxtLink>
            </h3>
            <p class="text-sm text-muted mt-1">
              Due {{ formatDateTime(a.due_date) }} · Max {{ a.max_score }} pts (Passing: {{ a.passing_score }} pts) ·
              {{ pluralize(a.rubrics?.length || 0, 'rubric criterion', 'rubric criteria') }}
            </p>
          </div>

          <div class="assignment-right">
            <template v-if="auth.isStudent">
              <StatusBadge
                :status="a.my_submission ? a.my_submission.submission_status : isPastDue(a.due_date) ? 'OVERDUE' : 'OPEN'"
              />
              <span v-if="a.my_submission?.raw_score !== null && a.my_submission?.raw_score !== undefined" class="fw-700 text-sm">
                {{ a.my_submission.raw_score }}/{{ a.max_score }} ({{ a.my_submission.percentage_score }}%)
              </span>
              <NuxtLink :to="`/assignments/${a.id}`" class="btn btn-outline btn-sm">
                {{ a.my_submission ? 'View Work' : 'Open & Submit' }}
              </NuxtLink>
            </template>
            <template v-else>
              <span class="badge" :class="a.ungraded_count ? 'badge-warning' : 'badge-success'">
                {{ a.ungraded_count ? `${a.ungraded_count} ungraded` : `${a.submission_count} graded` }}
              </span>
              <NuxtLink :to="`/assignments/${a.id}/grading`" class="btn btn-primary btn-sm">
                {{ auth.isAdmin ? 'Inspect Grading' : 'Grade with Rubric' }}
              </NuxtLink>
            </template>
          </div>
        </article>
      </section>

      <!-- TAB 2: COURSE OUTCOMES (COs) -->
      <section v-if="activeTab === 'outcomes'" class="stack">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h2>Course Outcomes (OBE Syllabus Targets)</h2>
              <span v-if="coursesStore.current.outcomes.length" class="badge badge-slate">
                Total CO Weight: {{ totalCoWeight }}%
              </span>
            </div>
            <p class="text-sm text-muted">Syllabus learning outcomes, PO alignment (I/E/D), and minimum attainment thresholds.</p>
          </div>
          <button
            v-if="canManage"
            type="button"
            class="btn btn-primary btn-sm"
            @click="modalErr = []; showCOModal = true"
          >
            + Define Course Outcome
          </button>
        </div>

        <EmptyState v-if="!coursesStore.current.outcomes.length" title="No Course Outcomes defined yet" />

        <div v-else class="cards-grid">
          <article v-for="(co, idx) in coursesStore.current.outcomes" :key="co.id" class="card">
            <div class="flex items-center justify-between gap-2 flex-wrap mb-2">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="badge badge-brand">{{ co.co_code }}</span>
                <span class="badge badge-slate">
                  Weight: {{ co.weight_pct ?? getDefaultCoWeight(idx, coursesStore.current.outcomes.length) }}%
                </span>
                <span v-if="co.domain_tag" class="badge badge-info">{{ co.domain_tag }}</span>
              </div>
              <span class="badge badge-accent">Target ≥ {{ co.target_pct }}%</span>
            </div>
            <p class="text-sm">{{ co.description }}</p>
            <p v-if="co.po_mapping" class="text-xs text-muted mt-2">
              <strong>PO Mapping:</strong> {{ co.po_mapping }}
            </p>
            <p class="text-xs text-muted mt-2">
              Linked to {{ pluralize(co.assignment_count || 0, 'formative assessment') }}
            </p>
          </article>
        </div>

        <!-- CSU Syllabus CO & Assessment Task Breakdown Matrix -->
        <div v-if="syllabusMatrixRows.length" class="card mt-2">
          <div class="card-header">
            <div>
              <h3>CSU Syllabus CO &amp; Assessment Task Breakdown</h3>
              <p class="text-xs text-muted mt-1">
                Weight distribution across Course Outcomes (F-CID-010 Domain Evaluation: C-Cognitive, P-Psychomotor, A-Affective).
              </p>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>CO</th>
                  <th>CO Wt %</th>
                  <th>Assessment Task</th>
                  <th>Category</th>
                  <th>Task Wt %</th>
                  <th>Final Wt %</th>
                  <th>Max Score</th>
                  <th>C/P/A</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in syllabusMatrixRows" :key="row.id">
                  <td class="cell-nowrap"><span class="badge badge-brand">{{ row.co_code }}</span></td>
                  <td class="text-sm fw-700">{{ row.co_weight_pct }}%</td>
                  <td>
                    <NuxtLink :to="`/assignments/${row.id}`" class="fw-600 text-sm">{{ row.title }}</NuxtLink>
                  </td>
                  <td><StatusBadge :status="row.category" /></td>
                  <td class="text-sm">{{ row.task_weight_pct }}%</td>
                  <td class="text-sm fw-700">{{ row.final_weight_pct }}%</td>
                  <td class="text-sm">{{ row.max_score }} pts</td>
                  <td><span class="badge badge-slate">{{ row.domain_tag }}</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <!-- TAB 3: CO ATTAINMENT REPORT -->
      <section v-if="activeTab === 'attainment'" class="stack">
        <div v-if="(auth.isInstructor || auth.isAdmin) && coursesStore.current.roster.length" class="card">
          <label for="co-student-select" class="form-label">Inspect Student CO Attainment</label>
          <select
            id="co-student-select"
            :value="selectedStudentId"
            class="form-select mt-1"
            style="max-width: 420px"
            @change="onSelectStudentCO(Number(($event.target as HTMLSelectElement).value))"
          >
            <option v-for="s in coursesStore.current.roster" :key="s.student_id" :value="s.student_id">
              {{ s.first_name }} {{ s.last_name }} ({{ s.institutional_id || s.email }}) — {{ s.status_label }}
            </option>
          </select>
        </div>

        <div v-if="coursesStore.coAttainment" class="card">
          <COAttainmentPanel :attainment="coursesStore.coAttainment" />
        </div>
        <EmptyState v-else title="No CO attainment data available yet" />
      </section>

      <!-- TAB 4: COURSE MODULES -->
      <section v-if="activeTab === 'modules'" class="stack">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2>Course Modules</h2>
            <p class="text-sm text-muted">Sequential topic units organized by sequence order.</p>
          </div>
          <button
            v-if="canManage"
            type="button"
            class="btn btn-primary btn-sm"
            @click="modalErr = []; showModuleModal = true"
          >
            + Add Module
          </button>
        </div>

        <EmptyState v-if="!coursesStore.current.modules.length" title="No modules published yet" />
        <div v-else class="stack">
          <article v-for="m in coursesStore.current.modules" :key="m.id" class="card module-card">
            <div class="module-num">{{ m.sequence_order }}</div>
            <div class="flex-1">
              <div class="flex items-center gap-2 flex-wrap">
                <h3>{{ m.title }}</h3>
                <span class="badge" :class="m.is_published ? 'badge-success' : 'badge-slate'">
                  {{ m.is_published ? 'Published' : 'Draft' }}
                </span>
              </div>
              <p v-if="m.summary" class="text-sm text-muted mt-1">{{ m.summary }}</p>
            </div>
          </article>
        </div>
      </section>

      <!-- TAB 5: ANNOUNCEMENTS -->
      <section v-if="activeTab === 'announcements'" class="stack">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2>Course Announcements</h2>
            <p class="text-sm text-muted">Pinned notices appear at the top.</p>
          </div>
          <button
            v-if="canManage"
            type="button"
            class="btn btn-primary btn-sm"
            @click="modalErr = []; showAnnModal = true"
          >
            + Post Announcement
          </button>
        </div>

        <EmptyState v-if="!coursesStore.current.announcements.length" title="No announcements yet" />
        <div v-else class="stack">
          <article
            v-for="ann in coursesStore.current.announcements"
            :key="ann.id"
            class="card"
            :class="{ 'pinned-card': ann.is_pinned }"
          >
            <div class="flex items-center justify-between gap-2 flex-wrap mb-2">
              <div class="flex items-center gap-2 flex-wrap">
                <span v-if="ann.is_pinned" class="badge badge-warning">Pinned</span>
                <h3>{{ ann.title }}</h3>
              </div>
              <span class="text-xs text-muted">{{ formatDateTime(ann.created_at) }}</span>
            </div>
            <p class="text-sm">{{ ann.content }}</p>
            <p class="text-xs text-muted mt-3">
              Posted by <strong>{{ ann.author_name }}</strong> ({{ ann.author_role }})
            </p>
          </article>
        </div>
      </section>

      <!-- TAB 6: ENROLLMENTS & UNENROLLED STUDENT ROSTER WITH SEARCH, BULK ACTIONS & CONFIRM MODALS -->
      <section v-if="activeTab === 'roster' && (auth.isInstructor || auth.isAdmin)" class="stack">
        <div>
          <h2>Enrollments & Unenrolled Student Roster</h2>
          <p class="text-sm text-muted">
            Faculty-in-charge oversight for enrolled, pending, and <strong>unenrolled students (with explicit status)</strong>.
          </p>
        </div>

        <!-- Filter Pills + Search Input Bar -->
        <div class="roster-toolbar">
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              class="pill-btn"
              :class="{ active: rosterFilter === 'ALL' }"
              @click="rosterFilter = 'ALL'"
            >
              All ({{ coursesStore.current.roster.length }})
            </button>
            <button
              type="button"
              class="pill-btn"
              :class="{ active: rosterFilter === 'ENROLLED_GROUP' }"
              @click="rosterFilter = 'ENROLLED_GROUP'"
            >
              Enrolled / Pending
            </button>
            <button
              type="button"
              class="pill-btn"
              :class="{ active: rosterFilter === 'UNENROLLED_GROUP' }"
              @click="rosterFilter = 'UNENROLLED_GROUP'"
            >
              Unenrolled ({{ unenrolledCount }})
            </button>
            <button
              type="button"
              class="pill-btn"
              :class="{ active: rosterFilter === 'PENDING' }"
              @click="rosterFilter = 'PENDING'"
            >
              Pending Only
            </button>
          </div>

          <div class="roster-search-wrap">
            <label for="roster-search" class="sr-only">Search students by name or Institutional ID</label>
            <input
              id="roster-search"
              v-model="rosterSearch"
              type="search"
              class="form-input roster-search-input"
              placeholder="Search name, ID, or program..."
            />
          </div>
        </div>

        <!-- Bulk Action Bar when rows are selected -->
        <div v-if="canManage && selectedRosterIds.length > 0" class="bulk-bar animate-in">
          <span class="text-sm fw-700">{{ pluralize(selectedRosterIds.length, 'student') }} selected</span>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="btn btn-primary btn-sm"
              :disabled="bulkBusy"
              @click="handleBulkApproveOrEnroll"
            >
              {{ bulkBusy ? 'Processing...' : 'Bulk Approve / Enroll Selected' }}
            </button>
            <button type="button" class="btn btn-ghost btn-sm" @click="selectedRosterIds = []">
              Clear
            </button>
          </div>
        </div>

        <EmptyState
          v-if="!filteredRoster.length"
          title="No students match your filter"
          description="Try clearing the search box or switching to another status tab."
        />

        <div v-else class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th v-if="canManage" style="width: 40px">
                  <input
                    type="checkbox"
                    aria-label="Select all visible students"
                    :checked="allVisibleSelected"
                    @change="toggleSelectAll"
                  />
                </th>
                <th>Student</th>
                <th class="cell-nowrap">Institutional ID</th>
                <th class="cell-nowrap">Program</th>
                <th class="cell-nowrap">Enrollment Status</th>
                <th>Status Details</th>
                <th class="cell-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="stu in filteredRoster" :key="stu.student_id">
                <td v-if="canManage">
                  <input
                    type="checkbox"
                    :aria-label="`Select ${stu.first_name} ${stu.last_name}`"
                    :checked="selectedRosterIds.includes(stu.student_id)"
                    @change="toggleStudentSelection(stu.student_id)"
                  />
                </td>
                <td>
                  <div class="fw-600 cell-nowrap">{{ stu.first_name }} {{ stu.last_name }}</div>
                  <div class="text-xs text-muted">{{ stu.email }}</div>
                </td>
                <td class="text-sm cell-nowrap">{{ stu.institutional_id || '—' }}</td>
                <td class="text-sm cell-nowrap">{{ stu.program_or_title || '—' }}</td>
                <td class="cell-nowrap">
                  <StatusBadge :status="stu.status" :label="stu.status_label" />
                </td>
                <td class="text-xs text-muted">
                  <div>{{ stu.status_note }}</div>
                  <div v-if="stu.final_grade_status" class="mt-1">
                    <span class="badge" :class="stu.final_grade_status === 'GRADED' ? 'badge-brand' : 'badge-warning'">
                      {{ stu.final_grade_status === 'GRADED' ? `Final Grade: ${Number(stu.final_grade).toFixed(2)}` : 'Status: INC' }}
                    </span>
                  </div>
                  <div v-if="stu.faculty_in_charge_name" class="mt-1">
                    Supervisor: {{ stu.faculty_in_charge_name }}
                  </div>
                </td>
                <td class="cell-nowrap">
                  <div v-if="canManage" class="roster-action-row">
                    <template v-if="stu.status === 'PENDING' && stu.enrollment_id">
                      <button
                        type="button"
                        class="btn btn-success btn-sm"
                        :disabled="busyId === stu.enrollment_id"
                        @click="handleEnrollStatus(stu.enrollment_id, 'APPROVED', `${stu.first_name} ${stu.last_name}`)"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        class="btn btn-danger btn-sm"
                        :disabled="busyId === stu.enrollment_id"
                        @click="openConfirmDestructive(stu, 'REJECTED')"
                      >
                        Reject
                      </button>
                    </template>
                    <template v-else-if="stu.status === 'APPROVED' && stu.enrollment_id">
                      <button
                        type="button"
                        class="btn btn-outline btn-sm"
                        @click="openFinalGradeModal(stu)"
                      >
                        {{ stu.final_grade_status ? 'Edit Grade' : 'Final Grade' }}
                      </button>
                      <button
                        v-if="!stu.final_grade_status"
                        type="button"
                        class="btn btn-ghost btn-sm"
                        :disabled="busyId === stu.enrollment_id"
                        @click="openConfirmDestructive(stu, 'DROPPED')"
                      >
                        Drop
                      </button>
                    </template>
                    <template v-else>
                      <button
                        type="button"
                        class="btn btn-primary btn-sm"
                        :disabled="busyId === stu.student_id"
                        @click="handleDirectEnrollStudent(stu.student_id, `${stu.first_name} ${stu.last_name}`)"
                      >
                        {{ stu.status === 'UNENROLLED' ? 'Enroll Student' : 'Re-enroll' }}
                      </button>
                    </template>
                  </div>
                  <span v-else class="text-xs text-muted">View only</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- CONFIRMATION MODAL FOR DESTRUCTIVE ACTIONS (DROP / REJECT) -->
      <AppModal
        :open="confirmModal.open"
        :title="confirmModal.title"
        @close="confirmModal.open = false"
      >
        <p class="text-sm mb-4">{{ confirmModal.message }}</p>
        <FormField
          v-model="confirmModal.reason"
          name="confirm_reason"
          label="Optional Reason / Note"
          placeholder="e.g. Prerequisite not completed, or student requested section transfer..."
        />
        <div class="flex justify-between gap-2 mt-4">
          <button type="button" class="btn btn-ghost" @click="confirmModal.open = false">Cancel</button>
          <button type="button" class="btn btn-danger" @click="confirmDestructiveAction">
            {{ confirmModal.actionLabel }}
          </button>
        </div>
      </AppModal>

      <!-- COURSE-LEVEL FINAL GRADE / INC MODAL -->
      <AppModal
        :open="finalGradeModal.open"
        :title="`Course Final Grade — ${finalGradeModal.studentName}`"
        subtitle="Record a numerical grade (1.00–5.00) or INC status for this approved enrollment."
        @close="finalGradeModal.open = false"
      >
        <AlertBanner v-if="finalGradeModal.errors.length" type="error" :messages="finalGradeModal.errors" />
        <form @submit.prevent="submitFinalGrade">
          <div class="form-group">
            <label for="fg-status" class="form-label">Grade Status *</label>
            <select id="fg-status" v-model="finalGradeModal.status" class="form-select">
              <option value="GRADED">GRADED (Numerical 1.00 – 5.00)</option>
              <option value="INC">INC (Incomplete — no numerical grade)</option>
            </select>
          </div>
          <FormField
            v-if="finalGradeModal.status === 'GRADED'"
            v-model="finalGradeModal.finalGrade"
            name="fg_val"
            label="Numerical Final Grade (1.00 to 5.00)"
            type="number"
            :min="1"
            :max="5"
            hint="Standard CSU grading scale (1.00 highest, 3.00 passing, 5.00 failed)."
            required
          />
          <FormField
            v-model="finalGradeModal.gradeRemarks"
            name="fg_remarks"
            label="Grade Remarks (Optional)"
            type="textarea"
            :rows="2"
            placeholder="e.g. Completed all requirements."
          />
          <div class="flex justify-between gap-2 mt-4">
            <button type="button" class="btn btn-ghost" @click="finalGradeModal.open = false">Cancel</button>
            <button type="submit" class="btn btn-primary" :disabled="finalGradeModal.saving">
              {{ finalGradeModal.saving ? 'Saving...' : 'Save Final Grade' }}
            </button>
          </div>
        </form>
      </AppModal>

      <AssignInstructorsModal
        :open="showAssignModal"
        :course="coursesStore.current"
        @close="showAssignModal = false"
      />

      <!-- MODAL: ADD MODULE -->
      <AppModal :open="showModuleModal" title="Add Course Module" @close="showModuleModal = false">
        <AlertBanner v-if="modalErr.length" type="error" :messages="modalErr" />
        <form @submit.prevent="submitModule">
          <FormField v-model="moduleForm.title" name="mod_title" label="Module Title" required />
          <FormField v-model="moduleForm.summary" name="mod_summary" label="Summary / Reading Notes" type="textarea" />
          <FormField v-model="moduleForm.sequence_order" name="mod_order" label="Sequence Order" type="number" :min="1" required />
          <div class="flex justify-between mt-4">
            <button type="button" class="btn btn-ghost" @click="showModuleModal = false">Cancel</button>
            <button type="submit" class="btn btn-primary" :disabled="submittingModal">Save Module</button>
          </div>
        </form>
      </AppModal>

      <!-- MODAL: POST ANNOUNCEMENT -->
      <AppModal :open="showAnnModal" title="Post Course Announcement" @close="showAnnModal = false">
        <AlertBanner v-if="modalErr.length" type="error" :messages="modalErr" />
        <form @submit.prevent="submitAnnouncement">
          <FormField v-model="annForm.title" name="ann_title" label="Headline" required />
          <FormField v-model="annForm.content" name="ann_content" label="Announcement Content" type="textarea" required />
          <label class="flex items-center gap-2 text-sm fw-600 mb-3">
            <input v-model="annForm.is_pinned" type="checkbox" />
            Pin this announcement to the top
          </label>
          <div class="flex justify-between mt-4">
            <button type="button" class="btn btn-ghost" @click="showAnnModal = false">Cancel</button>
            <button type="submit" class="btn btn-primary" :disabled="submittingModal">Publish</button>
          </div>
        </form>
      </AppModal>

      <!-- MODAL: DEFINE COURSE OUTCOME -->
      <AppModal :open="showCOModal" title="Define Course Outcome (CO)" @close="showCOModal = false">
        <AlertBanner v-if="modalErr.length" type="error" :messages="modalErr" />
        <div v-if="(coursesStore.current?.outcomes?.length || 0) < 3" class="mb-3">
          <button type="button" class="btn btn-outline btn-sm" @click="prefillCsuPreset">
            Prefill CSU Syllabus Preset (CO1 31.25% / CO2 43.75% / CO3 25%)
          </button>
        </div>
        <form @submit.prevent="submitOutcome">
          <div class="form-grid-2">
            <FormField v-model="coForm.co_code" name="co_code" label="CO Code" placeholder="e.g. CO1" required />
            <FormField v-model="coForm.target_pct" name="target_pct" label="Target Attainment (%)" type="number" :min="1" :max="100" required />
          </div>
          <div class="form-grid-2">
            <FormField v-model="coForm.weight_pct" name="co_weight" label="CO Weight (%)" type="number" :min="1" :max="100" placeholder="e.g. 31.25" />
            <div class="form-group">
              <label for="co-domain" class="form-label">Domain Evaluation (C/P/A)</label>
              <select id="co-domain" v-model="coForm.domain_tag" class="form-select">
                <option value="C">C (Cognitive)</option>
                <option value="C/P">C/P (Cognitive &amp; Psychomotor)</option>
                <option value="C/A">C/A (Cognitive &amp; Affective)</option>
                <option value="C/P/A">C/P/A (Cognitive, Psychomotor, Affective)</option>
              </select>
            </div>
          </div>
          <FormField v-model="coForm.po_mapping" name="co_po" label="Program Outcome (PO) Alignment (I/E/D)" placeholder="e.g. PO-1: E, PO-2: E, PO-4: E, PO-6: D" />
          <FormField v-model="coForm.description" name="co_desc" label="Intended Learning Outcome" type="textarea" required />
          <div class="flex justify-between mt-4">
            <button type="button" class="btn btn-ghost" @click="showCOModal = false">Cancel</button>
            <button type="submit" class="btn btn-primary" :disabled="submittingModal">Save Course Outcome</button>
          </div>
        </form>
      </AppModal>

      <!-- MODAL: CREATE CO-MAPPED ASSIGNMENT & RUBRIC BUILDER -->
      <AppModal
        :open="showAssignmentModal"
        title="Create CO-Mapped Assignment & Rubrics"
        subtitle="Map this coursework to a Course Outcome and configure its rubric breakdown."
        @close="showAssignmentModal = false"
      >
        <AlertBanner v-if="modalErr.length" type="error" :messages="modalErr" />
        <form @submit.prevent="submitAssignment">
          <FormField v-model="assignmentForm.title" name="as_title" label="Assignment Title" required />
          <FormField v-model="assignmentForm.description" name="as_desc" label="Instructions" type="textarea" />

          <div class="form-grid-2">
            <div class="form-group">
              <label for="as-co" class="form-label">Mapped Course Outcome (CO) *</label>
              <select id="as-co" v-model.number="assignmentForm.co_id" class="form-select" required>
                <option v-for="co in coursesStore.current.outcomes" :key="co.id" :value="co.id">
                  {{ co.co_code }} (Target ≥ {{ co.target_pct }}%)
                </option>
              </select>
            </div>
            <div class="form-group">
              <label for="as-cat" class="form-label">Category *</label>
              <select id="as-cat" v-model="assignmentForm.category" class="form-select" required>
                <option value="QUIZ">Quiz</option>
                <option value="ACTIVITY">Activity</option>
                <option value="LABORATORY">Laboratory</option>
                <option value="PROJECT">Project</option>
                <option value="EXAM">Exam</option>
                <option value="PRESENTATION">Presentation</option>
              </select>
            </div>
          </div>

          <div class="form-group">
            <label for="as-domain" class="form-label">Domain Evaluation (C/P/A)</label>
            <select id="as-domain" v-model="assignmentForm.domain_tag" class="form-select">
              <option value="C">C (Cognitive)</option>
              <option value="C/P">C/P (Cognitive &amp; Psychomotor)</option>
              <option value="C/A">C/A (Cognitive &amp; Affective)</option>
              <option value="C/A/P">C/A/P (Cognitive, Affective, Psychomotor)</option>
            </select>
          </div>

          <div class="form-grid-2">
            <FormField v-model="assignmentForm.max_score" name="as_max" label="Max Score" type="number" :min="1" :max="1000" required />
            <FormField v-model="assignmentForm.passing_score" name="as_pass" label="Passing Score" type="number" :min="0" required />
          </div>

          <div class="form-grid-2">
            <FormField v-model="assignmentForm.weight_percentage" name="as_weight" label="CO Weight (%)" type="number" :min="1" :max="100" required />
            <FormField v-model="assignmentForm.due_date" name="as_due" label="Due Date" type="datetime-local" required />
          </div>

          <div class="rubric-builder mt-2 mb-3">
            <div class="flex items-center justify-between mb-2">
              <strong class="text-sm">
                Rubric Criteria (Total: {{ rubricSum }} / {{ assignmentForm.max_score }} pts)
              </strong>
              <button type="button" class="btn btn-outline btn-sm" @click="addRubricRow">+ Criterion</button>
            </div>
            <div v-for="(r, idx) in assignmentForm.rubrics" :key="idx" class="rubric-edit-row">
              <input v-model="r.criterion_title" class="form-input" placeholder="Criterion title" required />
              <input v-model.number="r.max_points" type="number" min="1" class="form-input pts-input" placeholder="Pts" required />
              <button type="button" class="btn btn-danger btn-sm" @click="removeRubricRow(idx)">✕</button>
            </div>
          </div>

          <div class="flex justify-between mt-4">
            <button type="button" class="btn btn-ghost" @click="showAssignmentModal = false">Cancel</button>
            <button type="submit" class="btn btn-primary" :disabled="submittingModal">
              {{ submittingModal ? 'Publishing...' : 'Publish Assignment' }}
            </button>
          </div>
        </form>
      </AppModal>
    </template>
  </div>
</template>

<style scoped>
.course-faculty-row {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}
.course-faculty-avatar {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  border: 2.5px solid rgba(255, 255, 255, 0.9);
  overflow: hidden;
  background: rgba(255, 255, 255, 0.18);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.22);
}
.faculty-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.faculty-avatar-fallback {
  color: #ffffff;
  font-weight: 800;
  font-size: 1rem;
}
.assignment-row {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
@media (min-width: 768px) {
  .assignment-row {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
}
.assignment-main { flex: 1; }
.assignment-right {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
}
.module-card {
  display: flex;
  align-items: flex-start;
  gap: 1rem;
}
.module-num {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: linear-gradient(135deg, var(--brand-700), var(--accent-600));
  color: #fff;
  font-family: var(--font-display);
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.flex-1 { flex: 1; }
.pinned-card {
  border-left: 4px solid var(--warning-bar);
  background: var(--warning-bg);
}
.roster-toolbar {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
@media (min-width: 768px) {
  .roster-toolbar {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
}
.roster-search-wrap {
  width: 100%;
  max-width: 290px;
}
.roster-search-input {
  min-height: 38px;
  padding: 0.4rem 0.75rem;
  font-size: 0.86rem;
}
.bulk-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.75rem;
  padding: 0.7rem 1rem;
  background: var(--brand-50);
  border: 1px solid var(--brand-100);
  border-radius: var(--radius-md);
}
.roster-action-row {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: nowrap;
}
.pill-btn {
  min-height: 36px;
  padding: 0.3rem 0.8rem;
  border-radius: var(--radius-full);
  border: 1.5px solid var(--border-strong);
  background: var(--bg-surface);
  color: var(--text-secondary);
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
}
.pill-btn.active {
  background: var(--brand-700);
  border-color: var(--brand-700);
  color: #ffffff;
}
.rubric-builder {
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 0.85rem;
}
.rubric-edit-row {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}
.pts-input {
  width: 90px;
  flex-shrink: 0;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  border: 0;
}
</style>
