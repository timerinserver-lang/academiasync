<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useCoursesStore } from '~/stores/courses'
import { useSubmissionsStore } from '~/stores/submissions'
import { useMessagesStore } from '~/stores/messages'
import type { Course } from '~/types'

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
    if (auth.isStudent && coursesStore.enrolledCourses.length && auth.user) {
      await coursesStore.fetchCOAttainment(coursesStore.enrolledCourses[0].id, auth.user.id).catch(() => {})
    }
  } finally {
    loading.value = false
  }
})

const myCourses = computed(() => {
  if (auth.isStudent) return coursesStore.enrolledCourses
  if (auth.isInstructor) {
    return coursesStore.courses.filter(
      (c) =>
        c.instructor_id === auth.user?.id ||
        c.instructors?.some((i) => i.instructor_id === auth.user?.id)
    )
  }
  return coursesStore.courses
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
          <span class="badge badge-accent mb-2">{{ auth.role }} PORTAL</span>
          <h1>Welcome back, {{ auth.user?.profile?.first_name || 'User' }}</h1>
          <p class="mt-2">
            <template v-if="auth.isStudent">
              Track your enrolled courses, upcoming deadlines, rubric feedback, and OBE Course Outcome attainment.
            </template>
            <template v-else-if="auth.isInstructor">
              Supervise student enrollments, publish CO-mapped assignments & rubrics, and grade submissions.
            </template>
            <template v-else>
              Oversee system-wide courses, faculty-supervised enrollments, users, and OBE attainment audits.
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
      <!-- KPI Stat Cards -->
      <section class="stats-grid" aria-label="Summary statistics">
        <StatCard
          :value="myCourses.length"
          :label="auth.isStudent ? 'Enrolled Courses' : auth.isInstructor ? 'Assigned Courses' : 'Total Courses'"
          :sublabel="auth.isStudent ? `${coursesStore.pendingCourses.length} pending approval` : 'Active this term'"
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
          sublabel="Across assigned courses"
          tone="accent"
        />
        <StatCard
          :value="msgStore.unreadCount"
          label="Unread Messages"
          sublabel="Student · Faculty · Admin"
          tone="brand"
        />
      </section>

      <div class="dashboard-split">
        <!-- Main Column -->
        <div class="stack">
          <div>
            <div class="flex items-center justify-between mb-3">
              <h2>{{ auth.isStudent ? 'My Enrolled Courses' : auth.isInstructor ? 'Courses I Teach' : 'All Courses' }}</h2>
              <NuxtLink to="/courses" class="text-sm fw-600">View all →</NuxtLink>
            </div>

            <EmptyState
              v-if="!myCourses.length"
              title="No active courses yet"
              :description="auth.isStudent ? 'Browse the course catalogue to request enrollment.' : 'Create your first course to get started.'"
            >
              <template #action>
                <NuxtLink to="/courses" class="btn btn-primary btn-sm">Go to Courses</NuxtLink>
              </template>
            </EmptyState>

            <div v-else class="courses-2col">
              <CourseCard
                v-for="c in myCourses"
                :key="c.id"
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
                <h3>All Courses & Assigned Instructors</h3>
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
                          v-for="ins in (c.instructors?.length ? c.instructors : [{ instructor_id: c.instructor_id, name: c.instructor_name || 'Unassigned', is_primary: true }])"
                          :key="ins.instructor_id"
                          class="badge"
                          :class="ins.is_primary ? 'badge-brand' : 'badge-accent'"
                        >
                          {{ ins.name }}{{ ins.is_primary ? ' (Primary)' : '' }}
                        </span>
                      </div>
                    </td>
                    <td class="text-sm cell-nowrap">{{ c.enrolled_count || 0 }} students</td>
                    <td class="cell-nowrap">
                      <button type="button" class="btn btn-primary btn-sm" @click="assignTarget = c">
                        Assign Instructors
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

          <!-- Student Live CO Attainment Preview -->
          <div v-if="auth.isStudent && coursesStore.coAttainment" class="card">
            <COAttainmentPanel :attainment="coursesStore.coAttainment" />
          </div>
        </div>

        <!-- Side Column -->
        <aside class="stack">
          <!-- Upcoming Deadlines / To-Do Widget (Student) -->
          <div v-if="auth.isStudent" class="card">
            <div class="card-header">
              <h3>Upcoming Deadlines</h3>
              <span class="badge" :class="todoDeadlines.length ? 'badge-warning' : 'badge-success'">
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
  padding: 0.8rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}
.mini-info {
  flex: 1;
}
.block {
  display: block;
}
</style>
