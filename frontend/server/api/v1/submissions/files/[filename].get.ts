import { defineEventHandler, getQuery, getRouterParam, setHeader } from 'h3'
import { notFound } from '~/server/utils/auth'
import { getUploadedFile } from '~/server/utils/uploads'

export default defineEventHandler((event) => {
  const rawFilename = String(getRouterParam(event, 'filename') || '')
  const query = getQuery(event)
  const isDownload = query.download === '1' || query.download === 'true'
  const requestedName = query.name ? String(query.name) : ''

  const stored = getUploadedFile(rawFilename)
  if (!stored) {
    throw notFound('Uploaded file not found.')
  }

  const cleanName = (requestedName || stored.fileName).replace(/["\r\n]/g, '_')
  setHeader(event, 'Content-Type', stored.mimeType)
  setHeader(event, 'Cross-Origin-Resource-Policy', 'cross-origin')
  setHeader(
    event,
    'Content-Disposition',
    `${isDownload ? 'attachment' : 'inline'}; filename="${cleanName}"`
  )
  return stored.data
})
