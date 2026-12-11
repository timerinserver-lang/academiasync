<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'

definePageMeta({
  layout: 'auth',
  middleware: ['guest'],
})

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const form = reactive({
  email: '',
  password: '',
})

const { errors, validateField, validateAll } = useFormValidation(form, {
  email: [required('Email'), emailRule],
  password: [required('Password')],
})

const serverErrors = ref<string[]>([])
const expiredNotice = computed(() => route.query.expired === '1')

async function onSubmit() {
  serverErrors.value = []
  if (!validateAll()) return
  try {
    await auth.login(form.email, form.password)
    if (!auth.isVerified) {
      await router.push('/pending-verification')
      return
    }
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/dashboard'
    await router.push(redirect)
  } catch (err) {
    serverErrors.value = extractApiError(err)
  }
}

async function quickLogin(email: string) {
  form.email = email
  form.password = 'Password123!'
  await onSubmit()
}
</script>

<template>
  <div>
    <h2>Sign in to your account</h2>
    <p class="text-sm text-muted mt-1 mb-4">Access your courses, rubrics, and OBE outcomes.</p>

    <AlertBanner
      v-if="expiredNotice"
      type="warning"
      messages="Your session expired. Please sign in again."
    />
    <AlertBanner v-if="serverErrors.length" type="error" title="Sign in failed" :messages="serverErrors" />

    <form novalidate @submit.prevent="onSubmit">
      <FormField
        v-model="form.email"
        name="email"
        label="Email address"
        type="email"
        placeholder="you@example.com"
        autocomplete="email"
        :error="errors.email"
        required
        @blur="validateField('email')"
      />

      <FormField
        v-model="form.password"
        name="password"
        label="Password"
        type="password"
        placeholder="Enter your password"
        autocomplete="current-password"
        :error="errors.password"
        required
        @blur="validateField('password')"
      />

      <button type="submit" class="btn btn-primary w-full" :disabled="auth.loading" :aria-busy="auth.loading">
        {{ auth.loading ? 'Signing in...' : 'Sign in' }}
      </button>
    </form>

    <div class="demo-box mt-4">
      <div class="text-xs fw-700 demo-title">QUICK DEMO ACCESS (Password: Password123!)</div>
      <div class="demo-btns mt-2">
        <button type="button" class="btn btn-outline btn-sm demo-btn" @click="quickLogin('student@example.com')">
          Student (Jane)
        </button>
        <button type="button" class="btn btn-outline btn-sm demo-btn" @click="quickLogin('mark@example.com')">
          Student (Mark)
        </button>
        <button type="button" class="btn btn-outline btn-sm demo-btn" @click="quickLogin('instructor@example.com')">
          Instructor (Ramon)
        </button>
        <button type="button" class="btn btn-outline btn-sm demo-btn" @click="quickLogin('maria@example.com')">
          Instructor (Maria)
        </button>
        <button type="button" class="btn btn-outline btn-sm demo-btn" @click="quickLogin('admin@example.com')">
          Admin (Ana)
        </button>
        <button type="button" class="btn btn-outline btn-sm demo-btn" @click="quickLogin('pending@example.com')">
          Pending Student (Carlo)
        </button>
      </div>
    </div>

    <p class="text-sm text-muted text-center mt-4">
      New student? <NuxtLink to="/register" class="fw-600">Create a student account</NuxtLink>
    </p>
  </div>
</template>

<style scoped>
.w-full { width: 100%; }
.text-center { text-align: center; }
.demo-box {
  background: var(--brand-50);
  border: 1px solid var(--brand-100);
  border-radius: var(--radius-md);
  padding: 0.85rem;
  overflow: hidden;
  box-sizing: border-box;
}
.demo-title {
  color: var(--brand-800);
  letter-spacing: 0.03em;
}
.demo-btns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
}
.demo-btn {
  width: 100%;
  min-width: 0;
  white-space: normal;
  text-align: center;
  line-height: 1.25;
  padding: 0.45rem 0.55rem;
  font-size: 0.8rem;
}
.demo-btn-full {
  grid-column: 1 / -1;
}
@media (max-width: 380px) {
  .demo-btns {
    grid-template-columns: 1fr;
  }
}
</style>
