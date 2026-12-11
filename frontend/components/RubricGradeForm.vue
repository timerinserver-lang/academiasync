<script setup lang="ts">
import type { Assignment, RubricScoreInput, Submission } from '~/types'

const props = defineProps<{
  assignment: Assignment
  submission: Submission
  readOnly?: boolean
}>()

const emit = defineEmits<{
  graded: [updated: Submission]
}>()

const subStore = useSubmissionsStore()
const api = useApi()

const hasRubrics = computed(() => props.assignment.rubrics && props.assignment.rubrics.length > 0)

// Initialize per-rubric scores from existing submission or defaults
const rubricEntries = ref<
  { rubric_id: number; criterion_title: string; criterion_desc: string | null; max_points: number; weight_pct: number; points_awarded: number; comment: string }[]
>(
  props.assignment.rubrics.map((r) => {
    const existing = props.submission.rubric_scores?.find((s) => s.rubric_id === r.id)
    return {
      rubric_id: r.id,
      criterion_title: r.criterion_title,
      criterion_desc: r.criterion_desc,
      max_points: r.max_points,
      weight_pct: r.weight_pct,
      points_awarded: existing ? existing.points_awarded : 0,
      comment: existing?.comment || '',
    }
  })
)

const manualScore = ref<number | string>(props.submission.raw_score ?? '')
const feedback = ref<string>(props.submission.feedback || '')
const showHistory = ref(false)
const saving = ref(false)
const errors = ref<string[]>([])
const successMsg = ref('')
const previewFile = ref<{ file_name: string; file_url: string; file_type?: string | null } | null>(null)

const computedTotal = computed(() => {
  if (hasRubrics.value) {
    return rubricEntries.value.reduce((sum, r) => sum + (Number(r.points_awarded) || 0), 0)
  }
  return Number(manualScore.value || 0)
})

const computedPct = computed(() => {
  if (!props.assignment.max_score) return 0
  return Number(((computedTotal.value / props.assignment.max_score) * 100).toFixed(2))
})

const predictedPerformance = computed(() =>
  computedTotal.value >= props.assignment.passing_score ? 'PASSED' : 'NEEDS_IMPROVEMENT'
)

const meetsCOTarget = computed(() =>
  props.assignment.co_target_pct ? computedPct.value >= props.assignment.co_target_pct : true
)

