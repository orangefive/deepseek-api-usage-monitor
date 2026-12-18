/**
 * DeepSeek account balance reader.
 *
 * Reads `GET /user/balance` from the DeepSeek deployment that the model routes
 * already use, authenticating with the same credential through
 * `ctx.deepseekAuth` (a DeepSeek account sign-in or an API key; nothing is read
 * or stored here). The credential is resolved per request and never logged.
 *
 * The official response is
 * `{ is_available, balance_infos: [{ currency, total_balance,
 *    granted_balance, topped_up_balance }] }`.
 * CNY wallets are preferred; when an account only has USD wallets the USD
 * amount is reported with its own currency instead of being converted at an
 * unknown rate.
 *
 * @module deepseek-api-usage-monitor/balance
 */

const BALANCE_PATH = '/user/balance'
const MODEL_ROUTE = 'deepseek-official'

function messageOf(cause) {
  if (cause instanceof Error && cause.message !== '') return cause.message
  return String(cause)
}

function amount(value) {
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? n : 0
}

function round(value) {
  return Math.round(value * 1e6) / 1e6
}

/**
 * Parse one `/user/balance` response into the summary's balance shape.
 * @param {unknown} payload
 * @returns {{currency: 'CNY' | 'USD', total: number, granted: number, toppedUp: number, available: boolean, wallets: Array<{currency: string, total: number}>} | undefined}
 */
export function parseBalance(payload) {
  if (payload === null || typeof payload !== 'object') return undefined
  const infos = Array.isArray(payload.balance_infos) ? payload.balance_infos : []
  const wallets = infos
    .filter((info) => info !== null && typeof info === 'object' && (info.currency === 'CNY' || info.currency === 'USD'))
    .map((info) => ({
      currency: info.currency,
      total: amount(info.total_balance),
      granted: amount(info.granted_balance),
      toppedUp: amount(info.topped_up_balance),
    }))
  if (wallets.length === 0) return undefined
  const cny = wallets.filter((wallet) => wallet.currency === 'CNY')
  const chosen = cny.length > 0 ? cny : wallets
  const total = round(chosen.reduce((sum, wallet) => sum + wallet.total, 0))
  const granted = round(chosen.reduce((sum, wallet) => sum + wallet.granted, 0))
  const toppedUp = round(chosen.reduce((sum, wallet) => sum + wallet.toppedUp, 0))
  const others = wallets.filter((wallet) => !chosen.includes(wallet))
  return {
    currency: chosen[0].currency,
    total,
    granted,
    toppedUp,
    available: payload.is_available !== false,
    wallets: wallets.map((wallet) => ({ currency: wallet.currency, total: round(wallet.total) })),
    ...(others.length > 0
      ? { others: others.map((wallet) => ({ currency: wallet.currency, total: round(wallet.total) })) }
      : {}),
  }
}

/**
 * Create the plugin's balance reader.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{consumer: string, ttlMs?: number, timeoutMs?: number, fetchImpl?: typeof fetch, now?: () => number}} options
 */
export function createBalanceReader(ctx, options) {
  const consumer = options.consumer
  const ttlMs = options.ttlMs ?? 60_000
  const timeoutMs = options.timeoutMs ?? 8_000
  const fetchImpl = options.fetchImpl ?? fetch
  const now = options.now ?? Date.now

  let data = null
  let state = 'loading'
  let error = null
  let stale = false
  let fetchedAt = 0
  let attemptedAt = 0
  let source = null
  let inFlight = null

  function fail(nextState, message) {
    error = message
    if (data === null) {
      state = nextState
      return
    }
    // Keep showing the last good balance, marked stale.
    state = 'ready'
    stale = true
  }

  async function load(force) {
    if (inFlight !== null) return inFlight
    if (!force && now() - attemptedAt < ttlMs) return
    attemptedAt = now()
    if (data === null && state !== 'unavailable') state = 'loading'
    inFlight = (async () => {
      try {
        const auth = ctx.get('deepseekAuth')
        if (auth === undefined) {
          fail('unavailable', 'deepseekAuth is not available in this profile')
          return
        }
        let authorization
        try {
          authorization = await auth.authorize({
            consumer,
            accepts: ['account', 'api-key'],
            billing: 'auto',
            route: MODEL_ROUTE,
            destination: { path: BALANCE_PATH },
            apiKeyHeaders: ['authorization'],
          }, AbortSignal.timeout(timeoutMs))
        } catch (cause) {
          fail('failed', messageOf(cause))
          return
        }
        if (authorization === undefined) {
          fail('unavailable', 'No DeepSeek credential is configured')
          return
        }
        let response
        try {
          response = await fetchImpl(authorization.endpoint, {
            method: 'GET',
            redirect: 'error',
            headers: { accept: 'application/json', ...authorization.headers },
            signal: AbortSignal.timeout(timeoutMs),
          })
        } catch (cause) {
          fail('failed', messageOf(cause))
          return
        }
        if (response.status === 401 || response.status === 403) {
          try { await response.body?.cancel() } catch { /* ignore */ }
          fail('failed', `Balance request was rejected (HTTP ${response.status})`)
          return
        }
        if (!response.ok) {
          try { await response.body?.cancel() } catch { /* ignore */ }
          fail('failed', `Balance request failed (HTTP ${response.status})`)
          return
        }
        let payload
        try {
          payload = await response.json()
        } catch (cause) {
          fail('failed', `Invalid balance response: ${messageOf(cause)}`)
          return
        }
        const parsed = parseBalance(payload)
        if (parsed === undefined) {
          fail('failed', 'Invalid balance response')
          return
        }
        data = parsed
        source = authorization.kind === 'account' ? 'account' : 'api-key'
        fetchedAt = now()
        error = null
        stale = false
        state = 'ready'
      } finally {
        inFlight = null
      }
    })()
    return inFlight
  }

  return {
    /** @returns {object} the JSON-safe balance state for the summary payload. */
    snapshot() {
      return {
        state,
        loading: inFlight !== null,
        ...(data ?? {}),
        source,
        fetchedAt: fetchedAt === 0 ? null : fetchedAt,
        stale,
        error: error ?? null,
      }
    },
    /** Trigger a balance read; `force` bypasses the cache TTL. */
    refresh(force = false) {
      return load(force)
    },
  }
}
