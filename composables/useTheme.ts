import { ref } from 'vue'

const theme = ref<'light' | 'dark'>('light')
let initialized = false

export function useTheme() {
  function apply(next: 'light' | 'dark') {
    theme.value = next
    if (import.meta.client) {
      document.documentElement.setAttribute('data-theme', next)
      try {
        localStorage.setItem('academiasync_theme', next)
      } catch {}
    }
  }

  function init() {
    if (initialized || !import.meta.client) return
    initialized = true
    try {
      const saved = localStorage.getItem('academiasync_theme')
      if (saved === 'dark' || saved === 'light') {
        apply(saved)
        return
      }
    } catch {}
    apply('light')
  }

  function toggle() {
    apply(theme.value === 'dark' ? 'light' : 'dark')
  }

  return { theme, init, toggle }
}
