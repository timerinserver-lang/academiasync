import { useAuthStore } from '~/stores/auth'

export default defineNuxtRouteMiddleware((to) => {
  const auth = useAuthStore()
  if (!auth.isAuthenticated) {
    return navigateTo({ path: '/login', query: { redirect: to.fullPath } })
  }
  if (!auth.isVerified && to.path !== '/pending-verification') {
    return navigateTo('/pending-verification')
  }
  if (auth.isVerified && to.path === '/pending-verification') {
    return navigateTo('/dashboard')
  }
})
