<script setup lang="ts">
import type { Role, User } from '~/types'

definePageMeta({
  middleware: ['auth', 'role'],
  roles: ['ADMIN'],
})

const { request } = useApi()
const users = ref<User[]>([])
const roleFilter = ref<string>('ALL')
const loading = ref(true)
const showModal = ref(false)
const creating = ref(false)
const errList = ref<string[]>([])
const successMsg = ref('')

const form = reactive({
  first_name: '',
  last_name: '',
  email: '',
  role: 'INSTRUCTOR' as Role,
  institutional_id: '',
  department: 'CCIS',
  program_or_title: '',
  password: 'Password123!',
})

async function loadUsers() {
  loading.value = true
  try {
    users.value = await request<User[]>('/users')
  } finally {
    loading.value = false
  }
}

onMounted(loadUsers)

const filteredUsers = computed(() =>
  roleFilter.value === 'ALL' ? users.value : users.value.filter((u) => u.role === roleFilter.value)
)

async function handleProvision() {
  errList.value = []
  creating.value = true
  try {
    await request<User>('/users', { method: 'POST', body: { ...form } })
    showModal.value = false
    form.first_name = ''
    form.last_name = ''
    form.email = ''
    form.institutional_id = ''
    form.program_or_title = ''
    successMsg.value = 'User account provisioned successfully.'
    await loadUsers()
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
        <button type="button" class="btn btn-hero" @click="errList = []; showModal = true">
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
            <th>Status</th>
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
              <span class="badge" :class="u.is_active ? 'badge-success' : 'badge-slate'">
                {{ u.is_active ? 'Active' : 'Inactive' }}
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <AppModal :open="showModal" title="Provision New User Account" @close="showModal = false">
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
          <FormField v-model="form.program_or_title" name="u_title" label="Program / Rank" />
        </div>
        <FormField v-model="form.password" name="u_pwd" label="Initial Password" type="password" required />
        <div class="flex justify-between mt-4">
          <button type="button" class="btn btn-ghost" @click="showModal = false">Cancel</button>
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
</style>
