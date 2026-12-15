'use strict'

class InputValidationError extends Error {
  constructor(message, details = null) {
    super(message)

    this.name = 'InputValidationError'
    this.details = details
  }
}

class UpstreamHttpError extends Error {
  constructor(
    message,
    {
      status,
      code = null,
      body = null,
      requestId = null,
      retryAfter = null,
    } = {}
  ) {
    super(message)

    this.name = 'UpstreamHttpError'
    this.status = status
    this.code = code
    this.body = body
    this.requestId = requestId
    this.retryAfter = retryAfter
  }
}

module.exports = {
  InputValidationError,
  UpstreamHttpError,
}
