'use strict'

const {
  COMPLIANCE_ALLOWLIST,
  COMPLIANCE_VALUES,
  FIELD_SET_ALLOWLIST,
  FIELD_SET_VALUES,
} = require('./constants')
const { InputValidationError } = require('./errors')

const HOST_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const MONTH_RE = /^[0-9]{4}-(0[1-9]|1[0-2])$/
const IDEMPOTENCY_RE = /^[A-Za-z0-9_.:-]{8,128}$/
const JOB_ID_RE = /^job_[a-zA-Z0-9_-]{6,64}$/
const ORDER_ID_RE = /^ord_[a-zA-Z0-9_-]{6,64}$/
const ORDER_TOKEN_RE = /^ordtok_[a-zA-Z0-9_-]{8,128}$/

function validateInteger(name, value, { minimum = null, maximum = null } = {}) {
  if (!Number.isInteger(value)) {
    throw new InputValidationError(`${name} must be an integer`)
  }

  if (minimum != null && value < minimum) {
    throw new InputValidationError(`${name} must be >= ${minimum}`)
  }

  if (maximum != null && value > maximum) {
    throw new InputValidationError(`${name} must be <= ${maximum}`)
  }

  return value
}

function validateHost(label, value) {
  const raw = String(value || '').trim().toLowerCase()

  if (!raw) {
    throw new InputValidationError(`${label} is required`)
  }

  let host = raw

  if (raw.includes('://')) {
    try {
      host = new URL(raw).hostname.toLowerCase()
    } catch {
      throw new InputValidationError(`${label} must be a valid hostname or URL`)
    }
  }

  host = host.replace(/\.$/, '').replace(/^www\./, '')

  if (!HOST_RE.test(host)) {
    throw new InputValidationError(`${label} must be a valid domain or hostname`)
  }

  return host
}

function validateTarget(value) {
  const normalized = String(value || '').trim()

  if (!normalized || normalized.length < 3 || normalized.length > 2048) {
    throw new InputValidationError('Each target must be a URL or hostname between 3 and 2048 characters')
  }

  if (normalized.includes('://')) {
    let parsed

    try {
      parsed = new URL(normalized)
    } catch {
      throw new InputValidationError(`Invalid target URL: ${normalized}`)
    }

    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new InputValidationError(`Target URL must use http or https: ${normalized}`)
    }

    return parsed.toString()
  }

  return normalized
}

function validateSets(sets) {
  if (sets === undefined) {
    return undefined
  }

  if (!Array.isArray(sets)) {
    throw new InputValidationError('sets must be an array')
  }

  const normalized = []

  for (const entry of sets) {
    const value = String(entry || '').trim()

    if (!FIELD_SET_ALLOWLIST.has(value)) {
      throw new InputValidationError(
        `sets contains an unsupported value: ${value}`,
        { allowedValues: FIELD_SET_VALUES }
      )
    }

    if (!normalized.includes(value)) {
      normalized.push(value)
    }
  }

  return normalized
}

function validateCompliance(value) {
  if (value === undefined) {
    return undefined
  }

  const normalized = String(value || '').trim()

  if (!COMPLIANCE_ALLOWLIST.has(normalized)) {
    throw new InputValidationError(
      `compliance must be one of: ${COMPLIANCE_VALUES.join(', ')}`,
      { allowedValues: COMPLIANCE_VALUES }
    )
  }

  return normalized
}

function validateObservationPeriod(period) {
  if (period === undefined) {
    return undefined
  }

  if (!period || typeof period !== 'object') {
    throw new InputValidationError('observationPeriod must be an object with start and end (YYYY-MM)')
  }

  const start = String(period.start || '').trim()
  const end = String(period.end || '').trim()

  if (!MONTH_RE.test(start) || !MONTH_RE.test(end) || start > end) {
    throw new InputValidationError('observationPeriod requires YYYY-MM start <= end')
  }

  return { end, start }
}

function validateIdempotencyKey(value) {
  if (value === undefined || value === null || value === '') {
    return undefined
  }

  const normalized = String(value).trim()

  if (!IDEMPOTENCY_RE.test(normalized)) {
    throw new InputValidationError('idempotencyKey must be 8 to 128 characters matching [A-Za-z0-9_.:-]')
  }

  return normalized
}

function validateLookupInput(input = {}) {
  let rawTargets = input.targets

  if (rawTargets === undefined && input.url !== undefined) {
    rawTargets = [input.url]
  }

  if (!Array.isArray(rawTargets) || rawTargets.length < 1 || rawTargets.length > 50) {
    throw new InputValidationError('targets must contain between 1 and 50 URLs or hostnames')
  }

  const mode = input.mode || (input.live === true ? 'live' : 'stored')

  if (mode !== 'stored' && mode !== 'live') {
    throw new InputValidationError("mode must be 'stored' or 'live'")
  }

  const out = {
    mode,
    targets: rawTargets.map(validateTarget),
  }

  if (input.recursive !== undefined) {
    out.recursive = Boolean(input.recursive)
  }

  const sets = validateSets(input.sets)

  if (sets !== undefined) {
    out.sets = sets
  }

  const compliance = validateCompliance(input.compliance)

  if (compliance !== undefined) {
    out.compliance = compliance
  }

  const observationPeriod = validateObservationPeriod(input.observationPeriod)

  if (observationPeriod !== undefined) {
    out.observationPeriod = observationPeriod
  }

  const idempotencyKey = validateIdempotencyKey(input.idempotencyKey)

  if (idempotencyKey !== undefined) {
    out.idempotencyKey = idempotencyKey
  }

  return out
}

function validateSubdomainsInput(input = {}) {
  const domain = validateHost('domain', input.domain)
  const limit = validateInteger('limit', input.limit ?? 50, {
    maximum: 500,
    minimum: 1,
  })
  const cursor =
    input.cursor == null || String(input.cursor).trim() === ''
      ? undefined
      : String(input.cursor).trim()

  return {
    ...(cursor ? { cursor } : null),
    domain,
    limit,
  }
}

function validateJobId(jobId) {
  const normalized = String(jobId || '').trim()

  if (!JOB_ID_RE.test(normalized)) {
    throw new InputValidationError('jobId must match job_<id>')
  }

  return normalized
}

function validateOrderCredentials(orderId, orderToken) {
  const id = String(orderId || '').trim()
  const token = String(orderToken || '').trim()

  if (!ORDER_ID_RE.test(id)) {
    throw new InputValidationError('orderId must match ord_<id>')
  }

  if (!ORDER_TOKEN_RE.test(token)) {
    throw new InputValidationError('orderToken must match ordtok_<token>')
  }

  return { orderId: id, orderToken: token }
}

module.exports = {
  validateCompliance,
  validateHost,
  validateIdempotencyKey,
  validateInteger,
  validateJobId,
  validateLookupInput,
  validateObservationPeriod,
  validateOrderCredentials,
  validateSets,
  validateSubdomainsInput,
  validateTarget,
}
