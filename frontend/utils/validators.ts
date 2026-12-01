export type ValidationRule = (value: any) => string | null

export const required = (label = 'This field'): ValidationRule => (v) => {
  if (v === null || v === undefined || String(v).trim() === '') {
    return `${label} is required.`
  }
  return null
}

export const minLen = (min: number, label = 'This field'): ValidationRule => (v) => {
  if (String(v || '').trim().length < min) {
    return `${label} must be at least ${min} characters.`
  }
  return null
}

export const maxLen = (max: number, label = 'This field'): ValidationRule => (v) => {
  if (String(v || '').trim().length > max) {
    return `${label} must be at most ${max} characters.`
  }
  return null
}

export const emailRule: ValidationRule = (v) => {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim())) {
    return 'Enter a valid email address, e.g. name@example.com.'
  }
  return null
}

export const passwordRule: ValidationRule = (v) => {
  const s = String(v || '')
  if (s.length < 8) return 'Password must be at least 8 characters.'
  if (!/[A-Z]/.test(s)) return 'Password needs at least one uppercase letter.'
  if (!/[0-9]/.test(s)) return 'Password needs at least one number.'
  return null
}

export const scoreRange = (max: number): ValidationRule => (v) => {
  const n = Number(v)
  if (v === '' || v === null || Number.isNaN(n) || !Number.isInteger(n) || n < 0 || n > max) {
    return `Score must be a whole number between 0 and ${max}.`
  }
  return null
}
