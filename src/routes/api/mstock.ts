import { createFileRoute } from '@tanstack/react-router'
import { getStore } from '@netlify/blobs'

export const Route = createFileRoute('/api/mstock')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url)
        const date = url.searchParams.get('date')
        const view = url.searchParams.get('view') ?? 'latest' // 'latest' | 'today'

        try {
          const store = getStore('mstock-data')
          let key: string

          if (view === 'today') {
            const dateKey = date ?? new Date().toISOString().split('T')[0]
            key = `today/${dateKey}`
          } else {
            key = 'latest'
          }

          const data = await store.get(key, { type: 'json' })

          if (!data) {
            return Response.json({ configured: false, data: null })
          }

          return Response.json({ configured: true, data })
        } catch (err) {
          console.error('[api/mstock] Error reading store:', err)
          return Response.json({ configured: false, data: null, error: String(err) }, { status: 500 })
        }
      },
    },
  },
})
