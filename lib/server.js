'use strict'

const { McpError, ErrorCode } = require('@modelcontextprotocol/sdk/types.js')
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js')
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js')
const { z } = require('zod')

const {
  AUDIENCE_BREAKDOWN_DIMENSIONS,
  AUDIENCE_RULE_FIELDS,
  COMPLIANCE_VALUES,
  FIELD_SET_VALUES,
  QUOTE_OPERATIONS,
} = require('./constants')
const { WappalyzerClient } = require('./http-client')
const { InputValidationError, UpstreamHttpError } = require('./errors')
const {
  validateCompliance,
  validateHost,
  validateIdempotencyKey,
  validateInteger,
  validateJobId,
  validateLookupInput,
  validateOrderCredentials,
  validateSets,
  validateSubdomainsInput,
} = require('./validation')

const audienceFilterSchema = z.object({
  discoveredSince: z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/).optional(),
  groups: z
    .array(
      z.object({
        mode: z.enum(['all', 'any', 'none']),
        rules: z
          .array(
            z.object({
              field: z.enum(AUDIENCE_RULE_FIELDS),
              mode: z.enum(['all', 'any']),
              values: z.array(z.string().min(1).max(160)).min(1).max(40),
            })
          )
          .min(1)
          .max(20),
      })
    )
    .min(1)
    .max(30),
  observationPeriod: z
    .object({
      end: z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/),
      start: z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/),
    })
    .optional(),
})

function formatStructuredContent(value) {
  return {
    content: [
      {
        text: JSON.stringify(value, null, 2),
        type: 'text',
      },
    ],
    structuredContent: value,
  }
}

function formatApiResponse({ data, meta, status }) {
  const payload =
    data && typeof data === 'object' && !Array.isArray(data)
      ? { ...data, _meta: { ...meta, status } }
      : { data, _meta: { ...meta, status } }

  return formatStructuredContent(payload)
}

function formatToolError(error) {
  if (error instanceof InputValidationError) {
    return {
      isError: true,
      ...formatStructuredContent({
        error: {
          details: error.details,
          message: error.message,
          type: error.name,
        },
      }),
    }
  }

  if (error instanceof UpstreamHttpError) {
    return {
      isError: true,
      ...formatStructuredContent({
        error: {
          body: error.body,
          code: error.code,
          message: error.message,
          requestId: error.requestId,
          retryAfter: error.retryAfter,
          status: error.status,
          type: error.name,
        },
      }),
    }
  }

  return {
    isError: true,
    ...formatStructuredContent({
      error: {
        message: error && error.message ? error.message : String(error),
        type: 'Error',
      },
    }),
  }
}

function formatResource(uri, data) {
  return {
    contents: [
      {
        mimeType: 'application/json',
        text: JSON.stringify(data, null, 2),
        uri,
      },
    ],
  }
}

function toMcpError(error) {
  if (error instanceof UpstreamHttpError) {
    return new McpError(ErrorCode.InternalError, error.message, {
      body: error.body,
      code: error.code,
      requestId: error.requestId,
      retryAfter: error.retryAfter,
      status: error.status,
      type: error.name,
    })
  }

  if (error instanceof InputValidationError) {
    return new McpError(ErrorCode.InvalidParams, error.message, {
      details: error.details,
      type: error.name,
    })
  }

  return new McpError(
    ErrorCode.InternalError,
    error && error.message ? error.message : String(error)
  )
}

