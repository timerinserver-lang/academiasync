<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { CSU_DEPARTMENTS, getProgramsForDepartment } from '~/utils/departments'

definePageMeta({
  layout: 'auth',
  middleware: ['guest'],
})

const auth = useAuthStore()
const config = useRuntimeConfig()
const router = useRouter()

const form = reactive({
  first_name: '',
  last_name: '',
  email: '',
  institutional_id: '',
  department: '',
  program_or_title: '',
  password: '',
  confirm_password: '',
})

const availablePrograms = computed(() => getProgramsForDepartment(form.department))

function onDepartmentChange() {
  form.program_or_title = ''
  validateField('department')
}

const allowedDomains = ref<string[]>([])
const proofFileMeta = ref<{ file_name: string; file_url: string; file_type: string; size?: number } | null>(null)
const uploadingProof = ref(false)
const proofError = ref('')

const STUDENT_ID_REGEX = /^[A-Za-z0-9-]{4,30}$/

const { errors, validateField, validateAll } = useFormValidation(form, {
  first_name: [required('First name'), minLen(2, 'First name')],
  last_name: [required('Last name'), minLen(2, 'Last name')],
  email: [
    required('Email'),
    emailRule,
    (v) => {
      if (!allowedDomains.value.length) return null
      const domain = String(v || '').trim().toLowerCase().split('@')[1] || ''
      if (!allowedDomains.value.includes(domain)) {
        return `Must use an institutional email (${allowedDomains.value.map((d) => '@' + d).join(', ')}).`
      }
      return null
    },
  ],
  institutional_id: [
    required('Student ID'),
    (v) =>
      !STUDENT_ID_REGEX.test(String(v || '').trim())
        ? 'Use 4–30 letters, numbers, or hyphens (e.g. 2026-01234).'
        : null,
  ],
  department: [required('College / Department')],
  password: [required('Password'), passwordRule],
  confirm_password: [
    required('Confirm password'),
    (v) => (v !== form.password ? 'Passwords do not match.' : null),
  ],
})

const serverErrors = ref<string[]>([])

onMounted(async () => {
  try {
    const policy = await $fetch<{ allowed_email_domains: string[] }>(
      `${config.public.apiBase}/auth/registration-policy`
    )
    allowedDomains.value = policy.allowed_email_domains || []
  } catch {
    allowedDomains.value = []
  }
})

async function onProofSelected(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  proofError.value = ''
  if (file.size > 10 * 1024 * 1024) {
    proofError.value = 'Proof file must be 10 MB or smaller.'
    return
  }
  uploadingProof.value = true
  try {
    proofFileMeta.value = await auth.uploadVerificationProof(file)
  } catch (err) {
    proofError.value = extractApiError(err)[0] || 'Failed to upload verification proof.'
  } finally {
    uploadingProof.value = false
  }
}

async function onSubmit() {
  serverErrors.value = []
  if (!validateAll()) return
  try {
    await auth.register({
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      email: form.email.trim(),
      password: form.password,
      institutional_id: form.institutional_id.trim(),
      department: form.department || undefined,
      program_or_title: form.program_or_title || undefined,
      verification_proof_url: proofFileMeta.value?.file_url,
      verification_proof_name: proofFileMeta.value?.file_name,
    })
    await router.push('/pending-verification')
  } catch (err) {
    serverErrors.value = extractApiError(err)
  }
}
</script>

<template>
  <div>
    <div style="width:46px;height:46px;border-radius:13px;background:linear-gradient(135deg,#6d28d9 0%,#4f46e5 55%,#06b6d4 100%);display:flex;align-items:center;justify-content:center;margin-bottom:1rem;box-shadow:0 8px 20px rgba(79,70,229,.28)" aria-hidden="true">
      <img src="/logo.svg" alt="" width="28" height="28" style="border-radius:8px" />
    </div>
    <h2>Create student account</h2>
    <p class="text-sm text-muted mt-1 mb-4">
      Public sign-up creates a <strong>STUDENT</strong> account. Accounts require administrator verification of your Student ID before course access is unlocked.
    </p>

    <AlertBanner
      v-if="allowedDomains.length"
      type="info"
      :messages="`Institutional email required: ${allowedDomains.map((d) => '@' + d).join(', ')}`"
    />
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
        :placeholder="allowedDomains.length ? `student@${allowedDomains[0]}` : 'student@carsu.edu.ph'"
        :error="errors.email"
        required
        @blur="validateField('email')"
      />

      <FormField
        v-model="form.institutional_id"
        name="institutional_id"
        label="Student ID"
        placeholder="2026-01234"
        hint="Unique university ID number"
        :error="errors.institutional_id"
        required
        @blur="validateField('institutional_id')"
      />

      <div class="form-grid-2">
        <div class="form-group">
          <label for="reg-dept" class="form-label">
            College / Department <span style="color: #dc2626">*</span>
          </label>
          <select
            id="reg-dept"
            v-model="form.department"
            class="form-select"
            required
            @change="onDepartmentChange"
          >
            <option value="" disabled>Select College / Department...</option>
            <option v-for="dept in CSU_DEPARTMENTS" :key="dept.code" :value="dept.code">
              {{ dept.label }}
            </option>
          </select>
          <span v-if="errors.department" role="alert" class="form-error">{{ errors.department }}</span>
        </div>

        <div class="form-group">
          <label for="reg-prog" class="form-label">Program</label>
          <select
            id="reg-prog"
            v-model="form.program_or_title"
            class="form-select"
            :disabled="!form.department"
          >
            <option value="">
              {{ form.department ? 'Select Program...' : 'Select a college first...' }}
            </option>
            <option v-for="prog in availablePrograms" :key="prog" :value="prog">
              {{ prog }}
            </option>
          </select>
        </div>
      </div>

      <div class="proof-box mb-4">
        <label for="proof-upload" class="form-label">School ID or Certificate of Registration (Optional, Recommended)</label>
        <p class="text-xs text-muted mb-2">
          Upload a scan or photo of your School ID or COR (PDF, PNG, JPG, WEBP · max 10 MB) to speed up verification.
        </p>
        <div class="flex items-center gap-2 flex-wrap">
          <label class="btn btn-outline btn-sm" :style="{ cursor: uploadingProof ? 'wait' : 'pointer' }">
            {{ uploadingProof ? 'Uploading...' : proofFileMeta ? 'Replace Proof File' : '+ Upload ID / COR' }}
            <input
              id="proof-upload"
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              :disabled="uploadingProof"
              style="display: none"
              @change="onProofSelected"
            />
          </label>
          <span v-if="proofFileMeta" class="badge badge-success">{{ proofFileMeta.file_name }}</span>
          <button
            v-if="proofFileMeta"
            type="button"
            class="btn btn-ghost btn-xs"
            @click="proofFileMeta = null"
          >
            Remove
          </button>
        </div>
        <span v-if="proofError" role="alert" class="form-error">{{ proofError }}</span>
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

      <button type="submit" class="btn btn-primary w-full" :disabled="auth.loading || uploadingProof" :aria-busy="auth.loading">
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
.proof-box {
  padding: 0.85rem;
  background: var(--bg-subtle);
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-md);
}
.btn-xs {
  padding: 0.2rem 0.5rem;
  font-size: 0.74rem;
  min-height: 28px;
}
</style>
