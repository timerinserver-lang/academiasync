<script setup lang="ts">
import type { Course, User } from '~/types'
import { useCoursesStore } from '~/stores/courses'

const props = defineProps<{
  open: boolean
  course: Course | null
}>()

const emit = defineEmits<{ close: []; saved: [] }>()

const { request } = useApi()
const coursesStore = useCoursesStore()
const toast = useToast()

const allInstructors = ref<User[]>([])
const searchQuery = ref('')
const selectedIds = ref<number[]>([])
const primaryId = ref<number>(0)
const loadingInstructors = ref(false)
const busy = ref(false)
const errors = ref<string[]>([])

function syncFromCourse() {
  if (!props.course) {
    selectedIds.value = []
    primaryId.value = 0
    return
  }
  const fresh =
    coursesStore.current?.id === props.course.id
      ? coursesStore.current
      : coursesStore.courses.find((c) => c.id === props.course?.id) || props.course

  const currentLinks = fresh.instructors || []
  if (currentLinks.length > 0) {
    selectedIds.value = currentLinks.map((i) => i.instructor_id)
    const primary = currentLinks.find((i) => i.is_primary) || currentLinks[0]
    primaryId.value = primary?.instructor_id || fresh.instructor_id
  } else if (fresh.instructor_id) {
    selectedIds.value = [fresh.instructor_id]
    primaryId.value = fresh.instructor_id
  } else {
    selectedIds.value = []
    primaryId.value = 0
  }
}

watch(
  () => props.open,
  async (val) => {
    if (val) {
      errors.value = []
      searchQuery.value = ''
      syncFromCourse()
      loadingInstructors.value = true
      try {
        allInstructors.value = await request<User[]>('/users', { query: { role: 'INSTRUCTOR' } })
      } catch (err) {
        errors.value = extractApiError(err)
      } finally {
        loadingInstructors.value = false
      }
    }
  }
)

const filteredInstructors = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return allInstructors.value.filter((u) => {
    if (!u.is_active) return false
    if (!q) return true
    const fullName = `${u.profile.first_name} ${u.profile.last_name}`.toLowerCase()
    return (
      fullName.includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.profile.institutional_id || '').toLowerCase().includes(q) ||
      (u.profile.department || '').toLowerCase().includes(q) ||
      (u.profile.program_or_title || '').toLowerCase().includes(q)
    )
  })
})

function isSelected(id: number): boolean {
  return selectedIds.value.includes(id)
}

function toggleInstructor(id: number) {
  if (isSelected(id)) {
    if (selectedIds.value.length <= 1) {
      errors.value = ['Every course must have at least one assigned instructor.']
      return
    }
    errors.value = []
    selectedIds.value = selectedIds.value.filter((x) => x !== id)
    if (primaryId.value === id) {
      primaryId.value = selectedIds.value[0] || 0
    }
  } else {
    errors.value = []
    selectedIds.value = [...selectedIds.value, id]
    if (!primaryId.value) {
      primaryId.value = id
    }
  }
}

function setPrimary(id: number) {
  if (!isSelected(id)) {
    selectedIds.value = [...selectedIds.value, id]
  }
  primaryId.value = id
  errors.value = []
}