function createHandlers(client) {
  return {
    async breakdownAudience(args) {
      try {
        const res = await client.breakdownAudience({
          dimension: args.dimension,
          filters: args.filters,
          idempotencyKey: validateIdempotencyKey(args.idempotencyKey),
          limit:
            args.limit !== undefined
              ? validateInteger('limit', args.limit, { maximum: 50, minimum: 1 })
              : undefined,
        })

        return formatApiResponse(res)
      } catch (error) {
        return formatToolError(error)
      }
    },

    async createExport(args) {
      try {
        const res = await client.createExport({
          compliance: validateCompliance(args.compliance),
          filters: args.filters,
          format: args.format || 'csv',
          idempotencyKey: validateIdempotencyKey(args.idempotencyKey),
          limit: validateInteger('limit', args.limit, {
            maximum: 250000,
            minimum: 10,
          }),
          sets: validateSets(args.sets),
        })

        return formatApiResponse(res)
      } catch (error) {
        return formatToolError(error)
      }
    },

    async getCreditBalance() {
      try {
        return formatApiResponse(await client.getCreditBalance())
      } catch (error) {
        return formatToolError(error)
      }
    },

    async getJob(args) {
      try {
        const jobId = validateJobId(args.jobId)

        return formatApiResponse(await client.getJob({ jobId }))
      } catch (error) {
        return formatToolError(error)
      }
    },

    async getOrder(args) {
      try {
        const creds = validateOrderCredentials(args.orderId, args.orderToken)

        return formatApiResponse(await client.getOrder(creds))
      } catch (error) {
        return formatToolError(error)
      }
    },

    async getWebsiteHistory(args) {
      try {
        const host = validateHost('host', args.host)
        const scope = args.scope || '12m'

        if (scope !== '12m' && scope !== 'all') {
          throw new InputValidationError("scope must be '12m' or 'all'")
        }

        return formatApiResponse(await client.getWebsiteHistory({ host, scope }))
      } catch (error) {
        return formatToolError(error)
      }
    },

    async listCategories() {
      try {
        return formatApiResponse(await client.listCategories())
      } catch (error) {
        return formatToolError(error)
      }
    },

    async listSubdomains(args) {
      try {
        const input = validateSubdomainsInput(args)

        return formatApiResponse(await client.listSubdomains(input))
      } catch (error) {
        return formatToolError(error)
      }
    },

    async listTechnologies(args = {}) {
      try {
        const limit =
          args.limit !== undefined
            ? validateInteger('limit', args.limit, { maximum: 100, minimum: 1 })
            : undefined

        return formatApiResponse(
          await client.listTechnologies({
            category: args.category,
            cursor: args.cursor,
            limit,
            query: args.query,
          })
        )
      } catch (error) {
        return formatToolError(error)
      }
    },

    async lookupSites(args) {
      try {
        const input = validateLookupInput(args)

        return formatApiResponse(await client.lookupSites(input))
      } catch (error) {
        return formatToolError(error)
      }
    },

    async queryAudience(args) {
      try {
        const mode = args.mode

        if (mode !== 'count' && mode !== 'rows') {
          throw new InputValidationError("mode must be 'count' or 'rows'")
        }

        const res = await client.queryAudience({
          compliance: validateCompliance(args.compliance),
          cursor: args.cursor,
          filters: args.filters,
          idempotencyKey: validateIdempotencyKey(args.idempotencyKey),
          limit:
            args.limit !== undefined
              ? validateInteger('limit', args.limit, { maximum: 250, minimum: 10 })
              : undefined,
          mode,
          sets: validateSets(args.sets),
        })

        return formatApiResponse(res)
      } catch (error) {
        return formatToolError(error)
      }
    },

    async quoteOperation(args) {
      try {
        const count =
          args.count !== undefined
            ? validateInteger('count', args.count, {
                maximum: 1000000,
                minimum: 1,
              })
            : 1

        return formatApiResponse(
          await client.quoteOperation({
            count,
            operation: args.operation,
            scope: args.scope || '12m',
          })
        )
      } catch (error) {
        return formatToolError(error)
      }
    },

    async readCategories() {
      try {
        const { data } = await client.listCategories()

        return formatResource('wappalyzer://categories', data)
      } catch (error) {
        throw toMcpError(error)
      }
    },

    async readTechnologies() {
      try {
        const { data } = await client.listTechnologies({ limit: 100 })

        return formatResource('wappalyzer://technologies', data)
      } catch (error) {
        throw toMcpError(error)
      }
    },

    async resolveCompany(args) {
      try {
        const name = String(args.name || '').trim()

        if (!name || name.length > 200) {
          throw new InputValidationError('name must be between 1 and 200 characters')
        }

        return formatApiResponse(
          await client.resolveCompany({
            country: args.country,
            hintDomain: args.hintDomain,
            name,
          })
        )
      } catch (error) {
        return formatToolError(error)
      }
    },

    async searchCompanies(args) {
      try {
        const query = String(args.query || '').trim()

        if (!query || query.length > 200) {
          throw new InputValidationError('query must be between 1 and 200 characters')
        }

        const limit =
          args.limit !== undefined
            ? validateInteger('limit', args.limit, { maximum: 10, minimum: 1 })
            : undefined

        return formatApiResponse(
          await client.searchCompanies({
            country: args.country,
            limit,
            query,
          })
        )
      } catch (error) {
        return formatToolError(error)
      }
    },

    async verifyEmails(args) {
      try {
        if (!Array.isArray(args.emails) || args.emails.length < 1 || args.emails.length > 50) {
          throw new InputValidationError('emails must contain between 1 and 50 addresses')
        }

        return formatApiResponse(
          await client.verifyEmails({
            emails: args.emails.map((e) => String(e || '').trim()),
            idempotencyKey: validateIdempotencyKey(args.idempotencyKey),
          })
        )
      } catch (error) {
        return formatToolError(error)
      }
    },
  }
}

