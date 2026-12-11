<script setup lang="ts">
const props = defineProps<{
  status: string
  label?: string
}>()

const map: Record<string, { cls: string; text: string }> = {
  APPROVED: { cls: 'badge-success', text: 'Enrolled' },
  ENROLLED: { cls: 'badge-success', text: 'Enrolled' },
  PENDING: { cls: 'badge-warning', text: 'Pending Approval' },
  REJECTED: { cls: 'badge-danger', text: 'Rejected' },
  DROPPED: { cls: 'badge-slate', text: 'Dropped' },
  UNENROLLED: { cls: 'badge-slate', text: 'Unenrolled' },

  GRADED: { cls: 'badge-success', text: 'Graded' },
  SUBMITTED: { cls: 'badge-info', text: 'Submitted' },
  LATE: { cls: 'badge-warning', text: 'Submitted Late' },
  RETURNED: { cls: 'badge-warning', text: 'Returned for Revision' },
  NOT_SUBMITTED: { cls: 'badge-slate', text: 'Not Submitted' },

  PASSED: { cls: 'badge-success', text: 'Passed' },
  NEEDS_IMPROVEMENT: { cls: 'badge-danger', text: 'Needs Improvement' },
  ATTAINED: { cls: 'badge-success', text: 'CO Attained' },
  NOT_ATTAINED: { cls: 'badge-danger', text: 'Below Target' },
  NO_DATA: { cls: 'badge-slate', text: 'Pending Assessment' },

  OPEN: { cls: 'badge-accent', text: 'Open' },
  OVERDUE: { cls: 'badge-danger', text: 'Past Due' },

  QUIZ: { cls: 'badge-purple', text: 'Quiz' },
  ACTIVITY: { cls: 'badge-info', text: 'Activity' },
  LABORATORY: { cls: 'badge-accent', text: 'Laboratory' },
  PROJECT: { cls: 'badge-brand', text: 'Project' },
  EXAM: { cls: 'badge-danger', text: 'Exam' },
  PRESENTATION: { cls: 'badge-warning', text: 'Presentation' },
  WITHDRAWN: { cls: 'badge-slate', text: 'Withdrawn' },

  ADMIN: { cls: 'badge-purple', text: 'Admin' },
  INSTRUCTOR: { cls: 'badge-brand', text: 'Instructor' },
  STUDENT: { cls: 'badge-accent', text: 'Student' },

  VERIFIED: { cls: 'badge-success', text: 'Verified' },
  PENDING_VERIFICATION: { cls: 'badge-warning', text: 'Pending Verification' },
  INTERVENTION_PASSED: { cls: 'badge-success', text: 'Intervention Passed' },
  DRAFT: { cls: 'badge-slate', text: 'Draft' },
  PUBLISHED: { cls: 'badge-success', text: 'Published' },
}

const meta = computed(() => {
  const key = props.status?.toUpperCase() || ''
  return map[key] || { cls: 'badge-slate', text: props.status }
})
</script>

<template>
  <span class="badge" :class="meta.cls">
    <span class="badge-dot" aria-hidden="true" />
    <span>{{ label || meta.text }}</span>
  </span>
</template>
