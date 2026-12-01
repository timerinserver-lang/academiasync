import { reactive } from 'vue'
import type { ValidationRule } from '~/utils/validators'

export function useFormValidation<T extends Record<string, any>>(
  values: T,
  rules: Partial<Record<keyof T, ValidationRule[]>>
) {
  const errors = reactive<Record<string, string | null>>({})

  function validateField(field: keyof T): boolean {
    const fieldRules = rules[field] || []
    for (const rule of fieldRules) {
      const msg = rule(values[field])
      if (msg) {
        errors[String(field)] = msg
        return false
      }
    }
    errors[String(field)] = null
    return true
  }

  function validateAll(): boolean {
    let valid = true
    let firstInvalid: string | null = null
    for (const key of Object.keys(rules) as (keyof T)[]) {
      const ok = validateField(key)
      if (!ok) {
        valid = false
        if (!firstInvalid) firstInvalid = String(key)
      }
    }
    if (firstInvalid && import.meta.client) {
      const el = document.querySelector(`[name="${firstInvalid}"], #field-${firstInvalid}`) as HTMLElement | null
      el?.focus()
    }
    return valid
  }

  function clearErrors() {
    for (const key of Object.keys(errors)) {
      errors[key] = null
    }
  }

  return { errors, validateField, validateAll, clearErrors }
}
