import { useAuthStore } from '~/stores/auth'

export function useApi() {
  const config = useRuntimeConfig()
  const auth = useAuthStore()
  const router = useRouter()

  async function request<T>(
    path: string,
    options: {
      method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
      body?: any
      query?: Record<string, any>
      skipAuth?: boolean
    } = {}
  ): Promise<T> {
    const headers: Record<string, string> = {}
    if (!options.skipAuth && auth.token) {
      headers.Authorization = `Bearer ${auth.token}`
    }

    try {
      return await $fetch<T>(`${config.public.apiBase}${path}`, {
        method: options.method || 'GET',
        body: options.body,
        query: options.query,
        headers,
      })
    } catch (err: any) {
      const status = err?.statusCode || err?.response?.status
      // Attempt silent refresh on 401 if we have a refresh token
      if (status === 401 && !options.skipAuth && auth.refreshToken && !path.includes('/auth/')) {
        const refreshed = await auth.tryRefresh()
        if (refreshed && auth.token) {
          headers.Authorization = `Bearer ${auth.token}`
          return await $fetch<T>(`${config.public.apiBase}${path}`, {
            method: options.method || 'GET',
            body: options.body,
            query: options.query,
            headers,
          })
        }
        await auth.clearSession()
        await router.push('/login?expired=1')
      }
      throw err
    }
  }

  return { request }
}
