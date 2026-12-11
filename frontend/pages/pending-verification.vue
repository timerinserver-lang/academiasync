<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'

definePageMeta({
  middleware: ['auth'],
})

const auth = useAuthStore()
const router = useRouter()
const toast = useToast()

const checking = ref(false)
const saving = ref(false)
const uploading = ref(false)
const errList = ref<string[]>([])
const previewOpen = ref(false)

const form = reactive({
  institutional_id: auth.user?.profile?.institutional_id || '',
  verification_proof_url: auth.user?.verification_proof_url || '',
  verification_proof_name: auth.user?.verification_proof_name || '',
})

watch(
  () => auth.user,
  (u) => {
    if (u && !form.institutional_id) {
      form.institutional_id = u.profile?.institutional_id || ''
    }
    if (u && !form.verification_proof_url && u.verification_proof_url) {
      form.verification_proof_url = u.verification_proof_url
      form.verification_proof_name = u.verification_proof_name || 'Verification Proof'
    }
  },
  { immediate: true }
)

const previewFileObj = computed(() =>
  auth.user?.verification_proof_url
    ? {
        file_name: auth.user.verification_proof_name || 'verification-proof.pdf',
        file_url: auth.user.verification_proof_url,
      }
    : null
)

async function checkStatus() {
  checking.value = true
  try {
    await auth.fetchMe()
    if (auth.isVerified) {
      toast.success('Your student identity has been verified! Welcome to AcademiaSync.')
      await router.push('/dashboard')
    } else if (auth.isVerificationRejected) {
      toast.warning('Verification needs updates. Please review the administrator remarks below.')
    } else {
      toast.info('Still pending administrator verification.')
    }
  } finally {
    checking.value = false
  }
}

async function onProofSelected(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  errList.value = []
  if (file.size > 10 * 1024 * 1024) {
    errList.value = ['Verification proof file must be 10 MB or smaller.']
    return
  }
  uploading.value = true
  try {
    const meta = await auth.uploadVerificationProof(file)
    form.verification_proof_url = meta.file_url
    form.verification_proof_name = meta.file_name
    toast.success(`Uploaded "${meta.file_name}". Click Submit for Review to update your record.`)
  } catch (err) {
    errList.value = extractApiError(err)
  } finally {
    uploading.value = false
  }
}

async function handleResubmit() {
  errList.value = []
  if (!/^[A-Za-z0-9-]{4,30}$/.test(form.institutional_id.trim())) {
    errList.value = ['Enter a valid Student ID (4–30 letters, numbers, or hyphens).']
    return
  }
  saving.value = true
  try {
    await auth.resubmitVerificationProof({
      institutional_id: form.institutional_id.trim(),
      verification_proof_url: form.verification_proof_url || undefined,
      verification_proof_name: form.verification_proof_name || undefined,
    })
    toast.success('Verification details submitted! An administrator will review your request shortly.')
  } catch (err) {
    errList.value = extractApiError(err)
  } finally {
    saving.value = false
  }
}

async function signOut() {
  await auth.logout()
  await router.push('/login')
}
</script>

