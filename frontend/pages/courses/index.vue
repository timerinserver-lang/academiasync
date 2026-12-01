<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useCoursesStore } from '~/stores/courses'

definePageMeta({ middleware: ['auth'] })

const auth = useAuthStore()
const coursesStore = useCoursesStore()

const showCreateModal = ref(false)
const enrollingId = ref<number | null>(null)
const feedbackMsg = ref('')
const feedbackErr = ref<string[]>([])

const newCourse = reactive({
  course_code: '',
  title: '',
  description: '',
})
const createErrors = ref<string[]>([])
const creating = ref(false)

onMounted(() => {
  coursesStore.fetchCourses()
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
    await coursesStore.createCourse({
      course_code: newCourse.course_code,
      title: newCourse.title,
      description: newCourse.description || undefined,
    })
    newCourse.course_code = ''
    newCourse.title = ''
    newCourse.description = ''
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
                : 'Create and manage courses, modules, Course Outcomes (COs), and student rosters.'
            }}
          </p>
        </div>
        <button
          v-if="auth.isInstructor || auth.isAdmin"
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
          :enrolling="enrollingId === c.id"
          @enroll="handleEnroll"
        />
      </div>
    </div>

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
          label="Course Code"
          placeholder="e.g. IT-310-AIEM1"
          required
        />
        <FormField
          v-model="newCourse.title"
          name="title"
          label="Course Title"
          placeholder="e.g. Systems Integration and Architecture"
          required
        />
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
