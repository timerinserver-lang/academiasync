<script setup lang="ts">
const { toasts, dismiss } = useToast()
</script>

<template>
  <Teleport to="body">
    <div class="toast-stack" aria-live="polite" aria-atomic="true">
      <div
        v-for="t in toasts"
        :key="t.id"
        class="toast-item"
        :class="`toast-${t.type}`"
        role="status"
      >
        <span class="toast-dot" aria-hidden="true" />
        <span class="toast-msg">{{ t.message }}</span>
        <button type="button" class="toast-close" aria-label="Dismiss notification" @click="dismiss(t.id)">
          ✕
        </button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-stack {
  position: fixed;
  right: 1.25rem;
  bottom: 1.25rem;
  z-index: 200;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  max-width: 390px;
  width: calc(100vw - 2.5rem);
}
.toast-item {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.85rem 1rem;
  border-radius: var(--radius-md);
  border: 1px solid transparent;
  box-shadow: var(--shadow-lg);
  font-size: 0.88rem;
  font-weight: 600;
  animation: toastIn 0.22s ease-out both;
}
@keyframes toastIn {
  from { opacity: 0; transform: translateY(10px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
.toast-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: currentColor;
  flex-shrink: 0;
}
.toast-msg {
  flex: 1;
}
.toast-close {
  border: none;
  background: transparent;
  color: inherit;
  opacity: 0.7;
  cursor: pointer;
  font-size: 0.9rem;
  padding: 0.15rem 0.3rem;
}
.toast-close:hover { opacity: 1; }
.toast-success { background: var(--success-bg); color: var(--success-text); border-color: var(--success-border); }
.toast-error { background: var(--danger-bg); color: var(--danger-text); border-color: var(--danger-border); }
.toast-warning { background: var(--warning-bg); color: var(--warning-text); border-color: var(--warning-border); }
.toast-info { background: var(--info-bg); color: var(--info-text); border-color: var(--info-border); }
</style>
