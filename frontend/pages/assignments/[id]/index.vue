<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useCoursesStore } from '~/stores/courses'
import { useSubmissionsStore } from '~/stores/submissions'

definePageMeta({ middleware: ['auth'] })

const auth = useAuthStore()
const coursesStore = useCoursesStore()
const subStore = useSubmissionsStore()
const api = useApi()
const toast = useToast()
const route = useRoute()

const assignmentId = computed(() => Number(route.params.id))
const assignment = computed(() => coursesStore.currentAssignment)
const mySub = computed(() => assignment.value?.my_submission || null)

const contentUrl = ref('')
const remarks = ref('')
const attachments = ref<{ file_name: string; file_url: string; file_type: string; size?: number }[]>([])
const newAtt = reactive({ file_name: '', file_url: '', file_type: 'URL' })

const isDragging = ref(false)
const uploadingFile = ref(false)
const submitting = ref(false)
const errors = ref<string[]>([])
const successMsg = ref('')
const previewFile = ref<{ file_name: string; file_url: string; file_type?: string | null } | null>(null)

async function load() {
  errors.value = []
  await coursesStore.fetchAssignment(assignmentId.value)
  contentUrl.value = assignment.value?.my_submission?.content_url || ''
  attachments.value = (assignment.value?.my_submission?.attachments || []).map((att) => ({
    file_name: att.file_name,
    file_url: att.file_url,
    file_type: att.file_type || 'FILE',
  }))
  if (auth.isInstructor || auth.isAdmin) {
    await subStore.fetchForAssignment(assignmentId.value).catch(() => {})
  }
}

onMounted(load)
watch(assignmentId, load)

async function uploadFilesList(files: File[]) {
  if (!files.length) return
  uploadingFile.value = true
  errors.value = []
  try {
    for (const file of files) {
      if (file.size > 25 * 1024 * 1024) {
        toast.error(`"${file.name}" exceeds the 25 MB upload limit.`)
        continue
      }
      const uploaded = await api.uploadFile(file)
      const ext = file.name.split('.').pop()?.toUpperCase() || 'FILE'
      attachments.value.push({
        file_name: uploaded.file_name || file.name,
        file_url: uploaded.file_url,
        file_type: uploaded.file_type || ext.slice(0, 10),
        size: uploaded.size ?? file.size,
      })
      toast.success(`Uploaded "${file.name}"`)
    }
  } catch (err) {
    errors.value = extractApiError(err)
    toast.error(errors.value[0] || 'File upload failed.')
  } finally {
    uploadingFile.value = false
  }
}

async function onFileSelected(e: Event) {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files || [])
  await uploadFilesList(files)
  input.value = ''
}

async function onDropFiles(e: DragEvent) {
  isDragging.value = false
  const files = Array.from(e.dataTransfer?.files || [])
  await uploadFilesList(files)
}

