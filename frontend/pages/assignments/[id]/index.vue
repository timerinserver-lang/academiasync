<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useCoursesStore } from '~/stores/courses'
import { useSubmissionsStore } from '~/stores/submissions'

definePageMeta({ middleware: ['auth'] })

const auth = useAuthStore()
const coursesStore = useCoursesStore()
const subStore = useSubmissionsStore()
const route = useRoute()

const assignmentId = computed(() => Number(route.params.id))
const assignment = computed(() => coursesStore.currentAssignment)
const mySub = computed(() => assignment.value?.my_submission || null)

const contentUrl = ref('')
const remarks = ref('')
const attachments = ref<{ file_name: string; file_url: string; file_type: string }[]>([])
const newAtt = reactive({ file_name: '', file_url: '', file_type: 'PDF' })

const submitting = ref(false)
const errors = ref<string[]>([])
const successMsg = ref('')

async function load() {
  await coursesStore.fetchAssignment(assignmentId.value)
  if (assignment.value?.my_submission) {
    contentUrl.value = assignment.value.my_submission.content_url
  }
}

onMounted(load)

function addAttachment() {
  if (!newAtt.file_name.trim() || !newAtt.file_url.trim()) return
  attachments.value.push({
    file_name: newAtt.file_name.trim(),
    file_url: newAtt.file_url.trim(),
    file_type: newAtt.file_type,
  })
  newAtt.file_name = ''
  newAtt.file_url = ''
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
  if (contentUrl.value.trim().length < 10) {
    errors.value = ['Please provide at least 10 characters (repository link or written response).']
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
    attachments.value = []
    remarks.value = ''
    await load()
    successMsg.value = isResubmit
      ? 'Revised submission uploaded and logged as a new version in submission history!'
      : 'Work submitted successfully and logged as Version 1!'
  } catch (err) {
    errors.value = extractApiError(err)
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
                label="Submission URL or Written Answer"
                type="textarea"
                placeholder="Paste your GitHub repository link, document URL, or written response (min 10 characters)..."
                required
              />

              <FormField
                v-model="remarks"
                name="remarks"
                label="Revision / Submission Note (logged in history)"
                placeholder="e.g. Initial lab submission with ERD PDF attached."
              />

              <!-- Attachments Builder -->
              <div class="att-builder mb-4">
                <div class="text-sm fw-600 mb-2">Submission Attachments (Optional)</div>
                <div class="att-inputs">
                  <input v-model="newAtt.file_name" class="form-input" placeholder="Filename (e.g. erd-v2.pdf)" />
                  <input v-model="newAtt.file_url" class="form-input" placeholder="https://..." />
                  <select v-model="newAtt.file_type" class="form-select" style="width: 100px">
                    <option value="PDF">PDF</option>
                    <option value="ZIP">ZIP</option>
                    <option value="URL">URL</option>
                    <option value="JSON">JSON</option>
                  </select>
                  <button type="button" class="btn btn-outline btn-sm" @click="addAttachment">Add</button>
                </div>
                <div v-if="attachments.length" class="flex flex-wrap gap-2 mt-2">
                  <span v-for="(att, i) in attachments" :key="i" class="badge badge-brand">
                    {{ att.file_type }}: {{ att.file_name }}
                    <button type="button" class="x-btn" @click="removeAttachment(i)">✕</button>
                  </span>
                </div>
              </div>

              <button type="submit" class="btn btn-primary" :disabled="submitting" :aria-busy="submitting">
                {{ submitting ? 'Submitting...' : mySub ? 'Submit Revised Version' : 'Submit Work' }}
              </button>
            </form>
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
.hist-card {
  padding: 0.8rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}
</style>
