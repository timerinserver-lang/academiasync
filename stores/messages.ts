import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { Message, User } from '~/types'
import { useAuthStore } from './auth'

export const useMessagesStore = defineStore('messages', () => {
  const { request } = useApi()
  const auth = useAuthStore()

  const messages = ref<Message[]>([])
  const contacts = ref<User[]>([])
  const loading = ref(false)

  const unreadCount = computed(
    () => messages.value.filter((m) => m.recipient_id === auth.user?.id && !m.is_read).length
  )

  async function fetchMessages() {
    loading.value = true
    try {
      messages.value = await request<Message[]>('/messages')
    } finally {
      loading.value = false
    }
  }

  async function fetchContacts() {
    contacts.value = await request<User[]>('/users')
  }

  async function sendMessage(payload: {
    recipient_id: number
    course_id?: number | null
    subject: string
    body: string
  }) {
    const created = await request<Message>('/messages', {
      method: 'POST',
      body: payload,
    })
    messages.value.unshift(created)
    return created
  }

  async function markRead(messageId: number) {
    await request(`/messages/${messageId}/read`, { method: 'PATCH' })
    const msg = messages.value.find((m) => m.id === messageId)
    if (msg) msg.is_read = true
  }

  return {
    messages,
    contacts,
    loading,
    unreadCount,
    fetchMessages,
    fetchContacts,
    sendMessage,
    markRead,
  }
})
