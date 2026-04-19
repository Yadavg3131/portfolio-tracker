import { createFileRoute } from '@tanstack/react-router'
import { getStore } from '@netlify/blobs'

export const Route = createFileRoute('/api/zerodha')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url)
        const date = url.searchParams.get('date')

        try {
          const store = getStore('zerodha-data')
          const key = date ? `history/${date}` : 'latest'
          const data = await store.get(key, { type: 'json' })

          if (!data) {
            return Response.json({ configured: false, data: null })
          }

          return Response.json({ configured: true, data })
        } catch (err) {
          console.error('[api/zerodha] Error reading store:', err)
          return Response.json({ configured: false, data: null, error: String(err) }, { status: 500 })
        }
      },
    },
  },
})
