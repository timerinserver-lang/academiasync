import { defineEventHandler } from 'h3'

export default defineEventHandler(() => {
  const raw = process.env.ALLOWED_STUDENT_EMAIL_DOMAINS || ''
  const allowed_email_domains = raw
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean)

  return {
    allowed_email_domains,
    student_id_required: true,
  }
})
