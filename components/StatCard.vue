<script setup lang="ts">
withDefaults(
  defineProps<{
    value: string | number
    label: string
    sublabel?: string
    tone?: 'brand' | 'accent' | 'success' | 'warning'
  }>(),
  { tone: 'brand', sublabel: '' }
)
</script>

<template>
  <div class="stat-card" :class="`tone-${tone}`">
    <div class="stat-bar" aria-hidden="true" />
    <div class="stat-value">{{ value }}</div>
    <div class="stat-label">{{ label }}</div>
    <div v-if="sublabel" class="stat-sub">{{ sublabel }}</div>
  </div>
</template>

<style scoped>
.stat-card {
  position: relative;
  background: var(--bg-surface);
  border: 1px solid rgba(148, 163, 184, 0.36);
  border-radius: var(--radius-lg);
  padding: 1.15rem 1.25rem;
  box-shadow: 0 2px 8px -2px rgba(15, 23, 42, 0.08), 0 1px 3px rgba(15, 23, 42, 0.04);
  overflow: hidden;
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}
.stat-card:hover {
  transform: translateY(-3px);
  box-shadow: var(--shadow-md);
  border-color: var(--brand-100);
}
.stat-bar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
}
.tone-brand .stat-bar { background: linear-gradient(90deg, var(--brand-700), var(--brand-500)); }
.tone-accent .stat-bar { background: linear-gradient(90deg, var(--accent-700), var(--accent-500)); }
.tone-success .stat-bar { background: linear-gradient(90deg, #059669, #10b981); }
.tone-warning .stat-bar { background: linear-gradient(90deg, #d97706, #f59e0b); }

.stat-value {
  font-family: var(--font-display);
  font-size: 1.85rem;
  font-weight: 800;
  line-height: 1.15;
  color: var(--brand-900);
}
.tone-accent .stat-value { color: var(--accent-700); }
.tone-success .stat-value { color: var(--success-text); }
.tone-warning .stat-value { color: var(--warning-text); }

.stat-label {
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--text-secondary);
  margin-top: 0.25rem;
}
.stat-sub {
  font-size: 0.78rem;
  color: var(--text-muted);
  margin-top: 0.2rem;
}
</style>
