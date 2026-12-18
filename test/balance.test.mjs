import test from 'node:test'
import assert from 'node:assert/strict'
import { parseBalance, createBalanceReader } from '../lib/balance.js'

test('parses CNY, USD, and mixed wallets', () => {
  const cny = parseBalance({
    is_available: true,
    balance_infos: [{ currency: 'CNY', total_balance: '110.00', granted_balance: '10.00', topped_up_balance: '100.00' }],
  })
  assert.equal(cny.currency, 'CNY')
  assert.equal(cny.total, 110)
  assert.equal(cny.granted, 10)
  assert.equal(cny.toppedUp, 100)
  assert.equal(cny.available, true)

  const usd = parseBalance({
    is_available: false,
    balance_infos: [{ currency: 'USD', total_balance: '5.50', granted_balance: '0', topped_up_balance: '5.50' }],
  })
  assert.equal(usd.currency, 'USD')
  assert.equal(usd.available, false)

  const mixed = parseBalance({
    is_available: true,
    balance_infos: [
      { currency: 'USD', total_balance: '5', granted_balance: '0', topped_up_balance: '5' },
      { currency: 'CNY', total_balance: '20', granted_balance: '3', topped_up_balance: '17' },
    ],
  })
  assert.equal(mixed.currency, 'CNY')
  assert.equal(mixed.total, 20)
  assert.equal(mixed.others.length, 1)
  assert.equal(mixed.others[0].currency, 'USD')

  assert.equal(parseBalance({}), undefined)
  assert.equal(parseBalance({ balance_infos: [] }), undefined)
  assert.equal(parseBalance(null), undefined)
})

test('reads the balance through DeepSeek auth and caches the result', async () => {
  let fetches = 0
  let authCalls = 0
  const auth = {
    async authorize(request) {
      authCalls += 1
      assert.equal(request.destination.path, '/user/balance')
      assert.deepEqual(request.accepts, ['account', 'api-key'])
      return { kind: 'api-key', endpoint: 'https://api.deepseek.com/user/balance', headers: { authorization: 'Bearer test' } }
    },
  }
  const fetchImpl = async (url, init) => {
    fetches += 1
    assert.equal(url, 'https://api.deepseek.com/user/balance')
    assert.equal(init.method, 'GET')
    assert.equal(init.redirect, 'error')
    assert.equal(init.headers.authorization, 'Bearer test')
    return new Response(JSON.stringify({
      is_available: true,
      balance_infos: [{ currency: 'CNY', total_balance: '12.34', granted_balance: '1.00', topped_up_balance: '11.34' }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  const ctx = { get: (name) => (name === 'deepseekAuth' ? auth : undefined) }
  const reader = createBalanceReader(ctx, { consumer: 'test', fetchImpl, now: () => 1000 })

  assert.equal(reader.snapshot().state, 'loading')
  await reader.refresh(true)
  assert.equal(reader.snapshot().state, 'ready')
  assert.equal(reader.snapshot().total, 12.34)
  assert.equal(reader.snapshot().source, 'api-key')
  assert.equal(reader.snapshot().fetchedAt, 1000)
  assert.equal(fetches, 1)
  assert.equal(authCalls, 1)

  await reader.refresh(false)
  assert.equal(fetches, 1, 'cached within the TTL')
  await reader.refresh(true)
  assert.equal(fetches, 2, 'forced refresh bypasses the TTL')
})

test('reports missing credentials, failures, and rejection', async () => {
  const auth = { async authorize() { return { kind: 'api-key', endpoint: 'https://api.deepseek.com/user/balance', headers: {} } } }

  const noAuth = createBalanceReader({ get: () => undefined }, { consumer: 'test', fetchImpl: async () => new Response('{}') })
  await noAuth.refresh(true)
  assert.equal(noAuth.snapshot().state, 'unavailable')

  const noCred = createBalanceReader({ get: () => ({ async authorize() { return undefined } }) }, { consumer: 'test', fetchImpl: async () => new Response('{}') })
  await noCred.refresh(true)
  assert.equal(noCred.snapshot().state, 'unavailable')

  const network = createBalanceReader({ get: () => auth }, { consumer: 'test', fetchImpl: async () => { throw new Error('network down') } })
  await network.refresh(true)
  assert.equal(network.snapshot().state, 'failed')
  assert.match(network.snapshot().error, /network down/)

  const rejected = createBalanceReader({ get: () => auth }, { consumer: 'test', fetchImpl: async () => new Response('no', { status: 401 }) })
  await rejected.refresh(true)
  assert.equal(rejected.snapshot().state, 'failed')
  assert.match(rejected.snapshot().error, /401/)
})
