<script setup lang="ts">
import type { Role, User } from '~/types'
import { useAuthStore } from '~/stores/auth'
import { useCoursesStore } from '~/stores/courses'
import {
  CSU_DEPARTMENTS,
  composeInstructorProgramTitle,
  getDepartmentByCode,
  getDepartmentDisplayName,
  getProgramsForDepartment,
  splitInstructorProgramTitle,
} from '~/utils/departments'

definePageMeta({
  middleware: ['auth', 'role'],
  roles: ['ADMIN'],
})

const auth = useAuthStore()
const { request } = useApi()
const coursesStore = useCoursesStore()
const route = useRoute()
const toast = useToast()

const users = ref<User[]>([])
const roleFilter = ref<string>(
  route.query.filter === 'PENDING_VERIFICATION' ? 'PENDING_VERIFICATION' : 'ALL'
)
const searchQuery = ref('')
const loading = ref(true)
const showModal = ref(false)
const assignInstructorTarget = ref<User | null>(null)
const creating = ref(false)
const errList = ref<string[]>([])
const successMsg = ref('')
const courseSearch = ref('')
const busyUserId = ref<number | null>(null)

// Proof Preview Modal
const previewProof = ref<{ file_name: string; file_url: string } | null>(null)

// Reject Student Verification Modal
const rejectModal = reactive({
  open: false,
  user: null as User | null,
  notes: '',
  saving: false,
  errors: [] as string[],
})

// Edit User Modal
const editModal = reactive({
  open: false,
  userId: 0,
  email: '',
  first_name: '',
  last_name: '',
  role: 'STUDENT' as Role,
  institutional_id: '',
  department: '',
  program: '',
  program_or_title: '',
  password: '',
  saving: false,
  errors: [] as string[],
})

const form = reactive({
  first_name: '',
  last_name: '',
  email: '',
  role: 'INSTRUCTOR' as Role,
  institutional_id: '',
  department: '',
  program: '',
  program_or_title: '',
  password: 'Password123!',
  course_ids: [] as number[],
  primary_course_ids: [] as number[],
  section_names: {} as Record<number, string>,
})

const provisionPrograms = computed(() => getProgramsForDepartment(form.department))
const editPrograms = computed(() => getProgramsForDepartment(editModal.department))

const pendingVerificationCount = computed(
  () =>
    users.value.filter(
      (u) => u.role === 'STUDENT' && u.verification_status === 'PENDING_VERIFICATION'
    ).length
)

const filteredCourses = computed(() => {
  const q = courseSearch.value.trim().toLowerCase()
  return coursesStore.courses.filter((c) => {
    if (!q) return true
    return (
      c.course_code.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      (c.instructor_name || '').toLowerCase().includes(q)
    )
  })
})

const programOrTitleLabel = computed(() => {
  if (form.role === 'STUDENT') return 'Program'
  if (form.role === 'INSTRUCTOR') return 'Academic Rank / Title'
  return 'Role / Title'
})

const programOrTitlePlaceholder = computed(() => {
  if (form.role === 'STUDENT') return 'e.g. BSIT'
  if (form.role === 'INSTRUCTOR') return 'e.g. Instructor II'
  return 'e.g. System Administrator'
})

function nextAutoProvisionSection(courseId: number): string {
  const course = coursesStore.courses.find((c) => c.id === courseId)
  const used = new Set(
    (course?.sections || course?.instructors || []).map((s) => s.section_name.trim().toLowerCase())
  )
  for (let i = 0; i < 26; i++) {
    const candidate = `Section ${String.fromCharCode(65 + i)}`
    if (!used.has(candidate.toLowerCase())) return candidate
  }
  return 'Section A'
}

function toggleProvisionCourse(courseId: number) {
  if (form.course_ids.includes(courseId)) {
    form.course_ids = form.course_ids.filter((id) => id !== courseId)
    form.primary_course_ids = form.primary_course_ids.filter((id) => id !== courseId)
  } else {
    form.course_ids = [...form.course_ids, courseId]
    if (!form.section_names[courseId]?.trim()) {
      form.section_names = {
        ...form.section_names,
        [courseId]: nextAutoProvisionSection(courseId),
      }
    }
  }
}

