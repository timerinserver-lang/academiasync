import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { RubricScoreInput, Submission } from '~/types'

export const useSubmissionsStore = defineStore('submissions', () => {
  const { request } = useApi()

  const mine = ref<Submission[]>([])
  const forAssignment = ref<Submission[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  const averagePercent = computed(() => {
    const graded = mine.value.filter(
      (s) => s.submission_status === 'GRADED' && s.percentage_score !== null
    )
    if (!graded.length) return null
    const avg = graded.reduce((sum, s) => sum + Number(s.percentage_score || 0), 0) / graded.length
    return Math.round(avg)
  })

  const ungradedCount = computed(
    () => forAssignment.value.filter((s) => s.submission_status !== 'GRADED').length
  )

  async function fetchMine() {
    loading.value = true
    error.value = null
    try {
      mine.value = await request<Submission[]>('/submissions/mine')
    } catch (err) {
      error.value = extractApiError(err)[0]
    } finally {
      loading.value = false
    }
  }

  async function fetchForAssignment(assignmentId: number) {
    loading.value = true
    error.value = null
    try {
      forAssignment.value = await request<Submission[]>(`/assignments/${assignmentId}/submissions`)
    } catch (err) {
      error.value = extractApiError(err)[0]
    } finally {
      loading.value = false
    }
  }

  async function submit(
    assignmentId: number,
    payload: {
      content_url: string
      remarks?: string
      attachments?: { file_name: string; file_url: string; file_type?: string }[]
    },
    isResubmit = false
  ) {
    const res = await request<Submission>(`/assignments/${assignmentId}/submissions`, {
      method: isResubmit ? 'PATCH' : 'POST',
      body: payload,
    })
    return res
  }

  async function grade(
    submissionId: number,
    payload: {
      submission_status: 'GRADED' | 'RETURNED'
      raw_score?: number
      rubric_scores?: RubricScoreInput[]
      feedback?: string
    }
  ) {
    const updated = await request<Submission>(`/submissions/${submissionId}/grade`, {
      method: 'PATCH',
      body: payload,
    })
    const idx = forAssignment.value.findIndex((s) => s.id === submissionId)
    if (idx !== -1) {
      forAssignment.value[idx] = { ...forAssignment.value[idx], ...updated }
    }
    return updated
  }

  return {
    mine,
    forAssignment,
    loading,
    error,
    averagePercent,
    ungradedCount,
    fetchMine,
    fetchForAssignment,
    submit,
    grade,
  }
})
