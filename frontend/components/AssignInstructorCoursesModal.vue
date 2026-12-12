<script setup lang="ts">
import type { Course, User } from '~/types'
import { useCoursesStore } from '~/stores/courses'

const props = defineProps<{
  open: boolean
  instructor: User | null
}>()

const emit = defineEmits<{ close: []; saved: [] }>()

const coursesStore = useCoursesStore()
const toast = useToast()

const searchQuery = ref('')
const selectedCourseIds = ref<number[]>([])
const primaryCourseIds = ref<number[]>([])
const sectionNames = ref<Record<number, string>>({})
const sectionJoinCodes = ref<Record<number, string | null>>({})
const loadingCourses = ref(false)
const busy = ref(false)
const errors = ref<string[]>([])

function nextAutoSectionName(used: Iterable<string>): string {
  const taken = new Set(Array.from(used, (s) => s.trim().toLowerCase()).filter(Boolean))
  for (let i = 0; i < 26; i++) {
    const candidate = `Section ${String.fromCharCode(65 + i)}`
    if (!taken.has(candidate.toLowerCase())) return candidate
  }
  let n = 27
  while (taken.has(`section ${n}`)) n++
  return `Section ${n}`
}

function syncFromState() {
  if (!props.instructor) {
    selectedCourseIds.value = []
    primaryCourseIds.value = []
    sectionNames.value = {}
    sectionJoinCodes.value = {}
    return
  }
  const insId = props.instructor.id
  const selected: number[] = []
  const primaries: number[] = []
  const namesMap: Record<number, string> = {}
  const codesMap: Record<number, string | null> = {}
  for (const c of coursesStore.courses) {
    const links = c.sections || c.instructors || []
    const link = links.find((i) => i.instructor_id === insId)
    if (link || c.instructor_id === insId) {
      selected.push(c.id)
      if (link ? link.is_primary : c.instructor_id === insId) {
        primaries.push(c.id)
      }
      namesMap[c.id] = link?.section_name || 'Section A'
      codesMap[c.id] = link?.join_code ?? null
    }
  }
  selectedCourseIds.value = selected
  primaryCourseIds.value = primaries
  sectionNames.value = namesMap
  sectionJoinCodes.value = codesMap
}

watch(
  () => props.open,
  async (val) => {
    if (val) {
      errors.value = []
      searchQuery.value = ''
      loadingCourses.value = true
      try {
        await coursesStore.fetchCourses()
        syncFromState()
      } catch (err) {
        errors.value = extractApiError(err)
      } finally {
        loadingCourses.value = false
      }
    }
  }
)

const filteredCourses = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return coursesStore.courses.filter((c) => {
    if (!q) return true
    return (
      c.course_code.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      (c.instructor_name || '').toLowerCase().includes(q)
    )
  })
})

function isCourseSelected(courseId: number): boolean {
  return selectedCourseIds.value.includes(courseId)
}

function isPrimaryForCourse(courseId: number): boolean {
  return primaryCourseIds.value.includes(courseId)
}

function isSoleInstructor(course: Course): boolean {
  if (!props.instructor) return false
  const list = course.instructors || []
  if (list.length === 0) return course.instructor_id === props.instructor.id
  return list.length === 1 && list[0].instructor_id === props.instructor.id
}

function toggleCourse(course: Course) {
  if (isCourseSelected(course.id)) {
    if (isSoleInstructor(course)) {
      errors.value = [
        `Cannot unassign from ${course.course_code} because this instructor is currently the sole instructor. Assign another instructor to ${course.course_code} first.`,
      ]
      return
    }
    errors.value = []
    selectedCourseIds.value = selectedCourseIds.value.filter((id) => id !== course.id)
    primaryCourseIds.value = primaryCourseIds.value.filter((id) => id !== course.id)
  } else {
    errors.value = []
    selectedCourseIds.value = [...selectedCourseIds.value, course.id]
    if (!sectionNames.value[course.id]?.trim()) {
      const otherNames = (course.sections || course.instructors || [])
        .filter((s) => s.instructor_id !== props.instructor?.id)
        .map((s) => s.section_name)
      sectionNames.value = {
        ...sectionNames.value,
        [course.id]: nextAutoSectionName(otherNames),
      }
    }
  }
}

function togglePrimaryRole(courseId: number) {
  if (!isCourseSelected(courseId)) {
    const course = coursesStore.courses.find((c) => c.id === courseId)
    if (course) toggleCourse(course)
    else selectedCourseIds.value = [...selectedCourseIds.value, courseId]
  }
  if (isPrimaryForCourse(courseId)) {
    primaryCourseIds.value = primaryCourseIds.value.filter((id) => id !== courseId)
  } else {
    primaryCourseIds.value = [...primaryCourseIds.value, courseId]
  }
}

