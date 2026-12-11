import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { AppNotification } from '~/types'

export const useNotificationsStore = defineStore('notifications', () => {
  const { request } = useApi()
  const items = ref<AppNotification[]>([])
  const unreadCount = ref(0)
  const loading = ref(false)

  async function fetchNotifications() {
    loading.value = true
    try {
      const res = await request<{ items: AppNotification[]; unread_count: number }>('/notifications')
      items.value = res.items || []
      unreadCount.value = res.unread_count || 0
    } catch {
      // ignore background fetch error
    } finally {
      loading.value = false
    }
  }

  async function markRead(id: number) {
    const target = items.value.find((n) => n.id === id)
    if (target && !target.is_read) {
      target.is_read = true
      unreadCount.value = Math.max(0, unreadCount.value - 1)
    }
    await request(`/notifications/${id}/read`, { method: 'PATCH' }).catch(() => {})
  }

  async function markAllRead() {
    items.value.forEach((n) => {
      n.is_read = true
    })
    unreadCount.value = 0
    await request('/notifications/read-all', { method: 'PATCH' }).catch(() => {})
  }

  return {
    items,
    unreadCount,
    loading,
    fetchNotifications,
    markRead,
    markAllRead,
  }
})
