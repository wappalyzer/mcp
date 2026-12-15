'use strict'

const http = require('node:http')

function createJsonResponse(body, {
  headers = {},
  status = 200,
} = {}) {
  return {
    body: JSON.stringify(body),
    headers: {
      'content-type': 'application/json',
      ...headers,
    },
    status,
  }
}

function readRequestBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = []

    request.on('data', (chunk) => chunks.push(chunk))
    request.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')

      if (!text) {
        resolve(null)
        return
      }

      try {
        resolve(JSON.parse(text))
      } catch {
        resolve(text)
      }
    })
    request.on('error', reject)
  })
}

async function startJsonServer(routes) {
  const calls = []

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1')
    const body = await readRequestBody(request)

    calls.push({
      body,
      headers: request.headers,
      method: request.method,
      pathname: url.pathname,
      searchParams: Object.fromEntries(url.searchParams.entries()),
    })

    const key = `${request.method} ${url.pathname}`
    const handler = routes[key]

    if (!handler) {
      response.writeHead(404, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ error: { code: 'not_found', message: 'Not found' } }))
      return
    }

    try {
      const result = await handler({
        call: calls[calls.length - 1],
        request,
        url,
      })

      response.writeHead(result.status || 200, result.headers || {})
      response.end(result.body || '')
    } catch (error) {
      response.writeHead(500, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ error: { code: 'internal_error', message: error.message } }))
    }
  })

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()

  return {
    baseUrl: `http://127.0.0.1:${address.port}/`,
    calls,
    close: async () =>
      new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error)
            return
          }

          resolve()
        })
      }),
  }
}

module.exports = {
  createJsonResponse,
  startJsonServer,
}
