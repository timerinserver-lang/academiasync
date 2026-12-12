import { defineEventHandler, getRequestURL, setResponseHeader } from 'h3'
import { buildOpenApiSpec } from '~/server/utils/openapi'

export default defineEventHandler((event) => {
  const origin = getRequestURL(event).origin
  setResponseHeader(event, 'content-type', 'application/json; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'no-store')
  return buildOpenApiSpec(origin)
})
