<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useCoursesStore } from '~/stores/courses'
import { useSubmissionsStore } from '~/stores/submissions'

definePageMeta({
  middleware: ['auth', 'role'],
  roles: ['INSTRUCTOR', 'ADMIN'],
})

const auth = useAuthStore()
const coursesStore = useCoursesStore()
const subStore = useSubmissionsStore()
const route = useRoute()

const assignmentId = computed(() => Number(route.params.id))
const assignment = computed(() => coursesStore.currentAssignment)

onMounted(async () => {
  await Promise.all([
    coursesStore.fetchAssignment(assignmentId.value),
    subStore.fetchForAssignment(assignmentId.value),
  ])
})

// Grade distribution stats for engaging instructor analytics
const distribution = computed(() => {
  const subs = subStore.forAssignment.filter(
    (s) => s.submission_status === 'GRADED' && s.percentage_score !== null
  )
  const buckets = [
    { label: '90–100%', count: 0, cls: 'bar-excellent' },
    { label: '75–89%', count: 0, cls: 'bar-good' },
    { label: '60–74%', count: 0, cls: 'bar-pass' },
    { label: 'Below 60%', count: 0, cls: 'bar-low' },
  ]
  for (const s of subs) {
    const p = Number(s.percentage_score || 0)
    if (p >= 90) buckets[0].count++
    else if (p >= 75) buckets[1].count++
    else if (p >= 60) buckets[2].count++
    else buckets[3].count++
  }
  const max = Math.max(1, ...buckets.map((b) => b.count))
  return buckets.map((b) => ({ ...b, pct: Math.round((b.count / max) * 100) }))
})

const avgScorePct = computed(() => {
  const graded = subStore.forAssignment.filter(
    (s) => s.submission_status === 'GRADED' && s.percentage_score !== null
  )
  if (!graded.length) return null
  return Math.round(
    graded.reduce((sum, s) => sum + Number(s.percentage_score || 0), 0) / graded.length
  )
})
</script>

<template>
  <div>
    <nav v-if="assignment" class="breadcrumb" aria-label="Breadcrumb">
      <NuxtLink to="/courses">Courses</NuxtLink>
      <span class="breadcrumb-sep" aria-hidden="true">›</span>
      <NuxtLink :to="`/courses/${assignment.course_id}`">{{ assignment.course_code }}</NuxtLink>
      <span class="breadcrumb-sep" aria-hidden="true">›</span>
      <NuxtLink :to="`/assignments/${assignment.id}`">{{ assignment.title }}</NuxtLink>
      <span class="breadcrumb-sep" aria-hidden="true">›</span>
      <span class="breadcrumb-current">Rubric Grading</span>
    </nav>

    <LoadingState v-if="(coursesStore.loading || subStore.loading) && !assignment" message="Loading grading workspace..." />
    <AlertBanner v-else-if="subStore.error" type="error" :messages="subStore.error" />

    <template v-else-if="assignment">
      <section class="hero-banner">
        <div class="hero-row">
          <div>
            <div class="flex items-center gap-2 flex-wrap mb-2">
              <span class="badge badge-accent">{{ assignment.co_code }} · Target ≥ {{ assignment.co_target_pct }}%</span>
              <StatusBadge :status="assignment.category" />
            </div>
            <h1>Rubric Grading · {{ assignment.title }}</h1>
            <p class="mt-1 text-sm">
              Max Score: {{ assignment.max_score }} pts · Passing: {{ assignment.passing_score }} pts ·
              {{ pluralize(subStore.ungradedCount, 'submission') }} awaiting grade
            </p>
          </div>
          <span v-if="auth.isAdmin" class="badge badge-purple">Admin Read-Only Audit Mode</span>
        </div>
      </section>

      <!-- CO & Grade Distribution Summary -->
      <div class="stats-grid">
        <StatCard :value="subStore.forAssignment.length" label="Total Submissions" tone="brand" />
        <StatCard :value="subStore.ungradedCount" label="Awaiting Grade" tone="warning" />
        <StatCard
          :value="avgScorePct !== null ? `${avgScorePct}%` : '—'"
          label="Class Formative Avg"
          :sublabel="`Target for ${assignment.co_code}: ${assignment.co_target_pct}%`"
          tone="accent"
        />
        <StatCard
          :value="assignment.rubrics?.length || 0"
          label="Rubric Criteria"
          :sublabel="`Total ${assignment.max_score} pts`"
          tone="success"
        />
      </div>

      <!-- Grade Distribution Visual Chart -->
      <section v-if="subStore.forAssignment.some((s) => s.submission_status === 'GRADED')" class="card mb-6">
        <h3 class="mb-3">Formative Score Distribution ({{ assignment.co_code }})</h3>
        <div class="dist-grid">
          <div v-for="b in distribution" :key="b.label" class="dist-col">
            <div class="dist-count">{{ b.count }}</div>
            <div class="dist-track">
              <div class="dist-bar" :class="b.cls" :style="{ height: `${b.count ? Math.max(b.pct, 16) : 4}%` }" />
            </div>
            <div class="dist-label">{{ b.label }}</div>
          </div>
        </div>
      </section>

      <!-- Submissions List with Interactive Rubric Grader -->
      <EmptyState
        v-if="!subStore.forAssignment.length"
        title="No submissions yet"
        description="Student submissions for this assignment will appear here for rubric-based grading."
      />

      <div v-else class="stack">
        <RubricGradeForm
          v-for="sub in subStore.forAssignment"
          :key="sub.id"
          :assignment="assignment"
          :submission="sub"
          :read-only="auth.isAdmin"
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.dist-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1rem;
  align-items: end;
}
.dist-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
}
.dist-count {
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--text-primary);
}
.dist-track {
  width: 100%;
  max-width: 72px;
  height: 90px;
  background: var(--bg-muted);
  border-radius: var(--radius-sm);
  display: flex;
  align-items: flex-end;
  overflow: hidden;
  border: 1px solid var(--border-subtle);
}
.dist-bar {
  width: 100%;
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  transition: height 0.4s ease;
}
.bar-excellent { background: linear-gradient(180deg, #10b981, #059669); }
.bar-good { background: linear-gradient(180deg, #14b8a6, #0f766e); }
.bar-pass { background: linear-gradient(180deg, #f59e0b, #d97706); }
.bar-low { background: linear-gradient(180deg, #ef4444, #b91c1c); }
.dist-label {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--text-secondary);
}
</style>