async function handleSave() {
  if (!props.instructor) return
  for (const cid of selectedCourseIds.value) {
    const name = (sectionNames.value[cid] || '').trim()
    if (!name) {
      errors.value = ['Every selected course must have a Section Name (e.g. Section A).']
      return
    }
    const course = coursesStore.courses.find((c) => c.id === cid)
    const takenByOther = (course?.sections || course?.instructors || []).some(
      (s) =>
        s.instructor_id !== props.instructor?.id &&
        s.section_name.trim().toLowerCase() === name.toLowerCase()
    )
    if (takenByOther) {
      errors.value = [
        `Section "${name}" is already assigned to another instructor in ${course?.course_code || 'that course'}.`,
      ]
      return
    }
  }

  errors.value = []
  busy.value = true
  try {
    await coursesStore.syncInstructorCourses(props.instructor.id, {
      course_ids: selectedCourseIds.value,
      primary_course_ids: primaryCourseIds.value,
      section_names: selectedCourseIds.value.reduce(
        (acc, cid) => {
          acc[cid] = (sectionNames.value[cid] || 'Section A').trim()
          return acc
        },
        {} as Record<number, string>
      ),
    })
    toast.success(
      `Updated section assignments for ${props.instructor.profile.first_name} ${props.instructor.profile.last_name}.`
    )
    emit('saved')
    emit('close')
  } catch (err) {
    errors.value = extractApiError(err)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <AppModal
    :open="open"
    title="Assign Instructor to Courses"
    :subtitle="instructor ? `${instructor.profile.first_name} ${instructor.profile.last_name} · ${instructor.email}` : ''"
    @close="emit('close')"
  >
    <AlertBanner v-if="errors.length" type="error" :messages="errors" />

    <div v-if="instructor" class="ins-header-card mb-3">
      <div class="mini-av">
        <img
          v-if="instructor.profile.avatar_url"
          :src="instructor.profile.avatar_url"
          :alt="`${instructor.profile.first_name} ${instructor.profile.last_name}`"
          class="mini-av-img"
        />
        <span v-else>{{ getInitials(`${instructor.profile.first_name} ${instructor.profile.last_name}`) }}</span>
      </div>
      <div>
        <div class="fw-700 text-sm">
          {{ instructor.profile.first_name }} {{ instructor.profile.last_name }}
        </div>
        <div class="text-xs text-muted">
          {{ instructor.profile.program_or_title || 'Instructor' }}
          <template v-if="instructor.profile.department"> · {{ instructor.profile.department }}</template>
          <template v-if="instructor.profile.institutional_id"> · {{ instructor.profile.institutional_id }}</template>
        </div>
      </div>
    </div>

    <div class="mb-3">
      <label for="ins-course-search" class="form-label">Filter Courses</label>
      <input
        id="ins-course-search"
        v-model="searchQuery"
        type="search"
        class="form-input mt-1"
        placeholder="Search by course code or title..."
      />
    </div>

    <LoadingState v-if="loadingCourses" message="Loading courses..." />

    <div v-else-if="!filteredCourses.length" class="text-sm text-muted mb-4">
      No matching courses found.
    </div>

    <div v-else class="course-list mb-4">
      <div
        v-for="c in filteredCourses"
        :key="c.id"
        class="course-row"
        :class="{ 'is-selected': isCourseSelected(c.id) }"
      >
        <label class="course-check-label">
          <input
            type="checkbox"
            :checked="isCourseSelected(c.id)"
            :disabled="busy"
            @change="toggleCourse(c)"
          />
          <div class="course-meta">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="badge badge-brand">{{ c.course_code }}</span>
              <strong class="text-sm">{{ c.title }}</strong>
            </div>
            <div class="text-xs text-muted mt-1">
              Current Primary: {{ c.instructor_name || 'Unassigned' }}
              <span v-if="isSoleInstructor(c)" class="sole-note">
                · Sole instructor (assign another instructor to this course before unchecking)
              </span>
            </div>
          </div>
        </label>

        <div v-if="isCourseSelected(c.id)" class="course-role-ctl">
          <div class="flex items-center gap-1.5">
            <input
              v-model="sectionNames[c.id]"
              type="text"
              class="form-input form-input-xs section-input"
              :disabled="busy"
              maxlength="40"
              placeholder="Section A"
              :aria-label="`Section name for ${c.course_code}`"
            />
            <span
              v-if="sectionJoinCodes[c.id]"
              class="badge badge-slate font-mono"
              title="Section join code"
            >
              {{ sectionJoinCodes[c.id] }}
            </span>
          </div>
          <button
            type="button"
            class="btn btn-xs"
            :class="isPrimaryForCourse(c.id) ? 'btn-primary' : 'btn-outline'"
            :disabled="busy"
            @click="togglePrimaryRole(c.id)"
          >
            {{ isPrimaryForCourse(c.id) ? 'Primary' : 'Make Primary' }}
          </button>
        </div>
      </div>
    </div>

    <div class="modal-footer-bar">
      <span class="text-xs text-muted fw-600">
        Assigned to {{ pluralize(selectedCourseIds.length, 'course') }}
      </span>
      <div class="flex items-center gap-2">
        <button type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="emit('close')">
          Cancel
        </button>
        <button type="button" class="btn btn-primary btn-sm" :disabled="busy" @click="handleSave">
          {{ busy ? 'Saving...' : 'Save Course Assignments' }}
        </button>
      </div>
    </div>
  </AppModal>
</template>

<style scoped>
.ins-header-card {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.7rem 0.9rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}
.mini-av {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: var(--brand-700);
  color: #fff;
  font-size: 0.85rem;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
}
.mini-av-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.course-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  max-height: 360px;
  overflow-y: auto;
  padding-right: 0.15rem;
}
.course-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding: 0.7rem 0.85rem;
  background: var(--bg-subtle);
  border: 1.5px solid var(--border-subtle);
  border-radius: var(--radius-md);
}
.course-role-ctl {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}
.section-input {
  width: 110px;
  padding: 0.25rem 0.45rem;
  font-size: 0.78rem;
}
.course-row.is-selected {
  background: var(--brand-50);
  border-color: var(--brand-400, #818cf8);
}
.course-check-label {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  flex: 1;
  cursor: pointer;
}
.course-meta {
  flex: 1;
  min-width: 180px;
}
.sole-note {
  color: var(--warning-text);
  font-weight: 600;
}
.course-role-ctl {
  display: flex;
  align-items: center;
}
.btn-xs {
  padding: 0.22rem 0.55rem;
  font-size: 0.74rem;
  min-height: 28px;
}
.modal-footer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding-top: 0.85rem;
  border-top: 1px solid var(--border-subtle);
}
</style>
