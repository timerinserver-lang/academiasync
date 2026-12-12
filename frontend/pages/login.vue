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
const showPassword = ref(false)
const forgotNotice = ref(false)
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
  <div class="auth-form-wrap">
    <div class="card-brand-badge" aria-hidden="true">
      <img src="/logo.svg" alt="" width="28" height="28" />
    </div>

    <h2 class="login-title">Sign in to your account</h2>
    <p class="text-sm text-muted mt-1 mb-4">Access your courses, rubrics, and OBE outcomes.</p>

    <AlertBanner
      v-if="expiredNotice"
      type="warning"
      messages="Your session expired. Please sign in again."
    />
    <AlertBanner
      v-if="forgotNotice"
      type="info"
      messages="Password resets are managed by your Academic Administrator (admin@example.com)."
    />
    <AlertBanner v-if="serverErrors.length" type="error" title="Sign in failed" :messages="serverErrors" />

    <form novalidate @submit.prevent="onSubmit">
      <div class="form-group">
        <label for="login-email" class="form-label">
          Email address <span class="req" aria-hidden="true">*</span>
        </label>
        <div class="input-icon-wrap" :class="{ 'has-error': Boolean(errors.email) }">
          <svg class="input-leading-icon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <rect x="2" y="4" width="20" height="16" rx="2" />
            <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
          </svg>
          <input
            id="login-email"
            v-model="form.email"
            name="email"
            type="email"
            class="icon-input"
            placeholder="you@example.com"
            autocomplete="email"
            required
            @blur="validateField('email')"
          />
        </div>
        <span v-if="errors.email" class="field-error">{{ errors.email }}</span>
      </div>

      <div class="form-group">
        <div class="flex items-center justify-between gap-2">
          <label for="login-password" class="form-label">
            Password <span class="req" aria-hidden="true">*</span>
          </label>
          <button
            type="button"
            class="forgot-link"
            @click="forgotNotice = !forgotNotice"
          >
            Forgot password?
          </button>
        </div>
        <div class="input-icon-wrap" :class="{ 'has-error': Boolean(errors.password) }">
          <svg class="input-leading-icon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          <input
            id="login-password"
            v-model="form.password"
            name="password"
            :type="showPassword ? 'text' : 'password'"
            class="icon-input has-trailing"
            placeholder="Enter your password"
            autocomplete="current-password"
            required
            @blur="validateField('password')"
          />
          <button
            type="button"
            class="toggle-pw-btn"
            :aria-label="showPassword ? 'Hide password' : 'Show password'"
            @click="showPassword = !showPassword"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <span>{{ showPassword ? 'Hide' : 'Show' }}</span>
          </button>
        </div>
        <span v-if="errors.password" class="field-error">{{ errors.password }}</span>
      </div>

      <button type="submit" class="btn btn-signin-gradient w-full mt-1" :disabled="auth.loading" :aria-busy="auth.loading">
        {{ auth.loading ? 'Signing in...' : 'Sign in' }}
      </button>
    </form>

    <div class="demo-box mt-4">
      <div class="demo-head">
        <span class="text-xs fw-800 demo-title">QUICK DEMO ACCESS</span>
        <span class="demo-pw-pill">Password: Password123!</span>
      </div>
      <div class="demo-btns mt-2">
        <button type="button" class="demo-pill demo-student" @click="quickLogin('student@example.com')">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
            <path d="M6 12v5c3 3 9 3 12 0v-5" />
          </svg>
          <span>Student (Jane)</span>
        </button>
        <button type="button" class="demo-pill demo-student" @click="quickLogin('mark@example.com')">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
            <path d="M6 12v5c3 3 9 3 12 0v-5" />
          </svg>
          <span>Student (Mark)</span>
        </button>
        <button type="button" class="demo-pill demo-instructor" @click="quickLogin('instructor@example.com')">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="m22 11-3-3-3 3" />
          </svg>
          <span>Instructor (Ramon)</span>
        </button>
        <button type="button" class="demo-pill demo-instructor" @click="quickLogin('maria@example.com')">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="m22 11-3-3-3 3" />
          </svg>
          <span>Instructor (Maria)</span>
        </button>
        <button type="button" class="demo-pill demo-admin" @click="quickLogin('admin@example.com')">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="7.5" cy="15.5" r="5.5" />
            <path d="m21 2-9.6 9.6" />
            <path d="m15.5 7.5 3 3L22 7l-3-3" />
          </svg>
          <span>Admin (Ana)</span>
        </button>
        <button type="button" class="demo-pill demo-pending" @click="quickLogin('pending@example.com')">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <line x1="19" y1="8" x2="19" y2="14" />
            <line x1="22" y1="11" x2="16" y2="11" />
          </svg>
          <span>Pending Student (Carlo)</span>
        </button>
      </div>
    </div>

    <p class="text-sm text-muted text-center mt-4">
      New student? <NuxtLink to="/register" class="fw-700">Create a student account</NuxtLink>
    </p>
  </div>
</template>