function createServer(config, options = {}) {
  const client = options.client || new WappalyzerClient(config, options)
  const handlers = createHandlers(client)
  const server = new McpServer({
    name: 'wappalyzer-mcp',
    version: '1.0.0',
  })

  server.registerTool(
    'lookup_sites',
    {
      description:
        'Look up technologies and full enrichment for 1 to 50 websites (stored or live). Sample hosts like store.example work without an API key. Without a key, 25+ stored or 5+ recursive live sites return a Stripe Checkout link.',
      inputSchema: {
        compliance: z.enum(COMPLIANCE_VALUES).optional(),
        idempotencyKey: z.string().optional(),
        mode: z.enum(['stored', 'live']).default('stored'),
        observationPeriod: z
          .object({
            end: z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/),
            start: z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/),
          })
          .optional(),
        recursive: z.boolean().optional(),
        sets: z.array(z.enum(FIELD_SET_VALUES)).optional(),
        targets: z.array(z.string()).min(1).max(50).optional(),
        url: z.string().optional(),
      },
    },
    handlers.lookupSites
  )

  server.registerTool(
    'get_website_history',
    {
      description:
        'Get dated technology additions, removals, and version changes for a bare hostname (12m or all).',
      inputSchema: {
        host: z.string(),
        scope: z.enum(['12m', 'all']).default('12m'),
      },
    },
    handlers.getWebsiteHistory
  )

  server.registerTool(
    'resolve_company',
    {
      description: 'Resolve a company or brand name to its canonical website and firmographic profile.',
      inputSchema: {
        country: z.string().regex(/^[A-Z]{2}$/).optional(),
        hintDomain: z.string().optional(),
        name: z.string().min(1).max(200),
      },
    },
    handlers.resolveCompany
  )

  server.registerTool(
    'search_companies',
    {
      description: 'Search the company index by name or brand to find up to 10 matching websites.',
      inputSchema: {
        country: z.string().regex(/^[A-Z]{2}$/).optional(),
        limit: z.number().int().min(1).max(10).optional(),
        query: z.string().min(1).max(200),
      },
    },
    handlers.searchCompanies
  )

  server.registerTool(
    'list_subdomains',
    {
      description: 'List website-serving subdomains observed for a domain with opaque cursor pagination.',
      inputSchema: {
        cursor: z.string().optional(),
        domain: z.string(),
        limit: z.number().int().min(1).max(500).default(50),
      },
    },
    handlers.listSubdomains
  )

  server.registerTool(
    'verify_emails',
    {
      description: 'Verify deliverability of 1 to 50 email addresses (1 credit per valid-syntax email).',
      inputSchema: {
        emails: z.array(z.string()).min(1).max(50),
        idempotencyKey: z.string().optional(),
      },
    },
    handlers.verifyEmails
  )

  server.registerTool(
    'query_audience',
    {
      description:
        'Count websites matching technology/firmographic filters (mode="count", free) or fetch inline rows (mode="rows", 10–250 rows). Technology/category rules accept slugs or names.',
      inputSchema: {
        compliance: z.enum(COMPLIANCE_VALUES).optional(),
        cursor: z.string().optional(),
        filters: audienceFilterSchema,
        idempotencyKey: z.string().optional(),
        limit: z.number().int().min(10).max(250).optional(),
        mode: z.enum(['count', 'rows']),
        sets: z.array(z.enum(FIELD_SET_VALUES)).optional(),
      },
    },
    handlers.queryAudience
  )

  server.registerTool(
    'breakdown_audience',
    {
      description: 'Break down a matching audience by country, industry, company_size, crux_popularity, estimated_revenue, or technology_spend.',
      inputSchema: {
        dimension: z.enum(AUDIENCE_BREAKDOWN_DIMENSIONS),
        filters: audienceFilterSchema,
        idempotencyKey: z.string().optional(),
        limit: z.number().int().min(1).max(50).optional(),
      },
    },
    handlers.breakdownAudience
  )

  server.registerTool(
    'create_export',
    {
      description:
        'Start an async CSV or JSON export of matching websites (returns a 202 jobId with an API key, or a 402 Stripe Checkout link for 10–250 rows without an account).',
      inputSchema: {
        compliance: z.enum(COMPLIANCE_VALUES).optional(),
        filters: audienceFilterSchema,
        format: z.enum(['csv', 'json']).default('csv'),
        idempotencyKey: z.string().optional(),
        limit: z.number().int().min(10).max(250000),
        sets: z.array(z.enum(FIELD_SET_VALUES)).optional(),
      },
    },
    handlers.createExport
  )

  server.registerTool(
    'get_job',
    {
      description: 'Poll an async live lookup or export job by jobId until status is completed or failed.',
      inputSchema: {
        jobId: z.string(),
      },
    },
    handlers.getJob
  )

  server.registerTool(
    'quote_operation',
    {
      description: 'Price any v3 operation in credits and accountless USD cents (free, no API key needed).',
      inputSchema: {
        count: z.number().int().min(1).max(1000000).default(1),
        operation: z.enum(QUOTE_OPERATIONS),
        scope: z.enum(['12m', 'all']).default('12m'),
      },
    },
    handlers.quoteOperation
  )

  server.registerTool(
    'get_order',
    {
      description: 'Poll a guest Checkout order created without an account using its orderId and orderToken.',
      inputSchema: {
        orderId: z.string(),
        orderToken: z.string(),
      },
    },
    handlers.getOrder
  )

  server.registerTool(
    'get_credit_balance',
    {
      description: 'Get the remaining API credit balance, rail, monthly cap, and expiry for your API key.',
      inputSchema: {},
    },
    handlers.getCreditBalance
  )

  server.registerTool(
    'list_technologies',
    {
      description: 'Search or browse the public Wappalyzer technology catalog (free, no API key needed).',
      inputSchema: {
        category: z.string().optional(),
        cursor: z.string().optional(),
        limit: z.number().int().min(1).max(100).optional(),
        query: z.string().optional(),
      },
    },
    handlers.listTechnologies
  )

  server.registerTool(
    'list_categories',
    {
      description: 'List all public Wappalyzer technology categories (free, no API key needed).',
      inputSchema: {},
    },
    handlers.listCategories
  )

  server.registerResource(
    'technologies',
    'wappalyzer://technologies',
    {
      description: 'Technology catalog page from Public API v3.',
      mimeType: 'application/json',
    },
    handlers.readTechnologies
  )

  server.registerResource(
    'categories',
    'wappalyzer://categories',
    {
      description: 'Category catalog from Public API v3.',
      mimeType: 'application/json',
    },
    handlers.readCategories
  )

  return {
    client,
    handlers,
    server,
  }
}

async function startServer(config, options = {}) {
  const { server } = createServer(config, options)
  const transport = new StdioServerTransport()

  await server.connect(transport)

  return server
}

module.exports = {
  createHandlers,
  createServer,
  startServer,
}