function formatFileSize(bytes?: number) {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function addAttachment(): boolean {
  let rawUrl = newAtt.file_url.trim()
  let rawLabel = newAtt.file_name.trim()

  if (!rawUrl && !rawLabel) {
    toast.warning('Please paste a link URL (e.g. https://...) to add.')
    return false
  }

  if (!rawUrl && rawLabel) {
    const asUrl = normalizeExternalUrl(rawLabel)
    if (asUrl && /^https?:\/\//i.test(asUrl)) {
      rawUrl = rawLabel
      rawLabel = ''
    }
  }

  const url = normalizeExternalUrl(rawUrl)
  if (!url || !/^https?:\/\//i.test(url)) {
    toast.error('Please enter a valid link URL (e.g. https://github.com/user/repo).')
    return false
  }

  let label = rawLabel
  if (!label) {
    try {
      const parsed = new URL(url)
      const pathPart = parsed.pathname !== '/' ? parsed.pathname : ''
      const combined = `${parsed.hostname}${pathPart}`
      label = combined.length > 60 ? `${combined.slice(0, 57)}...` : combined
    } catch {
      label = url.slice(0, 60)
    }
  }

  attachments.value.push({
    file_name: label,
    file_url: url,
    file_type: newAtt.file_type || 'URL',
  })
  newAtt.file_name = ''
  newAtt.file_url = ''
  toast.success(`Added link "${label}"`)
  return true
}

function removeAttachment(idx: number) {
  attachments.value.splice(idx, 1)
}

const canSubmitOrResubmit = computed(() => {
  if (!auth.isStudent || !assignment.value) return false
  if (!mySub.value) return true
  return mySub.value.submission_status !== 'GRADED'
})

async function handleSubmit() {
  errors.value = []
  successMsg.value = ''

  // Auto-include any pending link the student typed without clicking "Add Link"
  if (newAtt.file_url.trim() || newAtt.file_name.trim()) {
    const ok = addAttachment()
    if (!ok) return
  }

  if (attachments.value.length === 0 && contentUrl.value.trim().length < 5) {
    errors.value = [
      'Please upload at least one submission file or provide a written response / repository URL (min 5 characters).',
    ]
    toast.error(errors.value[0])
    return
  }
  submitting.value = true
  try {
    const isResubmit = Boolean(mySub.value)
    await subStore.submit(
      assignmentId.value,
      {
        content_url: contentUrl.value.trim(),
        remarks: remarks.value.trim() || undefined,
        attachments: attachments.value,
      },
      isResubmit
    )
    remarks.value = ''
    await Promise.all([load(), subStore.fetchMine()])
    successMsg.value = isResubmit
      ? 'Revised submission uploaded and logged as a new version in submission history!'
      : 'Work submitted successfully and logged as Version 1!'
    toast.success(successMsg.value)
  } catch (err) {
    errors.value = extractApiError(err)
    toast.error(errors.value[0])
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div>
    <nav v-if="assignment" class="breadcrumb" aria-label="Breadcrumb">
      <NuxtLink to="/courses">Courses</NuxtLink>
      <span class="breadcrumb-sep" aria-hidden="true">›</span>
      <NuxtLink :to="`/courses/${assignment.course_id}`">{{ assignment.course_code }}</NuxtLink>
      <span class="breadcrumb-sep" aria-hidden="true">›</span>
      <span class="breadcrumb-current">{{ assignment.title }}</span>
    </nav>

    <LoadingState v-if="coursesStore.loading && !assignment" message="Loading assignment details..." />
    <AlertBanner v-else-if="coursesStore.error" type="error" :messages="coursesStore.error" />

    <template v-else-if="assignment">
      <section class="hero-banner">
        <div class="hero-row">
          <div>
            <div class="flex items-center gap-2 flex-wrap mb-2">
              <span class="badge badge-accent">{{ assignment.co_code }}</span>
              <StatusBadge :status="assignment.category" />
              <StatusBadge
                :status="mySub ? mySub.submission_status : isPastDue(assignment.due_date) ? 'OVERDUE' : 'OPEN'"
              />
            </div>
            <h1>{{ assignment.title }}</h1>
            <p class="mt-2 text-sm">
              Due {{ formatDateTime(assignment.due_date) }} · Max {{ assignment.max_score }} pts · Passing {{ assignment.passing_score }} pts ·
              CO Weight: {{ assignment.weight_percentage }}%
            </p>
          </div>
          <NuxtLink
            v-if="auth.isInstructor || auth.isAdmin"
            :to="`/assignments/${assignment.id}/grading`"
            class="btn btn-hero"
          >
            Open Rubric Grading ({{ assignment.submission_count || 0 }})
          </NuxtLink>
        </div>
      </section>

      <div class="dashboard-split">
        <!-- Left: Instructions, Rubric, Submit -->
        <div class="stack">
          <div class="card">
            <h2 class="mb-2">Instructions & Mapped Course Outcome</h2>
            <p class="text-sm">{{ assignment.description || 'Follow the rubric criteria below.' }}</p>
            <div class="co-callout mt-3">
              <span class="badge badge-brand">{{ assignment.co_code }}</span>
              <span class="text-sm">
                {{ assignment.co_description }} <strong>(Target ≥ {{ assignment.co_target_pct }}%)</strong>
              </span>
            </div>
          </div>

          <!-- Rubric Criteria Preview -->
          <div v-if="assignment.rubrics?.length" class="card">
            <h2 class="mb-3">Grading Rubric Criteria</h2>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Criterion</th>
                    <th>Weight</th>
                    <th>Max Points</th>
                    <th v-if="mySub?.rubric_scores?.length">Earned</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="r in assignment.rubrics" :key="r.id">
                    <td>
                      <div class="fw-600">{{ r.criterion_title }}</div>
                      <div v-if="r.criterion_desc" class="text-xs text-muted">{{ r.criterion_desc }}</div>
                    </td>
                    <td class="text-sm">{{ r.weight_pct }}%</td>
                    <td class="text-sm fw-700">{{ r.max_points }} pts</td>
                    <td v-if="mySub?.rubric_scores?.length" class="text-sm fw-700">
                      {{ mySub.rubric_scores.find((s) => s.rubric_id === r.id)?.points_awarded ?? '—' }} / {{ r.max_points }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- Student Submission Form / Graded Result -->
          <div v-if="auth.isStudent" class="card">
            <h2 class="mb-3">
              {{ mySub?.submission_status === 'GRADED' ? 'Graded Result & Feedback' : mySub ? 'Update / Resubmit Your Work' : 'Submit Your Work' }}
            </h2>

            <AlertBanner v-if="errors.length" type="error" :messages="errors" />
            <AlertBanner v-if="successMsg" type="success" :messages="successMsg" />

            <!-- Graded Result Card -->
            <div v-if="mySub?.submission_status === 'GRADED'" class="graded-summary mb-4">
              <div class="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div class="text-xs fw-700 text-muted">FINAL FORMATIVE SCORE</div>
                  <div class="big-score">
                    {{ mySub.raw_score }} / {{ assignment.max_score }}
                    <span class="pct-pill">{{ mySub.percentage_score }}%</span>
                  </div>
                </div>
                <StatusBadge :status="mySub.performance_status" />
              </div>
              <p v-if="mySub.feedback" class="text-sm mt-3">
                <strong>Instructor Feedback:</strong> {{ mySub.feedback }}
              </p>
              <p class="text-xs text-muted mt-2">
                Graded by {{ mySub.graded_by_name }} on {{ formatDateTime(mySub.graded_at) }}
              </p>
            </div>

            <!-- Submitted Notes / URL (Clickable) -->
            <div v-if="mySub?.content_url" class="att-builder mb-4">
              <div class="text-xs fw-700 text-muted mb-1">SUBMITTED NOTES / REPOSITORY</div>
              <p class="text-sm sub-content-wrap">
                <template v-for="(tok, idx) in tokenizeTextWithUrls(mySub.content_url)" :key="idx">
                  <a
                    v-if="tok.href"
                    :href="tok.href"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="inline-url-link"
                  >
                    {{ tok.text }}
                  </a>
                  <span v-else>{{ tok.text }}</span>
                </template>
              </p>
            </div>

            <!-- Submitted Files & Links (View / Open / Download) -->
            <div v-if="mySub?.attachments?.length" class="att-builder mb-4">
              <div class="text-xs fw-700 text-muted mb-2">SUBMITTED FILES &amp; LINKS</div>
              <div class="flex flex-wrap gap-2">
                <div v-for="att in mySub.attachments" :key="att.id" class="att-file-card">
                  <span class="badge badge-brand">{{ att.file_type || 'FILE' }}</span>
                  <a
                    v-if="isExternalLinkUrl(att.file_url)"
                    :href="normalizeExternalUrl(att.file_url)"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="text-sm fw-600 att-ext-link"
                  >
                    {{ att.file_name }}
                  </a>
                  <span v-else class="text-sm fw-600">{{ att.file_name }}</span>
                  <button
                    type="button"
                    class="btn btn-ghost btn-xs"
                    @click="previewFile = att"
                  >
                    View
                  </button>
                  <a
                    v-if="isExternalLinkUrl(att.file_url)"
                    :href="normalizeExternalUrl(att.file_url)"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn btn-outline btn-xs"
                  >
                    Open Link ↗
                  </a>
                  <a
                    v-else
                    :href="api.resolveFileUrl(att.file_url, { download: true, name: att.file_name })"
                    :download="att.file_name"
                    class="btn btn-outline btn-xs"
                  >
                    Download
                  </a>
                </div>
              </div>
            </div>

            <!-- Returned Notice -->
            <AlertBanner
              v-if="mySub?.submission_status === 'RETURNED'"
              type="warning"
              title="Returned for Revision"
              :messages="mySub.feedback || 'Your instructor returned this submission for revision.'"
            />

            <form v-if="canSubmitOrResubmit" @submit.prevent="handleSubmit">
              <FormField
                v-model="contentUrl"
                name="content_url"
                label="Submission URL or Written Notes"
                type="textarea"
                placeholder="Paste your GitHub repository link, project summary, or notes (optional when files are uploaded below)..."
                :required="attachments.length === 0"
              />

              <FormField
                v-model="remarks"
                name="remarks"
                label="Revision / Submission Note (logged in history)"
                placeholder="e.g. Initial lab submission with ERD PDF attached."
              />

              <!-- Multer Drag-and-Drop File Upload + Optional Link Builder -->
              <div class="att-builder mb-4">
                <div
                  class="dropzone mb-3"
                  :class="{ 'is-dragging': isDragging }"
                  @dragover.prevent="isDragging = true"
                  @dragleave.prevent="isDragging = false"
                  @drop.prevent="onDropFiles"
                >
                  <div class="fw-700 text-sm">
                    {{ uploadingFile ? 'Uploading file via Multer...' : 'Drag & drop project files here, or browse' }}
                  </div>
                  <p class="text-xs text-muted mt-1">
                    PDF, DOCX, XLSX, PPTX, SQL, JSON, ZIP/RAR, Images, Source Code · Max 25 MB per file
                  </p>
                  <label class="btn btn-primary btn-sm mt-2" :style="{ cursor: uploadingFile ? 'wait' : 'pointer' }">
                    {{ uploadingFile ? 'Uploading...' : '+ Choose Project File(s)' }}
                    <input type="file" multiple :disabled="uploadingFile" style="display: none" @change="onFileSelected" />
                  </label>
                </div>

                <div class="att-inputs">
                  <input
                    v-model="newAtt.file_url"
                    type="url"
                    class="form-input"
                    placeholder="Paste link URL (e.g. https://github.com/...)"
                    @keydown.enter.prevent="addAttachment"
                  />
                  <input
                    v-model="newAtt.file_name"
                    class="form-input"
                    placeholder="Link label (optional, e.g. GitHub Repo)"
                    @keydown.enter.prevent="addAttachment"
                  />
                  <select v-model="newAtt.file_type" class="form-select" style="width: 100px">
                    <option value="URL">URL</option>
                    <option value="PDF">PDF</option>
                    <option value="DOCX">DOCX</option>
                    <option value="ZIP">ZIP</option>
                    <option value="SQL">SQL</option>
                    <option value="JSON">JSON</option>
                  </select>
                  <button type="button" class="btn btn-outline btn-sm" @click="addAttachment">Add Link</button>
                </div>
                <div v-if="attachments.length" class="flex flex-wrap gap-2 mt-3">
                  <div v-for="(att, i) in attachments" :key="i" class="att-file-card">
                    <span class="badge badge-brand">{{ att.file_type }}</span>
                    <a
                      v-if="isExternalLinkUrl(att.file_url)"
                      :href="normalizeExternalUrl(att.file_url)"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="text-sm fw-600 att-ext-link"
                    >
                      {{ att.file_name }}
                    </a>
                    <span v-else class="text-sm fw-600">{{ att.file_name }}</span>
                    <span v-if="att.size" class="text-xs text-muted">({{ formatFileSize(att.size) }})</span>
                    <button
                      type="button"
                      class="btn btn-ghost btn-xs"
                      @click="previewFile = att"
                    >
                      View
                    </button>
                    <a
                      v-if="isExternalLinkUrl(att.file_url)"
                      :href="normalizeExternalUrl(att.file_url)"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="btn btn-outline btn-xs"
                    >
                      Open Link ↗
                    </a>
                    <a
                      v-else
                      :href="api.resolveFileUrl(att.file_url, { download: true, name: att.file_name })"
                      :download="att.file_name"
                      class="btn btn-outline btn-xs"
                    >
                      Download
                    </a>
                    <button type="button" class="x-btn" title="Remove file" @click="removeAttachment(i)">✕</button>
                  </div>
                </div>
              </div>

              <button type="submit" class="btn btn-primary" :disabled="submitting || uploadingFile" :aria-busy="submitting">
                {{ submitting ? 'Submitting...' : mySub ? 'Submit Revised Version' : 'Submit Work' }}
              </button>
            </form>
          </div>

          <!-- Instructor / Admin: Student Submissions & Uploaded Files Quick View/Download -->
          <div v-if="auth.isInstructor || auth.isAdmin" class="card">
            <div class="card-header">
              <div>
                <h2>Student Submissions &amp; Uploaded Files ({{ subStore.forAssignment.length }})</h2>
                <p class="text-xs text-muted mt-1">
                  Inspect student deliverables inline or download submitted files directly.
                </p>
              </div>
              <NuxtLink :to="`/assignments/${assignment.id}/grading`" class="btn btn-primary btn-sm">
                Open Rubric Grading
              </NuxtLink>
            </div>

            <LoadingState v-if="subStore.loading && !subStore.forAssignment.length" message="Loading student submissions..." />
            <EmptyState
              v-else-if="!subStore.forAssignment.length"
              title="No student submissions yet"
              description="Submitted project files and links from enrolled students will appear here."
            />
            <div v-else class="stack">
              <article v-for="sub in subStore.forAssignment" :key="sub.id" class="sub-list-row">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <div class="flex items-center gap-2 flex-wrap">
                      <strong class="text-sm">{{ sub.student_name }}</strong>
                      <span v-if="sub.student_institutional_id" class="badge badge-slate">
                        {{ sub.student_institutional_id }}
                      </span>
                      <StatusBadge :status="sub.submission_status" />
                    </div>
                    <div class="text-xs text-muted mt-1">
                      {{ sub.student_email }} · Submitted {{ formatDateTime(sub.submitted_at) }}
                    </div>
                  </div>
                  <div class="flex items-center gap-2">
                    <span v-if="sub.raw_score !== null" class="badge badge-success">
                      {{ sub.raw_score }}/{{ assignment.max_score }} ({{ sub.percentage_score }}%)
                    </span>
                    <NuxtLink :to="`/assignments/${assignment.id}/grading`" class="btn btn-outline btn-xs">
                      {{ auth.isAdmin ? 'Inspect' : 'Grade' }}
                    </NuxtLink>
                  </div>
                </div>

                <p class="text-sm mt-2 sub-content-wrap">
                  <template v-for="(tok, idx) in tokenizeTextWithUrls(sub.content_url)" :key="idx">
                    <a
                      v-if="tok.href"
                      :href="tok.href"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-url-link"
                    >
                      {{ tok.text }}
                    </a>
                    <span v-else>{{ tok.text }}</span>
                  </template>
                </p>

                <div v-if="sub.attachments?.length" class="flex flex-wrap gap-2 mt-2">
                  <div v-for="att in sub.attachments" :key="att.id" class="att-file-card">
                    <span class="badge badge-brand">{{ att.file_type || 'FILE' }}</span>
                    <a
                      v-if="isExternalLinkUrl(att.file_url)"
                      :href="normalizeExternalUrl(att.file_url)"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="text-sm fw-600 att-ext-link"
                    >
                      {{ att.file_name }}
                    </a>
                    <span v-else class="text-sm fw-600">{{ att.file_name }}</span>
                    <button type="button" class="btn btn-primary btn-xs" @click="previewFile = att">
                      View
                    </button>
                    <a
                      v-if="isExternalLinkUrl(att.file_url)"
                      :href="normalizeExternalUrl(att.file_url)"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="btn btn-outline btn-xs"
                    >
                      Open Link ↗
                    </a>
                    <a
                      v-else
                      :href="api.resolveFileUrl(att.file_url, { download: true, name: att.file_name })"
                      :download="att.file_name"
                      class="btn btn-outline btn-xs"
                    >
                      Download
                    </a>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </div>

        <!-- Right: Chronological Submission History -->
        <aside v-if="auth.isStudent" class="card">
          <h3 class="mb-3">Submission History Timeline</h3>
          <p v-if="!mySub?.histories?.length" class="text-sm text-muted">
            Once you submit, every submission, instructor return, and grading event will appear chronologically here.
          </p>
          <div v-else class="stack">
            <div v-for="h in mySub.histories" :key="h.id" class="hist-card">
              <div class="flex items-center justify-between gap-2 mb-1">
                <span class="badge badge-brand">Version {{ h.version_number }}</span>
                <StatusBadge :status="h.status_snapshot" />
              </div>
              <div class="text-xs text-muted">
                {{ h.acted_by_name }} ({{ h.acted_by_role }}) · {{ formatDateTime(h.recorded_at) }}
              </div>
              <p v-if="h.remarks" class="text-sm mt-2">{{ h.remarks }}</p>
              <div v-if="h.score_snapshot !== null" class="text-xs fw-700 mt-1" style="color: var(--success-text)">
                Recorded Score: {{ h.score_snapshot }} / {{ assignment.max_score }}
              </div>
            </div>
          </div>
        </aside>
      </div>

      <SubmissionFilePreviewModal
        :open="Boolean(previewFile)"
        :file="previewFile"
        @close="previewFile = null"
      />
    </template>
  </div>
</template>

<style scoped>
.co-callout {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
  padding: 0.75rem 1rem;
  background: var(--brand-50);
  border: 1px solid var(--brand-100);
  border-radius: var(--radius-md);
}
.graded-summary {
  background: var(--success-bg);
  border: 1px solid var(--success-border);
  border-radius: var(--radius-md);
  padding: 1rem 1.15rem;
}
.big-score {
  font-family: var(--font-display);
  font-size: 1.75rem;
  font-weight: 800;
  color: var(--success-text);
  display: flex;
  align-items: center;
  gap: 0.6rem;
}
.pct-pill {
  font-size: 0.95rem;
  background: #ffffff;
  padding: 0.15rem 0.6rem;
  border-radius: var(--radius-full);
}
.att-builder {
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 0.85rem;
}
.att-inputs {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.5rem;
}
@media (min-width: 640px) {
  .att-inputs {
    grid-template-columns: 1fr 1.3fr auto auto;
  }
}
.x-btn {
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-weight: 800;
  margin-left: 0.25rem;
}
.att-file-card {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  padding: 0.35rem 0.65rem;
  background: var(--bg-surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
}
.btn-xs {
  padding: 0.18rem 0.5rem;
  font-size: 0.74rem;
  min-height: 26px;
}
.hist-card {
  padding: 0.8rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}
.dropzone {
  border: 2px dashed var(--border-strong);
  border-radius: var(--radius-md);
  padding: 1.15rem 1rem;
  text-align: center;
  background: var(--bg-surface);
  transition: border-color 0.15s ease, background 0.15s ease;
}
.dropzone.is-dragging {
  border-color: var(--brand-600);
  background: var(--brand-50);
}
.sub-list-row {
  padding: 0.9rem 1rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}
.sub-content-wrap {
  word-break: break-word;
}
.inline-url-link,
.att-ext-link {
  color: var(--brand-700);
  text-decoration: underline;
  word-break: break-all;
}
</style>