function toggleProvisionPrimary(courseId: number) {
  if (!form.course_ids.includes(courseId)) {
    form.course_ids = [...form.course_ids, courseId]
  }
  if (form.primary_course_ids.includes(courseId)) {
    form.primary_course_ids = form.primary_course_ids.filter((id) => id !== courseId)
  } else {
    form.primary_course_ids = [...form.primary_course_ids, courseId]
  }
}

function openProvisionModal() {
  errList.value = []
  courseSearch.value = ''
  showModal.value = true
  coursesStore.fetchCourses().catch(() => {})
}

function closeProvisionModal() {
  showModal.value = false
  courseSearch.value = ''
}

function onProvisionDepartmentChange() {
  form.program = ''
}

function onProvisionRoleChange() {
  form.program = ''
}

function onEditDepartmentChange() {
  editModal.program = ''
}

function openEditModal(u: User) {
  editModal.open = true
  editModal.userId = u.id
  editModal.email = u.email
  editModal.first_name = u.profile.first_name
  editModal.last_name = u.profile.last_name
  editModal.role = u.role
  editModal.institutional_id = u.profile.institutional_id || ''
  const matchedDept = getDepartmentByCode(u.profile.department)
  editModal.department = matchedDept ? matchedDept.code : (u.profile.department || '')
  if (u.role === 'INSTRUCTOR') {
    const parsed = splitInstructorProgramTitle(u.profile.program_or_title, editModal.department)
    editModal.program_or_title = parsed.rank
    editModal.program = parsed.program
  } else if (u.role === 'STUDENT') {
    editModal.program = u.profile.program_or_title || ''
    editModal.program_or_title = ''
  } else {
    editModal.program = ''
    editModal.program_or_title = u.profile.program_or_title || ''
  }
  editModal.password = ''
  editModal.errors = []
}

async function saveEditUser() {
  editModal.errors = []
  if ((editModal.role === 'INSTRUCTOR' || editModal.role === 'STUDENT') && !editModal.department.trim()) {
    editModal.errors = ['Please select a College / Department.']
    return
  }
  editModal.saving = true
  try {
    const savedProgramOrTitle =
      editModal.role === 'INSTRUCTOR'
        ? composeInstructorProgramTitle(editModal.program_or_title, editModal.program)
        : editModal.role === 'STUDENT'
          ? editModal.program.trim()
          : editModal.program_or_title.trim()
    await request(`/users/${editModal.userId}`, {
      method: 'PATCH',
      body: {
        first_name: editModal.first_name.trim(),
        last_name: editModal.last_name.trim(),
        role: editModal.role,
        institutional_id: editModal.institutional_id.trim() || null,
        department: editModal.department.trim() || null,
        program_or_title: savedProgramOrTitle || null,
        ...(editModal.password.trim() ? { password: editModal.password } : {}),
      },
    })
    editModal.open = false
    toast.success('User account updated.')
    await loadUsers()
  } catch (err) {
    editModal.errors = extractApiError(err)
  } finally {
    editModal.saving = false
  }
}

async function toggleUserActive(u: User) {
  busyUserId.value = u.id
  try {
    await request(`/users/${u.id}`, {
      method: 'PATCH',
      body: { is_active: !u.is_active },
    })
    toast.show(
      `${u.profile.first_name} ${u.profile.last_name} is now ${!u.is_active ? 'Active' : 'Inactive'}.`,
      !u.is_active ? 'success' : 'warning'
    )
    await loadUsers()
  } catch (err) {
    toast.error(extractApiError(err)[0])
  } finally {
    busyUserId.value = null
  }
}

async function verifyStudent(u: User) {
  busyUserId.value = u.id
  try {
    await request(`/users/${u.id}/verify`, {
      method: 'PATCH',
      body: { status: 'VERIFIED' },
    })
    toast.success(`${u.profile.first_name} ${u.profile.last_name} verified! Student access is now unlocked.`)
    await loadUsers()
  } catch (err) {
    toast.error(extractApiError(err)[0])
  } finally {
    busyUserId.value = null
  }
}

