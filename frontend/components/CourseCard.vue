<script setup lang="ts">
import type { Course } from '~/types'
import { useAuthStore } from '~/stores/auth'

const props = defineProps<{
  course: Course
  showEnrollAction?: boolean
  showAssignAction?: boolean
  enrolling?: boolean
}>()

const emit = defineEmits<{
  enroll: [courseId: number]
  assignInstructors: [course: Course]
}>()

const auth = useAuthStore()
const sectionsList = computed(() => props.course.sections || props.course.instructors || [])
const isInstructorOwnClassroom = computed(
  () => auth.isInstructor && Boolean(props.course.my_section || props.course.section_id)
)

const courseLink = computed(() => {
  const secId =
    isInstructorOwnClassroom.value ||
    props.course.enrollment_status === 'APPROVED' ||
    props.course.enrollment_status === 'PENDING'
      ? props.course.my_section?.id ?? props.course.section_id
      : null
  return secId ? `/courses/${props.course.id}?section=${secId}` : `/courses/${props.course.id}`
})

const instructorDisplay = computed(() => {
  if (isInstructorOwnClassroom.value) {
    const secName = props.course.my_section?.section_name || props.course.section_name
    const name = props.course.my_section?.name || props.course.instructor_name || 'Instructor'
    return secName ? `${name} · ${secName}` : name
  }
  const s = props.course.enrollment_status
  if (s === 'APPROVED' || s === 'PENDING') {
    return props.course.instructor_name || 'Unassigned'
  }
  if (sectionsList.value.length > 0) {
    return sectionsList.value.map((i) => `${i.name} (${i.section_name})`).join(' · ')
  }
  return props.course.instructor_name || 'Unassigned'
})

const canRequestEnroll = computed(() => {
  const s = props.course.enrollment_status
  return props.showEnrollAction && (s === 'UNENROLLED' || s === 'REJECTED' || s === 'DROPPED')
})

const enrollButtonLabel = computed(() => {
  if (props.course.enrollment_status === 'REJECTED' || props.course.enrollment_status === 'DROPPED') {
    return 'Request Re-enrollment'
  }
  return 'Request Enrollment'
})

// Distinct Google Classroom-style banner themes per course ID
const bannerThemes = [
  'linear-gradient(125deg, #3b2886 0%, #5b45d6 55%, #7c5dfa 100%)',
  'linear-gradient(125deg, #0b6e5f 0%, #0d9488 55%, #22c59e 100%)',
  'linear-gradient(125deg, #1e3a8a 0%, #3b82f6 55%, #06b6d4 100%)',
  'linear-gradient(125deg, #312e81 0%, #4338ca 52%, #0f766e 100%)',
]

const bannerStyle = computed(() => ({
  background: bannerThemes[(props.course.id - 1) % bannerThemes.length],
}))

const avatarFailed = ref(false)
watch(
  () => props.course.instructor_avatar,
  () => {
    avatarFailed.value = false
  }
)
</script>

<template>
  <article class="gc-card card-interactive">
    <!-- Google Classroom-Style Course Banner -->
    <div class="gc-banner" :style="bannerStyle">
      <div class="gc-banner-top">
        <span class="gc-code-pill">{{ course.course_code }}</span>
        <StatusBadge v-if="course.enrollment_status" :status="course.enrollment_status" />
      </div>

      <NuxtLink :to="courseLink" class="gc-title-link">
        <h3 class="gc-title">{{ course.title }}</h3>
      </NuxtLink>

      <p class="gc-instructor-name">
        {{ instructorDisplay }}
      </p>

      <!-- Overlapping Circular Instructor Avatar (Google Classroom signature!) -->
      <div class="gc-avatar-wrap" :title="`Instructor: ${course.instructor_name}`">
        <img
          v-if="course.instructor_avatar && !avatarFailed"
          :src="course.instructor_avatar"
          :alt="`Portrait of ${course.instructor_name}`"
          class="gc-avatar-img"
          @error="avatarFailed = true"
        />
        <span v-else class="gc-avatar-fallback" aria-hidden="true">
          {{ getInitials(course.instructor_name || 'IN') }}
        </span>
      </div>
    </div>

    <!-- Card Body -->
    <div class="gc-body">
      <div class="gc-chips">
        <span
          v-if="course.section_name && (course.enrollment_status === 'APPROVED' || course.enrollment_status === 'PENDING')"
          class="badge badge-brand"
        >
          {{ course.section_name }}
        </span>
        <span
          v-else-if="course.my_section"
          class="badge badge-brand"
        >
          My Section: {{ course.my_section.section_name }}
        </span>
        <span v-else-if="sectionsList.length > 1" class="badge badge-brand">
          {{ sectionsList.length }} sections
        </span>
        <span v-if="course.academic_term" class="badge badge-info">
          {{ course.academic_term }}
        </span>
        <span v-if="course.co_count !== undefined" class="badge badge-accent">
          {{ pluralize(course.co_count, 'CO') }}
        </span>
        <span class="badge badge-slate">
          {{ pluralize(course.assignment_count || 0, 'assignment') }}
        </span>
      </div>

      <p v-if="course.description" class="gc-desc text-sm text-muted">
        {{ course.description }}
      </p>

      <!-- Live OBE CO Attainment Progress Bar on Enrolled Student Course Cards -->
      <div
        v-if="course.enrollment_status === 'APPROVED' && (course.co_count || 0) > 0"
        class="gc-co-box"
      >
        <div class="flex items-center justify-between text-xs mb-1">
          <span class="fw-700" style="color: var(--brand-800)">OBE CO Attainment</span>
          <span class="fw-700" :style="{ color: (course.co_attainment_pct ?? 0) >= 60 ? 'var(--success-text)' : 'var(--text-secondary)' }">
            {{ course.co_attainment_pct !== null && course.co_attainment_pct !== undefined ? `${course.co_attainment_pct}%` : 'Pending' }}
            <span class="text-muted fw-600">({{ course.co_attained_count || 0 }}/{{ course.co_count }} COs)</span>
          </span>
        </div>
        <div class="gc-co-track">
          <div
            class="gc-co-fill"
            :class="(course.co_attainment_pct ?? 0) >= 60 ? 'is-good' : 'is-pending'"
            :style="{ width: `${Math.min(course.co_attainment_pct || 0, 100)}%` }"
          />
        </div>
      </div>

      <div class="gc-meta text-xs text-muted">
        <span>{{ pluralize(course.enrolled_count || 0, 'enrolled student') }}</span>
        <template v-if="course.pending_enrollment_count && course.pending_enrollment_count > 0">
          <span>•</span>
          <span class="pending-note">{{ course.pending_enrollment_count }} pending</span>
        </template>
      </div>

      <div class="gc-actions">
        <NuxtLink :to="courseLink" class="btn btn-outline btn-sm">
          {{ isInstructorOwnClassroom ? 'Open Classroom' : 'Open Course' }}
        </NuxtLink>
        <button
          v-if="showAssignAction"
          type="button"
          class="btn btn-accent btn-sm"
          @click="emit('assignInstructors', course)"
        >
          Manage Sections ({{ sectionsList.length || 1 }})
        </button>
        <button
          v-if="canRequestEnroll"
          type="button"
          class="btn btn-primary btn-sm"
          :disabled="enrolling"
          :aria-busy="enrolling"
          @click="emit('enroll', course.id)"
        >
          {{ enrolling ? 'Sending...' : enrollButtonLabel }}
        </button>
      </div>
    </div>
  </article>
