import path from 'node:path'
import { defineEventHandler, readMultipartFormData } from 'h3'
import { badRequest } from '~/server/utils/auth'
import { saveUploadedFile } from '~/server/utils/uploads'

const MAX_PROOF_BYTES = 10 * 1024 * 1024 // 10 MB
const ALLOWED_PROOF_EXTS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp'])

export default defineEventHandler(async (event) => {
  const formData = await readMultipartFormData(event)
  if (!formData || !formData.length) {
    throw badRequest('No file uploaded. Attach a PDF or image using field "file".')
  }

  const part = formData.find((p) => p.name === 'file' && p.data && p.filename)
  if (!part || !part.filename) {
    throw badRequest('Missing "file" field in multipart upload.')
  }

  const ext = path.extname(part.filename).toLowerCase()
  if (!ALLOWED_PROOF_EXTS.has(ext)) {
    throw badRequest('Verification proof must be a PDF or image file (PDF, PNG, JPG, JPEG, WEBP).')
  }
  if (part.data.length > MAX_PROOF_BYTES) {
    throw badRequest('Verification proof exceeds the 10 MB upload limit.')
  }

  return saveUploadedFile(part.filename, part.type || '', Buffer.from(part.data))
})
