import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { AuthResponse, User } from '~/types'

export const useAuthStore = defineStore('auth', () => {
  const tokenCookie = useCookie<string | null>('academiasync_token', {
    maxAge: 60 * 60 * 8,
    sameSite: 'lax',
  })
  const refreshCookie = useCookie<string | null>('academiasync_refresh', {
    maxAge: 60 * 60 * 24 * 7,
    sameSite: 'lax',
  })
  const userCookie = useCookie<User | null>('academiasync_user', {
    maxAge: 60 * 60 * 8,
    sameSite: 'lax',
  })

  const token = ref<string | null>(tokenCookie.value || null)
  const refreshToken = ref<string | null>(refreshCookie.value || null)
  const user = ref<User | null>(userCookie.value || null)
  const loading = ref(false)

  const isAuthenticated = computed(() => Boolean(token.value && user.value))
  const role = computed(() => user.value?.role || null)
  const isStudent = computed(() => role.value === 'STUDENT')
  const isInstructor = computed(() => role.value === 'INSTRUCTOR')
  const isAdmin = computed(() => role.value === 'ADMIN')
  const fullName = computed(() => {
    if (!user.value?.profile) return user.value?.email || ''
    return `${user.value.profile.first_name} ${user.value.profile.last_name}`.trim()
  })

  function setSession(res: AuthResponse) {
    token.value = res.access_token
    refreshToken.value = res.refresh_token
    user.value = res.user
    tokenCookie.value = res.access_token
    refreshCookie.value = res.refresh_token
    userCookie.value = res.user
  }

  function updateUser(updated: User) {
    user.value = updated
    userCookie.value = updated
  }

  function clearSession() {
    token.value = null
    refreshToken.value = null
    user.value = null
    tokenCookie.value = null
    refreshCookie.value = null
    userCookie.value = null
  }

  async function login(email: string, password: string) {
    const config = useRuntimeConfig()
    loading.value = true
    try {
      const res = await $fetch<AuthResponse>(`${config.public.apiBase}/auth/login`, {
        method: 'POST',
        body: { email, password },
      })
      setSession(res)
      return res
    } finally {
      loading.value = false
    }
  }

  async function register(payload: {
    first_name: string
    last_name: string
    email: string
    password: string
    institutional_id?: string
    department?: string
    program_or_title?: string
  }) {
    const config = useRuntimeConfig()
    loading.value = true
    try {
      const res = await $fetch<AuthResponse>(`${config.public.apiBase}/auth/register`, {
        method: 'POST',
        body: payload,
      })
      setSession(res)
      return res
    } finally {
      loading.value = false
    }
  }

  async function tryRefresh(): Promise<boolean> {
    if (!refreshToken.value) return false
    const config = useRuntimeConfig()
    try {
      const res = await $fetch<AuthResponse>(`${config.public.apiBase}/auth/refresh`, {
        method: 'POST',
        body: { refresh_token: refreshToken.value },
      })
      setSession(res)
      return true
    } catch {
      return false
    }
  }

  async function logout() {
    const config = useRuntimeConfig()
    if (token.value) {
      await $fetch(`${config.public.apiBase}/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token.value}` },
        body: { refresh_token: refreshToken.value },
      }).catch(() => {})
    }
    clearSession()
  }

  async function fetchMe() {
    if (!token.value) return
    const config = useRuntimeConfig()
    try {
      const me = await $fetch<User>(`${config.public.apiBase}/auth/me`, {
        headers: { Authorization: `Bearer ${token.value}` },
      })
      updateUser(me)
    } catch {
      clearSession()
    }
  }

  return {
    token,
    refreshToken,
    user,
    loading,
    isAuthenticated,
    role,
    isStudent,
    isInstructor,
    isAdmin,
    fullName,
    login,
    register,
    tryRefresh,
    logout,
    fetchMe,
    updateUser,
    clearSession,
  }
})
