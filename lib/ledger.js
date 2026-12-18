/**
 * The aggregate usage ledger: a pure fold over provider-reported
 * `assistant/message` usage, bucketed by Beijing calendar day and by model.
 *
 * The ledger never estimates token counts. It reads `event.data.usage`, which
 * DSH records from the provider's own response, and the model identity from
 * `event.data.message.source`; pricing is applied per call because DeepSeek's
 * peak and off-peak rates differ.
 *
 * @module deepseek-api-usage-monitor/ledger
 */
import {
  BILLING_TIME_ZONE,
  PRICING_SOURCE,
  PRICING_UPDATED,
  beijingClock,
  isPeak,
  priceUsage,
  resolveModel,
} from './pricing.js'

/** A zero usage accumulator. */
export function emptyAgg() {
  return {
    cost: 0,
    tokens: 0,
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    requests: 0,
    estimatedCost: 0,
    estimatedRequests: 0,
  }
}

/** A fresh ledger state. */
export function createStats() {
  return {
    sessionsTotal: 0,
    sessionsScanned: 0,
    sessionsFailed: 0,
    inheritedSkipped: 0,
    usageEvents: 0,
    lastEventAt: null,
    totals: emptyAgg(),
    byDay: new Map(),
    byModel: new Map(),
    providers: new Map(),
    covered: new Map(),
  }
}

function addInto(target, priced, estimated) {
  target.cost += priced.cost
  target.tokens += priced.tokens
  target.input += priced.input
  target.output += priced.output
  target.cacheRead += priced.cacheRead
  target.cacheWrite += priced.cacheWrite
  target.requests += 1
  if (estimated) {
    target.estimatedCost += priced.cost
    target.estimatedRequests += 1
  }
}

function modelSlot(stats, resolved) {
  let slot = stats.byModel.get(resolved.key)
  if (slot === undefined) {
    slot = { ...emptyAgg(), id: resolved.key, label: resolved.label, unpriced: new Set() }
    stats.byModel.set(resolved.key, slot)
  }
  return slot
}

/**
 * Fold one provider-reported usage record into the ledger.
 * @param {ReturnType<typeof createStats>} stats
 * @param {{inputTokens?: number, outputTokens?: number, cacheReadTokens?: number, cacheWriteTokens?: number, totalTokens?: number}} usage
 * @param {{producer?: string, model?: string, provider?: string}} source
 * @param {number} time - event time in epoch milliseconds.
 * @param {ReturnType<import('./pricing.js').buildPricing>} pricing
 */
export function applyUsage(stats, usage, source, time, pricing) {
  if (usage === null || typeof usage !== 'object') return false
  const resolved = resolveModel(source?.model, pricing)
  const priced = priceUsage(usage, resolved, isPeak(time, pricing.holidays))
  if (priced.tokens <= 0) return false
  const when = Number.isFinite(time) ? time : Date.now()
  const clock = beijingClock(when)

  addInto(stats.totals, priced, resolved.estimated)
  let day = stats.byDay.get(clock.day)
  if (day === undefined) {
    day = emptyAgg()
    stats.byDay.set(clock.day, day)
  }
  addInto(day, priced, resolved.estimated)

  const model = modelSlot(stats, resolved)
  addInto(model, priced, resolved.estimated)
  if (resolved.estimated) model.unpriced.add(resolved.requested)

  const provider = typeof source?.provider === 'string' && source.provider !== '' ? source.provider : 'unknown'
  stats.providers.set(provider, (stats.providers.get(provider) ?? 0) + 1)
  stats.usageEvents += 1
  stats.lastEventAt = stats.lastEventAt === null ? when : Math.max(stats.lastEventAt, when)
  return true
}

function eventUsage(event) {
  if (event?.type !== 'assistant/message') return undefined
  const usage = event.data?.usage
  return usage !== null && typeof usage === 'object' ? usage : undefined
}

/**
 * Fold one complete Session log snapshot.
 *
 * A forked Session's log starts with a copy of its parent's events
 * (`inheritedEventCount`). Those events were already counted for the parent
 * Session, so they are skipped here; counting them again would double the
 * billed usage.
 *
 * @param {ReturnType<typeof createStats>} stats
 * @param {{events: readonly object[], inheritedEventCount?: number}} snapshot
 * @param {ReturnType<import('./pricing.js').buildPricing>} pricing
 * @param {string} sessionId
 * @returns {number} usage records folded from this snapshot
 */
export function foldSnapshot(stats, snapshot, pricing, sessionId) {
  const events = Array.isArray(snapshot?.events) ? snapshot.events : []
  const inherited = Number(snapshot?.inheritedEventCount) || 0
  let folded = 0
  let lastSeq = -1
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index]
    if (Number.isFinite(event?.seq)) lastSeq = Math.max(lastSeq, event.seq)
    const usage = eventUsage(event)
    if (usage === undefined) continue
    if (index < inherited) {
      stats.inheritedSkipped += 1
      continue
    }
    const source = event.data?.message?.source
    if (applyUsage(stats, usage, source, event.time, pricing)) folded += 1
  }
  if (lastSeq >= 0) {
    const covered = stats.covered.get(sessionId)
    if (covered === undefined || lastSeq > covered) stats.covered.set(sessionId, lastSeq)
  }
  return folded
}

