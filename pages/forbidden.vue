<script setup lang="ts">
definePageMeta({ middleware: ['auth'] })
</script>

<template>
  <div class="card text-center py-8">
    <span class="badge badge-danger mb-3">403 Forbidden</span>
    <h1>Access Denied</h1>
    <p class="text-muted mt-2 mb-6">
      Your role does not have permission to view this resource.
    </p>
    <NuxtLink to="/dashboard" class="btn btn-primary">Return to Dashboard</NuxtLink>
  </div>
</template>

<style scoped>
.text-center { text-align: center; }
.py-8 { padding: 3rem 1.5rem; }
</style>
