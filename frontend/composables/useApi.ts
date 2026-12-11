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

  async function uploadFile(file: File): Promise<{
    file_name: string
    file_url: string
    file_type: string
    size: number
  }> {
    const formData = new FormData()
    formData.append('file', file)
    return await request('/submissions/upload', {
      method: 'POST',
      body: formData,
    })
  }

  function resolveFileUrl(
    fileUrl: string,
    opts: { download?: boolean; name?: string } = {}
  ): string {
    if (!fileUrl) return '#'
    if (isUploadedLocalFileUrl(fileUrl) || fileUrl.startsWith('/api/v1')) {
      let url = fileUrl
      if (fileUrl.startsWith('/api/v1')) {
        const apiBase = String(config.public.apiBase || '/api/v1').replace(/\/$/, '')
        const suffix = fileUrl.slice('/api/v1'.length)
        url = `${apiBase}${suffix}`
      }
      const params: string[] = []
      if (opts.download) params.push('download=1')
      if (opts.name) params.push(`name=${encodeURIComponent(opts.name)}`)
      if (params.length) {
        url += (url.includes('?') ? '&' : '?') + params.join('&')
      }
      return url
    }
    const cleanExternal = normalizeExternalUrl(fileUrl)
    return cleanExternal || '#'
  }

  return { request, uploadFile, resolveFileUrl }
}
