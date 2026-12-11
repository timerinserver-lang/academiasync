<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useCoursesStore } from '~/stores/courses'
import type { Course, User } from '~/types'

definePageMeta({ middleware: ['auth'] })

const auth = useAuthStore()
const coursesStore = useCoursesStore()
const { request } = useApi()

const showCreateModal = ref(false)
const assignTarget = ref<Course | null>(null)
const instructorsList = ref<User[]>([])
const enrollingId = ref<number | null>(null)
const feedbackMsg = ref('')
const feedbackErr = ref<string[]>([])

const newCourse = reactive({
  course_code: '',
  title: '',
  description: '',
  instructor_id: 0,
  co_instructor_ids: [] as number[],
})
const createErrors = ref<string[]>([])
const creating = ref(false)

onMounted(async () => {
  await coursesStore.fetchCourses()
  if (auth.isAdmin) {
    instructorsList.value = await request<User[]>('/users', { query: { role: 'INSTRUCTOR' } }).catch(() => [])
    if (instructorsList.value.length) {
      newCourse.instructor_id = instructorsList.value[0].id
    }
  }
})

async function handleEnroll(courseId: number) {
  enrollingId.value = courseId
  feedbackMsg.value = ''
  feedbackErr.value = []
  try {
    await coursesStore.requestEnrollment(courseId)
    feedbackMsg.value = 'Enrollment request submitted! Status is now Pending Approval by the faculty-in-charge.'
  } catch (err) {
    feedbackErr.value = extractApiError(err)
  } finally {
    enrollingId.value = null
  }
}

async function handleCreateCourse() {
  createErrors.value = []
  if (newCourse.course_code.trim().length < 3 || newCourse.title.trim().length < 3) {
    createErrors.value = ['Course code and title must be at least 3 characters.']
    return
  }
  creating.value = true
  try {
    const selectedIds = auth.isAdmin
      ? [...new Set([newCourse.instructor_id, ...newCourse.co_instructor_ids].filter((id) => id > 0))]
      : []
    await coursesStore.createCourse({
      course_code: newCourse.course_code,
      title: newCourse.title,
      description: newCourse.description || undefined,
      ...(auth.isAdmin && newCourse.instructor_id ? { instructor_id: newCourse.instructor_id } : {}),
      ...(auth.isAdmin && selectedIds.length ? { instructor_ids: selectedIds } : {}),
    })
    newCourse.course_code = ''
    newCourse.title = ''
    newCourse.description = ''
    newCourse.co_instructor_ids = []
    showCreateModal.value = false
    feedbackMsg.value = 'New course created successfully.'
  } catch (err) {
    createErrors.value = extractApiError(err)
  } finally {
    creating.value = false
  }
}

const statusOptions = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'APPROVED', label: 'Enrolled' },
  { value: 'PENDING', label: 'Pending Approval' },
  { value: 'UNENROLLED', label: 'Unenrolled' },
  { value: 'DROPPED', label: 'Dropped' },
  { value: 'REJECTED', label: 'Rejected' },
]
</script>

