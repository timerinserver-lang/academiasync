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

interface EditableSectionRow {
  key: string
  id?: number
  section_name: string
  instructor_id: number
  join_code?: string | null
  enrolled_count?: number
  pending_count?: number
  is_primary: boolean
}

const allInstructors = ref<User[]>([])
const sectionRows = ref<EditableSectionRow[]>([])
const loadingInstructors = ref(false)
const busy = ref(false)
const errors = ref<string[]>([])
let rowCounter = 1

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

function syncFromCourse() {
  if (!props.course) {
    sectionRows.value = []
    return
  }
  const fresh =
    coursesStore.current?.id === props.course.id
      ? coursesStore.current
      : coursesStore.courses.find((c) => c.id === props.course?.id) || props.course

  const currentLinks = fresh.sections || fresh.instructors || []
  if (currentLinks.length > 0) {
    const hasPrimary = currentLinks.some((i) => i.is_primary)
    sectionRows.value = currentLinks.map((i, idx) => ({
      key: `sec-${i.id || rowCounter++}`,
      id: i.id,
      section_name: i.section_name || `Section ${String.fromCharCode(65 + idx)}`,
      instructor_id: i.instructor_id,
      join_code: i.join_code ?? null,
      enrolled_count: i.enrolled_count ?? 0,
      pending_count: i.pending_count ?? 0,
      is_primary: hasPrimary ? Boolean(i.is_primary) : idx === 0,
    }))
  } else if (fresh.instructor_id) {
    sectionRows.value = [
      {
        key: `sec-new-${rowCounter++}`,
        section_name: 'Section A',
        instructor_id: fresh.instructor_id,
        join_code: fresh.join_code ?? null,
        enrolled_count: 0,
        pending_count: 0,
        is_primary: true,
      },
    ]
  } else {
    sectionRows.value = []
  }
}

watch(
  () => props.open,
  async (val) => {
    if (val) {
      errors.value = []
      syncFromCourse()
      loadingInstructors.value = true
      try {
        allInstructors.value = await request<User[]>('/users', { query: { role: 'INSTRUCTOR' } })
        if (sectionRows.value.length === 0 && activeInstructors.value.length > 0) {
          addSectionRow()
        }
      } catch (err) {
        errors.value = extractApiError(err)
      } finally {
        loadingInstructors.value = false
      }
    }
  }
)

const activeInstructors = computed(() => allInstructors.value.filter((u) => u.is_active))

function activeRosterCount(row: EditableSectionRow): number {
  return (row.enrolled_count || 0) + (row.pending_count || 0)
}

function addSectionRow() {
  const defaultInstructor = activeInstructors.value[0]?.id || props.course?.instructor_id || 0
  if (!defaultInstructor) {
    errors.value = ['No active instructors are available to assign to a new section.']
    return
  }
  const nextName = nextAutoSectionName(sectionRows.value.map((r) => r.section_name))
  sectionRows.value = [
    ...sectionRows.value,
    {
      key: `sec-new-${rowCounter++}`,
      section_name: nextName,
      instructor_id: defaultInstructor,
      join_code: null,
      enrolled_count: 0,
      pending_count: 0,
      is_primary: sectionRows.value.length === 0,
    },
  ]
  errors.value = []
}

function removeSectionRow(row: EditableSectionRow) {
  if (sectionRows.value.length <= 1) {
    errors.value = ['Every course must have at least one section with an assigned instructor.']
    return
  }
  if (activeRosterCount(row) > 0) {
    errors.value = [
      `Cannot remove "${row.section_name}" while ${activeRosterCount(row)} active/pending student(s) are assigned to it. Reassign those students first.`,
    ]
    return
  }
  errors.value = []
  const next = sectionRows.value.filter((r) => r.key !== row.key)
  if (!next.some((r) => r.is_primary) && next.length > 0) {
    next[0].is_primary = true
  }
  sectionRows.value = next
}

function setPrimaryRow(rowKey: string) {
  sectionRows.value = sectionRows.value.map((r) => ({
    ...r,
    is_primary: r.key === rowKey,
  }))
  errors.value = []
}

