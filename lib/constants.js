'use strict'

const DEFAULT_API_BASE_URL = 'https://api.wappalyzer.com/v3/'
const DEFAULT_HTTP_TIMEOUT_MS = 30000
const METADATA_CACHE_TTL_MS = 5 * 60 * 1000

const FIELD_SET_VALUES = [
  'company',
  'signals',
  'contact',
  'social',
  'locale',
  'meta',
  'security',
  'keywords',
]

const FIELD_SET_ALLOWLIST = new Set(FIELD_SET_VALUES)

const COMPLIANCE_VALUES = ['include', 'exclude_eu', 'exclude']
const COMPLIANCE_ALLOWLIST = new Set(COMPLIANCE_VALUES)

const QUOTE_OPERATIONS = [
  'lookup',
  'lookup_live',
  'lookup_live_recursive',
  'history',
  'company_search',
  'company_resolve',
  'verify',
  'subdomains',
  'breakdown',
  'audience_rows',
  'export',
]

const AUDIENCE_RULE_FIELDS = [
  'technology',
  'technology_category',
  'keyword',
  'domain_suffix',
  'crux_popularity',
  'country',
  'language',
  'region',
  'industry',
  'estimated_revenue',
  'technology_spend',
  'emails',
  'verified_emails',
  'phones',
  'social_profiles',
  'company_size',
  'company_type',
  'cert_issuer',
  'schema_org_types',
  'last_observed',
]

const AUDIENCE_BREAKDOWN_DIMENSIONS = [
  'country',
  'industry',
  'company_size',
  'crux_popularity',
  'estimated_revenue',
  'technology_spend',
]

module.exports = {
  AUDIENCE_BREAKDOWN_DIMENSIONS,
  AUDIENCE_RULE_FIELDS,
  COMPLIANCE_ALLOWLIST,
  COMPLIANCE_VALUES,
  DEFAULT_API_BASE_URL,
  DEFAULT_HTTP_TIMEOUT_MS,
  FIELD_SET_ALLOWLIST,
  FIELD_SET_VALUES,
  METADATA_CACHE_TTL_MS,
  QUOTE_OPERATIONS,
}
