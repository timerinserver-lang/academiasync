<script setup lang="ts">
withDefaults(
  defineProps<{
    value: string | number
    label: string
    sublabel?: string
    tone?: 'brand' | 'accent' | 'success' | 'warning' | 'info'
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
  border-radius: 16px;
  padding: 1.2rem 1.35rem;
  box-shadow: 0 2px 10px -2px rgba(15, 23, 42, 0.06), 0 1px 3px rgba(15, 23, 42, 0.04);
  overflow: hidden;
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}
.stat-card:hover {
  transform: translateY(-3px);
  box-shadow: var(--shadow-md);
}
.stat-bar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3.5px;
}

.tone-brand {
  background: #f5f3ff;
  border-color: #ddd6fe;
}
.tone-brand .stat-bar { background: linear-gradient(90deg, #6366f1, #818cf8); }
.tone-brand .stat-value { color: #5b5be6; }
.tone-brand .stat-label { color: #4338ca; }
.tone-brand .stat-sub { color: #6366f1; opacity: 0.85; }

.tone-warning {
  background: #fffbeb;
  border-color: #fde68a;
}
.tone-warning .stat-bar { background: linear-gradient(90deg, #d97706, #f59e0b); }
.tone-warning .stat-value { color: #d97706; }
.tone-warning .stat-label { color: #b45309; }
.tone-warning .stat-sub { color: #b45309; opacity: 0.85; }

.tone-success {
  background: #ecfdf5;
  border-color: #a7f3d0;
}
.tone-success .stat-bar { background: linear-gradient(90deg, #059669, #10b981); }
.tone-success .stat-value { color: #10b981; }
.tone-success .stat-label { color: #047857; }
.tone-success .stat-sub { color: #059669; opacity: 0.85; }

.tone-accent,
.tone-info {
  background: #f0f9ff;
  border-color: #bae6fd;
}
.tone-accent .stat-bar,
.tone-info .stat-bar { background: linear-gradient(90deg, #0284c7, #06b6d4); }
.tone-accent .stat-value,
.tone-info .stat-value { color: #0284c7; }
.tone-accent .stat-label,
.tone-info .stat-label { color: #0369a1; }
.tone-accent .stat-sub,
.tone-info .stat-sub { color: #0284c7; opacity: 0.85; }

:global([data-theme='dark']) .tone-brand {
  background: rgba(99, 102, 241, 0.14);
  border-color: rgba(129, 140, 248, 0.35);
}
:global([data-theme='dark']) .tone-brand .stat-value,
:global([data-theme='dark']) .tone-brand .stat-label,
:global([data-theme='dark']) .tone-brand .stat-sub { color: #c7d2fe; }

:global([data-theme='dark']) .tone-warning {
  background: rgba(245, 158, 11, 0.14);
  border-color: rgba(251, 191, 36, 0.35);
}
:global([data-theme='dark']) .tone-warning .stat-value,
:global([data-theme='dark']) .tone-warning .stat-label,
:global([data-theme='dark']) .tone-warning .stat-sub { color: #fde68a; }

:global([data-theme='dark']) .tone-success {
  background: rgba(16, 185, 129, 0.14);
  border-color: rgba(52, 211, 153, 0.35);
}
:global([data-theme='dark']) .tone-success .stat-value,
:global([data-theme='dark']) .tone-success .stat-label,
:global([data-theme='dark']) .tone-success .stat-sub { color: #a7f3d0; }

:global([data-theme='dark']) .tone-accent,
:global([data-theme='dark']) .tone-info {
  background: rgba(14, 165, 233, 0.14);
  border-color: rgba(56, 189, 248, 0.35);
}
:global([data-theme='dark']) .tone-accent .stat-value,
:global([data-theme='dark']) .tone-accent .stat-label,
:global([data-theme='dark']) .tone-accent .stat-sub,
:global([data-theme='dark']) .tone-info .stat-value,
:global([data-theme='dark']) .tone-info .stat-label,
:global([data-theme='dark']) .tone-info .stat-sub { color: #bae6fd; }

.stat-value {
  font-family: var(--font-display);
  font-size: 1.9rem;
  font-weight: 800;
  line-height: 1.15;
  color: var(--brand-900);
}

.stat-label {
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--text-secondary);
  margin-top: 0.3rem;
}
.stat-sub {
  font-size: 0.78rem;
  color: var(--text-muted);
  margin-top: 0.2rem;
}
</style>
