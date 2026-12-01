<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    type?: 'error' | 'success' | 'warning' | 'info'
    title?: string
    messages: string | string[]
  }>(),
  { type: 'error', title: '' }
)

const items = computed(() =>
  Array.isArray(props.messages) ? props.messages.filter(Boolean) : props.messages ? [props.messages] : []
)
</script>

<template>
  <div
    v-if="items.length"
    class="alert-banner"
    :class="`alert-${type}`"
    :role="type === 'error' ? 'alert' : 'status'"
  >
    <div class="alert-content">
      <strong v-if="title" class="alert-title">{{ title }}</strong>
      <p v-if="items.length === 1">{{ items[0] }}</p>
      <ul v-else class="alert-list">
        <li v-for="(msg, i) in items" :key="i">{{ msg }}</li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.alert-banner {
  padding: 0.85rem 1rem;
  border-radius: var(--radius-md);
  border: 1px solid transparent;
  font-size: 0.9rem;
  margin-bottom: 1rem;
}
.alert-title {
  display: block;
  margin-bottom: 0.2rem;
}
.alert-list {
  margin: 0.25rem 0 0 1.15rem;
  padding: 0;
}
.alert-error {
  background: var(--danger-bg);
  color: var(--danger-text);
  border-color: var(--danger-border);
}
.alert-success {
  background: var(--success-bg);
  color: var(--success-text);
  border-color: var(--success-border);
}
.alert-warning {
  background: var(--warning-bg);
  color: var(--warning-text);
  border-color: var(--warning-border);
}
.alert-info {
  background: var(--info-bg);
  color: var(--info-text);
  border-color: var(--info-border);
}
</style>
