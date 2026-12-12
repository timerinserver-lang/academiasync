import { hydrateDb, persistDb } from '~/server/utils/db'

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('request', async (event) => {
    if (!event.path.startsWith('/api/v1/')) return
    await hydrateDb()
  })

  nitroApp.hooks.hook('beforeResponse', async (event) => {
    if (!event.path.startsWith('/api/v1/')) return
    if (!MUTATING_METHODS.has(event.method)) return
    const status = event.node.res.statusCode || 200
    if (status >= 400) return
    await persistDb()
  })
})
