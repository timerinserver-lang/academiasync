<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useCoursesStore } from '~/stores/courses'
import type { Course, User } from '~/types'

definePageMeta({ middleware: ['auth'] })

const auth = useAuthStore()
const coursesStore = useCoursesStore()
const { request } = useApi()
const toast = useToast()

const showCreateModal = ref(false)
const assignTarget = ref<Course | null>(null)
const instructorsList = ref<User[]>([])
const enrollingId = ref<number | null>(null)
const joinCodeInput = ref('')
const joiningCode = ref(false)
const feedbackMsg = ref('')
const feedbackErr = ref<string[]>([])

const newCourse = reactive({
  course_code: '',
  title: '',
  description: '',
  academic_term: 'AY 2025-2026 · 2nd Semester',
  instructor_id: 0,
  section_name: 'Section A',
  co_instructor_ids: [] as number[],
  co_section_names: {} as Record<number, string>,
})
const enrollChooser = reactive({
  open: false,
  course: null as Course | null,
  section_id: 0,
})
const createErrors = ref<string[]>([])
const creating = ref(false)

watch(
  () => newCourse.co_instructor_ids.slice(),
  (ids) => {
    const used = new Set<string>([newCourse.section_name.trim().toLowerCase() || 'section a'])
    for (const id of ids) {
      const existing = newCourse.co_section_names[id]?.trim()
      if (existing) {
        used.add(existing.toLowerCase())
      } else {
        let next = 'Section B'
        for (let i = 1; i < 26; i++) {
          const cand = `Section ${String.fromCharCode(65 + i)}`
          if (!used.has(cand.toLowerCase())) {
            next = cand
            break
          }
        }
        used.add(next.toLowerCase())
        newCourse.co_section_names[id] = next
      }
    }
  }
)

onMounted(async () => {
  await coursesStore.fetchCourses()
  if (auth.isAdmin) {
    instructorsList.value = await request<User[]>('/users', { query: { role: 'INSTRUCTOR' } }).catch(() => [])
    if (instructorsList.value.length) {
      newCourse.instructor_id = instructorsList.value[0].id
    }
  }
})

async function submitEnrollmentRequest(courseId: number, sectionId?: number) {
  enrollingId.value = courseId
  feedbackMsg.value = ''
  feedbackErr.value = []
  try {
    const enr = await coursesStore.requestEnrollment(courseId, undefined, sectionId)
    enrollChooser.open = false
    feedbackMsg.value = `Enrollment request submitted${enr.section_name ? ` for ${enr.section_name}` : ''}! Status is now Pending Approval by the faculty-in-charge.`
  } catch (err) {
    feedbackErr.value = extractApiError(err)
  } finally {
    enrollingId.value = null
  }
}

async function handleEnroll(courseId: number) {
  const course = coursesStore.courses.find((c) => c.id === courseId)
  const sections = course?.sections || course?.instructors || []
  if (sections.length > 1) {
    enrollChooser.course = course || null
    enrollChooser.section_id = sections[0].id
    enrollChooser.open = true
    return
  }
  await submitEnrollmentRequest(courseId, sections[0]?.id)
}