async function handleSave() {
  if (!props.course || selectedIds.value.length === 0) {
    errors.value = ['Select at least one instructor to assign to this course.']
    return
  }
  errors.value = []
  busy.value = true
  try {
    const resolvedPrimary = selectedIds.value.includes(primaryId.value)
      ? primaryId.value
      : selectedIds.value[0]
    await coursesStore.syncCourseInstructors(props.course.id, {
      instructor_ids: selectedIds.value,
      primary_instructor_id: resolvedPrimary,
    })
    toast.success(
      `Saved ${pluralize(selectedIds.value.length, 'instructor')} for ${props.course.course_code}.`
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
    :title="course ? `Assign Instructors — ${course.course_code}` : 'Assign Instructors'"
    :subtitle="course?.title"
    @close="emit('close')"
  >
    <AlertBanner v-if="errors.length" type="error" :messages="errors" />

    <div class="mb-3">
      <label for="assign-ins-search" class="form-label">Find Instructor</label>
      <input
        id="assign-ins-search"
        v-model="searchQuery"
        type="search"
        class="form-input mt-1"
        placeholder="Search instructor by name, ID, email, or department..."
      />
    </div>

    <LoadingState v-if="loadingInstructors" message="Loading instructors..." />

    <div v-else-if="!filteredInstructors.length" class="text-sm text-muted mb-4">
      No matching active instructors found.
    </div>

    <div v-else class="ins-list mb-4">
      <div
        v-for="u in filteredInstructors"
        :key="u.id"
        class="ins-row"
        :class="{ 'is-selected': isSelected(u.id) }"
      >
        <label class="ins-check-label">
          <input
            type="checkbox"
            :checked="isSelected(u.id)"
            :disabled="busy"
            @change="toggleInstructor(u.id)"
          />
          <div class="mini-av">
            <img
              v-if="u.profile.avatar_url"
              :src="u.profile.avatar_url"
              :alt="`${u.profile.first_name} ${u.profile.last_name}`"
              class="mini-av-img"
            />
            <span v-else>{{ getInitials(`${u.profile.first_name} ${u.profile.last_name}`) }}</span>
          </div>
          <div class="ins-meta">
            <div class="flex items-center gap-2 flex-wrap">
              <strong class="text-sm">{{ u.profile.first_name }} {{ u.profile.last_name }}</strong>
              <span v-if="u.profile.institutional_id" class="badge badge-slate">
                {{ u.profile.institutional_id }}
              </span>
            </div>
            <div class="text-xs text-muted">
              {{ u.email }}
              <template v-if="u.profile.program_or_title"> · {{ u.profile.program_or_title }}</template>
              <template v-if="u.profile.department"> · {{ u.profile.department }}</template>
            </div>
          </div>
        </label>

        <div class="ins-role-ctl">
          <span v-if="isSelected(u.id) && primaryId === u.id" class="badge badge-brand">
            Faculty-in-Charge (Primary)
          </span>
          <button
            v-else-if="isSelected(u.id)"
            type="button"
            class="btn btn-outline btn-xs"
            :disabled="busy"
            @click="setPrimary(u.id)"
          >
            Set as Primary
          </button>
          <span v-else class="text-xs text-muted">Unassigned</span>
        </div>
      </div>
    </div>

    <div class="modal-footer-bar">
      <span class="text-xs text-muted fw-600">
        {{ pluralize(selectedIds.length, 'instructor') }} selected
      </span>
      <div class="flex items-center gap-2">
        <button type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="emit('close')">
          Cancel
        </button>
        <button
          type="button"
          class="btn btn-primary btn-sm"
          :disabled="busy || selectedIds.length === 0"
          @click="handleSave"
        >
          {{ busy ? 'Saving...' : 'Save Instructor Assignment' }}
        </button>
      </div>
    </div>
  </AppModal>
</template>

<style scoped>
.ins-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  max-height: 360px;
  overflow-y: auto;
  padding-right: 0.15rem;
}
.ins-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding: 0.65rem 0.85rem;
  background: var(--bg-subtle);
  border: 1.5px solid var(--border-subtle);
  border-radius: var(--radius-md);
  transition: border-color 0.15s ease, background 0.15s ease;
}
.ins-row.is-selected {
  background: var(--brand-50);
  border-color: var(--brand-400, #818cf8);
}
.ins-check-label {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  flex: 1;
  cursor: pointer;
}
.ins-meta {
  flex: 1;
  min-width: 170px;
}
.ins-role-ctl {
  display: flex;
  align-items: center;
}
.mini-av {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: var(--brand-700);
  color: #fff;
  font-size: 0.8rem;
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
