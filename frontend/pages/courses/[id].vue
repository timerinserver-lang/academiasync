<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useCoursesStore } from '~/stores/courses'
import {
  getDefaultCoDomain,
  getDefaultCoWeight,
  suggestFinalGradeNumber,
} from '~/utils/csuGrading'
import type {
  Assignment,
  AssignmentCategory,
  ClassCOAttainmentRow,
  CourseAnnouncement,
  CourseModule,
  CourseOutcome,
  CourseRosterStudent,
  EnrollmentStatus,
  RosterStudentStatus,
} from '~/types'

definePageMeta({ middleware: ['auth'] })

const auth = useAuthStore()
const coursesStore = useCoursesStore()
const toast = useToast()
const route = useRoute()
const router = useRouter()

const courseId = computed(() => Number(route.params.id))
const activeSectionId = computed(() => (route.query.section ? Number(route.query.section) : null))
const resolvedSectionId = computed(
  () => activeSectionId.value ?? coursesStore.current?.my_section?.id ?? coursesStore.current?.section_id ?? null
)
const activeTab = ref<string>(String(route.query.tab || 'assignments'))

function selectAdminSection(secId: number | null) {
  const query = { ...route.query }
  if (secId) {
    query.section = String(secId)
  } else {
    delete query.section
  }
  router.replace({ query })
}

const tabLabels: Record<string, string> = {
  assignments: 'Assignments',
  outcomes: 'Outcomes',
  attainment: 'CO Report',
  modules: 'Modules',
  announcements: 'Announcements',
  roster: 'Roster',
}

const showAssignModal = ref(false)
const joinCodeInput = ref('')
const joiningCode = ref(false)

const isAssignedInstructor = computed(() => {
  if (!coursesStore.current || !auth.user || !auth.isInstructor) return false
  return (
    coursesStore.current.instructor_id === auth.user.id ||
    Boolean(coursesStore.current.instructors?.some((i) => i.instructor_id === auth.user?.id))
  )
})

// Academic delivery (modules, outcomes, assignments, announcements, roster approvals, grading, interventions)
const canManageAcademic = computed(() => auth.isInstructor && isAssignedInstructor.value)
// Course metadata (Admin edits code/title/term/desc; assigned Instructor edits desc / regenerates join code)
const canEditCourseMeta = computed(() => auth.isAdmin || canManageAcademic.value)

const isGatedStudent = computed(
  () => Boolean(auth.isStudent && coursesStore.current && coursesStore.current.enrollment_status !== 'APPROVED')
)

// Roster filtering, search & bulk selection
const rosterFilter = ref<'ALL' | 'ENROLLED_GROUP' | 'UNENROLLED_GROUP' | RosterStudentStatus>('ALL')
const rosterSectionFilter = ref<string>('ALL')
const matrixSectionFilter = ref<string>('ALL')
const rosterSearch = ref('')
const selectedRosterIds = ref<number[]>([])
const bulkBusy = ref(false)
const selectedRequestSectionId = ref<number>(0)
const adminAssignSectionTarget = reactive<Record<number, number>>({})

const courseSections = computed(
  () => coursesStore.current?.sections || coursesStore.current?.instructors || []
)

const filteredMatrixRows = computed(() => {
  const rows = coursesStore.classMatrix?.rows || []
  if (!auth.isAdmin || matrixSectionFilter.value === 'ALL') return rows
  return rows.filter((r) => String(r.section_id || '') === matrixSectionFilter.value)
})

const inspectableRosterStudents = computed(() => {
  const roster = coursesStore.current?.roster || []
  if (auth.isInstructor) return roster.filter((r) => !r.in_other_section)
  return roster
})

// Destructive action confirmation modal (Drop / Reject)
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

// Student Self-Withdraw Modal
const withdrawModal = reactive({
  open: false,
  reason: '',
  saving: false,
})

// Edit Course Modal
const editCourseModal = reactive({
  open: false,
  course_code: '',
  title: '',
  academic_term: '',
  description: '',
  saving: false,
  errors: [] as string[],
})

// Course-level Final Grade / INC modal
const finalGradeModal = reactive<{
  open: boolean
  enrollmentId: number | null
  studentName: string
  status: 'GRADED' | 'INC'
  finalGrade: string
  gradeRemarks: string
  csuSummaryLabel: string
  csuAvgPct: number | null
  completenessLabel: string
  saving: boolean
  errors: string[]
}>({
  open: false,
  enrollmentId: null,
  studentName: '',
  status: 'GRADED',
  finalGrade: '1.75',
  gradeRemarks: '',
  csuSummaryLabel: '',
  csuAvgPct: null,
  completenessLabel: '',
  saving: false,
  errors: [],
})

// Intervention Modal
const interventionModal = reactive({
  open: false,
  enrollmentId: 0,
  studentName: '',
  coId: 0,
  coCode: '',
  originalPct: 0 as number | null,
  interventionScorePct: 75,
  passed: true,
  remarks: '',
  saving: false,
  errors: [] as string[],
})

function openFinalGradeModalForRow(row: ClassCOAttainmentRow) {
  const suggested = suggestFinalGradeNumber(row.csu_grading)
  finalGradeModal.open = true
  finalGradeModal.enrollmentId = row.enrollment_id
  finalGradeModal.studentName = row.student_name
  finalGradeModal.status = row.final_grade_status || 'GRADED'
  finalGradeModal.finalGrade = row.final_grade
    ? String(row.final_grade)
    : suggested || '1.75'
  finalGradeModal.gradeRemarks = row.grade_remarks || ''
  finalGradeModal.csuSummaryLabel = row.csu_grading.disposition_label
  finalGradeModal.csuAvgPct = row.weighted_average_pct
  finalGradeModal.completenessLabel = `${row.graded_tasks_count} / ${row.total_tasks_count} tasks graded`
  finalGradeModal.errors = []
}

function openFinalGradeModal(stu: CourseRosterStudent) {
  const matrixRow = coursesStore.classMatrix?.rows.find((r) => r.student_id === stu.student_id)
  if (matrixRow) {
    openFinalGradeModalForRow(matrixRow)
    return
  }
  finalGradeModal.open = true
  finalGradeModal.enrollmentId = stu.enrollment_id
  finalGradeModal.studentName = `${stu.first_name} ${stu.last_name}`
  finalGradeModal.status = stu.final_grade_status || 'GRADED'
  finalGradeModal.finalGrade = stu.final_grade ? String(stu.final_grade) : '1.75'
  finalGradeModal.gradeRemarks = stu.grade_remarks || ''
  finalGradeModal.csuSummaryLabel = ''
  finalGradeModal.csuAvgPct = null
  finalGradeModal.completenessLabel = ''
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
    if (auth.isInstructor || auth.isAdmin) {
      await coursesStore.fetchClassCOAttainment(courseId.value, resolvedSectionId.value).catch(() => {})
    }
    if (selectedStudentId.value) {
      await coursesStore.fetchCOAttainment(courseId.value, selectedStudentId.value).catch(() => {})
    }
    finalGradeModal.open = false
    toast.success(`Course final grade (${finalGradeModal.status}) recorded for ${finalGradeModal.studentName}.`)
  } catch (err) {
    finalGradeModal.errors = extractApiError(err)
  } finally {
    finalGradeModal.saving = false
  }
}

function openInterventionModal(
  enrollmentId: number,
  studentName: string,
  coId: number,
  coCode: string,
  originalPct: number | null,
  existing?: { intervention_score_pct: number; passed: boolean; remarks: string | null } | null
) {
  interventionModal.open = true
  interventionModal.enrollmentId = enrollmentId
  interventionModal.studentName = studentName
  interventionModal.coId = coId
  interventionModal.coCode = coCode
  interventionModal.originalPct = originalPct
  interventionModal.interventionScorePct = existing ? existing.intervention_score_pct : 75
  interventionModal.passed = existing ? existing.passed : true
  interventionModal.remarks = existing?.remarks || ''
  interventionModal.errors = []
}

async function submitIntervention() {
  interventionModal.errors = []
  interventionModal.saving = true
  try {
    await coursesStore.recordIntervention(courseId.value, {
      enrollment_id: interventionModal.enrollmentId,
      co_id: interventionModal.coId,
      intervention_score_pct: Number(interventionModal.interventionScorePct),
      passed: interventionModal.passed,
      remarks: interventionModal.remarks.trim() || undefined,
    })
    interventionModal.open = false
    toast.success(`Intervention recorded for ${interventionModal.studentName} (${interventionModal.coCode}).`)
    await coursesStore.fetchClassCOAttainment(courseId.value, resolvedSectionId.value).catch(() => {})
    if (selectedStudentId.value) {
      await coursesStore.fetchCOAttainment(courseId.value, selectedStudentId.value).catch(() => {})
    }
  } catch (err) {
    interventionModal.errors = extractApiError(err)
  } finally {
    interventionModal.saving = false
  }
}