/**
 * Fold one live post-commit Session event, ignoring anything already covered by
 * the last scan (or by an earlier delivery).
 * @param {ReturnType<typeof createStats>} stats
 * @param {string} sessionId
 * @param {object} event
 * @param {ReturnType<import('./pricing.js').buildPricing>} pricing
 * @returns {boolean} whether a usage record was folded
 */
export function foldLiveEvent(stats, sessionId, event, pricing) {
  const seq = Number(event?.seq)
  if (Number.isFinite(seq)) {
    const covered = stats.covered.get(sessionId)
    if (covered !== undefined && seq <= covered) return false
    stats.covered.set(sessionId, seq)
  }
  const usage = eventUsage(event)
  if (usage === undefined) return false
  return applyUsage(stats, usage, event.data?.message?.source, event.time, pricing)
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

/** The Beijing calendar day key of an instant. */
export function dayKeyOf(ms) {
  return beijingClock(ms).day
}

function round(value, digits = 6) {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function withRates(agg) {
  const promptTotal = agg.input + agg.cacheRead
  return {
    cost: round(agg.cost),
    tokens: agg.tokens,
    input: agg.input,
    output: agg.output,
    cacheRead: agg.cacheRead,
    cacheWrite: agg.cacheWrite,
    requests: agg.requests,
    estimatedCost: round(agg.estimatedCost),
    estimatedRequests: agg.estimatedRequests,
    cacheHitRate: promptTotal > 0 ? round(agg.cacheRead / promptTotal, 4) : 0,
  }
}

function dayBucket(stats, key) {
  return stats.byDay.get(key) ?? emptyAgg()
}

/**
 * Build the JSON payload served to the sidebar card.
 * @param {ReturnType<typeof createStats>} stats
 * @param {{dayCount?: number, pricing: ReturnType<import('./pricing.js').buildPricing>, building: boolean, builtAt: number|null, error: string|null, progress?: object|null}} state
 * @param {number} [nowMs]
 */
export function snapshotSummary(stats, state, nowMs = Date.now()) {
  const todayKey = dayKeyOf(nowMs)
  const monthKey = todayKey.slice(0, 7)

  let month = emptyAgg()
  for (const [key, bucket] of stats.byDay) {
    if (!key.startsWith(monthKey)) continue
    month.cost += bucket.cost
    month.tokens += bucket.tokens
    month.input += bucket.input
    month.output += bucket.output
    month.cacheRead += bucket.cacheRead
    month.cacheWrite += bucket.cacheWrite
    month.requests += bucket.requests
    month.estimatedCost += bucket.estimatedCost
    month.estimatedRequests += bucket.estimatedRequests
  }

  const dayCount = Math.max(3, Math.min(60, Number(state?.dayCount) || 14))
  const days = []
  for (let offset = dayCount - 1; offset >= 0; offset -= 1) {
    const key = dayKeyOf(nowMs - offset * MS_PER_DAY)
    const bucket = dayBucket(stats, key)
    days.push({
      day: key,
      cost: round(bucket.cost),
      tokens: bucket.tokens,
      requests: bucket.requests,
    })
  }

  const models = [...stats.byModel.values()]
    .map((slot) => ({
      id: slot.id,
      label: slot.label,
      ...withRates(slot),
      estimated: slot.estimatedRequests > 0 && slot.estimatedRequests === slot.requests,
      unpricedModels: [...slot.unpriced],
    }))
    .sort((a, b) => (b.cost - a.cost) || (b.tokens - a.tokens))

  const providers = [...stats.providers.entries()]
    .map(([name, requests]) => ({ name, requests }))
    .sort((a, b) => b.requests - a.requests)

  const unpricedModels = [...new Set([...stats.byModel.values()].flatMap((slot) => [...slot.unpriced]))].sort()

  return {
    ok: true,
    currency: 'CNY',
    timeZone: BILLING_TIME_ZONE,
    generatedAt: nowMs,
    building: state?.building === true,
    builtAt: state?.builtAt ?? null,
    error: state?.error ?? null,
    scan: {
      sessions: stats.sessionsTotal,
      scanned: stats.sessionsScanned,
      failed: stats.sessionsFailed,
      inheritedSkipped: stats.inheritedSkipped,
      usageEvents: stats.usageEvents,
      lastEventAt: stats.lastEventAt,
    },
    progress: state?.progress ?? null,
    today: { day: todayKey, ...withRates(dayBucket(stats, todayKey)) },
    month: { month: monthKey, ...withRates(month) },
    allTime: withRates(stats.totals),
    days,
    models,
    providers,
    pricing: {
      source: PRICING_SOURCE,
      updated: PRICING_UPDATED,
      timeZone: BILLING_TIME_ZONE,
      peakAware: state?.pricing?.holidays?.size > 0,
      fallbackModel: state?.pricing?.fallbackModel ?? 'deepseek-flash',
      models: Object.entries(state?.pricing?.models ?? {}).map(([id, entry]) => ({
        id,
        label: entry.label,
        hit: entry.hit,
        miss: entry.miss,
        output: entry.output,
      })),
      estimatedRequests: stats.totals.estimatedRequests,
      estimatedCost: round(stats.totals.estimatedCost),
      unpricedModels,
    },
  }
}
