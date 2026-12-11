<script setup lang="ts">
import type { StudentCOAttainment } from '~/types'
import { CSU_GRADING_SCALE, CSU_SPECIAL_GRADES, computeCsuGradingSummary } from '~/utils/csuGrading'

const props = defineProps<{
  attainment: StudentCOAttainment
}>()

const showScale = ref(false)

const csu = computed(() =>
  props.attainment.csu_grading || computeCsuGradingSummary(props.attainment.outcomes)
)

const dispositionClass = computed(() => {
  switch (csu.value.disposition) {
    case 'PASS':
      return 'disp-pass'
    case 'INTERVENTION_KEEP_AVG':
    case 'INTERVENTION_MAX_3_0':
      return 'disp-warn'
    case 'FAILED_5_0':
      return 'disp-fail'
    default:
      return 'disp-neutral'
  }
})
</script>

<template>
  <section class="co-panel">
    <div class="co-summary-head">
      <div>
        <h3>{{ attainment.student_name }} — Course Outcome Attainment</h3>
        <p class="text-sm text-muted mt-1">
          {{ attainment.course_code }} · {{ attainment.course_title }}
        </p>
      </div>
      <div class="co-kpis">
        <div class="co-kpi">
          <span class="kpi-num">
            {{ csu.weighted_average_pct !== null ? `${csu.weighted_average_pct}%` : '—' }}
          </span>
          <span class="kpi-lbl">Weighted CO Avg</span>
        </div>
        <div class="co-kpi">
          <span class="kpi-num">{{ attainment.attained_count }} / {{ attainment.total_outcomes }}</span>
          <span class="kpi-lbl">COs Attained</span>
        </div>
        <div class="co-kpi co-kpi-grade">
          <span class="kpi-num">
            {{ csu.numerical_grade ?? '—' }}
            <small v-if="csu.letter_grade" class="kpi-letter">({{ csu.letter_grade }})</small>
          </span>
          <span class="kpi-lbl">CSU Equivalent</span>
        </div>
      </div>
    </div>

    <!-- Official Recorded Final Course Grade Banner (when finalized) -->
    <div v-if="attainment.final_grade_status" class="official-grade-banner mt-3">
      <div>
        <div class="text-xs fw-700">OFFICIAL RECORDED COURSE GRADE</div>
        <div class="text-sm mt-1">
          <strong>
            {{ attainment.final_grade_status === 'GRADED' && attainment.final_grade !== null
              ? Number(attainment.final_grade).toFixed(2)
              : 'INC (Incomplete)' }}
          </strong>
          <span v-if="attainment.grade_remarks" class="text-muted"> · {{ attainment.grade_remarks }}</span>
        </div>
      </div>
      <span v-if="attainment.graded_at" class="text-xs text-muted">
        Recorded {{ formatDateTime(attainment.graded_at) }}
      </span>
    </div>

    <!-- Task Completeness Warning -->
    <div
      v-if="attainment.total_tasks_count && (attainment.graded_tasks_count || 0) < attainment.total_tasks_count"
      class="text-xs text-muted mt-3"
    >
      Progress based on <strong>{{ attainment.graded_tasks_count || 0 }} / {{ attainment.total_tasks_count }}</strong> graded tasks so far. Remaining ungraded or missing tasks may affect final standing.
    </div>

    <!-- CSU CCIS OBE Grading Disposition Banner -->
    <div class="csu-disposition-card mt-3 mb-4" :class="dispositionClass">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="badge badge-brand">CSU OBE Grading Policy (F-CID-010)</span>
          <strong class="text-sm">{{ csu.disposition_label }}</strong>
          <span v-if="csu.descriptive_rating" class="text-xs text-muted">
            · {{ csu.descriptive_rating }}
          </span>
        </div>
        <button type="button" class="btn btn-ghost btn-xs" @click="showScale = !showScale">
          {{ showScale ? 'Hide' : 'View' }} CSU Grading Scale
        </button>
      </div>
      <p class="text-xs mt-2">{{ csu.disposition_detail }}</p>

      <!-- Collapsible CSU Numerical Equivalent Table & 4-Rule Summary -->
      <div v-if="showScale" class="csu-scale-wrap mt-3">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>% Equivalent</th>
                <th>Numerical</th>
                <th>Letter</th>
                <th>Rating</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in CSU_GRADING_SCALE" :key="row.numerical">
                <td class="text-xs">{{ row.range }}</td>
                <td class="text-xs fw-700">{{ row.numerical }}</td>
                <td class="text-xs fw-600">{{ row.letter }}</td>
                <td class="text-xs">{{ row.description }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <ul class="csu-rules-list text-xs mt-2">
          <li><strong>Rule 1:</strong> All COs ≥ 60% → <strong>Pass</strong> (CSU numerical equivalent).</li>
          <li><strong>Rule 2:</strong> Average ≥ 60%, at least 1 CO &lt; 60% → <strong>Intervention / Removal Exam</strong> (original average retained after passing).</li>
          <li><strong>Rule 3:</strong> Average &lt; 60%, ≥ 50% of COs attained → <strong>Intervention / Removal Exam</strong> (highest possible grade is <strong>3.00</strong>).</li>
          <li><strong>Rule 4:</strong> Average &lt; 60% and &gt; 50% of COs not attained → <strong>Failed (5.00)</strong>.</li>
        </ul>
        <div class="flex flex-wrap gap-2 mt-2">
          <span v-for="sg in CSU_SPECIAL_GRADES" :key="sg.code" class="badge badge-slate">
            <strong>{{ sg.code }}</strong>: {{ sg.description }}
          </span>
        </div>
      </div>
    </div>

    <div class="stack">
      <article v-for="co in attainment.outcomes" :key="co.co_id" class="co-item">
        <div class="co-item-head">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="badge badge-brand">{{ co.co_code }}</span>
            <span v-if="co.co_weight_pct" class="badge badge-slate">
              Weight: {{ co.co_weight_pct }}%
            </span>
            <span v-if="co.domain_tag" class="badge badge-accent">
              Domain: {{ co.domain_tag }}
            </span>
            <StatusBadge
              :status="
                co.co_score_pct === null
                  ? 'NO_DATA'
                  : co.attained
                    ? 'ATTAINED'
                    : co.intervention?.passed
                      ? 'INTERVENTION_PASSED'
                      : 'NOT_ATTAINED'
              "
            />
          </div>
          <div class="co-score-readout">
            <strong v-if="co.co_score_pct !== null" :class="co.attained ? 'text-attained' : 'text-below'">
              {{ co.co_score_pct }}%
            </strong>
            <strong v-else class="text-muted">Not Yet Graded</strong>
            <span class="text-xs text-muted">
              ({{ co.points_earned }} / {{ co.points_possible }} pts · Target ≥ {{ co.target_pct }}%)
            </span>
          </div>
        </div>

        <p class="text-sm mt-2">{{ co.description }}</p>
        <p v-if="co.po_mapping" class="text-xs text-muted mt-1">
          <strong>PO Alignment:</strong> {{ co.po_mapping }}
        </p>
        <p v-if="co.intervention" class="text-xs mt-1" style="color: var(--accent-700)">
          <strong>Intervention / Removal Exam:</strong> {{ co.intervention.intervention_score_pct }}%
          ({{ co.intervention.passed ? 'Passed' : 'Not Passed' }})
          <template v-if="co.intervention.remarks"> — {{ co.intervention.remarks }}</template>
        </p>

        <div class="progress-wrap mt-3">
          <div class="progress-track">
            <div
              class="progress-fill"
              :class="co.attained ? 'is-attained' : 'is-below'"
              :style="{ width: `${Math.min(co.co_score_pct || 0, 100)}%` }"
            />
            <div
              class="progress-target-marker"
              :style="{ left: `${Math.min(co.target_pct, 100)}%` }"
              :title="`Target threshold: ${co.target_pct}%`"
            />
          </div>
          <div class="flex justify-between text-xs text-muted mt-1">
            <span>0%</span>
            <span>Target: {{ co.target_pct }}%</span>
            <span>100%</span>
          </div>
        </div>

        <div v-if="co.assignments.length" class="co-assignments mt-3">
          <div v-for="a in co.assignments" :key="a.id" class="co-assignment-row">
            <div class="flex items-center gap-2 flex-wrap">
              <StatusBadge :status="a.category" />
              <NuxtLink :to="`/assignments/${a.id}`" class="fw-600 text-sm">{{ a.title }}</NuxtLink>
              <span class="text-xs text-muted">
                ({{ a.weight_percentage }}% of {{ co.co_code }}<template v-if="a.final_weight_pct"> · {{ a.final_weight_pct }}% final</template>)
              </span>
              <span v-if="a.domain_tag" class="badge badge-slate">{{ a.domain_tag }}</span>
            </div>
            <div class="flex items-center gap-2">
              <span v-if="a.raw_score !== null" class="text-sm fw-700">
                {{ a.raw_score }}/{{ a.max_score }} ({{ a.percentage_score }}%)
              </span>
              <StatusBadge :status="a.submission_status" />
            </div>
          </div>
        </div>
      </article>
    </div>
  </section>
</template>

<style scoped>
.co-summary-head {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
@media (min-width: 640px) {
  .co-summary-head {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
}
.co-kpis {
  display: flex;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.co-kpi {
  background: var(--brand-50);
  border: 1px solid var(--brand-100);
  border-radius: var(--radius-md);
  padding: 0.55rem 0.9rem;
  text-align: center;
  min-width: 112px;
}
.co-kpi-grade {
  background: var(--accent-50, #f0fdfa);
  border-color: var(--accent-200, #99f6e4);
}
.kpi-num {
  display: block;
  font-family: var(--font-display);
  font-size: 1.25rem;
  font-weight: 800;
  color: var(--brand-800);
}
.kpi-letter {
  font-size: 0.85rem;
  font-weight: 700;
  margin-left: 0.15rem;
}
.kpi-lbl {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--text-secondary);
}
.csu-disposition-card {
  border-radius: var(--radius-md);
  padding: 0.9rem 1.05rem;
  border: 1px solid var(--border-subtle);
  background: var(--bg-subtle);
}
.disp-pass {
  background: var(--success-bg);
  border-color: var(--success-border);
}
.disp-warn {
  background: var(--warning-bg, #fffbeb);
  border-color: var(--warning-border, #fde68a);
}
.disp-fail {
  background: var(--danger-bg, #fef2f2);
  border-color: var(--danger-border, #fecaca);
}
.disp-neutral {
  background: var(--bg-subtle);
  border-color: var(--border-subtle);
}
.official-grade-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding: 0.75rem 1rem;
  background: var(--brand-50);
  border: 1.5px solid var(--brand-100);
  border-radius: var(--radius-md);
}
.csu-scale-wrap {
  padding-top: 0.75rem;
  border-top: 1px dashed var(--border-strong);
}
.csu-rules-list {
  margin: 0;
  padding-left: 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  color: var(--text-secondary);
}
.btn-xs {
  padding: 0.2rem 0.55rem;
  font-size: 0.75rem;
  min-height: 26px;
}
.co-item {
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 1rem 1.15rem;
}
.co-item-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.co-score-readout {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
}
.text-attained { color: var(--success-text); font-size: 1.1rem; }
.text-below { color: var(--danger-text); font-size: 1.1rem; }
.co-assignments {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding-top: 0.75rem;
  border-top: 1px dashed var(--border-strong);
}
.co-assignment-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  background: var(--bg-surface);
  padding: 0.55rem 0.75rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
}
</style>
