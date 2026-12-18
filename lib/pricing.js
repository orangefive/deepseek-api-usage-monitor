/**
 * DeepSeek list prices and the billing clock.
 *
 * Prices are the official CNY list prices per 1,000,000 tokens, copied from
 * https://api-docs.deepseek.com/zh-cn/quick_start/pricing/ (checked 2026-12-14).
 * DeepSeek bills peak hours at twice the off-peak rate:
 * - peak: Beijing time, Monday to Friday, 09:00-12:00 and 14:00-18:00,
 *   excluding Chinese statutory holidays;
 * - off-peak: every other moment, including weekends and holidays.
 *
 * Weekend makeup workdays (调休上班) stay off-peak: the published rule says
 * only Monday-to-Friday working days are peak, and every weekend is off-peak.
 *
 * `TokenUsage` in a DSH Session is provider-normalized the same way for both
 * shipped DeepSeek adapters: `inputTokens` excludes cached input,
 * `cacheReadTokens` counts cache hits, and `outputTokens` already includes
 * reasoning tokens. Cost is therefore:
 *   inputTokens * miss + cacheReadTokens * hit + outputTokens * output
 * DeepSeek charges no cache-write fee, so `cacheWriteTokens` contributes
 * nothing (it is still counted as tokens).
 *
 * @module deepseek-api-usage-monitor/pricing
 */

/** Official pricing page, Chinese (CNY) edition. */
export const PRICING_SOURCE = 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/'

/** The date these prices and rules were read from the vendor page. */
export const PRICING_UPDATED = '2026-12-14'

/** Billing is defined in Beijing time. */
export const BILLING_TIME_ZONE = 'Asia/Shanghai'

const RATE = (hit, miss, output) => ({
  hit: { peak: hit * 2, offPeak: hit },
  miss: { peak: miss * 2, offPeak: miss },
  output: { peak: output * 2, offPeak: output },
})

/**
 * Default per-model prices in CNY per 1M tokens. `peak` values are the vendor
 * page's peak column and `offPeak` is exactly half of it.
 */
export const DEFAULT_MODELS = {
  'deepseek-flash': {
    label: 'DeepSeek Flash',
    ...RATE(0.02, 1, 4),
  },
  'deepseek-v4-pro': {
    label: 'DeepSeek V4 Pro',
    ...RATE(0.15, 4.5, 13.5),
  },
}

/**
 * Legacy model ids that the vendor serves with a current model and bills at
 * that model's price. Anything else is reported as an estimate instead of
 * being silently priced as a different model.
 */
export const DEFAULT_ALIASES = {
  'deepseek-v4-flash': 'deepseek-flash',
  'deepseek-v4-flash-vision-exp': 'deepseek-flash',
  'deepseek-flash-1017': 'deepseek-flash',
}

/**
 * 2026 Chinese statutory holidays (国办发明电〔2025〕7号), Beijing time.
 * Only dates not already on a weekend can change the billing clock.
 */
export const DEFAULT_HOLIDAYS = Object.freeze([
  '2026-01-01', '2026-01-02', '2026-01-03',
  '2026-02-15', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19',
  '2026-02-20', '2026-02-21', '2026-02-22', '2026-02-23',
  '2026-04-04', '2026-04-05', '2026-04-06',
  '2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05',
  '2026-06-19', '2026-06-20', '2026-06-21',
  '2026-09-25', '2026-09-26', '2026-09-27',
  '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05',
  '2026-10-06', '2026-10-07',
])

const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

const shanghaiClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: BILLING_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/**
 * Read one instant on the Beijing wall clock.
 * @param {number} ms - epoch milliseconds.
 * @returns {{day: string, weekday: number, hour: number, minute: number}}
 */
export function beijingClock(ms) {
  const fields = {}
  for (const part of shanghaiClock.formatToParts(new Date(ms))) fields[part.type] = part.value
  return {
    day: `${fields.year}-${fields.month}-${fields.day}`,
    weekday: WEEKDAYS[fields.weekday] ?? 0,
    hour: Number(fields.hour),
    minute: Number(fields.minute),
  }
}

/**
 * Whether one instant falls in a DeepSeek peak-pricing window.
 * @param {number} ms - epoch milliseconds.
 * @param {ReadonlySet<string>} [holidays] - Beijing dates billed off-peak all day.
 * @returns {boolean}
 */
export function isPeak(ms, holidays) {
  if (!Number.isFinite(ms)) return false
  const clock = beijingClock(ms)
  if (holidays !== undefined && holidays.has(clock.day)) return false
  if (clock.weekday === 0 || clock.weekday === 6) return false
  const minutes = clock.hour * 60 + clock.minute
  return (minutes >= 9 * 60 && minutes < 12 * 60) || (minutes >= 14 * 60 && minutes < 18 * 60)
}