</template>

<style scoped>
.gc-card {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: 18px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  height: 100%;
  box-shadow: var(--shadow-sm);
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}
.gc-banner {
  position: relative;
  padding: 1.05rem 1.15rem 1.25rem;
  color: #ffffff;
  min-height: 132px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}
.gc-banner::before {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at 85% 15%, rgba(255, 255, 255, 0.18), transparent 55%);
  pointer-events: none;
}
.gc-banner-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
  position: relative;
  z-index: 1;
}
.gc-banner-top :deep(.badge) {
  background: rgba(255, 255, 255, 0.94);
  border-color: rgba(255, 255, 255, 0.9);
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.12);
}
.gc-code-pill {
  background: rgba(255, 255, 255, 0.18);
  backdrop-filter: blur(6px);
  border: 1px solid rgba(255, 255, 255, 0.28);
  color: #ffffff;
  font-size: 0.74rem;
  font-weight: 700;
  padding: 0.2rem 0.6rem;
  border-radius: var(--radius-full);
  letter-spacing: 0.02em;
}
.gc-title-link {
  text-decoration: none !important;
  position: relative;
  z-index: 1;
  margin-top: 0.55rem;
  padding-right: 4.5rem;
}
.gc-title {
  color: #ffffff;
  font-size: 1.08rem;
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.gc-title-link:hover .gc-title {
  text-decoration: underline;
}
.gc-instructor-name {
  position: relative;
  z-index: 1;
  font-size: 0.84rem;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.9);
  margin-top: 0.3rem;
  padding-right: 4.5rem;
}
.gc-avatar-wrap {
  position: absolute;
  right: 1rem;
  bottom: -28px;
  width: 68px;
  height: 68px;
  border-radius: 50%;
  border: 3.5px solid #ffffff;
  background: linear-gradient(135deg, var(--brand-700), var(--accent-600));
  box-shadow: 0 6px 16px rgba(15, 23, 42, 0.22);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2;
}
.gc-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.gc-avatar-fallback {
  color: #ffffff;
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 1.15rem;
}
.gc-body {
  padding: 1rem 1.15rem 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  flex: 1;
}
.gc-chips {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  padding-right: 4.25rem;
}
.gc-desc {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  flex: 1;
}
.gc-co-box {
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  padding: 0.55rem 0.7rem;
}
.gc-co-track {
  height: 7px;
  border-radius: var(--radius-full);
  background: var(--bg-muted);
  overflow: hidden;
}
.gc-co-fill {
  height: 100%;
  border-radius: var(--radius-full);
  transition: width 0.45s ease;
}
.gc-co-fill.is-good {
  background: linear-gradient(90deg, var(--accent-600), #10b981);
}
.gc-co-fill.is-pending {
  background: var(--warning-bar);
}
.gc-meta {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  padding-top: 0.45rem;
  border-top: 1px solid var(--border-subtle);
}
.pending-note {
  color: var(--warning-text);
  font-weight: 700;
}
.gc-actions {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
  margin-top: 0.15rem;
}
</style>
