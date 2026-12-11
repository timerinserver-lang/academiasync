import { defineEventHandler, readMultipartFormData } from 'h3'
import { requireAuth, badRequest } from '~/server/utils/auth'
import { saveUploadedFile } from '~/server/utils/uploads'

const MAX_FILE_BYTES = 25 * 1024 * 1024 // 25 MB

export default defineEventHandler(async (event) => {
  requireAuth(event)
  const formData = await readMultipartFormData(event)
  if (!formData || !formData.length) {
    throw badRequest('No file uploaded. Please select a file.')
  }

  const fileParts = formData.filter(
    (p) => (p.name === 'file' || p.name === 'files') && p.data && p.filename
  )
  if (fileParts.length === 0) {
    throw badRequest('Missing "file" or "files" field in multipart upload.')
  }

  const uploaded = []
  for (const part of fileParts) {
    if (part.data.length > MAX_FILE_BYTES) {
      throw badRequest(`"${part.filename}" exceeds the 25 MB upload limit.`)
    }
    uploaded.push(
      saveUploadedFile(
        part.filename || 'submission-file.bin',
        part.type || '',
        Buffer.from(part.data)
      )
    )
  }

  if (uploaded.length === 1) {
    return uploaded[0]
  }
  return { files: uploaded }
})
