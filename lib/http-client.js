'use strict'

const crypto = require('node:crypto')

const { METADATA_CACHE_TTL_MS } = require('./constants')
const { UpstreamHttpError } = require('./errors')

function parseJsonBody(text) {
  if (!text) {
    return null
  }

  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

function parseIntHeader(headers, name) {
  const raw = headers.get(name)

  if (raw == null || raw === '') {
    return null
  }

  const parsed = Number.parseInt(raw, 10)

  return Number.isNaN(parsed) ? null : parsed
}

function parseResponseMeta(headers) {
  const meta = {
    costCredits: parseIntHeader(headers, 'wappalyzer-cost-credits'),
    costUsdCents: parseIntHeader(headers, 'wappalyzer-cost-usd-cents'),
    creditsRemaining: parseIntHeader(headers, 'wappalyzer-credits-remaining'),
    rateLimitLimit: parseIntHeader(headers, 'ratelimit-limit'),
    rateLimitRemaining: parseIntHeader(headers, 'ratelimit-remaining'),
    rateLimitReset: parseIntHeader(headers, 'ratelimit-reset'),
    receiptId: headers.get('wappalyzer-receipt-id') || null,
    replayed: headers.get('wappalyzer-replayed') === 'true',
    requestId: headers.get('wappalyzer-request-id') || null,
  }

  return meta
}

function extractErrorDetails(status, body, statusText) {
  if (body && typeof body === 'object') {
    const inner = body.error && typeof body.error === 'object' ? body.error : body
    const code = typeof inner.code === 'string' ? inner.code : null
    const message =
      (typeof inner.message === 'string' && inner.message.trim()) ||
      (typeof body.error === 'string' && body.error.trim()) ||
      statusText ||
      `Upstream request failed with status ${status}`

    return {
      code,
      message,
      requestId: typeof inner.requestId === 'string' ? inner.requestId : null,
    }
  }

  if (typeof body === 'string' && body.trim()) {
    return { code: null, message: body, requestId: null }
  }

  return {
    code: null,
    message: statusText || `Upstream request failed with status ${status}`,
    requestId: null,
  }
}

function formatPaymentChallenge(body, meta) {
  const err = body && typeof body === 'object' && body.error && typeof body.error === 'object'
    ? body.error
    : {}
  const pm = err.paymentMethods && typeof err.paymentMethods === 'object'
    ? err.paymentMethods
    : {}
  const orderPollUrl = typeof pm.orderPollUrl === 'string' ? pm.orderPollUrl : null
  const orderId = orderPollUrl ? orderPollUrl.split('/').pop() : null

  return {
    amountUsdCents: err.amountUsdCents ?? null,
    checkoutUrl: pm.checkoutUrl || null,
    code: err.code || 'payment_required',
    currency: err.currency || 'usd',
    expiresAt: err.expiresAt || null,
    message: err.message || 'Payment required to complete this request.',
    meta,
    orderId,
    orderPollUrl,
    orderToken: pm.orderToken || null,
    paymentRequired: true,
    paygPacks: Array.isArray(pm.paygPacks) ? pm.paygPacks : undefined,
    quoteId: err.quoteId || null,
    stripeMinChargeUsdCents: err.stripeMinChargeUsdCents ?? 500,
    stripeSpt: pm.stripeSpt || undefined,
  }
}

class WappalyzerClient {
  constructor(config, { fetchImpl = globalThis.fetch, now = Date.now } = {}) {
    if (typeof fetchImpl !== 'function') {
      throw new Error('A fetch implementation is required')
    }

    this.apiBaseUrl = config.apiBaseUrl
    this.apiKey = config.apiKey || null
    this.fetch = fetchImpl
    this.httpTimeoutMs = config.httpTimeoutMs
    this.metadataBaseUrl = config.metadataBaseUrl
    this.now = now
    this.metadataCache = new Map()
  }

  async requestJson(path, {
    allowPaymentChallenge = false,
    auth = 'default',
    baseUrl = this.apiBaseUrl,
    bearerToken = null,
    body = null,
    cacheTtlMs = 0,
    idempotencyKey = null,
    method = 'GET',
    searchParams = null,
  } = {}) {
    const cleanPath = String(path || '').replace(/^\/+/, '')
    const url = new URL(cleanPath, baseUrl)

    if (searchParams) {
      url.search = searchParams.toString()
    }

    const token =
      auth === 'none'
        ? null
        : bearerToken != null
          ? bearerToken
          : this.apiKey
    const cacheKey =
      method === 'GET' && cacheTtlMs > 0 && !token && !searchParams
        ? url.toString()
        : null
    const now = this.now()

    if (cacheKey) {
      const cached = this.metadataCache.get(cacheKey)

      if (cached && cached.expiresAt > now) {
        return cached.value
      }

      if (cached) {
        this.metadataCache.delete(cacheKey)
      }
    }

    const headers = {
      accept: 'application/json',
      'user-agent': 'wappalyzer-mcp/1.0.0',
    }

    if (token) {
      headers.authorization = `Bearer ${token}`
    }

    if (idempotencyKey) {
      headers['idempotency-key'] = idempotencyKey
    }

    let serializedBody = undefined

    if (body !== null && body !== undefined) {
      headers['content-type'] = 'application/json'
      serializedBody = JSON.stringify(body)
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.httpTimeoutMs)

    try {
      const response = await this.fetch(url, {
        body: serializedBody,
        headers,
        method,
        signal: controller.signal,
      })
      const bodyText = await response.text()
      const parsed = parseJsonBody(bodyText)
      const meta = parseResponseMeta(response.headers)

      if (response.status === 402 && allowPaymentChallenge) {
        return {
          data: formatPaymentChallenge(parsed, meta),
          meta,
          status: 402,
        }
      }

      if (!response.ok) {
        const details = extractErrorDetails(response.status, parsed, response.statusText)

        throw new UpstreamHttpError(details.message, {
          body: parsed,
          code: details.code,
          requestId: meta.requestId || details.requestId,
          retryAfter: response.headers.get('retry-after'),
          status: response.status,
        })
      }

      const value = {
        data: parsed,
        meta,
        status: response.status,
      }

      if (cacheKey) {
        this.metadataCache.set(cacheKey, {
          expiresAt: now + cacheTtlMs,
          value,
        })
      }

      return value
    } catch (error) {
      if (error && error.name === 'AbortError') {
        throw new Error(`Request timed out after ${this.httpTimeoutMs}ms`)
      }

      throw error
    } finally {
      clearTimeout(timer)
    }
  }

  async lookupSites(input) {
    const payload = {
      mode: input.mode || 'stored',
      targets: input.targets,
      ...(input.recursive !== undefined ? { recursive: input.recursive } : null),
      ...(input.sets !== undefined ? { sets: input.sets } : null),
      ...(input.compliance !== undefined ? { compliance: input.compliance } : null),
      ...(input.observationPeriod !== undefined
        ? { observationPeriod: input.observationPeriod }
        : null),
    }

    return this.requestJson('lookups', {
      allowPaymentChallenge: !this.apiKey,
      body: payload,
      idempotencyKey: input.idempotencyKey || crypto.randomUUID(),
      method: 'POST',
    })
  }

  async getWebsiteHistory({ host, scope = '12m' }) {
    const params = new URLSearchParams({ scope })

    return this.requestJson(`websites/${encodeURIComponent(host)}/history`, {
      searchParams: params,
    })
  }

  async resolveCompany({ name, country, hintDomain }) {
    return this.requestJson('companies/resolve', {
      body: {
        name,
        ...(country ? { country } : null),
        ...(hintDomain ? { hintDomain } : null),
      },
      method: 'POST',
    })
  }

  async searchCompanies({ query, country, limit }) {
    return this.requestJson('companies/search', {
      body: {
        query,
        ...(country ? { country } : null),
        ...(limit !== undefined ? { limit } : null),
      },
      method: 'POST',
    })
  }

  async listSubdomains({ domain, limit = 50, cursor }) {
    const params = new URLSearchParams({ limit: String(limit) })

    if (cursor) {
      params.set('cursor', cursor)
    }

    return this.requestJson(`domains/${encodeURIComponent(domain)}/subdomains`, {
      searchParams: params,
    })
  }

  async verifyEmails({ emails, idempotencyKey }) {
    return this.requestJson('verify', {
      allowPaymentChallenge: !this.apiKey,
      body: { emails },
      idempotencyKey: idempotencyKey || crypto.randomUUID(),
      method: 'POST',
    })
  }

  async queryAudience({
    mode,
    filters,
    limit,
    cursor,
    sets,
    compliance,
    idempotencyKey,
  }) {
    const payload = {
      filters,
      mode,
      ...(limit !== undefined ? { limit } : null),
      ...(cursor ? { cursor } : null),
      ...(sets !== undefined ? { sets } : null),
      ...(compliance !== undefined ? { compliance } : null),
    }

    return this.requestJson('audiences/query', {
      allowPaymentChallenge: !this.apiKey && mode === 'rows',
      body: payload,
      idempotencyKey:
        mode === 'rows' ? idempotencyKey || crypto.randomUUID() : idempotencyKey,
      method: 'POST',
    })
  }

  async breakdownAudience({ filters, dimension, limit, idempotencyKey }) {
    return this.requestJson('audiences/breakdown', {
      body: {
        dimension,
        filters,
        ...(limit !== undefined ? { limit } : null),
      },
      idempotencyKey: idempotencyKey || crypto.randomUUID(),
      method: 'POST',
    })
  }

  async createExport({ filters, limit, format = 'csv', sets, compliance, idempotencyKey }) {
    return this.requestJson('exports', {
      allowPaymentChallenge: !this.apiKey,
      body: {
        filters,
        format,
        limit,
        ...(sets !== undefined ? { sets } : null),
        ...(compliance !== undefined ? { compliance } : null),
      },
      idempotencyKey: idempotencyKey || crypto.randomUUID(),
      method: 'POST',
    })
  }

  async getJob({ jobId }) {
    return this.requestJson(`jobs/${encodeURIComponent(jobId)}`)
  }

  async quoteOperation({ operation, count = 1, scope = '12m' }) {
    return this.requestJson('quotes', {
      auth: 'none',
      body: {
        count,
        operation,
        ...(operation === 'history' ? { scope } : null),
      },
      method: 'POST',
    })
  }

  async getOrder({ orderId, orderToken }) {
    return this.requestJson(`orders/${encodeURIComponent(orderId)}`, {
      bearerToken: orderToken,
    })
  }

  async getCreditBalance() {
    return this.requestJson('credits/balance')
  }

  async listTechnologies({ query, category, limit, cursor } = {}) {
    const params = new URLSearchParams()

    if (query) params.set('query', query)
    if (category) params.set('category', category)
    if (limit !== undefined) params.set('limit', String(limit))
    if (cursor) params.set('cursor', cursor)

    const hasParams = Array.from(params.keys()).length > 0

    return this.requestJson('technologies', {
      auth: 'none',
      baseUrl: this.metadataBaseUrl,
      cacheTtlMs: hasParams ? 0 : METADATA_CACHE_TTL_MS,
      searchParams: hasParams ? params : null,
    })
  }

  async listCategories() {
    return this.requestJson('categories', {
      auth: 'none',
      baseUrl: this.metadataBaseUrl,
      cacheTtlMs: METADATA_CACHE_TTL_MS,
    })
  }
}

module.exports = {
  WappalyzerClient,
  extractErrorDetails,
  formatPaymentChallenge,
  parseResponseMeta,
}
