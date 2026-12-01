<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: 'cards' | 'stats' | 'rows'
    count?: number
  }>(),
  { variant: 'cards', count: 3 }
)
</script>

<template>
  <div role="status" aria-label="Loading content">
    <div v-if="variant === 'stats'" class="stats-grid">
      <div v-for="n in count" :key="n" class="skel-box skel-stat" />
    </div>
    <div v-else-if="variant === 'cards'" class="cards-grid">
      <div v-for="n in count" :key="n" class="skel-card">
        <div class="skel-box skel-banner" />
        <div class="skel-body">
          <div class="skel-box skel-line w-60" />
          <div class="skel-box skel-line w-90" />
          <div class="skel-box skel-line w-40" />
        </div>
      </div>
    </div>
    <div v-else class="stack">
      <div v-for="n in count" :key="n" class="skel-box skel-row" />
    </div>
  </div>
</template>

<style scoped>
.skel-box {
  background: linear-gradient(90deg, var(--bg-muted) 25%, var(--border-subtle) 50%, var(--bg-muted) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.35s infinite ease-in-out;
  border-radius: var(--radius-md);
}
@keyframes shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
.skel-stat { height: 108px; }
.skel-row { height: 74px; }
.skel-card {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  overflow: hidden;
}
.skel-banner { height: 118px; border-radius: 0; }
.skel-body { padding: 1rem; display: flex; flex-direction: column; gap: 0.6rem; }
.skel-line { height: 14px; border-radius: 6px; }
.w-90 { width: 90%; }
.w-60 { width: 60%; }
.w-40 { width: 40%; }
</style>