function openRejectModal(u: User) {
  rejectModal.open = true
  rejectModal.user = u
  rejectModal.notes = ''
  rejectModal.errors = []
}

async function confirmRejectStudent() {
  if (!rejectModal.user) return
  rejectModal.errors = []
  if (rejectModal.notes.trim().length < 3) {
    rejectModal.errors = ['Please enter a brief reason (e.g. Unclear COR or ID mismatch).']
    return
  }
  rejectModal.saving = true
  try {
    await request(`/users/${rejectModal.user.id}/verify`, {
      method: 'PATCH',
      body: { status: 'REJECTED', notes: rejectModal.notes.trim() },
    })
    toast.warning(`Verification rejected for ${rejectModal.user.profile.first_name} ${rejectModal.user.profile.last_name}.`)
    rejectModal.open = false
    await loadUsers()
  } catch (err) {
    rejectModal.errors = extractApiError(err)
  } finally {
    rejectModal.saving = false
  }
}

async function loadUsers() {
  loading.value = true
  try {
    users.value = await request<User[]>('/users')
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  await Promise.all([loadUsers(), coursesStore.fetchCourses().catch(() => {})])
})

const filteredUsers = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return users.value.filter((u) => {
    let matchesRole = true
    if (roleFilter.value === 'PENDING_VERIFICATION') {
      matchesRole = u.role === 'STUDENT' && u.verification_status === 'PENDING_VERIFICATION'
    } else if (roleFilter.value !== 'ALL') {
      matchesRole = u.role === roleFilter.value
    }
    const matchesSearch =
      !q ||
      `${u.profile.first_name} ${u.profile.last_name}`.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.profile.institutional_id || '').toLowerCase().includes(q)
    return matchesRole && matchesSearch
  })
})

async function handleProvision() {
  errList.value = []
  if ((form.role === 'INSTRUCTOR' || form.role === 'STUDENT') && !form.department.trim()) {
    errList.value = ['Please select a College / Department.']
    return
  }
  creating.value = true
  try {
    const resolvedProgramOrTitle =
      form.role === 'INSTRUCTOR'
        ? composeInstructorProgramTitle(form.program_or_title, form.program)
        : form.role === 'STUDENT'
          ? form.program.trim()
          : form.program_or_title.trim()
    const payload: Record<string, any> = {
      first_name: form.first_name,
      last_name: form.last_name,
      email: form.email,
      role: form.role,
      institutional_id: form.institutional_id,
      department: form.department.trim() || null,
      program_or_title: resolvedProgramOrTitle || null,
      password: form.password,
    }
    if (form.role === 'INSTRUCTOR' && form.course_ids.length > 0) {
      payload.course_ids = form.course_ids
      payload.primary_course_ids = form.primary_course_ids
      payload.section_names = form.course_ids.reduce(
        (acc, cid) => {
          acc[cid] = (form.section_names[cid] || nextAutoProvisionSection(cid)).trim()
          return acc
        },
        {} as Record<number, string>
      )
    }
    await request<User>('/users', { method: 'POST', body: payload })
    closeProvisionModal()
    form.first_name = ''
    form.last_name = ''
    form.email = ''
    form.institutional_id = ''
    form.department = ''
    form.program = ''
    form.program_or_title = ''
    form.course_ids = []
    form.primary_course_ids = []
    form.section_names = {}
    successMsg.value = 'User account provisioned successfully.'
    await Promise.all([loadUsers(), coursesStore.fetchCourses().catch(() => {})])
  } catch (err) {
    errList.value = extractApiError(err)
  } finally {
    creating.value = false
  }
}
</script>

