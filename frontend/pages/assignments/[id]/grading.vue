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

const statusFilter = ref<'ALL' | 'UNGRADED' | 'RETURNED' | 'GRADED' | 'MISSING'>('ALL')
const sectionFilter = ref<string>('ALL')
const searchQuery = ref('')

const courseSections = computed(
  () => coursesStore.current?.sections || coursesStore.current?.instructors || []
)

onMounted(async () => {
  await Promise.all([
    coursesStore.fetchAssignment(assignmentId.value),
    subStore.fetchForAssignment(assignmentId.value),
  ])
  if (assignment.value?.course_id) {
    await coursesStore.fetchCourse(assignment.value.course_id).catch(() => {})
  }
})

const missingStudents = computed(() => {
  const roster = coursesStore.current?.roster || []
  const submittedIds = new Set(subStore.forAssignment.map((s) => s.student_id))
  const q = searchQuery.value.trim().toLowerCase()
  return roster.filter((stu) => {
    if (stu.status !== 'APPROVED' || submittedIds.has(stu.student_id)) return false
    if (auth.isInstructor && stu.in_other_section) return false
    if (auth.isAdmin && sectionFilter.value !== 'ALL' && String(stu.section_id || '') !== sectionFilter.value) {
      return false
    }
    if (!q) return true
    return (
      `${stu.first_name} ${stu.last_name}`.toLowerCase().includes(q) ||
      (stu.institutional_id || '').toLowerCase().includes(q) ||
      stu.email.toLowerCase().includes(q)
    )
  })
})

