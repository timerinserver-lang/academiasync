<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useCoursesStore } from '~/stores/courses'
import { useSubmissionsStore } from '~/stores/submissions'
import { useMessagesStore } from '~/stores/messages'
import type { Course, User } from '~/types'

definePageMeta({ middleware: ['auth'] })

const auth = useAuthStore()
const coursesStore = useCoursesStore()
const subStore = useSubmissionsStore()
const msgStore = useMessagesStore()
const { request } = useApi()
const assignTarget = ref<Course | null>(null)

interface UpcomingItem {
  id: number
  course_id: number
  course_code: string
  course_title: string
  co_code: string
  title: string
  category: string
  max_score: number
  due_date: string
  submission_status: string
  raw_score: number | null
}

const upcoming = ref<UpcomingItem[]>([])
const pendingVerifications = ref<User[]>([])
const selectedCOCourseId = ref<number>(0)
const selectedTerm = ref<string>('ALL')
const loading = ref(true)

onMounted(async () => {
  loading.value = true
  try {
    const [, , , , upcomingList] = await Promise.all([
      coursesStore.fetchCourses(),
      subStore.fetchMine(),
      coursesStore.fetchEnrollments(),
      msgStore.fetchMessages(),
      request<UpcomingItem[]>('/assignments/upcoming').catch(() => []),
    ])
    upcoming.value = upcomingList
    if (auth.isAdmin) {
      const allUsers = await request<User[]>('/users').catch(() => [])
      pendingVerifications.value = allUsers.filter(
        (u) => u.role === 'STUDENT' && u.verification_status === 'PENDING_VERIFICATION'
      )
    }
    if (auth.isStudent && coursesStore.enrolledCourses.length && auth.user) {
      selectedCOCourseId.value = coursesStore.enrolledCourses[0].id
      await coursesStore.fetchCOAttainment(selectedCOCourseId.value, auth.user.id).catch(() => {})
    }
  } finally {
    loading.value = false
  }
})

async function switchCOCourse(courseId: number) {
  if (!auth.user) return
  selectedCOCourseId.value = courseId
  await coursesStore.fetchCOAttainment(courseId, auth.user.id).catch(() => {})
}

const myCourses = computed(() => {
  let list: Course[] = []
  if (auth.isStudent) list = coursesStore.enrolledCourses
  else if (auth.isInstructor) {
    list = coursesStore.courses.filter(
      (c) =>
        c.instructor_id === auth.user?.id ||
        c.instructors?.some((i) => i.instructor_id === auth.user?.id)
    )
  } else {
    list = coursesStore.courses
  }
  if (selectedTerm.value !== 'ALL') {
    list = list.filter((c) => (c.academic_term || '') === selectedTerm.value)
  }
  return list
})

const pendingEnrollments = computed(() =>
  coursesStore.enrollments.filter((e) => e.enrollment_status === 'PENDING')
)

const ungradedSubmissions = computed(() =>
  subStore.mine.filter((s) => s.submission_status !== 'GRADED')
)

const todoDeadlines = computed(() =>
  upcoming.value.filter((u) => u.submission_status === 'NOT_SUBMITTED' || u.submission_status === 'RETURNED')
)

function urgencyBadge(dueIso: string) {
  const diffMs = new Date(dueIso).getTime() - Date.now()
  const days = Math.ceil(diffMs / 86400000)
  if (diffMs < 0) return { label: 'Past Due', cls: 'badge-danger' }
  if (days <= 1) return { label: 'Due Tomorrow', cls: 'badge-danger' }
  if (days <= 3) return { label: `${days} days left`, cls: 'badge-warning' }
  return { label: `${days} days left`, cls: 'badge-accent' }
}
</script>

