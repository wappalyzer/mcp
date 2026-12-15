'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { loadConfig } = require('../lib/config')
const { WappalyzerClient } = require('../lib/http-client')

test('live smoke (keyless v3): catalog, quote, sandbox lookup, audience count, 422 typo, and 402 Checkout + order poll', async () => {
  const config = loadConfig({ env: {} })
  const client = new WappalyzerClient(config)

  const techs = await client.listTechnologies({ limit: 3, query: 'shop' })
  assert.equal(techs.status, 200)
  assert.ok(Array.isArray(techs.data.items) && techs.data.items.length > 0)
  assert.equal(typeof techs.data.items[0].hostsCount, 'number')

  const cats = await client.listCategories()
  assert.equal(cats.status, 200)
  assert.ok(Array.isArray(cats.data.items) && cats.data.items.length > 0)

  const quote = await client.quoteOperation({ count: 50, operation: 'export' })
  assert.equal(quote.status, 200)
  assert.equal(quote.data.usdCents, 1400)

  const sandbox = await client.lookupSites({ targets: ['https://store.example'] })
  assert.equal(sandbox.status, 200)
  assert.equal(sandbox.data.items[0].status, 'ok')
  assert.equal(sandbox.data.items[0].company.type, 'Private')

  const count = await client.queryAudience({
    filters: {
      groups: [
        {
          mode: 'all',
          rules: [
            { field: 'technology', mode: 'any', values: ['shopify'] },
            { field: 'country', mode: 'any', values: ['AU'] },
          ],
        },
      ],
    },
    mode: 'count',
  })
  assert.equal(count.status, 200)
  assert.ok(count.data.total > 0)

  await assert.rejects(
    () =>
      client.queryAudience({
        filters: {
          groups: [{ mode: 'all', rules: [{ field: 'technology', mode: 'any', values: ['shopfy'] }] }],
        },
        mode: 'count',
      }),
    (error) => {
      assert.equal(error.status, 422)
      assert.equal(error.code, 'unknown_technology')
      return true
    }
  )

  const exp = await client.createExport({
    filters: {
      groups: [{ mode: 'all', rules: [{ field: 'technology', mode: 'any', values: ['shopify'] }] }],
    },
    format: 'csv',
    limit: 50,
  })
  assert.equal(exp.status, 402)
  assert.equal(exp.data.paymentRequired, true)
  assert.equal(exp.data.amountUsdCents, 1400)
  assert.ok(exp.data.checkoutUrl.startsWith('https://billing.wappalyzer.com/'))
  assert.ok(exp.data.orderId.startsWith('ord_'))

  const polled = await client.getOrder({
    orderId: exp.data.orderId,
    orderToken: exp.data.orderToken,
  })
  assert.equal(polled.status, 200)
  assert.equal(polled.data.status, 'awaiting_payment')
})

test('live smoke: invalid Bearer API key returns 401 from credits balance', async () => {
  const client = new WappalyzerClient({
    apiBaseUrl: 'https://api.wappalyzer.com/v3/',
    apiKey: 'invalid-key',
    httpTimeoutMs: 30000,
    metadataBaseUrl: 'https://api.wappalyzer.com/v3/',
  })

  await assert.rejects(
    () => client.getCreditBalance(),
    (error) => {
      assert.equal(error.status, 401)
      return true
    }
  )
})
