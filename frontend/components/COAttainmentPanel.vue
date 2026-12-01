<script setup lang="ts">
import type { StudentCOAttainment } from '~/types'

defineProps<{
  attainment: StudentCOAttainment
}>()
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
            {{ attainment.overall_attainment_pct !== null ? `${attainment.overall_attainment_pct}%` : '—' }}
          </span>
          <span class="kpi-lbl">Avg CO Score</span>
        </div>
        <div class="co-kpi">
          <span class="kpi-num">{{ attainment.attained_count }} / {{ attainment.total_outcomes }}</span>
          <span class="kpi-lbl">COs Attained</span>
        </div>
      </div>
    </div>

    <div class="scope-notice mt-3 mb-4">
      <span>
        <strong>OBE Formative Tracking:</strong> Course Outcome attainment aggregates graded formative coursework mapped to each CO against its target threshold. Official registrar class records and final semester grades are excluded.
      </span>
    </div>

    <div class="stack">
      <article v-for="co in attainment.outcomes" :key="co.co_id" class="co-item">
        <div class="co-item-head">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="badge badge-brand">{{ co.co_code }}</span>
            <StatusBadge
              :status="co.co_score_pct === null ? 'NO_DATA' : co.attained ? 'ATTAINED' : 'NOT_ATTAINED'"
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
              <span class="text-xs text-muted">({{ a.weight_percentage }}% CO weight)</span>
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
}
.co-kpi {
  background: var(--brand-50);
  border: 1px solid var(--brand-100);
  border-radius: var(--radius-md);
  padding: 0.55rem 0.9rem;
  text-align: center;
  min-width: 110px;
}
.kpi-num {
  display: block;
  font-family: var(--font-display);
  font-size: 1.25rem;
  font-weight: 800;
  color: var(--brand-800);
}
.kpi-lbl {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--text-secondary);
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