async function saveGrade(mode: 'GRADED' | 'RETURNED') {
  errors.value = []
  successMsg.value = ''

  if (mode === 'RETURNED') {
    if (feedback.value.trim().length < 5) {
      errors.value = ['Please enter revision instructions (at least 5 characters) before returning.']
      return
    }
  } else {
    if (hasRubrics.value) {
      for (const r of rubricEntries.value) {
        const val = Number(r.points_awarded)
        if (Number.isNaN(val) || val < 0 || val > r.max_points) {
          errors.value.push(`"${r.criterion_title}" must be between 0 and ${r.max_points}.`)
        }
      }
    } else {
      const val = Number(manualScore.value)
      if (manualScore.value === '' || !Number.isInteger(val) || val < 0 || val > props.assignment.max_score) {
        errors.value.push(`Score must be a whole number between 0 and ${props.assignment.max_score}.`)
      }
    }
    if (errors.value.length) return
  }

  saving.value = true
  try {
    const rubric_scores: RubricScoreInput[] | undefined = hasRubrics.value
      ? rubricEntries.value.map((r) => ({
          rubric_id: r.rubric_id,
          points_awarded: Number(r.points_awarded) || 0,
          comment: r.comment.trim() || undefined,
        }))
      : undefined

    const updated = await subStore.grade(props.submission.id, {
      submission_status: mode,
      raw_score: mode === 'GRADED' ? Math.round(computedTotal.value) : undefined,
      rubric_scores: mode === 'GRADED' ? rubric_scores : undefined,
      feedback: feedback.value.trim() || undefined,
    })
    successMsg.value =
      mode === 'GRADED'
        ? `Grade saved (${updated.raw_score}/${props.assignment.max_score} · ${updated.percentage_score}%) and logged to submission history.`
        : 'Submission returned to student for revision and logged to history.'
    emit('graded', updated)
  } catch (err) {
    errors.value = extractApiError(err)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <article class="card grade-card">
    <div class="grade-head">
      <div>
        <div class="flex items-center gap-2 flex-wrap">
          <h3>{{ submission.student_name }}</h3>
          <span v-if="submission.student_institutional_id" class="badge badge-slate">
            {{ submission.student_institutional_id }}
          </span>
        </div>
        <p class="text-xs text-muted mt-1">
          {{ submission.student_email }} · Submitted {{ formatDateTime(submission.submitted_at) }}
        </p>
      </div>
      <div class="flex items-center gap-2 flex-wrap">
        <StatusBadge :status="submission.submission_status" />
        <StatusBadge
          v-if="submission.submission_status === 'GRADED'"
          :status="submission.performance_status"
        />
      </div>
    </div>

    <!-- Submitted Content & Attachments -->
    <div class="submission-box mt-3">
      <div class="text-xs fw-700 text-muted mb-1">SUBMITTED WORK / REPOSITORY</div>
      <p class="submission-content">
        <template v-for="(tok, idx) in tokenizeTextWithUrls(submission.content_url)" :key="idx">
          <a
            v-if="tok.href"
            :href="tok.href"
            target="_blank"
            rel="noopener noreferrer"
            style="color: var(--brand-600); text-decoration: underline"
          >
            {{ tok.text }}
          </a>
          <span v-else>{{ tok.text }}</span>
        </template>
      </p>

      <div v-if="submission.attachments?.length" class="attachments-row mt-2">
        <div v-for="att in submission.attachments" :key="att.id" class="attachment-chip">
          <span class="att-type">{{ att.file_type || 'FILE' }}</span>
          <a
            v-if="isExternalLinkUrl(att.file_url)"
            :href="normalizeExternalUrl(att.file_url)"
            target="_blank"
            rel="noopener noreferrer"
            class="att-name"
            style="color: var(--brand-600); text-decoration: underline"
          >
            {{ att.file_name }}
          </a>
          <span v-else class="att-name">{{ att.file_name }}</span>
          <button
            type="button"
            class="att-action att-view"
            title="Preview file inline"
            @click="previewFile = att"
          >
            View
          </button>
          <a
            v-if="isExternalLinkUrl(att.file_url)"
            :href="normalizeExternalUrl(att.file_url)"
            target="_blank"
            rel="noopener noreferrer"
            class="att-action att-download"
            title="Open external link"
          >
            Open Link ↗
          </a>
          <template v-else>
            <a
              :href="api.resolveFileUrl(att.file_url, { name: att.file_name })"
              target="_blank"
              rel="noopener"
              class="att-action att-tab"
              title="Open file in new tab"
            >
              New Tab
            </a>
            <a
              :href="api.resolveFileUrl(att.file_url, { download: true, name: att.file_name })"
              :download="att.file_name"
              class="att-action att-download"
              title="Download file"
            >
              Download
            </a>
          </template>
        </div>
      </div>
    </div>

    <!-- Live CO & Rubric Score Preview Bar -->
    <div class="co-live-bar mt-3">
      <div class="flex items-center gap-2 flex-wrap">
        <span class="badge badge-brand">{{ assignment.co_code }}</span>
        <span class="text-sm fw-600">
          Live Total: <strong>{{ computedTotal }} / {{ assignment.max_score }}</strong> ({{ computedPct }}%)
        </span>
      </div>
      <div class="flex items-center gap-2 flex-wrap">
        <StatusBadge :status="predictedPerformance" />
        <StatusBadge
          :status="meetsCOTarget ? 'ATTAINED' : 'NOT_ATTAINED'"
          :label="meetsCOTarget ? `Meets ${assignment.co_code} Target (≥${assignment.co_target_pct}%)` : `Below ${assignment.co_code} Target (${assignment.co_target_pct}%)`"
        />
      </div>
    </div>

    <AlertBanner v-if="errors.length" type="error" :messages="errors" class="mt-3" />
    <AlertBanner v-if="successMsg" type="success" :messages="successMsg" class="mt-3" />

    <!-- Interactive Rubric Breakdown Scoring -->
    <div v-if="hasRubrics" class="rubric-table-wrap mt-3">
      <div class="rubric-head">
        <strong>Rubric Criteria Breakdown</strong>
        <span class="text-xs text-muted">Scoring each criterion auto-calculates total raw score & CO attainment</span>
      </div>
      <div class="rubric-rows">
        <div v-for="r in rubricEntries" :key="r.rubric_id" class="rubric-row">
          <div class="rubric-info">
            <div class="fw-600 text-sm">
              {{ r.criterion_title }}
              <span class="text-xs text-muted">({{ r.weight_pct }}% weight · max {{ r.max_points }} pts)</span>
            </div>
            <p v-if="r.criterion_desc" class="text-xs text-muted mt-1">{{ r.criterion_desc }}</p>
          </div>
          <div class="rubric-inputs">
            <div class="score-input-wrap">
              <label :for="`rub-${submission.id}-${r.rubric_id}`" class="sr-only">
                Points for {{ r.criterion_title }}
              </label>
              <input
                :id="`rub-${submission.id}-${r.rubric_id}`"
                v-model.number="r.points_awarded"
                type="number"
                :min="0"
                :max="r.max_points"
                :disabled="readOnly || saving"
                class="form-input score-mini"
              />
              <span class="text-xs text-muted">/ {{ r.max_points }}</span>
            </div>
            <input
              v-model="r.comment"
              type="text"
              placeholder="Criterion note (optional)"
              :disabled="readOnly || saving"
              class="form-input note-mini"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- Fallback Direct Score if no rubrics defined -->
    <div v-else class="mt-3">
      <FormField
        v-model="manualScore"
        :name="`score-${submission.id}`"
        :label="`Raw Score (0 to ${assignment.max_score})`"
        type="number"
        :min="0"
        :max="assignment.max_score"
        :disabled="readOnly || saving"
        required
      />
    </div>

    <!-- Qualitative Feedback -->
    <div class="mt-3">
      <FormField
        v-model="feedback"
        :name="`feedback-${submission.id}`"
        label="Instructor Feedback / Revision Remarks"
        type="textarea"
        :rows="2"
        placeholder="Provide formative feedback tied to the rubric and Course Outcome..."
        :disabled="readOnly || saving"
      />
    </div>

    <!-- Action Buttons & History Toggle -->
    <div class="grade-footer">
      <button type="button" class="btn btn-ghost btn-sm" @click="showHistory = !showHistory">
        {{ showHistory ? 'Hide' : 'View' }} History ({{ submission.histories?.length || 0 }})
      </button>

      <div v-if="!readOnly" class="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          class="btn btn-outline btn-sm"
          :disabled="saving"
          @click="saveGrade('RETURNED')"
        >
          Return for Revision
        </button>
        <button
          type="button"
          class="btn btn-primary btn-sm"
          :disabled="saving"
          :aria-busy="saving"
          @click="saveGrade('GRADED')"
        >
          {{ saving ? 'Saving...' : 'Save Final Grade' }}
        </button>
      </div>
    </div>

    <!-- Chronological Submission History Timeline -->
    <div v-if="showHistory && submission.histories?.length" class="history-timeline mt-3">
      <div class="text-xs fw-700 text-muted mb-2">CHRONOLOGICAL SUBMISSION HISTORY</div>
      <div v-for="h in submission.histories" :key="h.id" class="history-step">
        <div class="history-ver">v{{ h.version_number }}</div>
        <div class="history-body">
          <div class="flex items-center gap-2 flex-wrap">
            <StatusBadge :status="h.status_snapshot" />
            <span class="text-xs fw-600">{{ h.acted_by_name }} ({{ h.acted_by_role }})</span>
            <span class="text-xs text-muted">{{ formatDateTime(h.recorded_at) }}</span>
            <span v-if="h.score_snapshot !== null" class="badge badge-brand">
              Score: {{ h.score_snapshot }}/{{ assignment.max_score }}
            </span>
          </div>
          <p v-if="h.remarks" class="text-sm mt-1">{{ h.remarks }}</p>
        </div>
      </div>
    </div>
      <SubmissionFilePreviewModal
        :open="Boolean(previewFile)"
        :file="previewFile"
        @close="previewFile = null"
      />
  </article>
</template>

<style scoped>
.grade-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.submission-box {
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 0.85rem 1rem;
}
.submission-content {
  font-size: 0.92rem;
  word-break: break-word;
}
.attachments-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.attachment-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.3rem 0.65rem;
  background: var(--bg-surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  font-size: 0.8rem;
  font-weight: 600;
}
.att-type {
  background: var(--brand-100);
  color: var(--brand-800);
  padding: 0.1rem 0.35rem;
  border-radius: 4px;
  font-size: 0.7rem;
}
.att-name {
  margin-right: 0.25rem;
}
.att-action {
  padding: 0.14rem 0.48rem;
  border-radius: 4px;
  font-size: 0.72rem;
  font-weight: 700;
  text-decoration: none;
  border: none;
  cursor: pointer;
  transition: opacity 0.15s;
}
.att-action:hover {
  opacity: 0.85;
}
.att-view {
  background: var(--brand-600);
  color: #ffffff;
}
.att-tab {
  background: var(--bg-muted);
  color: var(--text-primary);
}
.att-download {
  background: var(--accent-600, #0d9488);
  color: #ffffff;
}
.co-live-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding: 0.7rem 0.95rem;
  background: linear-gradient(90deg, var(--brand-50), var(--accent-50));
  border: 1px solid var(--brand-100);
  border-radius: var(--radius-md);
}
.rubric-table-wrap {
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.rubric-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem;
  padding: 0.65rem 0.95rem;
  background: var(--bg-subtle);
  border-bottom: 1px solid var(--border-subtle);
  font-size: 0.88rem;
}
.rubric-rows {
  display: flex;
  flex-direction: column;
}
.rubric-row {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  padding: 0.8rem 0.95rem;
  border-bottom: 1px solid var(--border-subtle);
}
.rubric-row:last-child {
  border-bottom: none;
}
@media (min-width: 768px) {
  .rubric-row {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
}
.rubric-info {
  flex: 1;
}
.rubric-inputs {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.score-input-wrap {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}
.score-mini {
  width: 78px;
  min-height: 38px;
  padding: 0.35rem 0.5rem;
  text-align: center;
  font-weight: 700;
}
.note-mini {
  width: 210px;
  min-height: 38px;
  padding: 0.35rem 0.65rem;
  font-size: 0.85rem;
}
.grade-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding-top: 0.5rem;
  border-top: 1px solid var(--border-subtle);
}
.history-timeline {
  background: var(--bg-subtle);
  border-radius: var(--radius-md);
  padding: 0.9rem 1rem;
  border: 1px solid var(--border-subtle);
}
.history-step {
  display: flex;
  gap: 0.75rem;
  padding: 0.55rem 0;
  border-bottom: 1px dashed var(--border-strong);
}
.history-step:last-child {
  border-bottom: none;
}
.history-ver {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--brand-800);
  color: #fff;
  font-size: 0.75rem;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  border: 0;
}
</style>