const filteredSubmissions = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return subStore.forAssignment.filter((s) => {
    if (statusFilter.value === 'UNGRADED' && (s.submission_status === 'GRADED' || s.submission_status === 'RETURNED')) {
      return false
    }
    if (statusFilter.value === 'RETURNED' && s.submission_status !== 'RETURNED') return false
    if (statusFilter.value === 'GRADED' && s.submission_status !== 'GRADED') return false
    if (statusFilter.value === 'MISSING') return false
    if (auth.isAdmin && sectionFilter.value !== 'ALL' && String(s.section_id || '') !== sectionFilter.value) {
      return false
    }
    if (!q) return true
    return (
      (s.student_name || '').toLowerCase().includes(q) ||
      (s.student_institutional_id || '').toLowerCase().includes(q) ||
      (s.student_email || '').toLowerCase().includes(q)
    )
  })
})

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
              {{ pluralize(subStore.ungradedCount, 'submission') }} awaiting grade ·
              {{ pluralize(missingStudents.length, 'missing student') }}
            </p>
          </div>
          <span v-if="auth.isAdmin" class="badge badge-purple">Admin Read-Only Audit Mode</span>
        </div>
      </section>

      <!-- CO & Grade Distribution Summary -->
      <div class="stats-grid">
        <StatCard :value="subStore.forAssignment.length" label="Total Submissions" tone="brand" />
        <StatCard :value="subStore.ungradedCount" label="Awaiting Grade" tone="warning" />
        <StatCard :value="missingStudents.length" label="Missing / Not Submitted" tone="danger" />
        <StatCard
          :value="avgScorePct !== null ? `${avgScorePct}%` : '—'"
          label="Class Formative Avg"
          :sublabel="`Target for ${assignment.co_code}: ${assignment.co_target_pct}%`"
          tone="accent"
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

      <!-- Filter & Search Bar -->
      <div class="grading-toolbar mb-4">
        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            class="pill-btn"
            :class="{ active: statusFilter === 'ALL' }"
            @click="statusFilter = 'ALL'"
          >
            All Submissions ({{ subStore.forAssignment.length }})
          </button>
          <button
            type="button"
            class="pill-btn"
            :class="{ active: statusFilter === 'UNGRADED' }"
            @click="statusFilter = 'UNGRADED'"
          >
            Awaiting Grade ({{ subStore.forAssignment.filter((s) => s.submission_status === 'SUBMITTED' || s.submission_status === 'LATE').length }})
          </button>
          <button
            type="button"
            class="pill-btn"
            :class="{ active: statusFilter === 'RETURNED' }"
            @click="statusFilter = 'RETURNED'"
          >
            Returned ({{ subStore.forAssignment.filter((s) => s.submission_status === 'RETURNED').length }})
          </button>
          <button
            type="button"
            class="pill-btn"
            :class="{ active: statusFilter === 'GRADED' }"
            @click="statusFilter = 'GRADED'"
          >
            Graded ({{ subStore.forAssignment.filter((s) => s.submission_status === 'GRADED').length }})
          </button>
          <button
            type="button"
            class="pill-btn"
            :class="{ active: statusFilter === 'MISSING' }"
            @click="statusFilter = 'MISSING'"
          >
            Missing ({{ missingStudents.length }})
          </button>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <select
            v-if="auth.isAdmin && courseSections.length > 1"
            v-model="sectionFilter"
            aria-label="Filter by section"
            class="form-select"
            style="width: auto; min-width: 150px"
          >
            <option value="ALL">All Sections</option>
            <option v-for="sec in courseSections" :key="sec.id" :value="String(sec.id)">
              {{ sec.section_name }} ({{ sec.name }})
            </option>
          </select>
          <input
            v-model="searchQuery"
            type="search"
            class="form-input grading-search"
            placeholder="Search student name or ID..."
          />
        </div>
      </div>

      <!-- Missing / Not Submitted Table -->
      <section v-if="statusFilter === 'MISSING' || (statusFilter === 'ALL' && missingStudents.length > 0)" class="card mb-6">
        <div class="card-header">
          <div>
            <h3>Missing / Not Yet Submitted ({{ missingStudents.length }})</h3>
            <p class="text-xs text-muted mt-1">
              Enrolled students with no submission recorded for this assignment yet.
            </p>
          </div>
        </div>
        <p v-if="!missingStudents.length" class="text-sm text-muted">
          Every enrolled student has submitted work!
        </p>
        <div v-else class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Section</th>
                <th>Student ID</th>
                <th>Program</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="stu in missingStudents" :key="stu.student_id">
                <td>
                  <div class="fw-600">{{ stu.first_name }} {{ stu.last_name }}</div>
                  <div class="text-xs text-muted">{{ stu.email }}</div>
                </td>
                <td class="text-xs">
                  <span v-if="stu.section_name" class="badge badge-slate">{{ stu.section_name }}</span>
                  <span v-else class="text-muted">—</span>
                </td>
                <td class="text-sm">{{ stu.institutional_id || '—' }}</td>
                <td class="text-sm">{{ stu.program_or_title || '—' }}</td>
                <td>
                  <NuxtLink
                    :to="`/messages?to=${stu.student_id}&courseId=${assignment.course_id}&subject=${encodeURIComponent(`Reminder: ${assignment.title}`)}`"
                    class="btn btn-outline btn-xs"
                  >
                    Message Student
                  </NuxtLink>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Submissions List with Interactive Rubric Grader -->
      <template v-if="statusFilter !== 'MISSING'">
        <EmptyState
          v-if="!filteredSubmissions.length"
          title="No matching submissions"
          description="Try switching status filter tabs or clearing the search box."
        />

        <div v-else class="stack">
          <div v-for="sub in filteredSubmissions" :key="sub.id">
            <div v-if="sub.section_name" class="flex items-center gap-2 mb-1">
              <span class="badge badge-slate">{{ sub.section_name }}</span>
              <span class="text-xs text-muted fw-600">{{ sub.student_name }}</span>
            </div>
            <RubricGradeForm
              :assignment="assignment"
              :submission="sub"
              :read-only="auth.isAdmin"
            />
          </div>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.grading-toolbar {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
@media (min-width: 768px) {
  .grading-toolbar {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
}
.grading-search {
  max-width: 280px;
}
.pill-btn {
  min-height: 36px;
  padding: 0.3rem 0.85rem;
  border-radius: var(--radius-full);
  border: 1.5px solid var(--border-strong);
  background: var(--bg-surface);
  color: var(--text-secondary);
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
}
.pill-btn.active {
  background: var(--brand-700);
  border-color: var(--brand-700);
  color: #ffffff;
}
.btn-xs {
  padding: 0.22rem 0.55rem;
  font-size: 0.74rem;
  min-height: 28px;
}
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
