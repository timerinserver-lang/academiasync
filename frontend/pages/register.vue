<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'

definePageMeta({
  layout: 'auth',
  middleware: ['guest'],
})

const auth = useAuthStore()
const router = useRouter()

const form = reactive({
  first_name: '',
  last_name: '',
  email: '',
  institutional_id: '',
  department: 'CCIS',
  program_or_title: 'BSIT - AIEM1',
  password: '',
  confirm_password: '',
})

const { errors, validateField, validateAll } = useFormValidation(form, {
  first_name: [required('First name'), minLen(2, 'First name')],
  last_name: [required('Last name'), minLen(2, 'Last name')],
  email: [required('Email'), emailRule],
  password: [required('Password'), passwordRule],
  confirm_password: [
    required('Confirm password'),
    (v) => (v !== form.password ? 'Passwords do not match.' : null),
  ],
})

const serverErrors = ref<string[]>([])

async function onSubmit() {
  serverErrors.value = []
  if (!validateAll()) return
  try {
    await auth.register({
      first_name: form.first_name,
      last_name: form.last_name,
      email: form.email,
      password: form.password,
      institutional_id: form.institutional_id || undefined,
      department: form.department || undefined,
      program_or_title: form.program_or_title || undefined,
    })
    await router.push('/dashboard')
  } catch (err) {
    serverErrors.value = extractApiError(err)
  }
}
</script>

<template>
  <div>
    <h2>Create student account</h2>
    <p class="text-sm text-muted mt-1 mb-4">
      Public sign-up creates a STUDENT account. Faculty and Admin accounts are provisioned by Administrators.
    </p>

    <AlertBanner v-if="serverErrors.length" type="error" :messages="serverErrors" />

    <form novalidate @submit.prevent="onSubmit">
      <div class="form-grid-2">
        <FormField
          v-model="form.first_name"
          name="first_name"
          label="First name"
          placeholder="Jane"
          :error="errors.first_name"
          required
          @blur="validateField('first_name')"
        />
        <FormField
          v-model="form.last_name"
          name="last_name"
          label="Last name"
          placeholder="Doe"
          :error="errors.last_name"
          required
          @blur="validateField('last_name')"
        />
      </div>

      <FormField
        v-model="form.email"
        name="email"
        label="Email address"
        type="email"
        placeholder="student@example.com"
        :error="errors.email"
        required
        @blur="validateField('email')"
      />

      <div class="form-grid-2">
        <FormField
          v-model="form.institutional_id"
          name="institutional_id"
          label="Student ID (optional)"
          placeholder="2026-01234"
        />
        <FormField
          v-model="form.program_or_title"
          name="program_or_title"
          label="Program & Section"
          placeholder="BSIT - AIEM1"
        />
      </div>

      <FormField
        v-model="form.password"
        name="password"
        label="Password"
        type="password"
        hint="At least 8 characters, one uppercase letter, and one number."
        :error="errors.password"
        required
        @blur="validateField('password')"
      />

      <FormField
        v-model="form.confirm_password"
        name="confirm_password"
        label="Confirm password"
        type="password"
        :error="errors.confirm_password"
        required
        @blur="validateField('confirm_password')"
      />

      <button type="submit" class="btn btn-primary w-full" :disabled="auth.loading" :aria-busy="auth.loading">
        {{ auth.loading ? 'Creating account...' : 'Create Student Account' }}
      </button>
    </form>

    <p class="text-sm text-muted text-center mt-4">
      Already have an account? <NuxtLink to="/login" class="fw-600">Sign in</NuxtLink>
    </p>
  </div>
</template>

<style scoped>
.w-full { width: 100%; }
.text-center { text-align: center; }
</style>