<template>
  <div>
    <!-- Hero Greeting Banner -->
    <section class="hero-banner">
      <div class="hero-row">
        <div>
          <span class="badge-portal mb-2">{{ auth.role }} PORTAL</span>
          <h1>Welcome back, {{ auth.user?.profile?.first_name || 'User' }}</h1>
          <p class="mt-2">
            <template v-if="auth.isStudent">
              Track your enrolled courses, upcoming deadlines, rubric feedback, and OBE Course Outcome attainment.
            </template>
            <template v-else-if="auth.isInstructor">
              Supervise student enrollments, publish CO-mapped assignments &amp; rubrics, and grade submissions.
            </template>
            <template v-else>
              Oversee system-wide courses, student identity verifications, instructor assignments, and OBE attainment audits.
            </template>
          </p>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <NuxtLink to="/courses" class="btn btn-hero">
            {{ auth.isStudent ? 'Browse Courses' : 'Manage Courses' }}
          </NuxtLink>
          <NuxtLink v-if="auth.isAdmin" to="/admin/users" class="btn btn-accent">
            Manage Users
          </NuxtLink>
        </div>
      </div>
    </section>

    <template v-if="loading">
      <SkeletonLoader variant="stats" :count="4" class="mb-6" />
      <SkeletonLoader variant="cards" :count="3" />
    </template>

    <template v-else>
      <!-- Admin Pending Student Verifications Alert -->
      <div v-if="auth.isAdmin && pendingVerifications.length > 0" class="verify-alert mb-6">
        <div>
          <div class="fw-700 text-sm">
            {{ pluralize(pendingVerifications.length, 'student verification request') }} awaiting review
          </div>
          <p class="text-xs text-muted mt-1">
            Newly registered students are gated until an administrator verifies their Student ID &amp; proof.
          </p>
        </div>
        <NuxtLink to="/admin/users?filter=PENDING_VERIFICATION" class="btn btn-primary btn-sm">
          Review Verification Queue →
        </NuxtLink>
      </div>

      <!-- KPI Stat Cards -->
      <section class="stats-grid" aria-label="Summary statistics">
        <StatCard
          :value="myCourses.length"
          :label="auth.isStudent ? 'Enrolled Courses' : auth.isInstructor ? 'Assigned Courses' : 'Total Courses'"
          :sublabel="auth.isStudent ? `${coursesStore.pendingCourses.length} pending approval` : 'Active offerings'"
          tone="brand"
        />
        <StatCard
          v-if="auth.isStudent"
          :value="todoDeadlines.length"
          label="Upcoming Deadlines"
          :sublabel="`${subStore.mine.length} total submissions`"
          tone="warning"
        />
        <StatCard
          v-else-if="auth.isAdmin"
          :value="pendingVerifications.length"
          label="Pending Verifications"
          sublabel="Student identity queue"
          tone="warning"
        />
        <StatCard
          v-else
          :value="pendingEnrollments.length"
          label="Pending Enrollments"
          sublabel="Awaiting faculty-in-charge"
          tone="warning"
        />
        <StatCard
          v-if="auth.isStudent"
          :value="subStore.averagePercent !== null ? `${subStore.averagePercent}%` : '—'"
          label="Avg Formative Score"
          sublabel="Across graded rubrics"
          tone="success"
        />
        <StatCard
          v-else
          :value="ungradedSubmissions.length"
          label="Submissions to Grade"
          sublabel="Across courses"
          tone="accent"
        />
        <StatCard
          :value="msgStore.unreadCount"
          label="Unread Messages"
          sublabel="Student · Faculty · Admin"
          tone="info"
        />
      </section>

      <div class="dashboard-split">
        <!-- Main Column -->
        <div class="stack">
          <div>
            <div class="flex items-center justify-between flex-wrap gap-2 mb-3">
              <h2>{{ auth.isStudent ? 'My Enrolled Courses' : auth.isInstructor ? 'Courses I Teach' : 'All Courses' }}</h2>
              <div class="flex items-center gap-2 flex-wrap">
                <select
                  v-if="coursesStore.availableTerms.length > 1"
                  v-model="selectedTerm"
                  aria-label="Filter courses by term"
                  class="form-select term-mini"
                >
                  <option value="ALL">All Terms</option>
                  <option v-for="t in coursesStore.availableTerms" :key="t" :value="t">{{ t }}</option>
                </select>
                <NuxtLink to="/courses" class="text-sm fw-600">View all →</NuxtLink>
              </div>
            </div>

            <EmptyState
              v-if="!myCourses.length"
              title="No active courses yet"
              :description="auth.isStudent ? 'Browse the course catalogue or enter a Course Join Code to get started.' : 'Create your first course to get started.'"
            >
              <template #action>
                <NuxtLink to="/courses" class="btn btn-primary btn-sm">Go to Courses</NuxtLink>
              </template>
            </EmptyState>

            <div v-else class="courses-2col">
              <CourseCard
                v-for="c in myCourses"
                :key="`${c.id}-${c.section_id || 0}`"
                :course="c"
                :show-assign-action="auth.isAdmin"
                @assign-instructors="assignTarget = $event"
              />
            </div>
          </div>

          <!-- Admin Governance Table: All Courses & Assigned Instructors (M:N) -->
          <div v-if="auth.isAdmin && coursesStore.courses.length" class="card">
            <div class="card-header">
              <div>
                <h3>All Courses &amp; Assigned Instructors</h3>
                <p class="text-xs text-muted mt-1">Assign primary faculty-in-charge and co-instructors across courses.</p>
              </div>
              <div class="flex items-center gap-2 flex-wrap">
                <NuxtLink to="/admin/users" class="btn btn-outline btn-sm">Assign by Instructor</NuxtLink>
                <NuxtLink to="/courses" class="btn btn-outline btn-sm">Open Catalogue</NuxtLink>
              </div>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th class="cell-nowrap">Course</th>
                    <th>Assigned Instructors</th>
                    <th class="cell-nowrap">Enrolled</th>
                    <th class="cell-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="c in coursesStore.courses" :key="c.id">
                    <td>
                      <NuxtLink :to="`/courses/${c.id}`" class="fw-700">{{ c.course_code }}</NuxtLink>
                      <div class="text-xs text-muted">{{ c.title }}</div>
                    </td>
                    <td>
                      <div class="flex flex-wrap gap-2">
                        <span
                          v-for="ins in ((c.sections?.length ? c.sections : c.instructors)?.length ? (c.sections || c.instructors) : [{ instructor_id: c.instructor_id, name: c.instructor_name || 'Unassigned', section_name: 'Section A', is_primary: true }])"
                          :key="ins.instructor_id"
                          class="badge"
                          :class="ins.is_primary ? 'badge-brand' : 'badge-accent'"
                        >
                          {{ ins.section_name }}: {{ ins.name }}
                        </span>
                      </div>
                    </td>
                    <td class="text-sm cell-nowrap">{{ c.enrolled_count || 0 }} students</td>
                    <td class="cell-nowrap">
                      <button type="button" class="btn btn-primary btn-sm" @click="assignTarget = c">
                        Manage Sections
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <AssignInstructorsModal
            :open="Boolean(assignTarget)"
            :course="assignTarget"
            @close="assignTarget = null"
          />

          <!-- Student Live CO Attainment Preview with Multi-Course Switcher -->
          <div v-if="auth.isStudent && coursesStore.enrolledCourses.length" class="card">
            <div v-if="coursesStore.enrolledCourses.length > 1" class="flex flex-wrap gap-2 mb-4">
              <button
                v-for="ec in coursesStore.enrolledCourses"
                :key="ec.id"
                type="button"
                class="pill-btn"
                :class="{ active: selectedCOCourseId === ec.id }"
                @click="switchCOCourse(ec.id)"
              >
                {{ ec.course_code }}
              </button>
            </div>
            <COAttainmentPanel v-if="coursesStore.coAttainment" :attainment="coursesStore.coAttainment" />
          </div>
        </div>

        <!-- Side Column -->
        <aside class="stack">
          <!-- Upcoming Deadlines / To-Do Widget (Student) -->
          <div v-if="auth.isStudent" class="card">
            <div class="card-header">
              <h3>Upcoming Deadlines</h3>
              <span class="badge" :class="todoDeadlines.length ? 'badge-danger' : 'badge-success'">
                {{ todoDeadlines.length }} to do
              </span>
            </div>
            <p v-if="!todoDeadlines.length" class="text-sm text-muted">
              All caught up! No pending assignments right now.
            </p>
            <div v-else class="stack">
              <div v-for="item in todoDeadlines" :key="item.id" class="mini-item">
                <div class="mini-info">
                  <div class="flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-2">
                      <span class="badge badge-brand">{{ item.course_code }}</span>
                      <span class="badge badge-accent">{{ item.co_code }}</span>
                    </div>
                    <span class="badge" :class="urgencyBadge(item.due_date).cls">
                      {{ urgencyBadge(item.due_date).label }}
                    </span>
                  </div>
                  <NuxtLink :to="`/assignments/${item.id}`" class="fw-600 text-sm mt-2 block">
                    {{ item.title }}
                  </NuxtLink>
                  <div class="text-xs text-muted mt-1">
                    Due {{ formatDateTime(item.due_date) }} · {{ item.max_score }} pts
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Pending Enrollment Requests (Instructor / Admin) -->
          <div v-if="!auth.isStudent" class="card">
            <div class="card-header">
              <h3>Pending Enrollment Requests</h3>
              <span class="badge badge-warning">{{ pendingEnrollments.length }}</span>
            </div>
            <p v-if="!pendingEnrollments.length" class="text-sm text-muted">
              No pending enrollment requests right now.
            </p>
            <div v-else class="stack">
              <div v-for="e in pendingEnrollments" :key="e.id" class="mini-item">
                <div>
                  <div class="fw-600 text-sm">{{ e.student_name }}</div>
                  <div class="text-xs text-muted">{{ e.course_code }} · {{ e.student_program || 'Student' }}</div>
                </div>
                <NuxtLink :to="`/courses/${e.course_id}?tab=roster`" class="btn btn-outline btn-sm">
                  Review
                </NuxtLink>
              </div>
            </div>
          </div>

          <!-- Recent Submissions / Grading Queue -->
          <div class="card">
            <div class="card-header">
              <h3>{{ auth.isStudent ? 'My Recent Submissions' : 'Recent Student Submissions' }}</h3>
              <span class="badge badge-brand">{{ subStore.mine.length }}</span>
            </div>
            <p v-if="!subStore.mine.length" class="text-sm text-muted">
              No submissions recorded yet.
            </p>
            <div v-else class="stack">
              <div v-for="s in subStore.mine.slice(0, 5)" :key="s.id" class="mini-item">
                <div class="mini-info">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="badge badge-brand">{{ s.assignment_co_code }}</span>
                    <StatusBadge :status="s.submission_status" />
                  </div>
                  <NuxtLink
                    :to="auth.isStudent ? `/assignments/${s.assignment_id}` : `/assignments/${s.assignment_id}/grading`"
                    class="fw-600 text-sm mt-1 block"
                  >
                    {{ s.assignment_title }}
                  </NuxtLink>
                  <div class="text-xs text-muted mt-1">
                    {{ s.course_code }}
                    <template v-if="!auth.isStudent"> · {{ s.student_name }}</template>
                    <template v-if="s.raw_score !== null">
                      · <strong>{{ s.raw_score }}/{{ s.assignment_max_score }} ({{ s.percentage_score }}%)</strong>
                    </template>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped>
.verify-alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  padding: 1rem 1.25rem;
  background: var(--warning-bg);
  border: 1.5px solid var(--warning-border);
  border-radius: var(--radius-lg);
}
.term-mini {
  min-height: 34px;
  padding: 0.25rem 0.65rem;
  font-size: 0.82rem;
  width: auto;
}
.pill-btn {
  min-height: 34px;
  padding: 0.25rem 0.8rem;
  border-radius: var(--radius-full);
  border: 1.5px solid var(--border-strong);
  background: var(--bg-surface);
  color: var(--text-secondary);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}
.pill-btn.active {
  background: var(--brand-700);
  border-color: var(--brand-700);
  color: #ffffff;
}
.courses-2col {
  display: grid;
  grid-template-columns: 1fr;
  gap: 1rem;
}
@media (min-width: 640px) {
  .courses-2col {
    grid-template-columns: repeat(2, 1fr);
  }
}
.mini-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.9rem 1rem;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: 14px;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.mini-item:hover {
  border-color: var(--brand-100);
  box-shadow: var(--shadow-xs);
}
.mini-info {
  flex: 1;
}
.block {
  display: block;
}
</style>
