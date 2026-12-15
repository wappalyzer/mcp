'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const {
  WappalyzerClient,
  parseResponseMeta,
} = require('../lib/http-client')
const { UpstreamHttpError } = require('../lib/errors')
const { createJsonResponse, startJsonServer } = require('./helpers')

test('parseResponseMeta extracts v3 credit, request-id, and rate-limit headers', () => {
  const headers = new Headers({
    'ratelimit-limit': '10',
    'ratelimit-remaining': '9',
    'ratelimit-reset': '1',
    'wappalyzer-cost-credits': '2',
    'wappalyzer-credits-remaining': '98',
    'wappalyzer-receipt-id': 'rcpt_123',
    'wappalyzer-replayed': 'true',
    'wappalyzer-request-id': 'req_abc',
  })

  assert.deepEqual(parseResponseMeta(headers), {
    costCredits: 2,
    costUsdCents: null,
    creditsRemaining: 98,
    rateLimitLimit: 10,
    rateLimitRemaining: 9,
    rateLimitReset: 1,
    receiptId: 'rcpt_123',
    replayed: true,
    requestId: 'req_abc',
  })
})

test('lookupSites sends Bearer auth, Idempotency-Key, and v3 JSON payload', async () => {
  const server = await startJsonServer({
    'POST /lookups': ({ call }) =>
      createJsonResponse(
        {
          items: [
            {
              creditsCharged: 1,
              host: 'example.com',
              status: 'ok',
              target: 'https://example.com',
              technologies: [{ name: 'Shopify', slug: 'shopify' }],
            },
          ],
        },
        {
          headers: {
            'wappalyzer-cost-credits': '1',
            'wappalyzer-credits-remaining': '42',
            'wappalyzer-request-id': 'req_123',
          },
        }
      ),
  })

  const client = new WappalyzerClient({
    apiBaseUrl: server.baseUrl,
    apiKey: 'w5live_secret',
    httpTimeoutMs: 1000,
    metadataBaseUrl: server.baseUrl,
  })

  try {
    const result = await client.lookupSites({
      mode: 'stored',
      sets: ['company'],
      targets: ['https://example.com'],
    })

    assert.equal(result.status, 200)
    assert.equal(result.meta.costCredits, 1)
    assert.equal(result.meta.creditsRemaining, 42)
    assert.equal(result.meta.requestId, 'req_123')
    assert.equal(result.data.items[0].host, 'example.com')

    assert.equal(server.calls[0].headers.authorization, 'Bearer w5live_secret')
    assert.equal(server.calls[0].headers['x-api-key'], undefined)
    assert.ok(server.calls[0].headers['idempotency-key'])
    assert.deepEqual(server.calls[0].body, {
      mode: 'stored',
      sets: ['company'],
      targets: ['https://example.com'],
    })
  } finally {
    await server.close()
  }
})

test('createExport without an API key returns a structured 402 Checkout challenge and getOrder polls with orderToken', async () => {
  const server = await startJsonServer({
    'GET /orders/ord_guest_1': ({ call }) => {
      assert.equal(call.headers.authorization, 'Bearer ordtok_secret_12345')
      return createJsonResponse({
        amountUsdCents: 1400,
        downloadUrl: 'https://downloads.wappalyzer.com/export.csv',
        orderId: 'ord_guest_1',
        status: 'completed',
      })
    },
    'POST /exports': ({ call }) => {
      assert.equal(call.headers.authorization, undefined)
      assert.equal(call.body.limit, 50)
      return createJsonResponse(
        {
          error: {
            amountUsdCents: 1400,
            code: 'payment_required',
            currency: 'usd',
            expiresAt: '2026-12-16T00:15:00Z',
            message: 'Payment required.',
            paymentMethods: {
              checkoutUrl: 'https://billing.wappalyzer.com/c/pay/cs_1',
              orderPollUrl: 'https://api.wappalyzer.com/v3/orders/ord_guest_1',
              orderToken: 'ordtok_secret_12345',
            },
            quoteId: 'qt_12345678',
          },
        },
        { status: 402 }
      )
    },
  })

  const client = new WappalyzerClient({
    apiBaseUrl: server.baseUrl,
    apiKey: null,
    httpTimeoutMs: 1000,
    metadataBaseUrl: server.baseUrl,
  })

  try {
    const created = await client.createExport({
      filters: {
        groups: [{ mode: 'all', rules: [{ field: 'technology', mode: 'any', values: ['shopify'] }] }],
      },
      format: 'csv',
      limit: 50,
    })

    assert.equal(created.status, 402)
    assert.equal(created.data.paymentRequired, true)
    assert.equal(created.data.orderId, 'ord_guest_1')
    assert.equal(created.data.orderToken, 'ordtok_secret_12345')
    assert.equal(created.data.checkoutUrl, 'https://billing.wappalyzer.com/c/pay/cs_1')

    const polled = await client.getOrder({
      orderId: created.data.orderId,
      orderToken: created.data.orderToken,
    })

    assert.equal(polled.status, 200)
    assert.equal(polled.data.status, 'completed')
    assert.equal(polled.data.downloadUrl, 'https://downloads.wappalyzer.com/export.csv')
  } finally {
    await server.close()
  }
})

