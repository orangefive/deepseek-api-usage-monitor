import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_HOLIDAYS,
  buildPricing,
  isPeak,
  priceUsage,
  resolveModel,
} from '../lib/pricing.js'

const pricing = buildPricing()
const usage = { inputTokens: 1000, outputTokens: 2000, cacheReadTokens: 100000, cacheWriteTokens: 0 }

test('model resolution, aliases, and fallback', () => {
  assert.equal(resolveModel('deepseek-flash', pricing).key, 'deepseek-flash')
  assert.equal(resolveModel('deepseek-flash', pricing).estimated, false)
  assert.equal(resolveModel('deepseek-v4-flash', pricing).key, 'deepseek-flash')
  assert.equal(resolveModel('deepseek-v4-flash', pricing).estimated, false)
  assert.equal(resolveModel('deepseek-v4-flash-vision-exp', pricing).key, 'deepseek-flash')
  assert.equal(resolveModel('deepseek-v4-pro', pricing).key, 'deepseek-v4-pro')
  assert.equal(resolveModel('vendor/deepseek-flash', pricing).key, 'deepseek-flash')
  assert.equal(resolveModel('some-unknown-model', pricing).estimated, true)
  assert.equal(resolveModel('some-unknown-model', pricing).key, 'deepseek-flash')
})

test('peak clock in Beijing time, on weekdays, and around holidays', () => {
  const at = (iso) => Date.parse(iso)
  assert.equal(isPeak(at('2026-12-14T09:00:00+08:00'), pricing.holidays), true)
  assert.equal(isPeak(at('2026-12-14T10:00:00+08:00'), pricing.holidays), true)
  assert.equal(isPeak(at('2026-12-14T11:59:00+08:00'), pricing.holidays), true)
  assert.equal(isPeak(at('2026-12-14T12:00:00+08:00'), pricing.holidays), false)
  assert.equal(isPeak(at('2026-12-14T13:00:00+08:00'), pricing.holidays), false)
  assert.equal(isPeak(at('2026-12-14T14:00:00+08:00'), pricing.holidays), true)
  assert.equal(isPeak(at('2026-12-14T17:59:00+08:00'), pricing.holidays), true)
  assert.equal(isPeak(at('2026-12-14T18:00:00+08:00'), pricing.holidays), false)
  assert.equal(isPeak(at('2026-12-19T10:00:00+08:00'), pricing.holidays), false, 'Saturday')
  assert.equal(isPeak(at('2026-12-20T10:00:00+08:00'), pricing.holidays), false, 'Sunday')
  assert.equal(isPeak(at('2026-10-01T10:00:00+08:00'), pricing.holidays), false, 'statutory holiday')
  assert.equal(isPeak(at('2026-12-14T10:00:00+08:00'), new Set()), true, 'holidays can be disabled')
  assert.ok(DEFAULT_HOLIDAYS.includes('2026-10-01'))
})

test('prices flash at twice the off-peak rate during peak', () => {
  const flash = resolveModel('deepseek-flash', pricing)
  const peak = priceUsage(usage, flash, true)
  const off = priceUsage(usage, flash, false)
  assert.equal(peak.cost, 0.022)
  assert.equal(off.cost, 0.011)
  assert.equal(off.tokens, 103000)
  assert.equal(off.input, 1000)
  assert.equal(off.cacheRead, 100000)
  assert.equal(off.output, 2000)
})

test('prices v4-pro at its own rates', () => {
  const pro = resolveModel('deepseek-v4-pro', pricing)
  const off = priceUsage(usage, pro, false)
  assert.equal(off.cost, (1000 * 4.5 + 100000 * 0.15 + 2000 * 13.5) / 1e6)
})

test('uses the declared total when it is valid and sums components otherwise', () => {
  const flash = resolveModel('deepseek-flash', pricing)
  assert.equal(priceUsage({ ...usage, totalTokens: 150000 }, flash, false).tokens, 150000)
  assert.equal(priceUsage({ ...usage, totalTokens: 10 }, flash, false).tokens, 103000)
  assert.equal(priceUsage({ inputTokens: -5, outputTokens: NaN, cacheReadTokens: 10 }, flash, false).input, 0)
  assert.equal(priceUsage({ inputTokens: -5, outputTokens: NaN, cacheReadTokens: 10 }, flash, false).output, 0)
})
