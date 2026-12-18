/**
 * Host half of the DeepSeek API usage monitor.
 *
 * It reads provider-reported token usage from the durable Session log — the
 * `usage` record DSH stores on every `assistant/message` — prices each call
 * with DeepSeek's peak/off-peak CNY list prices, and serves the aggregate to
 * the sidebar card over an owner-authenticated JSON route.
 *
 * The Session log is the only source of usage truth: the numbers are the
 * provider's own counts, and the cost is a documented list-price calculation,
 * not a billing statement. Separately, the balance shown beside them is read
 * from DeepSeek's official `GET /user/balance` endpoint with the credential the
 * model routes already use (`ctx.deepseekAuth`); the credential is resolved per
 * request and never logged or stored by this plugin.
 *
 * @module @local/deepseek-api-usage-monitor
 */
import { buildPricing } from './lib/pricing.js'
import { createBalanceReader } from './lib/balance.js'
import {
  createStats,
  foldLiveEvent,
  foldSnapshot,
  snapshotSummary,
} from './lib/ledger.js'

/** Stable Cordis plugin name. */
export const name = 'deepseek-api-usage-monitor'

/** The web carrier and the full-corpus Session reader this plugin needs. */
export const inject = ['webServer', 'sessionQuery']

const ROUTE_PREFIX = '/usage-monitor'

/**
 * Build the effective options from the optional Loader-row config. The row is
 * unvalidated (this package declares no Config schema), so only known keys with
 * the expected shape are read.
 * @param {unknown} config
 */
function normalizeOptions(config) {
  const root = config !== null && typeof config === 'object' ? config : {}
  const rawPricing = root.pricing !== null && typeof root.pricing === 'object' ? root.pricing : {}
  const dayCount = Number(root.dayCount)
  return {
    dayCount: Number.isFinite(dayCount) ? Math.max(3, Math.min(60, Math.trunc(dayCount))) : 14,
    pricing: {
      models: rawPricing.models,
      aliases: rawPricing.aliases,
      holidays: rawPricing.holidays,
      fallbackModel: rawPricing.fallbackModel,
    },
  }
}

function messageOf(cause) {
  if (cause instanceof Error && cause.message !== '') return cause.message
  return String(cause)
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}

/**
 * Register the monitor: one serial rebuild over the persisted corpus, one live
 * subscription for usage committed while the Host runs, one HTTP route.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {unknown} config
 */
export function apply(ctx, config) {
  const options = normalizeOptions(config)
  const pricing = buildPricing(options.pricing)
  const balance = createBalanceReader(ctx, { consumer: name })

  let stats = createStats()
  let building = false
  let builtAt = null
  let error = null
  let disposed = false
  let progress = null
  /** Usage events committed while a rebuild runs; folded after the swap. */
  const buffered = []

  const snapshot = () => ({
    ...snapshotSummary(stats, {
      dayCount: options.dayCount,
      pricing,
      building,
      builtAt,
      error,
      progress,
    }),
    balance: balance.snapshot(),
  })

  const drainBuffer = () => {
    while (buffered.length > 0) {
      const item = buffered.shift()
      foldLiveEvent(stats, item.sessionId, item.event, pricing)
    }
  }

  async function rebuild() {
    if (building || disposed) return
    building = true
    error = null
    progress = { sessions: 0, scanned: 0, failed: 0 }
    const next = createStats()
    try {
      const records = await ctx.sessionQuery.listSessions()
      if (disposed) return
      next.sessionsTotal = records.length
      progress = { sessions: records.length, scanned: 0, failed: 0 }
      for (const record of records) {
        if (disposed) return
        const sessionId = String(record.header.id)
        try {
          const log = await ctx.sessionQuery.readSession(record.header.id)
          if (disposed) return
          foldSnapshot(next, log, pricing, sessionId)
          next.sessionsScanned += 1
        } catch (cause) {
          next.sessionsFailed += 1
          console.error(`[${name}] could not read Session ${sessionId}: ${messageOf(cause)}`)
        }
        progress = {
          sessions: records.length,
          scanned: next.sessionsScanned,
          failed: next.sessionsFailed,
        }
        // Let the Host breathe between logs instead of blocking one macrotask.
        if (next.sessionsScanned % 4 === 0) await new Promise((resolve) => setTimeout(resolve, 0))
        if (disposed) return
      }
      stats = next
      builtAt = Date.now()
      drainBuffer()
      console.log(`[${name}] counted ${stats.totals.requests} provider usage records from ${stats.sessionsScanned}/${stats.sessionsTotal} Sessions`)
    } catch (cause) {
      error = messageOf(cause)
      console.error(`[${name}] rebuild failed: ${error}`)
      drainBuffer()
    } finally {
      building = false
      progress = null
    }
  }

  ctx.effect(() => {
    void rebuild()
    void balance.refresh(true)
    return () => {
      disposed = true
    }
  }, 'deepseek-api-usage-monitor: rebuild')

  ctx.effect(() => ctx.on('session/event', (session, event) => {
    if (disposed) return
    if (event?.type !== 'assistant/message' || event.data?.usage === undefined) return
    const sessionId = String(session?.id ?? '')
    if (sessionId === '') return
    if (building) {
      buffered.push({ sessionId, event })
      if (buffered.length > 4096) buffered.shift()
      return
    }
    foldLiveEvent(stats, sessionId, event, pricing)
  }), 'deepseek-api-usage-monitor: live usage')

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE_PREFIX,
    auth: 'required',
    resource: async (request) => {
      let pathname
      try {
        pathname = new URL(request.url).pathname.replace(/\/+$/, '')
      } catch (cause) {
        return json(400, { ok: false, error: 'bad-request' })
      }
      try {
        if (pathname === `${ROUTE_PREFIX}/summary`) {
          // Refresh a stale balance in the background; the next poll shows it.
          void balance.refresh(false)
          return json(200, snapshot())
        }
        if (pathname === `${ROUTE_PREFIX}/refresh`) {
          if (!building) void rebuild()
          void balance.refresh(true)
          return json(200, snapshot())
        }
        return json(404, { ok: false, error: 'not-found' })
      } catch (cause) {
        console.error(`[${name}] summary failed: ${messageOf(cause)}`)
        return json(500, { ok: false, error: 'internal-error' })
      }
    },
  }), 'deepseek-api-usage-monitor: http route')
}