<template>
  <div>
    <section class="hero-banner">
      <div class="hero-row">
        <div>
          <h1>Course Catalogue</h1>
          <p class="mt-1">
            {{
              auth.isStudent
                ? 'Explore courses, track your enrollment status, and request faculty-supervised enrollment.'
                : auth.isAdmin
                  ? 'Create courses, assign primary & co-instructors, and govern system-wide academic offerings.'
                  : 'Manage your assigned courses, modules, Course Outcomes (COs), rubrics, and student rosters.'
            }}
          </p>
        </div>
        <button
          v-if="auth.isAdmin"
          type="button"
          class="btn btn-hero"
          @click="showCreateModal = true"
        >
          + New Course
        </button>
      </div>
    </section>

    <AlertBanner v-if="feedbackMsg" type="success" :messages="feedbackMsg" />
    <AlertBanner v-if="feedbackErr.length" type="error" :messages="feedbackErr" />

    <!-- Search & Status Filter Bar -->
    <div class="card mb-6 filter-bar">
      <div class="search-wrap">
        <label for="course-search" class="form-label">Search courses</label>
        <input
          id="course-search"
          v-model="coursesStore.search"
          type="search"
          class="form-input mt-1"
          placeholder="Search by code (e.g. ITE-18), title, or instructor..."
        />
      </div>

      <div v-if="auth.isStudent" class="status-pills">
        <span class="form-label">Filter by enrollment status</span>
        <div class="flex flex-wrap gap-2 mt-1">
          <button
            v-for="opt in statusOptions"
            :key="opt.value"
            type="button"
            class="pill-btn"
            :class="{ active: coursesStore.statusFilter === opt.value }"
            @click="coursesStore.statusFilter = opt.value"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>
    </div>

    <SkeletonLoader v-if="coursesStore.loading" variant="cards" :count="3" />
    <AlertBanner v-else-if="coursesStore.error" type="error" :messages="coursesStore.error" />

    <EmptyState
      v-else-if="!coursesStore.filtered.length"
      title="No matching courses"
      description="Try adjusting your search keywords or status filter."
    />

    <div v-else>
      <p class="text-sm text-muted mb-3">
        Showing {{ pluralize(coursesStore.filtered.length, 'course') }}
      </p>
      <div class="cards-grid">
        <CourseCard
          v-for="c in coursesStore.filtered"
          :key="c.id"
          :course="c"
          :show-enroll-action="auth.isStudent"
          :show-assign-action="auth.isAdmin"
          :enrolling="enrollingId === c.id"
          @enroll="handleEnroll"
          @assign-instructors="assignTarget = $event"
        />
      </div>
    </div>

    <AssignInstructorsModal
      :open="Boolean(assignTarget)"
      :course="assignTarget"
      @close="assignTarget = null"
    />

    <!-- Create Course Modal -->
    <AppModal
      :open="showCreateModal"
      title="Create New Course"
      subtitle="Courses are assigned to a primary instructor (faculty-in-charge)."
      @close="showCreateModal = false"
    >
      <AlertBanner v-if="createErrors.length" type="error" :messages="createErrors" />
      <form @submit.prevent="handleCreateCourse">
        <FormField
          v-model="newCourse.course_code"
          name="course_code"
          label="Course Code & Section"
          placeholder="e.g. IT-310 - BSIT 3A or IT 108"
          required
        />
        <FormField
          v-model="newCourse.title"
          name="title"
          label="Course Title"
          placeholder="e.g. Systems Integration and Architecture"
          required
        />
        <div v-if="auth.isAdmin && instructorsList.length" class="form-group">
          <label for="new-course-ins" class="form-label">Primary Faculty-in-Charge *</label>
          <select id="new-course-ins" v-model.number="newCourse.instructor_id" class="form-select" required>
            <option v-for="u in instructorsList" :key="u.id" :value="u.id">
              {{ u.profile.first_name }} {{ u.profile.last_name }} ({{ u.email }})
            </option>
          </select>
        </div>
        <div
          v-if="auth.isAdmin && instructorsList.filter((u) => u.id !== newCourse.instructor_id).length"
          class="form-group"
        >
          <span class="form-label">Additional Co-Instructors (Optional)</span>
          <div class="flex flex-wrap gap-3 mt-1">
            <label
              v-for="u in instructorsList.filter((u) => u.id !== newCourse.instructor_id)"
              :key="u.id"
              class="flex items-center gap-2 text-sm"
            >
              <input
                v-model="newCourse.co_instructor_ids"
                type="checkbox"
                :value="u.id"
              />
              <span>{{ u.profile.first_name }} {{ u.profile.last_name }}</span>
            </label>
          </div>
        </div>
        <FormField
          v-model="newCourse.description"
          name="description"
          label="Syllabus Description"
          type="textarea"
          placeholder="Summarize course objectives and OBE scope..."
        />
        <div class="flex justify-between gap-2 mt-4">
          <button type="button" class="btn btn-ghost" @click="showCreateModal = false">Cancel</button>
          <button type="submit" class="btn btn-primary" :disabled="creating">
            {{ creating ? 'Creating...' : 'Create Course' }}
          </button>
        </div>
      </form>
    </AppModal>
  </div>
</template>

<style scoped>
.filter-bar {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.search-wrap {
  max-width: 520px;
}
.pill-btn {
  min-height: 36px;
  padding: 0.3rem 0.8rem;
  border-radius: var(--radius-full);
  border: 1.5px solid var(--border-strong);
  background: var(--bg-surface);
  color: var(--text-secondary);
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}
.pill-btn:hover {
  border-color: var(--brand-600);
  color: var(--brand-700);
}
.pill-btn.active {
  background: var(--brand-700);
  border-color: var(--brand-700);
  color: #ffffff;
}
</style>
