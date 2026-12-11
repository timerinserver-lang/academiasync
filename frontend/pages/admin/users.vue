<script setup lang="ts">
import type { Role, User } from '~/types'
import { useCoursesStore } from '~/stores/courses'

definePageMeta({
  middleware: ['auth', 'role'],
  roles: ['ADMIN'],
})

const { request } = useApi()
const coursesStore = useCoursesStore()
const users = ref<User[]>([])
const roleFilter = ref<string>('ALL')
const loading = ref(true)
const showModal = ref(false)
const assignInstructorTarget = ref<User | null>(null)
const creating = ref(false)
const errList = ref<string[]>([])
const successMsg = ref('')
const courseSearch = ref('')

const form = reactive({
  first_name: '',
  last_name: '',
  email: '',
  role: 'INSTRUCTOR' as Role,
  institutional_id: '',
  department: 'CCIS',
  program_or_title: '',
  password: 'Password123!',
  course_ids: [] as number[],
  primary_course_ids: [] as number[],
})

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
  if (form.role === 'STUDENT') return 'Program & Section'
  if (form.role === 'INSTRUCTOR') return 'Academic Rank / Title'
  return 'Role / Title'
})

const programOrTitlePlaceholder = computed(() => {
  if (form.role === 'STUDENT') return 'e.g. BSIT - 3A'
  if (form.role === 'INSTRUCTOR') return 'e.g. Instructor II'
  return 'e.g. System Administrator'
})

function toggleProvisionCourse(courseId: number) {
  if (form.course_ids.includes(courseId)) {
    form.course_ids = form.course_ids.filter((id) => id !== courseId)
    form.primary_course_ids = form.primary_course_ids.filter((id) => id !== courseId)
  } else {
    form.course_ids = [...form.course_ids, courseId]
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

const filteredUsers = computed(() =>
  roleFilter.value === 'ALL' ? users.value : users.value.filter((u) => u.role === roleFilter.value)
)

async function handleProvision() {
  errList.value = []
  creating.value = true
  try {
    const payload: Record<string, any> = {
      first_name: form.first_name,
      last_name: form.last_name,
      email: form.email,
      role: form.role,
      institutional_id: form.institutional_id,
      department: form.department,
      program_or_title: form.program_or_title,
      password: form.password,
    }
    if (form.role === 'INSTRUCTOR' && form.course_ids.length > 0) {
      payload.course_ids = form.course_ids
      payload.primary_course_ids = form.primary_course_ids
    }
    await request<User>('/users', { method: 'POST', body: payload })
    closeProvisionModal()
    form.first_name = ''
    form.last_name = ''
    form.email = ''
    form.institutional_id = ''
    form.program_or_title = ''
    form.course_ids = []
    form.primary_course_ids = []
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
          <h1>User Account Governance</h1>
          <p class="mt-1">Provision Instructor, Administrator, and Student accounts across the platform.</p>
        </div>
        <button type="button" class="btn btn-hero" @click="openProvisionModal">
          + Provision Account
        </button>
      </div>
    </section>

    <AlertBanner v-if="successMsg" type="success" :messages="successMsg" />

    <div class="flex flex-wrap gap-2 mb-4">
      <button
        v-for="r in ['ALL', 'STUDENT', 'INSTRUCTOR', 'ADMIN']"
        :key="r"
        type="button"
        class="pill-btn"
        :class="{ active: roleFilter === r }"
        @click="roleFilter = r"
      >
        {{ r === 'ALL' ? `All Users (${users.length})` : r }}
      </button>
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
            <td class="text-sm text-muted">
              {{ u.profile.department || '—' }} · {{ u.profile.program_or_title || '—' }}
            </td>
            <td>
              <div v-if="u.role === 'INSTRUCTOR' && u.assigned_courses?.length" class="flex flex-wrap gap-2">
                <span
                  v-for="ac in u.assigned_courses"
                  :key="ac.course_id"
                  class="badge"
                  :class="ac.is_primary ? 'badge-brand' : 'badge-accent'"
                  :title="ac.title"
                >
                  {{ ac.course_code }}{{ ac.is_primary ? ' (Primary)' : '' }}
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
              <button
                v-if="u.role === 'INSTRUCTOR' && u.is_active"
                type="button"
                class="btn btn-outline btn-sm"
                @click="assignInstructorTarget = u"
              >
                Assign Courses
              </button>
              <span v-else class="text-xs text-muted">—</span>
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
            <select id="u-role" v-model="form.role" class="form-select">
              <option value="INSTRUCTOR">INSTRUCTOR</option>
              <option value="ADMIN">ADMIN</option>
              <option value="STUDENT">STUDENT</option>
            </select>
          </div>
          <FormField v-model="form.institutional_id" name="u_id" label="Institutional ID" placeholder="FAC-2026-099" />
        </div>
        <div class="form-grid-2">
          <FormField v-model="form.department" name="u_dept" label="Department" />
          <FormField
            v-model="form.program_or_title"
            name="u_title"
            :label="programOrTitleLabel"
            :placeholder="programOrTitlePlaceholder"
          />
        </div>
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

              <button
                v-if="form.course_ids.includes(c.id)"
                type="button"
                class="btn btn-xs"
                :class="form.primary_course_ids.includes(c.id) ? 'btn-primary' : 'btn-outline'"
                :disabled="creating"
                @click="toggleProvisionPrimary(c.id)"
              >
                {{ form.primary_course_ids.includes(c.id) ? 'Primary Faculty-in-Charge' : 'Co-Instructor' }}
              </button>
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
