<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'

const auth = useAuthStore()
await navigateTo(auth.isAuthenticated ? '/dashboard' : '/login', { replace: true })
</script>

<template>
  <LoadingState message="Redirecting..." />
</template>
