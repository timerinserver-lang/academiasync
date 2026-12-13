<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import type { User } from '~/types'
import {
  CSU_DEPARTMENTS,
  composeInstructorProgramTitle,
  getDepartmentByCode,
  getProgramsForDepartment,
  splitInstructorProgramTitle,
} from '~/utils/departments'

definePageMeta({ middleware: ['auth'] })

const auth = useAuthStore()
const { request } = useApi()

const initialDept = getDepartmentByCode(auth.user?.profile?.department)?.code || auth.user?.profile?.department || ''
const parsedInstructor = auth.isInstructor
  ? splitInstructorProgramTitle(auth.user?.profile?.program_or_title, initialDept)
  : { rank: '', program: '' }

const form = reactive({
  first_name: auth.user?.profile?.first_name || '',
  last_name: auth.user?.profile?.last_name || '',
  institutional_id: auth.user?.profile?.institutional_id || '',
  department: initialDept,
  program: auth.isStudent ? (auth.user?.profile?.program_or_title || '') : parsedInstructor.program,
  program_or_title: auth.isStudent ? '' : parsedInstructor.rank || (auth.isInstructor ? '' : auth.user?.profile?.program_or_title || ''),
  contact_number: auth.user?.profile?.contact_number || '',
})

const availablePrograms = computed(() => getProgramsForDepartment(form.department))

function onDepartmentChange() {
  form.program = ''
}

const saving = ref(false)
const errors = ref<string[]>([])
const successMsg = ref('')

async function handleSave() {
  if (!auth.user) return
  errors.value = []
  successMsg.value = ''
  saving.value = true
  try {
    const resolvedProgramOrTitle = auth.isInstructor
      ? composeInstructorProgramTitle(form.program_or_title, form.program)
      : auth.isStudent
        ? form.program.trim()
        : form.program_or_title.trim()
    const updated = await request<User>(`/profiles/${auth.user.id}`, {
      method: 'PATCH',
      body: {
        first_name: form.first_name,
        last_name: form.last_name,
        institutional_id: form.institutional_id,
        department: form.department.trim() || null,
        program_or_title: resolvedProgramOrTitle || null,
        contact_number: form.contact_number,
      },
    })
    auth.updateUser(updated)
    successMsg.value = 'Profile updated successfully.'
  } catch (err) {
    errors.value = extractApiError(err)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <section class="hero-banner">
      <div class="hero-row">
        <div>
          <StatusBadge v-if="auth.role" :status="auth.role" class="mb-2" />
          <h1>My Academic Profile</h1>
          <p class="mt-1">{{ auth.user?.email }} · Manage your personal and institutional metadata.</p>
        </div>
      </div>
    </section>

    <div class="card" style="max-width: 720px">
      <AlertBanner v-if="errors.length" type="error" :messages="errors" />
      <AlertBanner v-if="successMsg" type="success" :messages="successMsg" />

      <form @submit.prevent="handleSave">
        <div class="form-grid-2">
          <FormField v-model="form.first_name" name="first_name" label="First Name" required />
          <FormField v-model="form.last_name" name="last_name" label="Last Name" required />
        </div>
        <div class="form-grid-2">
          <FormField
            v-model="form.institutional_id"
            name="institutional_id"
            label="Institutional ID"
            placeholder="Student ID or Faculty Employee ID"
          />
          <div class="form-group">
            <label for="prof-dept" class="form-label">College / Department</label>
            <select
              id="prof-dept"
              v-model="form.department"
              class="form-select"
              @change="onDepartmentChange"
            >
              <option value="">Select College / Department...</option>
              <option v-if="form.department && !getDepartmentByCode(form.department)" :value="form.department">
                {{ form.department }}
              </option>
              <option v-for="dept in CSU_DEPARTMENTS" :key="dept.code" :value="dept.code">
                {{ dept.label }}
              </option>
            </select>
          </div>
        </div>
        <div class="form-grid-2">
          <div v-if="auth.isStudent || auth.isInstructor" class="form-group">
            <label for="prof-prog" class="form-label">
              {{ auth.isStudent ? 'Degree Program' : 'Program Offered (Optional)' }}
            </label>
            <select
              id="prof-prog"
              v-model="form.program"
              class="form-select"
              :disabled="!form.department"
            >
              <option value="">
                {{
                  !form.department
                    ? 'Select a college first...'
                    : auth.isInstructor
                      ? 'All / Department-wide'
                      : 'Select Program...'
                }}
              </option>
              <option v-if="form.program && !availablePrograms.includes(form.program)" :value="form.program">
                {{ form.program }}
              </option>
              <option v-for="prog in availablePrograms" :key="prog" :value="prog">
                {{ prog }}
              </option>
            </select>
          </div>
          <FormField
            v-else
            v-model="form.program_or_title"
            name="program_or_title"
            label="Role / Title"
            placeholder="e.g. System Administrator"
          />
          <FormField
            v-model="form.contact_number"
            name="contact_number"
            label="Contact Number"
            placeholder="09XX-XXX-XXXX"
          />
        </div>
        <FormField
          v-if="auth.isInstructor"
          v-model="form.program_or_title"
          name="prof_rank"
          label="Academic Rank / Title"
          placeholder="e.g. Assistant Professor III"
        />
        <button type="submit" class="btn btn-primary mt-2" :disabled="saving" :aria-busy="saving">
          {{ saving ? 'Saving changes...' : 'Save Profile' }}
        </button>
      </form>
    </div>
  </div>
</template>
