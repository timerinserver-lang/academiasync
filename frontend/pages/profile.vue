<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import type { User } from '~/types'

definePageMeta({ middleware: ['auth'] })

const auth = useAuthStore()
const { request } = useApi()

const form = reactive({
  first_name: auth.user?.profile?.first_name || '',
  last_name: auth.user?.profile?.last_name || '',
  institutional_id: auth.user?.profile?.institutional_id || '',
  department: auth.user?.profile?.department || '',
  program_or_title: auth.user?.profile?.program_or_title || '',
  contact_number: auth.user?.profile?.contact_number || '',
})

const saving = ref(false)
const errors = ref<string[]>([])
const successMsg = ref('')

async function handleSave() {
  if (!auth.user) return
  errors.value = []
  successMsg.value = ''
  saving.value = true
  try {
    const updated = await request<User>(`/profiles/${auth.user.id}`, {
      method: 'PATCH',
      body: { ...form },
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
          <FormField v-model="form.department" name="department" label="College / Department" placeholder="e.g. CCIS" />
        </div>
        <div class="form-grid-2">
          <FormField
            v-model="form.program_or_title"
            name="program_or_title"
            :label="auth.isStudent ? 'Degree Program & Section' : 'Academic Rank / Title'"
            :placeholder="auth.isStudent ? 'e.g. BSIT - 3A' : 'e.g. Assistant Professor'"
          />
          <FormField
            v-model="form.contact_number"
            name="contact_number"
            label="Contact Number"
            placeholder="09XX-XXX-XXXX"
          />
        </div>
        <button type="submit" class="btn btn-primary mt-2" :disabled="saving" :aria-busy="saving">
          {{ saving ? 'Saving changes...' : 'Save Profile' }}
        </button>
      </form>
    </div>
  </div>
</template>
