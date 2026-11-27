<script setup lang="ts">
withDefaults(defineProps<{ message?: string }>(), { message: 'Loading data...' })
</script>

<template>
  <div class="loading-box" role="status" aria-live="polite">
    <span class="spinner" aria-hidden="true" />
    <span>{{ message }}</span>
  </div>
</template>

<style scoped>
.loading-box {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 2.5rem 1rem;
  color: var(--text-secondary);
  font-weight: 500;
}
.spinner {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 3px solid var(--brand-100);
  border-top-color: var(--accent-600);
  animation: spin 0.75s linear infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>