async function handleSave() {
  if (!props.course || sectionRows.value.length === 0) {
    errors.value = ['Add at least one section with an assigned instructor.']
    return
  }
  const seen = new Set<string>()
  const sectionsPayload: {
    id?: number
    section_name: string
    instructor_id: number
    is_primary: boolean
  }[] = []
  const hasPrimary = sectionRows.value.some((r) => r.is_primary)

  for (let i = 0; i < sectionRows.value.length; i++) {
    const r = sectionRows.value[i]
    const name = r.section_name.trim()
    if (!name) {
      errors.value = ['Every section must have a Section Name (e.g. Section A).']
      return
    }
    if (!r.instructor_id) {
      errors.value = [`Section "${name}" must have an assigned instructor.`]
      return
    }
    const key = name.toLowerCase()
    if (seen.has(key)) {
      errors.value = [`Duplicate section name "${name}". Each section in a course must be unique.`]
      return
    }
    seen.add(key)
    sectionsPayload.push({
      ...(r.id ? { id: r.id } : {}),
      section_name: name,
      instructor_id: Number(r.instructor_id),
      is_primary: hasPrimary ? r.is_primary : i === 0,
    })
  }

  errors.value = []
  busy.value = true
  try {
    await coursesStore.syncCourseInstructors(props.course.id, {
      sections: sectionsPayload,
    })
    toast.success(
      `Saved ${pluralize(sectionsPayload.length, 'section')} for ${props.course.course_code}.`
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
    :title="course ? `Manage Course Sections — ${course.course_code}` : 'Manage Course Sections'"
    :subtitle="course ? `${course.title} · 1 Section belongs to 1 Course (shared COs, isolated Google Classroom)` : undefined"
    @close="emit('close')"
  >
    <AlertBanner v-if="errors.length" type="error" :messages="errors" />

    <LoadingState v-if="loadingInstructors" message="Loading instructors..." />

    <template v-else>
      <div class="flex items-center justify-between gap-2 flex-wrap mb-3">
        <p class="text-xs text-muted">
          Each section has its own instructor, isolated roster, modules, announcements, assignments, and Join Code. Instructors cannot open other instructors’ sections.
        </p>
        <button
          type="button"
          class="btn btn-outline btn-xs"
          :disabled="busy || activeInstructors.length === 0"
          @click="addSectionRow"
        >
          + Add Section
        </button>
      </div>

      <div v-if="!sectionRows.length" class="text-sm text-muted mb-4">
        No sections defined yet. Click &ldquo;+ Add Section&rdquo; to create one.
      </div>

      <div v-else class="ins-list mb-4">
        <div
          v-for="row in sectionRows"
          :key="row.key"
          class="ins-row is-selected"
        >
          <div class="sec-grid">
            <div>
              <label class="text-xs text-muted fw-600">Section Name</label>
              <input
                v-model="row.section_name"
                type="text"
                class="form-input form-input-xs mt-1"
                :disabled="busy"
                maxlength="40"
                placeholder="e.g. Section A"
                aria-label="Section Name"
              />
            </div>
            <div>
              <label class="text-xs text-muted fw-600">Assigned Instructor</label>
              <select
                v-model.number="row.instructor_id"
                class="form-select form-input-xs mt-1"
                :disabled="busy"
                aria-label="Assigned Instructor"
              >
                <option
                  v-for="ins in activeInstructors"
                  :key="ins.id"
                  :value="ins.id"
                >
                  {{ ins.profile.first_name }} {{ ins.profile.last_name }}
                </option>
              </select>
            </div>
          </div>

          <div class="ins-role-ctl mt-2">
            <span v-if="row.join_code" class="badge badge-slate font-mono" title="Section Join Code">
              Code: {{ row.join_code }}
            </span>
            <span v-else class="badge badge-slate">New Join Code on Save</span>

            <span class="badge badge-info">
              {{ pluralize(activeRosterCount(row), 'student') }}
            </span>

            <span v-if="row.is_primary" class="badge badge-brand">Primary</span>
            <button
              v-else
              type="button"
              class="btn btn-outline btn-xs"
              :disabled="busy"
              @click="setPrimaryRow(row.key)"
            >
              Set Primary
            </button>

            <button
              type="button"
              class="btn btn-ghost btn-xs text-danger"
              :disabled="busy || sectionRows.length <= 1 || activeRosterCount(row) > 0"
              :title="activeRosterCount(row) > 0 ? 'Reassign students first before removing this section' : 'Remove section'"
              @click="removeSectionRow(row)"
            >
              Remove
            </button>
          </div>
        </div>
      </div>

      <div class="modal-footer-bar">
        <span class="text-xs text-muted fw-600">
          {{ pluralize(sectionRows.length, 'section') }} configured
        </span>
        <div class="flex items-center gap-2">
          <button type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="emit('close')">
            Cancel
          </button>
          <button
            type="button"
            class="btn btn-primary btn-sm"
            :disabled="busy || sectionRows.length === 0"
            @click="handleSave"
          >
            {{ busy ? 'Saving...' : 'Save Course Sections' }}
          </button>
        </div>
      </div>
    </template>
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
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.75rem 0.9rem;
  background: var(--bg-subtle);
  border: 1.5px solid var(--border-subtle);
  border-radius: var(--radius-md);
  transition: border-color 0.15s ease, background 0.15s ease;
}
.sec-grid {
  display: grid;
  grid-template-columns: minmax(120px, 1fr) minmax(180px, 1.5fr);
  gap: 0.65rem;
  width: 100%;
}
.form-input-xs {
  padding: 0.3rem 0.55rem;
  font-size: 0.8rem;
  min-height: 32px;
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
  gap: 0.45rem;
  flex-wrap: wrap;
}
.section-input {
  width: 112px;
  padding: 0.25rem 0.45rem;
  font-size: 0.78rem;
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