<template>
  <div>
    <section class="hero-banner">
      <div class="hero-row">
        <div>
          <span class="badge badge-purple mb-2">ADMINISTRATOR</span>
          <h1>User Account Governance &amp; Student Verification</h1>
          <p class="mt-1">Verify student identities, provision faculty/admin accounts, and manage active status.</p>
        </div>
        <button type="button" class="btn btn-hero" @click="openProvisionModal">
          + Provision Account
        </button>
      </div>
    </section>

    <AlertBanner v-if="successMsg" type="success" :messages="successMsg" />

    <div class="users-toolbar mb-4">
      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="pill-btn"
          :class="{ active: roleFilter === 'ALL' }"
          @click="roleFilter = 'ALL'"
        >
          All Users ({{ users.length }})
        </button>
        <button
          type="button"
          class="pill-btn"
          :class="{ active: roleFilter === 'PENDING_VERIFICATION' }"
          @click="roleFilter = 'PENDING_VERIFICATION'"
        >
          Pending Verification ({{ pendingVerificationCount }})
        </button>
        <button
          v-for="r in ['STUDENT', 'INSTRUCTOR', 'ADMIN']"
          :key="r"
          type="button"
          class="pill-btn"
          :class="{ active: roleFilter === r }"
          @click="roleFilter = r"
        >
          {{ r }}
        </button>
      </div>
      <input
        v-model="searchQuery"
        type="search"
        class="form-input users-search"
        placeholder="Search name, email, or ID..."
      />
    </div>

    <LoadingState v-if="loading" message="Loading directory..." />

    <div v-else class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Role</th>
            <th>Institutional ID</th>
            <th>Verification</th>
            <th>Department / Program</th>
            <th>Assigned Courses</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="u in filteredUsers" :key="u.id">
            <td class="fw-600">{{ u.profile.first_name }} {{ u.profile.last_name }}</td>
            <td class="text-sm">{{ u.email }}</td>
            <td><StatusBadge :status="u.role" /></td>
            <td class="text-sm">{{ u.profile.institutional_id || '—' }}</td>
            <td>
              <div class="flex flex-col gap-1">
                <StatusBadge :status="u.verification_status || 'VERIFIED'" />
                <button
                  v-if="u.verification_proof_url"
                  type="button"
                  class="btn btn-ghost btn-xs"
                  @click="previewProof = { file_name: u.verification_proof_name || 'verification-proof.pdf', file_url: u.verification_proof_url }"
                >
                  Preview Proof
                </button>
              </div>
            </td>
            <td class="text-sm text-muted" :title="getDepartmentDisplayName(u.profile.department) || undefined">
              {{ u.profile.department || '—' }} · {{ u.profile.program_or_title || '—' }}
            </td>
            <td>
              <div v-if="u.role === 'INSTRUCTOR' && u.assigned_courses?.length" class="flex flex-wrap gap-2">
                <span
                  v-for="ac in u.assigned_courses"
                  :key="ac.course_id"
                  class="badge"
                  :class="ac.is_primary ? 'badge-brand' : 'badge-accent'"
                  :title="`${ac.title}${ac.join_code ? ` · Join Code: ${ac.join_code}` : ''}`"
                >
                  {{ ac.course_code }}<template v-if="ac.section_name"> · {{ ac.section_name }}</template>{{ ac.is_primary ? ' (Primary)' : '' }}
                </span>
              </div>
              <span v-else-if="u.role === 'INSTRUCTOR'" class="text-xs text-muted">No courses assigned</span>
              <span v-else class="text-xs text-muted">—</span>
            </td>
            <td>
              <span class="badge" :class="u.is_active ? 'badge-success' : 'badge-slate'">
                {{ u.is_active ? 'Active' : 'Inactive' }}
              </span>
            </td>
            <td class="cell-nowrap">
              <div class="flex items-center gap-1 flex-wrap">
                <template v-if="u.role === 'STUDENT' && u.verification_status !== 'VERIFIED'">
                  <button
                    type="button"
                    class="btn btn-success btn-xs"
                    :disabled="busyUserId === u.id"
                    @click="verifyStudent(u)"
                  >
                    Verify
                  </button>
                  <button
                    v-if="u.verification_status === 'PENDING_VERIFICATION'"
                    type="button"
                    class="btn btn-danger btn-xs"
                    :disabled="busyUserId === u.id"
                    @click="openRejectModal(u)"
                  >
                    Reject
                  </button>
                </template>
                <button
                  v-if="u.role === 'INSTRUCTOR' && u.is_active"
                  type="button"
                  class="btn btn-outline btn-xs"
                  @click="assignInstructorTarget = u"
                >
                  Courses
                </button>
                <button type="button" class="btn btn-outline btn-xs" @click="openEditModal(u)">
                  Edit
                </button>
                <button
                  v-if="u.id !== auth.user?.id"
                  type="button"
                  class="btn btn-ghost btn-xs"
                  :disabled="busyUserId === u.id"
                  @click="toggleUserActive(u)"
                >
                  {{ u.is_active ? 'Deactivate' : 'Activate' }}
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <AssignInstructorCoursesModal
      :open="Boolean(assignInstructorTarget)"
      :instructor="assignInstructorTarget"
      @close="assignInstructorTarget = null"
      @saved="loadUsers"
    />

    <SubmissionFilePreviewModal
      :open="Boolean(previewProof)"
      :file="previewProof"
      @close="previewProof = null"
    />

    <!-- Reject Student Verification Modal -->
    <AppModal
      :open="rejectModal.open"
      title="Reject Student Verification"
      :subtitle="rejectModal.user ? `${rejectModal.user.profile.first_name} ${rejectModal.user.profile.last_name} (${rejectModal.user.profile.institutional_id || rejectModal.user.email})` : ''"
      @close="rejectModal.open = false"
    >
      <AlertBanner v-if="rejectModal.errors.length" type="error" :messages="rejectModal.errors" />
      <form @submit.prevent="confirmRejectStudent">
        <FormField
          v-model="rejectModal.notes"
          name="reject_notes"
          label="Reason / Required Fix"
          type="textarea"
          :rows="3"
          placeholder="e.g. Student ID does not match COR document, please re-upload a clearer copy."
          required
        />
        <div class="flex justify-between mt-4">
          <button type="button" class="btn btn-ghost" @click="rejectModal.open = false">Cancel</button>
          <button type="submit" class="btn btn-danger" :disabled="rejectModal.saving">
            {{ rejectModal.saving ? 'Rejecting...' : 'Confirm Reject' }}
          </button>
        </div>
      </form>
    </AppModal>

    <!-- Edit User Modal -->
    <AppModal
      :open="editModal.open"
      title="Edit User Account"
      :subtitle="editModal.email"
      @close="editModal.open = false"
    >
      <AlertBanner v-if="editModal.errors.length" type="error" :messages="editModal.errors" />
      <form @submit.prevent="saveEditUser">
        <div class="form-grid-2">
          <FormField v-model="editModal.first_name" name="ed_fn" label="First Name" required />
          <FormField v-model="editModal.last_name" name="ed_ln" label="Last Name" required />
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label for="ed-role" class="form-label">Role *</label>
            <select id="ed-role" v-model="editModal.role" class="form-select">
              <option value="STUDENT">STUDENT</option>
              <option value="INSTRUCTOR">INSTRUCTOR</option>
              <option value="ADMIN">ADMIN</option>
            </select>
          </div>
          <FormField v-model="editModal.institutional_id" name="ed_id" label="Institutional ID" />
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label for="ed-dept" class="form-label">
              College / Department <span v-if="editModal.role !== 'ADMIN'" style="color: #dc2626">*</span>
            </label>
            <select
              id="ed-dept"
              v-model="editModal.department"
              class="form-select"
              :required="editModal.role !== 'ADMIN'"
              @change="onEditDepartmentChange"
            >
              <option value="" :disabled="editModal.role !== 'ADMIN'">
                {{ editModal.role === 'ADMIN' ? 'University-wide / None' : 'Select College / Department...' }}
              </option>
              <option
                v-if="editModal.department && !getDepartmentByCode(editModal.department)"
                :value="editModal.department"
              >
                {{ editModal.department }}
              </option>
              <option v-for="dept in CSU_DEPARTMENTS" :key="dept.code" :value="dept.code">
                {{ dept.label }}
              </option>
            </select>
          </div>
          <div v-if="editModal.role !== 'ADMIN'" class="form-group">
            <label for="ed-prog-sel" class="form-label">
              {{ editModal.role === 'INSTRUCTOR' ? 'Program Offered (Optional)' : 'Program Offered' }}
            </label>
            <select
              id="ed-prog-sel"
              v-model="editModal.program"
              class="form-select"
              :disabled="!editModal.department"
            >
              <option value="">
                {{
                  !editModal.department
                    ? 'Select a college first...'
                    : editModal.role === 'INSTRUCTOR'
                      ? 'All / Department-wide'
                      : 'Select Program...'
                }}
              </option>
              <option
                v-if="editModal.program && !editPrograms.includes(editModal.program)"
                :value="editModal.program"
              >
                {{ editModal.program }}
              </option>
              <option v-for="prog in editPrograms" :key="prog" :value="prog">
                {{ prog }}
              </option>
            </select>
          </div>
          <FormField
            v-else
            v-model="editModal.program_or_title"
            name="ed_prog"
            label="Role / Title"
            placeholder="e.g. System Administrator"
          />
        </div>
        <FormField
          v-if="editModal.role === 'INSTRUCTOR'"
          v-model="editModal.program_or_title"
          name="ed_rank"
          label="Academic Rank / Title"
          placeholder="e.g. Instructor II, Assistant Professor III"
        />
        <FormField
          v-model="editModal.password"
          name="ed_pwd"
          label="Reset Password (Optional)"
          type="password"
          placeholder="Leave blank to keep current password"
          hint="If entered: min 8 chars, 1 uppercase, 1 number."
        />
        <div class="flex justify-between mt-4">
          <button type="button" class="btn btn-ghost" @click="editModal.open = false">Cancel</button>
          <button type="submit" class="btn btn-primary" :disabled="editModal.saving">
            {{ editModal.saving ? 'Saving...' : 'Save Changes' }}
          </button>
        </div>
      </form>
    </AppModal>

    <AppModal :open="showModal" :wide="form.role === 'INSTRUCTOR'" title="Provision New User Account" @close="closeProvisionModal">
      <AlertBanner v-if="errList.length" type="error" :messages="errList" />
      <form @submit.prevent="handleProvision">
        <div class="form-grid-2">
          <FormField v-model="form.first_name" name="u_fn" label="First Name" required />
          <FormField v-model="form.last_name" name="u_ln" label="Last Name" required />
        </div>
        <FormField v-model="form.email" name="u_email" label="Email" type="email" required />
        <div class="form-grid-2">
          <div class="form-group">
            <label for="u-role" class="form-label">Role *</label>
            <select id="u-role" v-model="form.role" class="form-select" @change="onProvisionRoleChange">
              <option value="INSTRUCTOR">INSTRUCTOR</option>
              <option value="ADMIN">ADMIN</option>
              <option value="STUDENT">STUDENT</option>
            </select>
          </div>
          <FormField v-model="form.institutional_id" name="u_id" label="Institutional ID" placeholder="FAC-2026-099" />
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label for="u-dept" class="form-label">
              College / Department <span v-if="form.role !== 'ADMIN'" style="color: #dc2626">*</span>
            </label>
            <select
              id="u-dept"
              v-model="form.department"
              class="form-select"
              :required="form.role !== 'ADMIN'"
              @change="onProvisionDepartmentChange"
            >
              <option value="" :disabled="form.role !== 'ADMIN'">
                {{ form.role === 'ADMIN' ? 'University-wide / None' : 'Select College / Department...' }}
              </option>
              <option v-for="dept in CSU_DEPARTMENTS" :key="dept.code" :value="dept.code">
                {{ dept.label }}
              </option>
            </select>
          </div>
          <div v-if="form.role !== 'ADMIN'" class="form-group">
            <label for="u-prog-sel" class="form-label">
              {{ form.role === 'INSTRUCTOR' ? 'Program Offered (Optional)' : 'Program Offered' }}
            </label>
            <select
              id="u-prog-sel"
              v-model="form.program"
              class="form-select"
              :disabled="!form.department"
            >
              <option value="">
                {{
                  !form.department
                    ? 'Select a college first...'
                    : form.role === 'INSTRUCTOR'
                      ? 'All / Department-wide'
                      : 'Select Program...'
                }}
              </option>
              <option v-for="prog in provisionPrograms" :key="prog" :value="prog">
                {{ prog }}
              </option>
            </select>
          </div>
          <FormField
            v-else
            v-model="form.program_or_title"
            name="u_title"
            :label="programOrTitleLabel"
            :placeholder="programOrTitlePlaceholder"
          />
        </div>
        <FormField
          v-if="form.role === 'INSTRUCTOR'"
          v-model="form.program_or_title"
          name="u_title_rank"
          :label="programOrTitleLabel"
          :placeholder="programOrTitlePlaceholder"
        />
        <FormField v-model="form.password" name="u_pwd" label="Initial Password" type="password" required />

        <div v-if="form.role === 'INSTRUCTOR'" class="provision-courses-box mt-3">
          <div class="flex items-center justify-between gap-2 flex-wrap mb-2">
            <span class="form-label" style="margin: 0">Assign Courses to Teach (Optional)</span>
            <span class="text-xs text-muted fw-600">{{ pluralize(form.course_ids.length, 'course') }} selected</span>
          </div>
          <input
            v-model="courseSearch"
            type="search"
            class="form-input mb-2"
            placeholder="Filter courses by code or title..."
          />
          <div v-if="coursesStore.loading && !coursesStore.courses.length" class="text-xs text-muted">
            Loading courses...
          </div>
          <div v-else-if="!filteredCourses.length" class="text-xs text-muted">
            No matching courses available.
          </div>
          <div v-else class="provision-course-list">
            <div
              v-for="c in filteredCourses"
              :key="c.id"
              class="provision-course-row"
              :class="{ 'is-selected': form.course_ids.includes(c.id) }"
            >
              <label class="provision-course-check">
                <input
                  type="checkbox"
                  :checked="form.course_ids.includes(c.id)"
                  :disabled="creating"
                  @change="toggleProvisionCourse(c.id)"
                />
                <div class="provision-course-meta">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="badge badge-brand">{{ c.course_code }}</span>
                    <strong class="text-sm">{{ c.title }}</strong>
                  </div>
                  <div class="text-xs text-muted mt-1">
                    Current Primary: {{ c.instructor_name || 'Unassigned' }}
                  </div>
                </div>
              </label>

              <div v-if="form.course_ids.includes(c.id)" class="flex items-center gap-1.5 flex-wrap">
                <input
                  v-model="form.section_names[c.id]"
                  type="text"
                  class="form-input form-input-xs"
                  style="width: 108px; padding: 0.2rem 0.45rem; font-size: 0.78rem"
                  :disabled="creating"
                  maxlength="40"
                  placeholder="Section A"
                />
                <button
                  type="button"
                  class="btn btn-xs"
                  :class="form.primary_course_ids.includes(c.id) ? 'btn-primary' : 'btn-outline'"
                  :disabled="creating"
                  @click="toggleProvisionPrimary(c.id)"
                >
                  {{ form.primary_course_ids.includes(c.id) ? 'Primary' : 'Co-Instructor' }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="flex justify-between mt-4">
          <button type="button" class="btn btn-ghost" @click="closeProvisionModal">Cancel</button>
          <button type="submit" class="btn btn-primary" :disabled="creating">
            {{ creating ? 'Provisioning...' : 'Create Account' }}
          </button>
        </div>
      </form>
    </AppModal>
  </div>
</template>

<style scoped>
.users-toolbar {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
@media (min-width: 768px) {
  .users-toolbar {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
}
.users-search {
  max-width: 280px;
}
.pill-btn {
  min-height: 36px;
  padding: 0.3rem 0.85rem;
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
.provision-courses-box {
  padding: 0.85rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}
.provision-course-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  max-height: 240px;
  overflow-y: auto;
  padding-right: 0.15rem;
}
.provision-course-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding: 0.6rem 0.75rem;
  background: var(--bg-surface);
  border: 1.5px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}
.provision-course-row.is-selected {
  background: var(--brand-50);
  border-color: var(--brand-400, #818cf8);
}
.provision-course-check {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  flex: 1;
  cursor: pointer;
}
.provision-course-meta {
  flex: 1;
  min-width: 180px;
}
.btn-xs {
  padding: 0.22rem 0.55rem;
  font-size: 0.74rem;
  min-height: 28px;
}
</style>
