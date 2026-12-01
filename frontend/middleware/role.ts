import { useAuthStore } from '~/stores/auth'
import type { Role } from '~/types'

export default defineNuxtRouteMiddleware((to) => {
  const auth = useAuthStore()
  const allowed = to.meta.roles as Role[] | undefined
  if (allowed && auth.role && !allowed.includes(auth.role)) {
    return navigateTo('/forbidden')
  }
})