const selectedStudentId = ref<number | null>(null)
const actionErr = ref<string[]>([])
const busyId = ref<number | null>(null)

// Creation & Editing Modals
const showModuleModal = ref(false)
const editingModuleId = ref<number | null>(null)
const showAnnModal = ref(false)
const editingAnnId = ref<number | null>(null)
const showCOModal = ref(false)
const editingCoId = ref<number | null>(null)
const showAssignmentModal = ref(false)
const editingAssignmentId = ref<number | null>(null)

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
  await coursesStore.fetchCourse(courseId.value, activeSectionId.value)
  const c = coursesStore.current
  if (c) {
    moduleForm.sequence_order = (c.modules?.length || 0) + 1
    if (c.outcomes?.length && !assignmentForm.co_id) {
      assignmentForm.co_id = c.outcomes[0].id
    }
    const secs = c.sections || c.instructors || []
    if (secs.length && !secs.some((s) => s.id === selectedRequestSectionId.value)) {
      selectedRequestSectionId.value = secs[0].id
    }
    if (c.roster?.length && secs.length) {
      for (const stu of c.roster) {
        if (!adminAssignSectionTarget[stu.student_id]) {
          adminAssignSectionTarget[stu.student_id] = stu.section_id || secs[0].id
        }
      }
    }
    if (auth.isStudent && auth.user && c.enrollment_status === 'APPROVED') {
      await coursesStore.fetchCOAttainment(c.id, auth.user.id).catch(() => {})
    } else if ((auth.isInstructor || auth.isAdmin) && c.roster?.length) {
      await coursesStore.fetchClassCOAttainment(c.id, resolvedSectionId.value).catch(() => {})
      const firstEnrolled =
        c.roster.find((r) => r.status === 'APPROVED' && (auth.isAdmin || !r.in_other_section)) ||
        c.roster.find((r) => auth.isAdmin || !r.in_other_section)
      if (firstEnrolled) {
        selectedStudentId.value = firstEnrolled.student_id
        await coursesStore.fetchCOAttainment(c.id, firstEnrolled.student_id).catch(() => {})
      } else {
        selectedStudentId.value = null
      }
    }
  }
}

onMounted(loadAll)
watch([courseId, activeSectionId], loadAll)

async function onSelectStudentCO(studentId: number) {
  selectedStudentId.value = studentId
  await coursesStore.fetchCOAttainment(courseId.value, studentId)
}

function openEditCourseModal() {
  const c = coursesStore.current
  if (!c) return
  editCourseModal.open = true
  editCourseModal.course_code = c.course_code
  editCourseModal.title = c.title
  editCourseModal.academic_term = c.academic_term || ''
  editCourseModal.description = c.description || ''
  editCourseModal.errors = []
}

async function submitEditCourse() {
  editCourseModal.errors = []
  editCourseModal.saving = true
  try {
    await coursesStore.updateCourse(courseId.value, {
      ...(auth.isAdmin
        ? {
            course_code: editCourseModal.course_code,
            title: editCourseModal.title,
            academic_term: editCourseModal.academic_term,
          }
        : {}),
      description: editCourseModal.description || null,
    })
    editCourseModal.open = false
    toast.success('Course details updated.')
  } catch (err) {
    editCourseModal.errors = extractApiError(err)
  } finally {
    editCourseModal.saving = false
  }
}

async function copyJoinCode() {
  const code = coursesStore.current?.join_code
  if (!code) return
  try {
    await navigator.clipboard.writeText(code)
    toast.success(`Join code "${code}" copied to clipboard.`)
  } catch {
    toast.info(`Course Join Code: ${code}`)
  }
}

async function regenerateJoinCode() {
  try {
    await coursesStore.updateCourse(courseId.value, {
      regenerate_join_code: true,
      ...(resolvedSectionId.value ? { section_id: resolvedSectionId.value } : {}),
    })
    toast.success(`New join code generated: ${coursesStore.current?.join_code}`)
  } catch (err) {
    toast.error(extractApiError(err)[0])
  }
}

async function handleJoinByCode() {
  actionErr.value = []
  const code = joinCodeInput.value.trim().toUpperCase()
  if (code.length < 4) {
    actionErr.value = ['Please enter a valid Course Join Code.']
    return
  }
  joiningCode.value = true
  try {
    await coursesStore.joinByCode(code)
    joinCodeInput.value = ''
    await loadAll()
    toast.success('Enrolled via Join Code! Course content is now unlocked.')
  } catch (err) {
    actionErr.value = extractApiError(err)
  } finally {
    joiningCode.value = false
  }
}

async function confirmWithdraw() {
  const enrId = coursesStore.current?.enrollment_id
  if (!enrId) return
  withdrawModal.saving = true
  try {
    await coursesStore.withdrawEnrollment(enrId, withdrawModal.reason.trim() || undefined)
    withdrawModal.open = false
    withdrawModal.reason = ''
    toast.warning('You have withdrawn from this course.')
  } catch (err) {
    toast.error(extractApiError(err)[0])
  } finally {
    withdrawModal.saving = false
  }
}

const filteredRoster = computed(() => {
  const list = coursesStore.current?.roster || []
  const q = rosterSearch.value.trim().toLowerCase()

  return list.filter((r) => {
    let matchesStatus = true
    if (rosterFilter.value === 'ENROLLED_GROUP') {
      matchesStatus = r.status === 'APPROVED' || r.status === 'PENDING'
    } else if (rosterFilter.value === 'UNENROLLED_GROUP') {
      matchesStatus =
        r.status === 'UNENROLLED' ||
        r.status === 'DROPPED' ||
        r.status === 'REJECTED' ||
        r.status === 'WITHDRAWN'
    } else if (rosterFilter.value !== 'ALL') {
      matchesStatus = r.status === rosterFilter.value
    }

    if (auth.isAdmin && rosterSectionFilter.value !== 'ALL') {
      if (rosterSectionFilter.value === 'NONE') {
        if (r.section_id) return false
      } else if (String(r.section_id || '') !== rosterSectionFilter.value) {
        return false
      }
    }

    const matchesSearch =
      !q ||
      `${r.first_name} ${r.last_name}`.toLowerCase().includes(q) ||
      (r.institutional_id || '').toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      (r.program_or_title || '').toLowerCase().includes(q) ||
      (r.section_name || '').toLowerCase().includes(q)

    return matchesStatus && matchesSearch
  })
})

const unenrolledCount = computed(() =>
  (coursesStore.current?.roster || []).filter(
    (r) =>
      r.status === 'UNENROLLED' ||
      r.status === 'DROPPED' ||
      r.status === 'REJECTED' ||
      r.status === 'WITHDRAWN'
  ).length
)

const selectableVisibleRoster = computed(() =>
  filteredRoster.value.filter((s) => !s.in_other_section)
)

const allVisibleSelected = computed(
  () =>
    selectableVisibleRoster.value.length > 0 &&
    selectableVisibleRoster.value.every((s) => selectedRosterIds.value.includes(s.student_id))
)