<style scoped>
.w-full { width: 100%; }
.text-center { text-align: center; }
.card-brand-badge {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  background: linear-gradient(135deg, #6d28d9 0%, #4f46e5 55%, #06b6d4 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 0.85rem;
  box-shadow: 0 8px 20px rgba(79, 70, 229, 0.28);
}
.card-brand-badge img {
  border-radius: 8px;
}
.login-title {
  font-size: 1.32rem;
  font-weight: 800;
  color: var(--text-primary);
}
.input-icon-wrap {
  position: relative;
  display: flex;
  align-items: center;
}
.input-leading-icon {
  position: absolute;
  left: 0.85rem;
  color: #94a3b8;
  pointer-events: none;
}
.icon-input {
  width: 100%;
  min-height: 44px;
  padding: 0.6rem 0.85rem 0.6rem 2.5rem;
  font-family: var(--font-sans);
  font-size: 0.94rem;
  color: var(--text-primary);
  background: var(--bg-surface);
  border: 1.5px solid var(--border-strong);
  border-radius: 10px;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.icon-input.has-trailing {
  padding-right: 4.75rem;
}
.icon-input:focus {
  outline: none;
  border-color: #3b82f6;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.16);
}
.input-icon-wrap.has-error .icon-input {
  border-color: var(--danger-bar);
}
.field-error {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--danger-text);
}
.forgot-link {
  border: none;
  background: transparent;
  padding: 0;
  font-size: 0.82rem;
  font-weight: 600;
  color: #3b82f6;
  cursor: pointer;
}
.forgot-link:hover {
  text-decoration: underline;
}
.toggle-pw-btn {
  position: absolute;
  right: 0.65rem;
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  padding: 0.25rem 0.35rem;
  border-radius: 6px;
}
.toggle-pw-btn:hover {
  color: var(--text-primary);
  background: var(--bg-muted);
}
.auth-form-wrap :deep(.form-group) {
  margin-bottom: 0.78rem;
}
.btn-signin-gradient {
  min-height: 44px;
  border-radius: 10px;
  background: linear-gradient(90deg, #6d5ce7 0%, #5865f2 50%, #3b82f6 100%);
  color: #ffffff;
  font-weight: 700;
  font-size: 0.94rem;
  box-shadow: 0 8px 20px rgba(88, 101, 242, 0.28);
}
.btn-signin-gradient:hover:not(:disabled) {
  background: linear-gradient(90deg, #5b48de 0%, #4854ec 50%, #2563eb 100%);
  transform: translateY(-1px);
  box-shadow: 0 10px 24px rgba(88, 101, 242, 0.36);
}
.demo-box {
  background: #f4f6fc;
  border: 1px solid #e2e8f6;
  border-radius: 14px;
  padding: 0.85rem;
}
.demo-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.demo-title {
  color: #334155;
  letter-spacing: 0.04em;
  font-size: 0.72rem;
}
.demo-pw-pill {
  background: #e0e7ff;
  color: #3730a3;
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.18rem 0.55rem;
  border-radius: 9999px;
}
.demo-btns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
}
.demo-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  width: 100%;
  min-width: 0;
  min-height: 36px;
  padding: 0.4rem 0.55rem;
  border-radius: 9px;
  border: 1.5px solid transparent;
  font-family: var(--font-sans);
  font-size: 0.78rem;
  font-weight: 700;
  line-height: 1.2;
  cursor: pointer;
  transition: transform 0.14s ease, box-shadow 0.14s ease, filter 0.14s ease;
}
.demo-pill:hover {
  transform: translateY(-1px);
  box-shadow: 0 3px 8px rgba(15, 23, 42, 0.08);
  filter: brightness(0.98);
}
.demo-student {
  background: #eef2ff;
  border-color: #93a8f8;
  color: #3730a3;
}
.demo-instructor {
  background: #e6faf2;
  border-color: #6ee7b7;
  color: #047857;
}
.demo-admin {
  background: #f3e8ff;
  border-color: #c4b5fd;
  color: #6d28d9;
}
.demo-pending {
  background: #fef6dc;
  border-color: #fcd34d;
  color: #b45309;
}
:global([data-theme='dark']) .demo-box {
  background: rgba(30, 41, 59, 0.72);
  border-color: #334155;
}
:global([data-theme='dark']) .demo-title {
  color: #cbd5e1;
}
:global([data-theme='dark']) .demo-pw-pill {
  background: rgba(99, 102, 241, 0.25);
  color: #c7d2fe;
}
:global([data-theme='dark']) .demo-student {
  background: rgba(79, 70, 229, 0.2);
  border-color: rgba(129, 140, 248, 0.45);
  color: #c7d2fe;
}
:global([data-theme='dark']) .demo-instructor {
  background: rgba(16, 185, 129, 0.18);
  border-color: rgba(52, 211, 153, 0.45);
  color: #a7f3d0;
}
:global([data-theme='dark']) .demo-admin {
  background: rgba(139, 92, 246, 0.2);
  border-color: rgba(196, 181, 253, 0.45);
  color: #ddd6fe;
}
:global([data-theme='dark']) .demo-pending {
  background: rgba(245, 158, 11, 0.18);
  border-color: rgba(252, 211, 77, 0.45);
  color: #fde68a;
}
@media (max-width: 400px) {
  .demo-btns {
    grid-template-columns: 1fr;
  }
}
</style>