<template>
  <div class="verify-wrap">
    <section class="hero-banner">
      <div class="hero-row">
        <div>
          <StatusBadge :status="auth.verificationStatus" class="mb-2" />
          <h1>
            {{
              auth.isVerificationRejected
                ? 'Student Verification Requires Updates'
                : 'Account Pending Student Verification'
            }}
          </h1>
          <p class="mt-2">
            To protect course integrity, an administrator verifies your Student ID and credentials before unlocking courses, enrollment requests, and faculty messaging.
          </p>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <button type="button" class="btn btn-hero" :disabled="checking" @click="checkStatus">
            {{ checking ? 'Checking...' : 'Check Verification Status' }}
          </button>
          <button type="button" class="btn btn-outline" style="color: #fff; border-color: rgba(255,255,255,0.45)" @click="signOut">
            Sign Out
          </button>
        </div>
      </div>
    </section>

    <div class="dashboard-split">
      <div class="card">
        <h2 class="mb-3">Submitted Student Identity</h2>

        <AlertBanner
          v-if="auth.isVerificationRejected"
          type="error"
          title="Administrator Remarks"
          :messages="auth.user?.verification_notes || 'Please verify your Student ID and upload a clearer School ID or COR.'"
        />
        <AlertBanner
          v-else
          type="info"
          title="Verification In Queue"
          messages="Your account is active for verification review. Once an administrator approves your identity, click 'Check Verification Status' or refresh."
        />

        <div class="info-grid mt-3 mb-4">
          <div class="info-tile">
            <span class="text-xs text-muted">Full Name</span>
            <strong>{{ auth.fullName }}</strong>
          </div>
          <div class="info-tile">
            <span class="text-xs text-muted">Email</span>
            <strong>{{ auth.user?.email }}</strong>
          </div>
          <div class="info-tile">
            <span class="text-xs text-muted">Student ID</span>
            <strong>{{ auth.user?.profile?.institutional_id || '—' }}</strong>
          </div>
          <div class="info-tile">
            <span class="text-xs text-muted">Program &amp; Department</span>
            <strong>{{ auth.user?.profile?.program_or_title || '—' }} · {{ auth.user?.profile?.department || 'CCIS' }}</strong>
          </div>
        </div>

        <div v-if="previewFileObj" class="proof-card mb-4">
          <div>
            <div class="text-xs fw-700 text-muted">UPLOADED VERIFICATION PROOF</div>
            <div class="text-sm fw-600 mt-1">{{ previewFileObj.file_name }}</div>
          </div>
          <button type="button" class="btn btn-outline btn-sm" @click="previewOpen = true">
            Preview Proof
          </button>
        </div>

        <AlertBanner v-if="errList.length" type="error" :messages="errList" />

        <form class="mt-4" @submit.prevent="handleResubmit">
          <h3 class="mb-2">Update Student ID or Upload Proof</h3>
          <FormField
            v-model="form.institutional_id"
            name="verify_id"
            label="Student ID"
            placeholder="2026-01234"
            required
          />
          <div class="form-group">
            <label for="resubmit-proof" class="form-label">School ID / COR (PDF, PNG, JPG, WEBP · max 10 MB)</label>
            <div class="flex items-center gap-2 flex-wrap">
              <label class="btn btn-outline btn-sm" :style="{ cursor: uploading ? 'wait' : 'pointer' }">
                {{ uploading ? 'Uploading...' : '+ Upload / Replace Proof' }}
                <input
                  id="resubmit-proof"
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp"
                  :disabled="uploading"
                  style="display: none"
                  @change="onProofSelected"
                />
              </label>
              <span v-if="form.verification_proof_name" class="badge badge-brand">
                {{ form.verification_proof_name }}
              </span>
            </div>
          </div>
          <button type="submit" class="btn btn-primary" :disabled="saving || uploading">
            {{ saving ? 'Submitting...' : 'Submit for Admin Review' }}
          </button>
        </form>
      </div>

      <aside class="card">
        <h3 class="mb-3">3-Layer Verification Process</h3>
        <ol class="steps-list text-sm">
          <li>
            <strong>Layer 1 · Student Identity:</strong> Submit your unique university Student ID and optional School ID / COR proof.
          </li>
          <li>
            <strong>Layer 2 · Admin Verification:</strong> An administrator confirms your student record and activates full student access.
          </li>
          <li>
            <strong>Layer 3 · Course Enrollment:</strong> Join courses using an instructor's Course Join Code or request Faculty-in-Charge approval.
          </li>
        </ol>
      </aside>
    </div>

    <SubmissionFilePreviewModal
      :open="previewOpen"
      :file="previewFileObj"
      @close="previewOpen = false"
    />
  </div>
</template>

<style scoped>
.verify-wrap {
  max-width: 1080px;
  margin: 0 auto;
}
.info-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 0.75rem;
}
.info-tile {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.75rem 0.9rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}
.proof-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.85rem 1rem;
  background: var(--brand-50);
  border: 1px solid var(--brand-100);
  border-radius: var(--radius-md);
}
.steps-list {
  padding-left: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  color: var(--text-secondary);
}
</style>