test('listSubdomains uses v3 path and cursor pagination', async () => {
  const server = await startJsonServer({
    'GET /domains/example.com/subdomains': () =>
      createJsonResponse({
        domain: 'example.com',
        hasMore: false,
        items: [{ host: 'shop.example.com' }],
        nextCursor: null,
      }),
  })

  const client = new WappalyzerClient({
    apiBaseUrl: server.baseUrl,
    apiKey: 'secret',
    httpTimeoutMs: 1000,
    metadataBaseUrl: server.baseUrl,
  })

  try {
    const result = await client.listSubdomains({
      cursor: 'cur_abc',
      domain: 'example.com',
      limit: 20,
    })

    assert.equal(server.calls[0].searchParams.cursor, 'cur_abc')
    assert.equal(server.calls[0].searchParams.limit, '20')
    assert.equal(result.data.domain, 'example.com')
  } finally {
    await server.close()
  }
})

test('catalog requests are cached for five minutes and never send the API key', async () => {
  let hitCount = 0

  const server = await startJsonServer({
    'GET /categories': () => {
      hitCount += 1
      return createJsonResponse({ items: [{ id: 6, name: 'Ecommerce', slug: 'ecommerce' }] })
    },
  })

  const client = new WappalyzerClient(
    {
      apiBaseUrl: server.baseUrl,
      apiKey: 'secret',
      httpTimeoutMs: 1000,
      metadataBaseUrl: server.baseUrl,
    },
    { now: () => 1000 }
  )

  try {
    const first = await client.listCategories()
    const second = await client.listCategories()

    assert.deepEqual(first.data, { items: [{ id: 6, name: 'Ecommerce', slug: 'ecommerce' }] })
    assert.deepEqual(second.data, first.data)
    assert.equal(hitCount, 1)
    assert.equal(server.calls[0].headers.authorization, undefined)
  } finally {
    await server.close()
  }
})

test('v3 error envelopes are mapped into UpstreamHttpError with code, requestId, and retry-after', async () => {
  const server = await startJsonServer({
    'POST /audiences/query': () =>
      createJsonResponse(
        {
          error: {
            code: 'unknown_technology',
            field: 'filters.groups.rules.values',
            message: 'Unknown technology "shopfy".',
            requestId: 'req_422',
            suggestions: ['Shopify'],
          },
        },
        { status: 422 }
      ),
  })

  const client = new WappalyzerClient({
    apiBaseUrl: server.baseUrl,
    apiKey: 'secret',
    httpTimeoutMs: 1000,
    metadataBaseUrl: server.baseUrl,
  })

  try {
    await assert.rejects(
      () =>
        client.queryAudience({
          filters: { groups: [{ mode: 'all', rules: [{ field: 'technology', mode: 'any', values: ['shopfy'] }] }] },
          mode: 'count',
        }),
      (error) => {
        assert.ok(error instanceof UpstreamHttpError)
        assert.equal(error.status, 422)
        assert.equal(error.code, 'unknown_technology')
        assert.equal(error.requestId, 'req_422')
        assert.deepEqual(error.body.error.suggestions, ['Shopify'])
        return true
      }
    )
  } finally {
    await server.close()
  }
})