/**
 * Build the effective pricing table from defaults plus optional overrides.
 * @param {object} [overrides]
 * @param {Record<string, object>} [overrides.models] - model id to
 *   `{label?, hit: {peak, offPeak}, miss: {peak, offPeak}, output: {peak, offPeak}}`.
 * @param {Record<string, string>} [overrides.aliases]
 * @param {boolean|string[]} [overrides.holidays] - `false` disables holiday awareness.
 * @param {string} [overrides.fallbackModel]
 * @returns {{models: Record<string, object>, aliases: Record<string,string>, holidays: Set<string>, fallbackModel: string}}
 */
export function buildPricing(overrides = {}) {
  const models = { ...DEFAULT_MODELS }
  if (overrides.models !== null && typeof overrides.models === 'object') {
    for (const [rawId, rawEntry] of Object.entries(overrides.models)) {
      const id = String(rawId).trim().toLowerCase()
      if (id === '' || rawEntry === null || typeof rawEntry !== 'object') continue
      const entry = normalizeEntry(id, rawEntry)
      if (entry !== undefined) models[id] = entry
    }
  }
  const aliases = { ...DEFAULT_ALIASES }
  if (overrides.aliases !== null && typeof overrides.aliases === 'object') {
    for (const [from, to] of Object.entries(overrides.aliases)) {
      if (typeof to === 'string' && models[to.toLowerCase()] !== undefined) aliases[String(from).toLowerCase()] = to.toLowerCase()
    }
  }
  let holidayDates
  if (overrides.holidays === false) holidayDates = []
  else if (Array.isArray(overrides.holidays)) holidayDates = overrides.holidays.filter(isDateKey)
  else holidayDates = DEFAULT_HOLIDAYS
  const fallbackModel = typeof overrides.fallbackModel === 'string' && models[overrides.fallbackModel.toLowerCase()] !== undefined
    ? overrides.fallbackModel.toLowerCase()
    : 'deepseek-flash'
  return { models, aliases, holidays: new Set(holidayDates), fallbackModel }
}

function normalizeEntry(id, raw) {
  const rates = {}
  for (const field of ['hit', 'miss', 'output']) {
    const pair = raw[field]
    if (pair === null || typeof pair !== 'object') return undefined
    const peak = Number(pair.peak)
    const offPeak = Number(pair.offPeak)
    if (!Number.isFinite(peak) || peak < 0 || !Number.isFinite(offPeak) || offPeak < 0) return undefined
    rates[field] = { peak, offPeak }
  }
  return { label: typeof raw.label === 'string' && raw.label.trim() !== '' ? raw.label.trim() : id, ...rates }
}

function isDateKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
}

/**
 * Resolve one model id to a priced entry.
 * @param {string} model - the model id recorded in the assistant message source.
 * @param {ReturnType<typeof buildPricing>} pricing
 * @returns {{key: string, label: string, rates: object, estimated: boolean, requested: string}}
 */
export function resolveModel(model, pricing) {
  const requested = typeof model === 'string' && model.trim() !== '' ? model.trim() : 'unknown'
  let id = requested.toLowerCase()
  if (id.includes('/')) id = id.slice(id.lastIndexOf('/') + 1)
  let key = pricing.models[id] !== undefined ? id : pricing.aliases[id]
  if (key === undefined && id.includes(':')) {
    const base = id.slice(0, id.indexOf(':'))
    key = pricing.models[base] !== undefined ? base : pricing.aliases[base]
  }
  if (key !== undefined) {
    const entry = pricing.models[key]
    return { key, label: entry.label, rates: entry, estimated: false, requested }
  }
  const fallback = pricing.models[pricing.fallbackModel]
  return { key: pricing.fallbackModel, label: fallback.label, rates: fallback, estimated: true, requested }
}

/**
 * Price one provider-reported usage record.
 * @param {{inputTokens?: number, outputTokens?: number, cacheReadTokens?: number, cacheWriteTokens?: number, totalTokens?: number}} usage
 * @param {{key: string, label: string, rates: object, estimated: boolean, requested: string}} resolved
 * @param {boolean} peak
 * @returns {{cost: number, input: number, output: number, cacheRead: number, cacheWrite: number, tokens: number}}
 */
export function priceUsage(usage, resolved, peak) {
  const input = count(usage.inputTokens)
  const output = count(usage.outputTokens)
  const cacheRead = count(usage.cacheReadTokens)
  const cacheWrite = count(usage.cacheWriteTokens)
  const declared = Number(usage.totalTokens)
  const tokens = Number.isFinite(declared) && declared >= input + output + cacheRead + cacheWrite
    ? declared
    : input + output + cacheRead + cacheWrite
  const band = peak ? 'peak' : 'offPeak'
  const cost = (input * resolved.rates.miss[band]
    + cacheRead * resolved.rates.hit[band]
    + output * resolved.rates.output[band]) / 1_000_000
  return { cost, input, output, cacheRead, cacheWrite, tokens }
}

function count(value) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : 0
}