async function handleJoinByCode() {
  feedbackMsg.value = ''
  feedbackErr.value = []
  const code = joinCodeInput.value.trim().toUpperCase()
  if (code.length < 4) {
    feedbackErr.value = ['Please enter a valid Course Join Code (provided by your instructor).']
    return
  }
  joiningCode.value = true
  try {
    const enr = await coursesStore.joinByCode(code)
    joinCodeInput.value = ''
    toast.success(`Joined ${enr.course_code || 'course'}! Course modules and assignments are now unlocked.`)
    feedbackMsg.value = `Successfully enrolled in ${enr.course_code} — ${enr.course_title}.`
  } catch (err) {
    feedbackErr.value = extractApiError(err)
  } finally {
    joiningCode.value = false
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
    const sectionNamesPayload: Record<number, string> = {}
    if (auth.isAdmin && newCourse.instructor_id) {
      sectionNamesPayload[newCourse.instructor_id] = newCourse.section_name.trim() || 'Section A'
      for (const coId of newCourse.co_instructor_ids) {
        if (coId !== newCourse.instructor_id) {
          sectionNamesPayload[coId] = (newCourse.co_section_names[coId] || '').trim()
        }
      }
    }
    await coursesStore.createCourse({
      course_code: newCourse.course_code,
      title: newCourse.title,
      description: newCourse.description || undefined,
      academic_term: newCourse.academic_term.trim() || undefined,
      ...(auth.isAdmin && newCourse.instructor_id ? { instructor_id: newCourse.instructor_id } : {}),
      ...(auth.isAdmin && selectedIds.length ? { instructor_ids: selectedIds } : {}),
      ...(auth.isAdmin && newCourse.section_name.trim() ? { section_name: newCourse.section_name.trim() } : {}),
      ...(auth.isAdmin && Object.keys(sectionNamesPayload).length ? { section_names: sectionNamesPayload } : {}),
    })
    newCourse.course_code = ''
    newCourse.title = ''
    newCourse.description = ''
    newCourse.section_name = 'Section A'
    newCourse.co_instructor_ids = []
    newCourse.co_section_names = {}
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
  { value: 'WITHDRAWN', label: 'Withdrawn' },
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
                ? 'Explore courses, enter an instructor Join Code, or request faculty-supervised enrollment.'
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

    <!-- Join with Course Code (Student) -->
    <div v-if="auth.isStudent" class="card mb-4 join-bar">
      <div>
        <div class="fw-700 text-sm">Have a Course Join Code?</div>
        <p class="text-xs text-muted">Enter the 6-character code from your instructor to enroll immediately.</p>
      </div>
      <form class="join-form" @submit.prevent="handleJoinByCode">
        <input
          v-model="joinCodeInput"
          type="text"
          class="form-input join-input"
          placeholder="e.g. ITE18A"
          maxlength="20"
        />
        <button type="submit" class="btn btn-primary btn-sm" :disabled="joiningCode">
          {{ joiningCode ? 'Joining...' : 'Join Course' }}
        </button>
      </form>
    </div>

    <!-- Search, Academic Term & Status Filter Bar -->
    <div class="card mb-6 filter-bar">
      <div class="filter-top">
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

        <div v-if="coursesStore.availableTerms.length" class="term-wrap">
          <label for="term-filter" class="form-label">Academic Term</label>
          <select id="term-filter" v-model="coursesStore.termFilter" class="form-select mt-1">
            <option value="ALL">All Terms</option>
            <option v-for="t in coursesStore.availableTerms" :key="t" :value="t">{{ t }}</option>
          </select>
        </div>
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
      description="Try adjusting your search keywords, academic term, or status filter."
    />

    <div v-else>
      <p class="text-sm text-muted mb-3">
        Showing {{ pluralize(coursesStore.filtered.length, 'course') }}
      </p>
      <div class="cards-grid">
        <CourseCard
          v-for="c in coursesStore.filtered"
          :key="`${c.id}-${c.section_id || 0}`"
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
      subtitle="Courses are assigned to a primary instructor (faculty-in-charge) with an auto-generated join code."
      @close="showCreateModal = false"
    >
      <AlertBanner v-if="createErrors.length" type="error" :messages="createErrors" />
      <form @submit.prevent="handleCreateCourse">
        <div class="form-grid-2">
          <FormField
            v-model="newCourse.course_code"
            name="course_code"
            label="Course Code & Section"
            placeholder="e.g. IT-310 - BSIT 3A"
            required
          />
          <FormField
            v-model="newCourse.academic_term"
            name="academic_term"
            label="Academic Term"
            placeholder="AY 2025-2026 · 2nd Semester"
          />
        </div>
        <FormField
          v-model="newCourse.title"
          name="title"
          label="Course Title"
          placeholder="e.g. Systems Integration and Architecture"
          required
        />
        <div v-if="auth.isAdmin && instructorsList.length" class="form-grid-2">
          <div class="form-group">
            <label for="new-course-ins" class="form-label">Primary Faculty-in-Charge *</label>
            <select id="new-course-ins" v-model.number="newCourse.instructor_id" class="form-select" required>
              <option v-for="u in instructorsList" :key="u.id" :value="u.id">
                {{ u.profile.first_name }} {{ u.profile.last_name }} ({{ u.email }})
              </option>
            </select>
          </div>
          <FormField
            v-model="newCourse.section_name"
            name="primary_section_name"
            label="Primary Section Name *"
            placeholder="Section A"
            required
          />
        </div>
        <div
          v-if="auth.isAdmin && instructorsList.filter((u) => u.id !== newCourse.instructor_id).length"
          class="form-group"
        >
          <span class="form-label">Additional Section Instructors (Optional)</span>
          <div class="flex flex-col gap-2 mt-1">
            <div
              v-for="u in instructorsList.filter((u) => u.id !== newCourse.instructor_id)"
              :key="u.id"
              class="flex items-center justify-between gap-2 flex-wrap"
            >
              <label class="flex items-center gap-2 text-sm">
                <input
                  v-model="newCourse.co_instructor_ids"
                  type="checkbox"
                  :value="u.id"
                />
                <span>{{ u.profile.first_name }} {{ u.profile.last_name }}</span>
              </label>
              <input
                v-if="newCourse.co_instructor_ids.includes(u.id)"
                v-model="newCourse.co_section_names[u.id]"
                type="text"
                class="form-input form-input-xs"
                style="width: 120px; padding: 0.25rem 0.5rem; font-size: 0.8rem"
                placeholder="Section B"
                maxlength="40"
              />
            </div>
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

    <!-- Student Multi-Section Chooser Modal -->
    <AppModal
      :open="enrollChooser.open"
      :title="`Choose Section — ${enrollChooser.course?.course_code || ''}`"
      subtitle="Select the section and faculty-in-charge you are enrolling under. You can only belong to one section per course."
      @close="enrollChooser.open = false"
    >
      <div v-if="enrollChooser.course" class="flex flex-col gap-2 mb-4">
        <label
          v-for="sec in (enrollChooser.course.sections || enrollChooser.course.instructors || [])"
          :key="sec.id"
          class="section-choice-row"
          :class="{ 'is-picked': enrollChooser.section_id === sec.id }"
        >
          <input
            v-model="enrollChooser.section_id"
            type="radio"
            name="enroll_section_choice"
            :value="sec.id"
          />
          <div class="flex-1">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="badge badge-brand">{{ sec.section_name }}</span>
              <strong class="text-sm">{{ sec.name }}</strong>
            </div>
            <div class="text-xs text-muted mt-1">
              {{ sec.title || 'Faculty-in-Charge' }} · {{ pluralize(sec.enrolled_count || 0, 'enrolled student') }}
            </div>
          </div>
        </label>
      </div>
      <div class="flex justify-between gap-2">
        <button type="button" class="btn btn-ghost btn-sm" @click="enrollChooser.open = false">Cancel</button>
        <button
          type="button"
          class="btn btn-primary btn-sm"
          :disabled="!enrollChooser.section_id || enrollingId === enrollChooser.course?.id"
          @click="enrollChooser.course && submitEnrollmentRequest(enrollChooser.course.id, enrollChooser.section_id)"
        >
          {{ enrollingId === enrollChooser.course?.id ? 'Submitting...' : 'Submit Enrollment Request' }}
        </button>
      </div>
    </AppModal>
  </div>
</template>

<style scoped>
.join-bar {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  background: linear-gradient(90deg, var(--brand-50), var(--accent-50));
  border: 1px solid var(--brand-100);
}
@media (min-width: 768px) {
  .join-bar {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
}
.join-form {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}
.join-input {
  width: 170px;
  text-transform: uppercase;
  font-weight: 700;
}
.filter-bar {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.filter-top {
  display: grid;
  grid-template-columns: 1fr;
  gap: 1rem;
}
@media (min-width: 768px) {
  .filter-top {
    grid-template-columns: 1.5fr 1fr;
  }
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
.section-choice-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 0.9rem;
  border: 1.5px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--bg-subtle);
  cursor: pointer;
}
.section-choice-row.is-picked {
  background: var(--brand-50);
  border-color: var(--brand-500, #6366f1);
}
</style>
