'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { McpError } = require('@modelcontextprotocol/sdk/types.js')

const { loadConfig } = require('../lib/config')
const { UpstreamHttpError } = require('../lib/errors')
const { createHandlers, createServer } = require('../lib/server')

test('loadConfig defaults to Public API v3 and allows keyless startup', () => {
  const config = loadConfig({ env: {} })

  assert.equal(config.apiBaseUrl, 'https://api.wappalyzer.com/v3/')
  assert.equal(config.apiKey, null)
  assert.equal(config.httpTimeoutMs, 30000)
})

test('createServer wires all v3 tools and resources without throwing', () => {
  const fakeClient = {}
  const { server } = createServer(
    {
      apiBaseUrl: 'https://api.wappalyzer.com/v3/',
      apiKey: null,
      httpTimeoutMs: 30000,
      metadataBaseUrl: 'https://api.wappalyzer.com/v3/',
    },
    { client: fakeClient }
  )

  assert.ok(server)
})

test('lookup_sites accepts single url or targets array and validates sets', async () => {
  let received = null
  const handlers = createHandlers({
    lookupSites: async (input) => {
      received = input
      return { data: { items: [] }, meta: { costCredits: 0 }, status: 200 }
    },
  })

  const ok = await handlers.lookupSites({
    sets: ['company', 'signals'],
    url: 'https://store.example',
  })

  assert.equal(ok.isError, undefined)
  assert.deepEqual(received.targets, ['https://store.example/'])
  assert.deepEqual(received.sets, ['company', 'signals'])

  const bad = await handlers.lookupSites({
    sets: ['bad-set'],
    targets: ['https://store.example'],
  })

  assert.equal(bad.isError, true)
  assert.equal(bad.structuredContent.error.type, 'InputValidationError')
  assert.match(bad.structuredContent.error.message, /unsupported value/)
})

test('get_order validates orderId and orderToken formats', async () => {
  const handlers = createHandlers({
    getOrder: async () => {
      throw new Error('should not reach upstream')
    },
  })

  const bad = await handlers.getOrder({
    orderId: 'bad_id',
    orderToken: 'ordtok_12345678',
  })

  assert.equal(bad.isError, true)
  assert.equal(bad.structuredContent.error.type, 'InputValidationError')
})

test('catalog resources are returned as JSON content blocks and propagate upstream errors', async () => {
  const handlers = createHandlers({
    listCategories: async () => ({
      data: { items: [{ id: 6, name: 'Ecommerce', slug: 'ecommerce' }] },
      meta: {},
      status: 200,
    }),
    listTechnologies: async () => {
      throw new UpstreamHttpError('Unavailable', {
        body: { error: { code: 'service_unavailable', message: 'Unavailable' } },
        code: 'service_unavailable',
        status: 503,
      })
    },
  })

  const cats = await handlers.readCategories()

  assert.equal(cats.contents[0].uri, 'wappalyzer://categories')
  assert.match(cats.contents[0].text, /ecommerce/)

  await assert.rejects(
    () => handlers.readTechnologies(),
    (error) => {
      assert.ok(error instanceof McpError)
      assert.equal(error.data.status, 503)
      assert.equal(error.data.code, 'service_unavailable')
      return true
    }
  )
})
