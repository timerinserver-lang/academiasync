import { ref } from 'vue'

export interface ToastItem {
  id: number
  type: 'success' | 'error' | 'warning' | 'info'
  message: string
}

const toasts = ref<ToastItem[]>([])
let seq = 0

export function useToast() {
  function show(message: string, type: ToastItem['type'] = 'success', durationMs = 3600) {
    const id = ++seq
    toasts.value.push({ id, type, message })
    if (import.meta.client) {
      setTimeout(() => dismiss(id), durationMs)
    }
  }

  function dismiss(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }

  return {
    toasts,
    show,
    dismiss,
    success: (msg: string) => show(msg, 'success'),
    error: (msg: string) => show(msg, 'error', 4800),
    warning: (msg: string) => show(msg, 'warning', 4200),
    info: (msg: string) => show(msg, 'info'),
  }
}