function toggleSelectAll() {
  if (allVisibleSelected.value) {
    selectedRosterIds.value = []
  } else {
    selectedRosterIds.value = selectableVisibleRoster.value.map((s) => s.student_id)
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
  const targetSectionId = selectedRequestSectionId.value || courseSections.value[0]?.id
  try {
    const enr = await coursesStore.requestEnrollment(courseId.value, undefined, targetSectionId)
    toast.success(
      `Enrollment request sent${enr.section_name ? ` for ${enr.section_name}` : ''}! Awaiting faculty-in-charge approval.`
    )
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
  const reason = confirmModal.reason.trim() || undefined
  confirmModal.open = false
  await handleEnrollStatus(enrId, target, name, reason)
}

async function handleEnrollStatus(
  enrollmentId: number,
  status: EnrollmentStatus,
  studentName?: string,
  reason?: string
) {
  busyId.value = enrollmentId
  actionErr.value = []
  try {
    await coursesStore.updateEnrollmentStatus(enrollmentId, status, reason)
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

async function handleDirectEnrollStudent(studentId: number, studentName?: string, sectionId?: number) {
  busyId.value = studentId
  actionErr.value = []
  try {
    const enr = await coursesStore.requestEnrollment(courseId.value, studentId, sectionId)
    toast.success(
      `${studentName || 'Student'} has been assigned to ${enr.section_name || 'this course'} (APPROVED).`
    )
  } catch (err) {
    actionErr.value = extractApiError(err)
    toast.error(actionErr.value[0])
  } finally {
    busyId.value = null
  }
}

async function handleAdminReassignSection(stu: CourseRosterStudent, nextSectionId: number) {
  if (!stu.enrollment_id || !nextSectionId || nextSectionId === stu.section_id) return
  busyId.value = stu.enrollment_id
  actionErr.value = []
  try {
    const updated = await coursesStore.assignEnrollmentSection(stu.enrollment_id, nextSectionId)
    await coursesStore.fetchClassCOAttainment(courseId.value).catch(() => {})
    toast.success(
      `${stu.first_name} ${stu.last_name} moved to ${updated.section_name || 'selected section'}.`
    )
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
      } else if (
        stu.status === 'UNENROLLED' ||
        stu.status === 'DROPPED' ||
        stu.status === 'REJECTED' ||
        stu.status === 'WITHDRAWN'
      ) {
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

// Module CRUD
function openCreateModule() {
  modalErr.value = []
  editingModuleId.value = null
  moduleForm.title = ''
  moduleForm.summary = ''
  moduleForm.sequence_order = (coursesStore.current?.modules?.length || 0) + 1
  moduleForm.is_published = true
  showModuleModal.value = true
}

function openEditModule(m: CourseModule) {
  modalErr.value = []
  editingModuleId.value = m.id
  moduleForm.title = m.title
  moduleForm.summary = m.summary || ''
  moduleForm.sequence_order = m.sequence_order
  moduleForm.is_published = m.is_published
  showModuleModal.value = true
}

async function submitModule() {
  modalErr.value = []
  submittingModal.value = true
  try {
    if (editingModuleId.value) {
      await coursesStore.updateModule(courseId.value, editingModuleId.value, { ...moduleForm })
      toast.success('Module updated.')
    } else {
      await coursesStore.createModule(courseId.value, {
        ...moduleForm,
        ...(resolvedSectionId.value ? { section_id: resolvedSectionId.value } : {}),
      })
      toast.success('Course module added.')
    }
    showModuleModal.value = false
  } catch (err) {
    modalErr.value = extractApiError(err)
  } finally {
    submittingModal.value = false
  }
}

async function toggleModulePublished(m: CourseModule) {
  try {
    await coursesStore.updateModule(courseId.value, m.id, { is_published: !m.is_published })
    toast.info(`Module "${m.title}" is now ${!m.is_published ? 'Published' : 'Draft'}.`)
  } catch (err) {
    toast.error(extractApiError(err)[0])
  }
}

async function removeModule(m: CourseModule) {
  try {
    await coursesStore.deleteModule(courseId.value, m.id)
    toast.warning(`Module "${m.title}" deleted.`)
  } catch (err) {
    toast.error(extractApiError(err)[0])
  }
}

// Announcement CRUD
function openCreateAnn() {
  modalErr.value = []
  editingAnnId.value = null
  annForm.title = ''
  annForm.content = ''
  annForm.is_pinned = false
  showAnnModal.value = true
}

function openEditAnn(ann: CourseAnnouncement) {
  modalErr.value = []
  editingAnnId.value = ann.id
  annForm.title = ann.title
  annForm.content = ann.content
  annForm.is_pinned = ann.is_pinned
  showAnnModal.value = true
}

async function submitAnnouncement() {
  modalErr.value = []
  submittingModal.value = true
  try {
    if (editingAnnId.value) {
      await coursesStore.updateAnnouncement(courseId.value, editingAnnId.value, { ...annForm })
      toast.success('Announcement updated.')
    } else {
      await coursesStore.createAnnouncement(courseId.value, {
        ...annForm,
        ...(resolvedSectionId.value ? { section_id: resolvedSectionId.value } : {}),
      })
      toast.success('Announcement published.')
    }
    showAnnModal.value = false
  } catch (err) {
    modalErr.value = extractApiError(err)
  } finally {
    submittingModal.value = false
  }
}

async function togglePinAnn(ann: CourseAnnouncement) {
  try {
    await coursesStore.updateAnnouncement(courseId.value, ann.id, { is_pinned: !ann.is_pinned })
    toast.info(ann.is_pinned ? 'Announcement unpinned.' : 'Announcement pinned to top.')
  } catch (err) {
    toast.error(extractApiError(err)[0])
  }
}

async function removeAnn(ann: CourseAnnouncement) {
  try {
    await coursesStore.deleteAnnouncement(courseId.value, ann.id)
    toast.warning('Announcement deleted.')
  } catch (err) {
    toast.error(extractApiError(err)[0])
  }
}

// Outcome CRUD + Weight Guardrails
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

const mismatchedCoTaskWeights = computed(() => {
  const c = coursesStore.current
  if (!c) return []
  return c.outcomes
    .map((co) => {
      const assigns = c.assignments.filter((a) => a.co_id === co.id)
      if (!assigns.length) return null
      const sum = Number(assigns.reduce((acc, a) => acc + Number(a.weight_percentage || 0), 0).toFixed(2))
      if (Math.abs(sum - 100) <= 0.5) return null
      return { co_code: co.co_code, sum }
    })
    .filter((x): x is { co_code: string; sum: number } => Boolean(x))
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

function openCreateCO() {
  modalErr.value = []
  editingCoId.value = null
  coForm.co_code = ''
  coForm.description = ''
  coForm.target_pct = 60
  coForm.weight_pct = ''
  coForm.po_mapping = ''
  coForm.domain_tag = 'C/P/A'
  showCOModal.value = true
}

function openEditCO(co: CourseOutcome) {
  modalErr.value = []
  editingCoId.value = co.id
  coForm.co_code = co.co_code
  coForm.description = co.description
  coForm.target_pct = co.target_pct
  coForm.weight_pct = co.weight_pct ?? ''
  coForm.po_mapping = co.po_mapping || ''
  coForm.domain_tag = co.domain_tag || 'C/P/A'
  showCOModal.value = true
}

async function submitOutcome() {
  modalErr.value = []
  submittingModal.value = true
  try {
    const payload = {
      co_code: coForm.co_code,
      description: coForm.description,
      target_pct: Number(coForm.target_pct),
      weight_pct: coForm.weight_pct !== '' ? Number(coForm.weight_pct) : null,
      po_mapping: coForm.po_mapping.trim() || null,
      domain_tag: coForm.domain_tag || null,
    }
    if (editingCoId.value) {
      await coursesStore.updateOutcome(courseId.value, editingCoId.value, payload)
      toast.success('Course Outcome updated.')
    } else {
      await coursesStore.createOutcome(courseId.value, payload)
      toast.success('Course Outcome (CO) defined.')
    }
    showCOModal.value = false
  } catch (err) {
    modalErr.value = extractApiError(err)
  } finally {
    submittingModal.value = false
  }
}

async function removeCO(co: CourseOutcome) {
  try {
    await coursesStore.deleteOutcome(courseId.value, co.id)
    toast.warning(`Course Outcome ${co.co_code} deleted.`)
  } catch (err) {
    toast.error(extractApiError(err)[0])
  }
}

// Assignment CRUD
function openCreateAssignment() {
  modalErr.value = []
  editingAssignmentId.value = null
  assignmentForm.title = ''
  assignmentForm.description = ''
  assignmentForm.co_id = coursesStore.current?.outcomes?.[0]?.id || 0
  assignmentForm.module_id = ''
  assignmentForm.category = 'LABORATORY'
  assignmentForm.domain_tag = 'C/P'
  assignmentForm.max_score = 100
  assignmentForm.passing_score = 60
  assignmentForm.weight_percentage = 25
  assignmentForm.due_date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16)
  assignmentForm.rubrics = [
    { criterion_title: 'Technical Accuracy & Implementation', criterion_desc: 'Meets all functional and architectural requirements.', max_points: 50 },
    { criterion_title: 'Code Quality & Documentation', criterion_desc: 'Clean, modular, and well-documented deliverables.', max_points: 50 },
  ]
  showAssignmentModal.value = true
}

function openEditAssignment(a: Assignment) {
  modalErr.value = []
  editingAssignmentId.value = a.id
  assignmentForm.title = a.title
  assignmentForm.description = a.description || ''
  assignmentForm.co_id = a.co_id
  assignmentForm.module_id = a.module_id || ''
  assignmentForm.category = a.category
  assignmentForm.domain_tag = a.domain_tag || 'C/P'
  assignmentForm.max_score = a.max_score
  assignmentForm.passing_score = a.passing_score
  assignmentForm.weight_percentage = a.weight_percentage
  assignmentForm.due_date = new Date(a.due_date).toISOString().slice(0, 16)
  assignmentForm.rubrics = (a.rubrics || []).map((r) => ({
    criterion_title: r.criterion_title,
    criterion_desc: r.criterion_desc || '',
    max_points: r.max_points,
  }))
  showAssignmentModal.value = true
}

async function submitAssignment() {
  modalErr.value = []
  if (Number(assignmentForm.passing_score) > Number(assignmentForm.max_score)) {
    modalErr.value = ['Passing Score cannot exceed Max Score.']
    return
  }
  if (assignmentForm.rubrics.length > 0 && rubricSum.value !== Number(assignmentForm.max_score)) {
    modalErr.value = [
      `Rubric points sum (${rubricSum.value}) must equal Max Score (${assignmentForm.max_score}).`,
    ]
    return
  }
  submittingModal.value = true
  try {
    const payload = {
      ...assignmentForm,
      module_id: assignmentForm.module_id ? Number(assignmentForm.module_id) : null,
      due_date: new Date(assignmentForm.due_date).toISOString(),
      ...(resolvedSectionId.value ? { section_id: resolvedSectionId.value } : {}),
    }
    if (editingAssignmentId.value) {
      await coursesStore.updateAssignment(editingAssignmentId.value, payload)
      toast.success('Assignment updated.')
    } else {
      await coursesStore.createAssignment(courseId.value, payload)
      toast.success('CO-mapped assignment & rubrics published.')
    }
    showAssignmentModal.value = false
  } catch (err) {
    modalErr.value = extractApiError(err)
  } finally {
    submittingModal.value = false
  }
}

async function removeAssignment(a: Assignment) {
  try {
    await coursesStore.deleteAssignment(a.id)
    toast.warning(`Assignment "${a.title}" deleted.`)
  } catch (err) {
    toast.error(extractApiError(err)[0])
  }
}

function exportMatrixCsv() {
  const m = coursesStore.classMatrix
  if (!m) return
  const headers = [
    'Student ID',
    'Student Name',
    'Program',
    ...m.outcomes.map((o) => `${o.co_code} (%)`),
    'Weighted CO Avg (%)',
    'Graded Tasks',
    'CSU Disposition',
    'Suggested Grade',
    'Recorded Official Grade',
  ]
  const csvEscape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const lines = [
    headers.map(csvEscape).join(','),
    ...m.rows.map((r) =>
      [
        r.institutional_id || '',
        r.student_name,
        r.program_or_title || '',
        ...r.outcomes.map((o) =>
          o.co_score_pct !== null
            ? `${o.co_score_pct}${o.intervention?.passed ? ' (Intv Passed)' : ''}`
            : 'N/A'
        ),
        r.weighted_average_pct ?? 'N/A',
        `${r.graded_tasks_count}/${r.total_tasks_count}`,
        r.csu_grading.disposition_label,
        r.csu_grading.numerical_grade ?? '',
        r.final_grade_status === 'GRADED' && r.final_grade !== null
          ? Number(r.final_grade).toFixed(2)
          : r.final_grade_status || '',
      ]
        .map(csvEscape)
        .join(',')
    ),
  ]
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${m.course_code.replace(/[^a-zA-Z0-9_-]/g, '_')}-CO-Attainment-Report.csv`
  link.click()
  URL.revokeObjectURL(url)
  toast.success('Exported CO Attainment Matrix CSV.')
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
        <span class="breadcrumb-current">{{ isGatedStudent ? 'Syllabus Preview' : (tabLabels[activeTab] || 'Overview') }}</span>
      </template>
    </nav>

    <SkeletonLoader v-if="coursesStore.loading && !coursesStore.current" variant="rows" :count="4" />
    <div v-else-if="coursesStore.error" class="card">
      <AlertBanner type="error" :messages="coursesStore.error" />
      <p class="text-sm text-muted mt-2">
        Each instructor section operates as an isolated Google Classroom. You can only open sections assigned to you.
      </p>
      <div class="mt-3">
        <NuxtLink to="/courses" class="btn btn-primary btn-sm">Back to My Classrooms</NuxtLink>
      </div>
    </div>

    <template v-else-if="coursesStore.current">
      <!-- Course Hero Banner -->
      <section class="hero-banner">
        <div class="hero-row">
          <div>
            <div class="flex items-center gap-2 flex-wrap mb-2">
              <span class="badge badge-accent">{{ coursesStore.current.course_code }}</span>
              <span v-if="coursesStore.current.academic_term" class="badge badge-slate">
                {{ coursesStore.current.academic_term }}
              </span>
              <StatusBadge
                v-if="coursesStore.current.enrollment_status"
                :status="coursesStore.current.enrollment_status"
              />
              <span
                v-if="auth.isStudent && coursesStore.current.section_name && ['APPROVED', 'PENDING'].includes(coursesStore.current.enrollment_status || '')"
                class="badge badge-brand"
              >
                {{ coursesStore.current.section_name }}
              </span>
              <span
                v-else-if="auth.isInstructor && coursesStore.current.my_section"
                class="badge badge-brand"
              >
                My Section: {{ coursesStore.current.my_section.section_name }}
              </span>
              <span
                v-if="auth.isStudent && coursesStore.current.final_grade_status"
                class="badge badge-success"
              >
                Official Grade:
                {{
                  coursesStore.current.final_grade_status === 'GRADED' && coursesStore.current.final_grade !== null
                    ? Number(coursesStore.current.final_grade).toFixed(2)
                    : 'INC'
                }}
              </span>
              <span v-if="auth.isAdmin" class="badge badge-purple">
                Governance &amp; Read-Only Audit Mode
              </span>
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
                  <template v-if="auth.isStudent && ['APPROVED', 'PENDING'].includes(coursesStore.current.enrollment_status || '')">
                    {{ coursesStore.current.instructor_name }}
                  </template>
                  <template v-else>
                    {{
                      courseSections.length
                        ? courseSections.map((i) => `${i.name} (${i.section_name})`).join(' · ')
                        : coursesStore.current.instructor_name
                    }}
                  </template>
                </div>
                <div class="text-xs" style="color: rgba(255, 255, 255, 0.85)">
                  <template v-if="auth.isStudent && coursesStore.current.section_name">
                    Assigned Instructor · {{ coursesStore.current.section_name }}
                  </template>
                  <template v-else-if="auth.isInstructor && coursesStore.current.my_section">
                    Handling {{ coursesStore.current.my_section.section_name }} · Shared Course Outcomes ({{ coursesStore.current.outcomes.length }} COs)
                  </template>
                  <template v-else>
                    {{ courseSections.length > 1 ? `${courseSections.length} Course Sections (Shared COs)` : 'Faculty-in-Charge' }}
                  </template><span v-if="coursesStore.current.instructor_title"> · {{ coursesStore.current.instructor_title }}</span>
                </div>
              </div>
            </div>
            <div v-if="auth.isAdmin && courseSections.length" class="hero-sections-strip mt-3">
              <button
                type="button"
                class="hero-section-pill hero-section-pill-btn"
                :class="{ 'is-active': !activeSectionId }"
                @click="selectAdminSection(null)"
              >
                All Sections ({{ courseSections.length }})
              </button>
              <button
                v-for="sec in courseSections"
                :key="sec.id"
                type="button"
                class="hero-section-pill hero-section-pill-btn"
                :class="{ 'is-active': activeSectionId === sec.id }"
                @click="selectAdminSection(sec.id)"
              >
                <strong>{{ sec.section_name }}</strong> · {{ sec.name }}
                <template v-if="sec.join_code"> · Code: <span class="font-mono">{{ sec.join_code }}</span></template>
                · {{ sec.enrolled_count || 0 }} enrolled
              </button>
            </div>
            <p v-if="coursesStore.current.description" class="mt-3 text-sm">
              {{ coursesStore.current.description }}
            </p>
            <div v-if="(auth.isInstructor || auth.isAdmin) && coursesStore.current.join_code" class="join-code-pill mt-3">
              <span class="text-xs">{{ auth.isInstructor && coursesStore.current.my_section ? `${coursesStore.current.my_section.section_name} Join Code:` : 'Primary Join Code:' }}</span>
              <strong>{{ coursesStore.current.join_code }}</strong>
              <button type="button" class="jc-btn" @click="copyJoinCode">Copy</button>
              <button v-if="canEditCourseMeta" type="button" class="jc-btn" @click="regenerateJoinCode">Regenerate</button>
            </div>
          </div>

          <div class="flex items-center gap-2 flex-wrap">
            <button
              v-if="auth.isStudent && ['UNENROLLED', 'REJECTED', 'DROPPED', 'WITHDRAWN'].includes(coursesStore.current.enrollment_status || '')"
              type="button"
              class="btn btn-hero"
              @click="handleStudentRequestEnroll"
            >
              Request Enrollment
            </button>
            <button
              v-if="auth.isStudent && coursesStore.current.enrollment_status === 'APPROVED' && !coursesStore.current.final_grade_status"
              type="button"
              class="btn btn-outline"
              style="color: #fff; border-color: rgba(255,255,255,0.45)"
              @click="withdrawModal.open = true"
            >
              Withdraw
            </button>
            <button
              v-if="canEditCourseMeta"
              type="button"
              class="btn btn-outline"
              style="color: #fff; border-color: rgba(255,255,255,0.45)"
              @click="openEditCourseModal"
            >
              Edit Course
            </button>
            <button
              v-if="auth.isAdmin"
              type="button"
              class="btn btn-accent"
              @click="showAssignModal = true"
            >
              Manage Sections ({{ courseSections.length || 1 }})
            </button>
            <button
              v-if="canManageAcademic"
              type="button"
              class="btn btn-hero"
              @click="openCreateAssignment"
            >
              + New Assignment
            </button>
          </div>
        </div>
      </section>

      <AlertBanner v-if="actionErr.length" type="error" :messages="actionErr" />

      <!-- LAYER 3 GATE: COURSE SYLLABUS PREVIEW FOR UNENROLLED / PENDING STUDENTS -->
      <section v-if="isGatedStudent" class="stack mt-4">
        <div class="card gate-card">
          <div class="flex items-center justify-between gap-3 flex-wrap mb-3">
            <div>
              <h2>Course Syllabus Preview &amp; Enrollment Gate</h2>
              <p class="text-sm text-muted mt-1">
                Modules, announcements, assignments, and CO attainment reports unlock once your enrollment is approved by the Faculty-in-Charge or via Course Join Code.
              </p>
            </div>
            <StatusBadge
              v-if="coursesStore.current.enrollment_status"
              :status="coursesStore.current.enrollment_status"
            />
          </div>

          <AlertBanner
            v-if="coursesStore.current.enrollment_status === 'PENDING'"
            type="info"
            title="Enrollment Pending Approval"
            messages="Your enrollment request has been sent to the faculty-in-charge. You may also enter a Course Join Code below for instant access."
          />
          <AlertBanner
            v-else-if="coursesStore.current.status_reason"
            type="warning"
            title="Previous Enrollment Note"
            :messages="coursesStore.current.status_reason"
          />

          <div
            v-if="courseSections.length > 1 && ['UNENROLLED', 'REJECTED', 'DROPPED', 'WITHDRAWN'].includes(coursesStore.current.enrollment_status || '')"
            class="mt-3"
          >
            <label for="gate-section-select" class="form-label">Select Section &amp; Faculty-in-Charge *</label>
            <select
              id="gate-section-select"
              v-model.number="selectedRequestSectionId"
              class="form-select mt-1"
              style="max-width: 420px"
            >
              <option v-for="sec in courseSections" :key="sec.id" :value="sec.id">
                {{ sec.section_name }} — {{ sec.name }} ({{ pluralize(sec.enrolled_count || 0, 'student') }})
              </option>
            </select>
          </div>

          <div class="gate-actions mt-3">
            <button
              v-if="['UNENROLLED', 'REJECTED', 'DROPPED', 'WITHDRAWN'].includes(coursesStore.current.enrollment_status || '')"
              type="button"
              class="btn btn-primary"
              @click="handleStudentRequestEnroll"
            >
              Request Faculty Approval
            </button>
            <form class="gate-join-form" @submit.prevent="handleJoinByCode">
              <input
                v-model="joinCodeInput"
                type="text"
                class="form-input"
                style="width: 170px; text-transform: uppercase; font-weight: 700"
                placeholder="Join Code (e.g. ITE18A)"
              />
              <button type="submit" class="btn btn-outline" :disabled="joiningCode">
                {{ joiningCode ? 'Joining...' : 'Join with Code' }}
              </button>
            </form>
          </div>
        </div>

        <div class="card">
          <h3 class="mb-3">Course Outcomes (OBE Syllabus Preview)</h3>
          <EmptyState v-if="!coursesStore.current.outcomes.length" title="No Course Outcomes listed yet" />
          <div v-else class="cards-grid">
            <article v-for="(co, idx) in coursesStore.current.outcomes" :key="co.id" class="card">
              <div class="flex items-center justify-between gap-2 mb-2">
                <span class="badge badge-brand">{{ co.co_code }}</span>
                <span class="badge badge-accent">
                  Weight {{ co.weight_pct ?? getDefaultCoWeight(idx, coursesStore.current.outcomes.length) }}% · Target ≥ {{ co.target_pct }}%
                </span>
              </div>
              <p class="text-sm">{{ co.description }}</p>
              <p v-if="co.po_mapping" class="text-xs text-muted mt-2">
                <strong>PO Alignment:</strong> {{ co.po_mapping }}
              </p>
            </article>
          </div>
        </div>
      </section>

      <!-- FULL COURSE TABS (Enrolled Students, Assigned Instructors, Admin Audit) -->
      <template v-else>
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
              <h2>CO-Mapped Assignments &amp; Rubrics</h2>
              <p class="text-sm text-muted">Every activity maps directly to a Course Outcome and structured rubric criteria.</p>
            </div>
            <button
              v-if="canManageAcademic"
              type="button"
              class="btn btn-primary btn-sm"
              @click="openCreateAssignment"
            >
              + Add Assignment &amp; Rubric
            </button>
          </div>

          <AlertBanner
            v-if="canManageAcademic && mismatchedCoTaskWeights.length"
            type="warning"
            title="Assessment Weight Check"
            :messages="mismatchedCoTaskWeights.map((m) => `${m.co_code} task weights currently sum to ${m.sum}% (recommended: 100%).`)"
          />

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
                <template v-if="canManageAcademic">
                  <button type="button" class="btn btn-outline btn-sm" @click="openEditAssignment(a)">Edit</button>
                  <button
                    v-if="!a.submission_count"
                    type="button"
                    class="btn btn-ghost btn-sm"
                    @click="removeAssignment(a)"
                  >
                    Delete
                  </button>
                </template>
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
                <span
                  v-if="coursesStore.current.outcomes.length"
                  class="badge"
                  :class="Math.abs(totalCoWeight - 100) <= 0.5 ? 'badge-success' : 'badge-warning'"
                >
                  Total CO Weight: {{ totalCoWeight }}%
                </span>
              </div>
              <p class="text-sm text-muted">Syllabus learning outcomes, PO alignment (I/E/D), and minimum attainment thresholds.</p>
            </div>
            <button
              v-if="canManageAcademic"
              type="button"
              class="btn btn-primary btn-sm"
              @click="openCreateCO"
            >
              + Define Course Outcome
            </button>
          </div>

          <AlertBanner
            v-if="canManageAcademic && coursesStore.current.outcomes.length && Math.abs(totalCoWeight - 100) > 0.5"
            type="warning"
            title="CO Weight Total Notice"
            :messages="`Course Outcomes currently sum to ${totalCoWeight}%. For accurate CSU F-CID-010 final weighting, CO weights should sum to 100%.`"
          />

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
              <div class="flex items-center justify-between gap-2 mt-3">
                <p class="text-xs text-muted">
                  Linked to {{ pluralize(co.assignment_count || 0, 'formative assessment') }}
                </p>
                <div v-if="canManageAcademic" class="flex items-center gap-1">
                  <button type="button" class="btn btn-outline btn-xs" @click="openEditCO(co)">Edit</button>
                  <button
                    v-if="!co.assignment_count"
                    type="button"
                    class="btn btn-ghost btn-xs"
                    @click="removeCO(co)"
                  >
                    Delete
                  </button>
                </div>
              </div>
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
          <!-- Class-Wide CO Attainment Matrix (Instructor / Admin) -->
          <div v-if="(auth.isInstructor || auth.isAdmin) && coursesStore.classMatrix" class="card">
            <div class="card-header">
              <div>
                <h3>Class-Wide CO Attainment Matrix (F-CID-010)</h3>
                <p class="text-xs text-muted mt-1">
                  <template v-if="auth.isInstructor && coursesStore.current.my_section">
                    Showing enrolled students in <strong>{{ coursesStore.current.my_section.section_name }}</strong> (Course Outcomes are shared across all sections).
                  </template>
                  <template v-else>
                    Enrolled students' Course Outcome scores, CSU disposition, task completeness, and recorded final grades.
                  </template>
                </p>
              </div>
              <div class="flex items-center gap-2 flex-wrap">
                <select
                  v-if="auth.isAdmin && courseSections.length > 1"
                  v-model="matrixSectionFilter"
                  aria-label="Filter CO matrix by section"
                  class="form-select"
                  style="width: auto; min-width: 165px"
                >
                  <option value="ALL">All Sections ({{ coursesStore.classMatrix.rows.length }})</option>
                  <option v-for="sec in courseSections" :key="sec.id" :value="String(sec.id)">
                    {{ sec.section_name }} ({{ sec.name }})
                  </option>
                </select>
                <button
                  v-if="coursesStore.classMatrix.rows.length"
                  type="button"
                  class="btn btn-outline btn-sm"
                  @click="exportMatrixCsv"
                >
                  Export CSV
                </button>
              </div>
            </div>
            <p v-if="!filteredMatrixRows.length" class="text-sm text-muted">
              No enrolled students in this view yet.
            </p>
            <div v-else class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th class="cell-nowrap">Section</th>
                    <th v-for="co in coursesStore.classMatrix.outcomes" :key="co.id" class="cell-nowrap">
                      {{ co.co_code }}
                    </th>
                    <th class="cell-nowrap">Weighted Avg</th>
                    <th class="cell-nowrap">Tasks</th>
                    <th>CSU Disposition</th>
                    <th class="cell-nowrap">Official Grade</th>
                    <th class="cell-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in filteredMatrixRows" :key="row.student_id">
                    <td>
                      <div class="fw-600 cell-nowrap">{{ row.student_name }}</div>
                      <div class="text-xs text-muted">{{ row.institutional_id || row.program_or_title || '—' }}</div>
                    </td>
                    <td class="cell-nowrap">
                      <span v-if="row.section_name" class="badge badge-slate">{{ row.section_name }}</span>
                      <span v-else class="text-xs text-muted">—</span>
                    </td>
                    <td v-for="o in row.outcomes" :key="o.co_id" class="cell-nowrap">
                      <span
                        v-if="o.co_score_pct !== null"
                        class="badge"
                        :class="o.effective_attained ? 'badge-success' : 'badge-danger'"
                      >
                        {{ o.co_score_pct }}%<template v-if="o.intervention?.passed">*</template>
                      </span>
                      <span v-else class="text-xs text-muted">—</span>
                    </td>
                    <td class="fw-700 text-sm cell-nowrap">
                      {{ row.weighted_average_pct !== null ? `${row.weighted_average_pct}%` : '—' }}
                    </td>
                    <td class="text-xs text-muted cell-nowrap">
                      {{ row.graded_tasks_count }}/{{ row.total_tasks_count }}
                    </td>
                    <td>
                      <span class="text-xs fw-600">{{ row.csu_grading.disposition_label }}</span>
                      <div v-if="row.csu_grading.numerical_grade" class="text-xs text-muted">
                        Suggested: {{ row.csu_grading.numerical_grade }}
                      </div>
                    </td>
                    <td class="cell-nowrap">
                      <span
                        v-if="row.final_grade_status"
                        class="badge"
                        :class="row.final_grade_status === 'GRADED' ? 'badge-brand' : 'badge-warning'"
                      >
                        {{ row.final_grade_status === 'GRADED' && row.final_grade !== null ? Number(row.final_grade).toFixed(2) : 'INC' }}
                      </span>
                      <span v-else class="text-xs text-muted">Pending</span>
                    </td>
                    <td class="cell-nowrap">
                      <div class="flex items-center gap-1">
                        <button
                          type="button"
                          class="btn btn-outline btn-xs"
                          @click="onSelectStudentCO(row.student_id)"
                        >
                          Inspect
                        </button>
                        <button
                          v-if="canManageAcademic"
                          type="button"
                          class="btn btn-primary btn-xs"
                          @click="openFinalGradeModalForRow(row)"
                        >
                          {{ row.final_grade_status ? 'Edit Grade' : 'Record Grade' }}
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div v-if="(auth.isInstructor || auth.isAdmin) && inspectableRosterStudents.length" class="card">
            <label for="co-student-select" class="form-label">Inspect Individual Student CO Attainment</label>
            <select
              id="co-student-select"
              :value="selectedStudentId || ''"
              class="form-select mt-1"
              style="max-width: 420px"
              @change="onSelectStudentCO(Number(($event.target as HTMLSelectElement).value))"
            >
              <option v-for="s in inspectableRosterStudents" :key="s.student_id" :value="s.student_id">
                {{ s.first_name }} {{ s.last_name }} ({{ s.institutional_id || s.email }})<template v-if="s.section_name"> · {{ s.section_name }}</template> — {{ s.status_label }}
              </option>
            </select>
          </div>

          <div v-if="coursesStore.coAttainment" class="card">
            <div
              v-if="canManageAcademic && coursesStore.coAttainment.enrollment_id && coursesStore.coAttainment.outcomes.some((o) => o.co_score_pct !== null && !o.attained)"
              class="intervention-bar mb-4"
            >
              <span class="text-xs fw-600">
                Log CSU Intervention / Removal Exam for unattained COs:
              </span>
              <div class="flex flex-wrap gap-2">
                <button
                  v-for="o in coursesStore.coAttainment.outcomes.filter((x) => x.co_score_pct !== null && !x.attained)"
                  :key="o.co_id"
                  type="button"
                  class="btn btn-outline btn-xs"
                  @click="openInterventionModal(coursesStore.coAttainment!.enrollment_id!, coursesStore.coAttainment!.student_name, o.co_id, o.co_code, o.co_score_pct, o.intervention)"
                >
                  {{ o.intervention ? `Update ${o.co_code} Intervention` : `Log ${o.co_code} Intervention` }}
                </button>
              </div>
            </div>
            <COAttainmentPanel :attainment="coursesStore.coAttainment" />
          </div>
          <EmptyState v-else title="No CO attainment data available yet" />
        </section>

        <!-- TAB 4: COURSE MODULES -->
        <section v-if="activeTab === 'modules'" class="stack">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2>Course Modules</h2>
              <p class="text-sm text-muted">Sequential topic units organized by sequence order, with linked assignments.</p>
            </div>
            <button
              v-if="canManageAcademic"
              type="button"
              class="btn btn-primary btn-sm"
              @click="openCreateModule"
            >
              + Add Module
            </button>
          </div>

          <EmptyState v-if="!coursesStore.current.modules.length" title="No modules published yet" />
          <div v-else class="stack">
            <article v-for="m in coursesStore.current.modules" :key="m.id" class="card module-card">
              <div class="module-num">{{ m.sequence_order }}</div>
              <div class="flex-1">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                  <div class="flex items-center gap-2 flex-wrap">
                    <h3>{{ m.title }}</h3>
                    <StatusBadge :status="m.is_published ? 'PUBLISHED' : 'DRAFT'" />
                  </div>
                  <div v-if="canManageAcademic" class="flex items-center gap-1">
                    <button type="button" class="btn btn-outline btn-xs" @click="toggleModulePublished(m)">
                      {{ m.is_published ? 'Set Draft' : 'Publish' }}
                    </button>
                    <button type="button" class="btn btn-outline btn-xs" @click="openEditModule(m)">Edit</button>
                    <button type="button" class="btn btn-ghost btn-xs" @click="removeModule(m)">Delete</button>
                  </div>
                </div>
                <p v-if="m.summary" class="text-sm text-muted mt-1">{{ m.summary }}</p>

                <!-- Linked Assignments for this Module -->
                <div
                  v-if="coursesStore.current.assignments.some((a) => a.module_id === m.id)"
                  class="module-assigns mt-3"
                >
                  <div class="text-xs fw-700 text-muted mb-1">MODULE ACTIVITIES</div>
                  <div class="flex flex-wrap gap-2">
                    <NuxtLink
                      v-for="a in coursesStore.current.assignments.filter((x) => x.module_id === m.id)"
                      :key="a.id"
                      :to="`/assignments/${a.id}`"
                      class="module-assign-chip"
                    >
                      <span class="badge badge-brand">{{ a.co_code }}</span>
                      <span>{{ a.title }}</span>
                    </NuxtLink>
                  </div>
                </div>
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
              v-if="canManageAcademic"
              type="button"
              class="btn btn-primary btn-sm"
              @click="openCreateAnn"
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
              <div class="flex items-center justify-between gap-2 flex-wrap mt-3">
                <p class="text-xs text-muted">
                  Posted by <strong>{{ ann.author_name }}</strong> ({{ ann.author_role }})
                </p>
                <div v-if="canManageAcademic" class="flex items-center gap-1">
                  <button type="button" class="btn btn-outline btn-xs" @click="togglePinAnn(ann)">
                    {{ ann.is_pinned ? 'Unpin' : 'Pin' }}
                  </button>
                  <button type="button" class="btn btn-outline btn-xs" @click="openEditAnn(ann)">Edit</button>
                  <button type="button" class="btn btn-ghost btn-xs" @click="removeAnn(ann)">Delete</button>
                </div>
              </div>
            </article>
          </div>
        </section>

        <!-- TAB 6: ENROLLMENTS & UNENROLLED STUDENT ROSTER -->
        <section v-if="activeTab === 'roster' && (auth.isInstructor || auth.isAdmin)" class="stack">
          <div>
            <h2>Enrollments &amp; Unenrolled Student Roster</h2>
            <p class="text-sm text-muted">
              Faculty-in-charge oversight for enrolled, pending, and <strong>verified unenrolled students (with explicit status)</strong>.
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
              <button
                type="button"
                class="pill-btn"
                :class="{ active: rosterFilter === 'WITHDRAWN' }"
                @click="rosterFilter = 'WITHDRAWN'"
              >
                Withdrawn
              </button>
            </div>

            <div class="flex items-center gap-2 flex-wrap">
              <select
                v-if="auth.isAdmin && courseSections.length > 1"
                v-model="rosterSectionFilter"
                aria-label="Filter roster by section"
                class="form-select"
                style="width: auto; min-width: 155px"
              >
                <option value="ALL">All Sections</option>
                <option v-for="sec in courseSections" :key="sec.id" :value="String(sec.id)">
                  {{ sec.section_name }} ({{ sec.name }})
                </option>
                <option value="NONE">Unassigned</option>
              </select>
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
          </div>

          <!-- Bulk Action Bar when rows are selected -->
          <div v-if="canManageAcademic && selectedRosterIds.length > 0" class="bulk-bar animate-in">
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
                  <th v-if="canManageAcademic" style="width: 40px">
                    <input
                      type="checkbox"
                      aria-label="Select all visible students"
                      :checked="allVisibleSelected"
                      @change="toggleSelectAll"
                    />
                  </th>
                  <th>Student</th>
                  <th class="cell-nowrap">Section</th>
                  <th class="cell-nowrap">Institutional ID</th>
                  <th class="cell-nowrap">Program</th>
                  <th class="cell-nowrap">Enrollment Status</th>
                  <th>Status Details</th>
                  <th class="cell-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="stu in filteredRoster" :key="stu.student_id">
                  <td v-if="canManageAcademic">
                    <input
                      v-if="!stu.in_other_section"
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
                  <td class="cell-nowrap">
                    <span v-if="stu.section_name" class="badge" :class="stu.in_other_section ? 'badge-slate' : 'badge-brand'">
                      {{ stu.section_name }}
                    </span>
                    <span v-else class="text-xs text-muted">—</span>
                  </td>
                  <td class="text-sm cell-nowrap">{{ stu.institutional_id || '—' }}</td>
                  <td class="text-sm cell-nowrap">{{ stu.program_or_title || '—' }}</td>
                  <td class="cell-nowrap">
                    <StatusBadge :status="stu.status" :label="stu.status_label" />
                  </td>
                  <td class="text-xs text-muted">
                    <div>{{ stu.status_note }}</div>
                    <div v-if="stu.status_reason" class="mt-1" style="color: var(--text-primary)">
                      Note: {{ stu.status_reason }}
                    </div>
                    <div v-if="stu.final_grade_status" class="mt-1">
                      <span class="badge" :class="stu.final_grade_status === 'GRADED' ? 'badge-brand' : 'badge-warning'">
                        {{ stu.final_grade_status === 'GRADED' ? `Final Grade: ${Number(stu.final_grade).toFixed(2)}` : 'Status: INC' }}
                      </span>
                    </div>
                    <div v-if="stu.faculty_in_charge_name" class="mt-1">
                      Instructor: {{ stu.faculty_in_charge_name }}
                    </div>
                  </td>
                  <td class="cell-nowrap">
                    <div v-if="canManageAcademic && stu.in_other_section" class="text-xs text-muted">
                      <span class="badge badge-slate">In {{ stu.section_name }} ({{ stu.faculty_in_charge_name }})</span>
                    </div>
                    <div v-else-if="canManageAcademic" class="roster-action-row">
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
                    <div v-else-if="auth.isAdmin && courseSections.length" class="roster-action-row">
                      <template v-if="stu.enrollment_id && ['APPROVED', 'PENDING'].includes(stu.status)">
                        <select
                          :value="stu.section_id || ''"
                          class="form-select"
                          style="width: auto; min-width: 145px; padding: 0.25rem 0.45rem; font-size: 0.78rem"
                          :disabled="busyId === stu.enrollment_id || Boolean(stu.final_grade_status)"
                          :aria-label="`Assign section for ${stu.first_name} ${stu.last_name}`"
                          @change="handleAdminReassignSection(stu, Number(($event.target as HTMLSelectElement).value))"
                        >
                          <option v-for="sec in courseSections" :key="sec.id" :value="sec.id">
                            {{ sec.section_name }} ({{ sec.name }})
                          </option>
                        </select>
                      </template>
                      <template v-else>
                        <select
                          v-model.number="adminAssignSectionTarget[stu.student_id]"
                          class="form-select"
                          style="width: auto; min-width: 135px; padding: 0.25rem 0.45rem; font-size: 0.78rem"
                          :disabled="busyId === stu.student_id"
                          :aria-label="`Target section for ${stu.first_name} ${stu.last_name}`"
                        >
                          <option v-for="sec in courseSections" :key="sec.id" :value="sec.id">
                            {{ sec.section_name }} ({{ sec.name }})
                          </option>
                        </select>
                        <button
                          type="button"
                          class="btn btn-primary btn-xs"
                          :disabled="busyId === stu.student_id"
                          @click="handleDirectEnrollStudent(stu.student_id, `${stu.first_name} ${stu.last_name}`, adminAssignSectionTarget[stu.student_id])"
                        >
                          Assign Section
                        </button>
                      </template>
                    </div>
                    <span v-else class="text-xs text-muted">Audit view</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>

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
          label="Reason / Note (Recorded & sent to student)"
          placeholder="e.g. Prerequisite not completed, or section transfer..."
        />
        <div class="flex justify-between gap-2 mt-4">
          <button type="button" class="btn btn-ghost" @click="confirmModal.open = false">Cancel</button>
          <button type="button" class="btn btn-danger" @click="confirmDestructiveAction">
            {{ confirmModal.actionLabel }}
          </button>
        </div>
      </AppModal>

      <!-- STUDENT SELF-WITHDRAW MODAL -->
      <AppModal
        :open="withdrawModal.open"
        title="Withdraw from Course?"
        :subtitle="`${coursesStore.current.course_code} — ${coursesStore.current.title}`"
        @close="withdrawModal.open = false"
      >
        <p class="text-sm mb-4">
          Withdrawing changes your enrollment status to <strong>Withdrawn</strong> (W) and notifies your instructor. You can request re-enrollment later if needed.
        </p>
        <FormField
          v-model="withdrawModal.reason"
          name="withdraw_reason"
          label="Reason for Withdrawal (Optional)"
          placeholder="e.g. Schedule conflict or academic load adjustment"
        />
        <div class="flex justify-between gap-2 mt-4">
          <button type="button" class="btn btn-ghost" @click="withdrawModal.open = false">Cancel</button>
          <button type="button" class="btn btn-danger" :disabled="withdrawModal.saving" @click="confirmWithdraw">
            {{ withdrawModal.saving ? 'Withdrawing...' : 'Confirm Withdrawal' }}
          </button>
        </div>
      </AppModal>

      <!-- EDIT COURSE MODAL -->
      <AppModal
        :open="editCourseModal.open"
        title="Edit Course Details"
        @close="editCourseModal.open = false"
      >
        <AlertBanner v-if="editCourseModal.errors.length" type="error" :messages="editCourseModal.errors" />
        <form @submit.prevent="submitEditCourse">
          <template v-if="auth.isAdmin">
            <div class="form-grid-2">
              <FormField v-model="editCourseModal.course_code" name="ec_code" label="Course Code" required />
              <FormField v-model="editCourseModal.academic_term" name="ec_term" label="Academic Term" />
            </div>
            <FormField v-model="editCourseModal.title" name="ec_title" label="Course Title" required />
          </template>
          <FormField
            v-model="editCourseModal.description"
            name="ec_desc"
            label="Syllabus Description"
            type="textarea"
            :rows="4"
          />
          <div class="flex justify-between mt-4">
            <button type="button" class="btn btn-ghost" @click="editCourseModal.open = false">Cancel</button>
            <button type="submit" class="btn btn-primary" :disabled="editCourseModal.saving">
              {{ editCourseModal.saving ? 'Saving...' : 'Save Course' }}
            </button>
          </div>
        </form>
      </AppModal>

      <!-- COURSE-LEVEL FINAL GRADE / INC MODAL (Pre-filled from CSU calculation) -->
      <AppModal
        :open="finalGradeModal.open"
        :title="`Course Final Grade — ${finalGradeModal.studentName}`"
        subtitle="Pre-filled from the student's computed CSU F-CID-010 CO attainment when available."
        @close="finalGradeModal.open = false"
      >
        <div v-if="finalGradeModal.csuSummaryLabel" class="co-callout mb-3">
          <div>
            <div class="text-xs fw-700">COMPUTED CSU OBE DISPOSITION</div>
            <div class="text-sm mt-1">
              <strong>{{ finalGradeModal.csuSummaryLabel }}</strong>
              <span v-if="finalGradeModal.csuAvgPct !== null"> · Weighted Avg: {{ finalGradeModal.csuAvgPct }}%</span>
              <span v-if="finalGradeModal.completenessLabel" class="text-muted"> · {{ finalGradeModal.completenessLabel }}</span>
            </div>
          </div>
        </div>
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
            step="0.25"
            hint="Standard CSU grading scale (1.00 highest, 3.00 passing, 5.00 failed)."
            required
          />
          <FormField
            v-model="finalGradeModal.gradeRemarks"
            name="fg_remarks"
            label="Grade Remarks (Optional)"
            type="textarea"
            :rows="2"
            placeholder="e.g. Completed all OBE course requirements."
          />
          <div class="flex justify-between gap-2 mt-4">
            <button type="button" class="btn btn-ghost" @click="finalGradeModal.open = false">Cancel</button>
            <button type="submit" class="btn btn-primary" :disabled="finalGradeModal.saving">
              {{ finalGradeModal.saving ? 'Saving...' : 'Save Final Grade' }}
            </button>
          </div>
        </form>
      </AppModal>

      <!-- LOG CSU INTERVENTION / REMOVAL EXAM MODAL -->
      <AppModal
        :open="interventionModal.open"
        :title="`Log Intervention — ${interventionModal.coCode}`"
        :subtitle="`${interventionModal.studentName} · Original CO Score: ${interventionModal.originalPct ?? 0}%`"
        @close="interventionModal.open = false"
      >
        <AlertBanner v-if="interventionModal.errors.length" type="error" :messages="interventionModal.errors" />
        <form @submit.prevent="submitIntervention">
          <FormField
            v-model="interventionModal.interventionScorePct"
            name="intv_score"
            label="Intervention / Removal Exam Score (%)"
            type="number"
            :min="0"
            :max="100"
            required
          />
          <label class="flex items-center gap-2 text-sm fw-600 mb-3">
            <input v-model="interventionModal.passed" type="checkbox" />
            Passed Intervention / Removal Exam (marks CO as remediated under CSU Rules 2 &amp; 3)
          </label>
          <FormField
            v-model="interventionModal.remarks"
            name="intv_remarks"
            label="Remediation Remarks"
            type="textarea"
            :rows="2"
            placeholder="e.g. Passed removal laboratory practical exam on triggers and RBAC."
          />
          <div class="flex justify-between mt-4">
            <button type="button" class="btn btn-ghost" @click="interventionModal.open = false">Cancel</button>
            <button type="submit" class="btn btn-primary" :disabled="interventionModal.saving">
              {{ interventionModal.saving ? 'Saving...' : 'Save Intervention' }}
            </button>
          </div>
        </form>
      </AppModal>

      <AssignInstructorsModal
        :open="showAssignModal"
        :course="coursesStore.current"
        @close="showAssignModal = false"
      />

      <!-- MODAL: ADD / EDIT MODULE -->
      <AppModal
        :open="showModuleModal"
        :title="editingModuleId ? 'Edit Course Module' : 'Add Course Module'"
        @close="showModuleModal = false"
      >
        <AlertBanner v-if="modalErr.length" type="error" :messages="modalErr" />
        <form @submit.prevent="submitModule">
          <FormField v-model="moduleForm.title" name="mod_title" label="Module Title" required />
          <FormField v-model="moduleForm.summary" name="mod_summary" label="Summary / Reading Notes" type="textarea" />
          <FormField v-model="moduleForm.sequence_order" name="mod_order" label="Sequence Order" type="number" :min="1" required />
          <label class="flex items-center gap-2 text-sm fw-600 mb-3">
            <input v-model="moduleForm.is_published" type="checkbox" />
            Published (visible to enrolled students)
          </label>
          <div class="flex justify-between mt-4">
            <button type="button" class="btn btn-ghost" @click="showModuleModal = false">Cancel</button>
            <button type="submit" class="btn btn-primary" :disabled="submittingModal">
              {{ editingModuleId ? 'Save Changes' : 'Save Module' }}
            </button>
          </div>
        </form>
      </AppModal>

      <!-- MODAL: POST / EDIT ANNOUNCEMENT -->
      <AppModal
        :open="showAnnModal"
        :title="editingAnnId ? 'Edit Announcement' : 'Post Course Announcement'"
        @close="showAnnModal = false"
      >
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
            <button type="submit" class="btn btn-primary" :disabled="submittingModal">
              {{ editingAnnId ? 'Save Changes' : 'Publish' }}
            </button>
          </div>
        </form>
      </AppModal>

      <!-- MODAL: DEFINE / EDIT COURSE OUTCOME -->
      <AppModal
        :open="showCOModal"
        :title="editingCoId ? 'Edit Course Outcome (CO)' : 'Define Course Outcome (CO)'"
        @close="showCOModal = false"
      >
        <AlertBanner v-if="modalErr.length" type="error" :messages="modalErr" />
        <div v-if="!editingCoId && (coursesStore.current?.outcomes?.length || 0) < 3" class="mb-3">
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
            <button type="submit" class="btn btn-primary" :disabled="submittingModal">
              {{ editingCoId ? 'Save Changes' : 'Save Course Outcome' }}
            </button>
          </div>
        </form>
      </AppModal>

      <!-- MODAL: CREATE / EDIT CO-MAPPED ASSIGNMENT & RUBRIC BUILDER -->
      <AppModal
        :open="showAssignmentModal"
        :title="editingAssignmentId ? 'Edit Assignment & Rubrics' : 'Create CO-Mapped Assignment & Rubrics'"
        subtitle="Map this coursework to a Course Outcome, Module, and rubric breakdown."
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
              <label for="as-mod" class="form-label">Course Module (Optional)</label>
              <select id="as-mod" v-model="assignmentForm.module_id" class="form-select">
                <option value="">— No Module Linked —</option>
                <option v-for="m in coursesStore.current.modules" :key="m.id" :value="m.id">
                  Module {{ m.sequence_order }}: {{ m.title }}
                </option>
              </select>
            </div>
          </div>

          <div class="form-grid-2">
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
            <div class="form-group">
              <label for="as-domain" class="form-label">Domain Evaluation (C/P/A)</label>
              <select id="as-domain" v-model="assignmentForm.domain_tag" class="form-select">
                <option value="C">C (Cognitive)</option>
                <option value="C/P">C/P (Cognitive &amp; Psychomotor)</option>
                <option value="C/A">C/A (Cognitive &amp; Affective)</option>
                <option value="C/A/P">C/A/P (Cognitive, Affective, Psychomotor)</option>
              </select>
            </div>
          </div>

          <div class="form-grid-2">
            <FormField v-model="assignmentForm.max_score" name="as_max" label="Max Score" type="number" :min="1" :max="1000" required />
            <FormField v-model="assignmentForm.passing_score" name="as_pass" label="Passing Score" type="number" :min="0" :max="assignmentForm.max_score" required />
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
              {{ submittingModal ? 'Saving...' : editingAssignmentId ? 'Save Changes' : 'Publish Assignment' }}
            </button>
          </div>
        </form>
      </AppModal>
    </template>
  </div>
</template>

<style scoped>
.join-code-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  padding: 0.3rem 0.65rem;
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: var(--radius-full);
  color: #ffffff;
  font-size: 0.82rem;
}
.jc-btn {
  border: 1px solid rgba(255, 255, 255, 0.4);
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.1rem 0.45rem;
  border-radius: var(--radius-full);
  cursor: pointer;
}
.jc-btn:hover {
  background: rgba(255, 255, 255, 0.26);
}
.gate-card {
  border: 1.5px solid var(--brand-100);
}
.gate-actions {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  flex-wrap: wrap;
}
.gate-join-form {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.co-callout {
  padding: 0.75rem 1rem;
  background: var(--brand-50);
  border: 1px solid var(--brand-100);
  border-radius: var(--radius-md);
}
.intervention-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding: 0.75rem 1rem;
  background: var(--warning-bg);
  border: 1px solid var(--warning-border);
  border-radius: var(--radius-md);
}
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
.module-assigns {
  padding-top: 0.65rem;
  border-top: 1px dashed var(--border-subtle);
}
.module-assign-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.3rem 0.65rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  font-size: 0.82rem;
  font-weight: 600;
  text-decoration: none !important;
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
.btn-xs {
  padding: 0.2rem 0.55rem;
  font-size: 0.74rem;
  min-height: 26px;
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
.hero-sections-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}
.hero-section-pill {
  font-size: 0.76rem;
  padding: 0.25rem 0.6rem;
  border-radius: var(--radius-full);
  background: rgba(255, 255, 255, 0.14);
  color: #ffffff;
  border: 1px solid rgba(255, 255, 255, 0.24);
}
.hero-section-pill-btn {
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}
.hero-section-pill-btn:hover {
  background: rgba(255, 255, 255, 0.24);
}
.hero-section-pill-btn.is-active {
  background: rgba(255, 255, 255, 0.92);
  color: var(--brand-800);
  border-color: #ffffff;
}
</style>
