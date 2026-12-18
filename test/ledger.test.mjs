import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPricing, priceUsage, resolveModel } from '../lib/pricing.js'
import {
  createStats,
  foldLiveEvent,
  foldSnapshot,
  snapshotSummary,
} from '../lib/ledger.js'

const pricing = buildPricing()
const usage = { inputTokens: 1000, outputTokens: 2000, cacheReadTokens: 100000, cacheWriteTokens: 0 }
const event = (seq, time, model = 'deepseek-flash', u = usage) => ({
  type: 'assistant/message',
  seq,
  time,
  data: {
    usage: u,
    message: { role: 'assistant', source: { kind: 'model', provider: 'deepseek-official', model } },
  },
})
const state = (now, extra = {}) => ({
  pricing,
  dayCount: 7,
  building: false,
  builtAt: 1,
  error: null,
  progress: null,
  ...extra,
})

test('foldSnapshot skips the inherited prefix and builds day and model buckets', () => {
  const stats = createStats()
  const mondayPeak = Date.parse('2026-12-14T10:00:00+08:00')
  const tuesdayOffPeak = Date.parse('2026-12-15T13:00:00+08:00')
  const snapshot = {
    inheritedEventCount: 1,
    events: [event(0, mondayPeak), event(1, mondayPeak), event(2, tuesdayOffPeak)],
  }
  const folded = foldSnapshot(stats, snapshot, pricing, 'session-a')
  assert.equal(folded, 2)
  assert.equal(stats.inheritedSkipped, 1)
  assert.equal(stats.usageEvents, 2)
  assert.equal(stats.totals.requests, 2)
  assert.equal(stats.totals.tokens, 206000)
  assert.equal(stats.totals.input, 2000)
  assert.equal(stats.totals.output, 4000)
  assert.equal(stats.totals.cacheRead, 200000)
  const flash = resolveModel('deepseek-flash', pricing)
  const expected = priceUsage(usage, flash, true).cost + priceUsage(usage, flash, false).cost
  assert.ok(Math.abs(stats.totals.cost - expected) < 1e-9)

  const summary = snapshotSummary(stats, state(tuesdayOffPeak), tuesdayOffPeak)
  assert.equal(summary.today.day, '2026-12-15')
  assert.equal(summary.today.requests, 1)
  assert.equal(summary.month.requests, 2)
  assert.equal(summary.allTime.requests, 2)
  assert.equal(summary.models.length, 1)
  assert.equal(summary.models[0].id, 'deepseek-flash')
  assert.equal(summary.models[0].requests, 2)
  assert.equal(summary.providers[0].name, 'deepseek-official')
})

test('foldLiveEvent de-duplicates by sequence and counts newer events', () => {
  const stats = createStats()
  const time = Date.parse('2026-12-14T10:00:00+08:00')
  assert.equal(foldLiveEvent(stats, 'session-b', event(5, time), pricing), true)
  assert.equal(foldLiveEvent(stats, 'session-b', event(5, time), pricing), false)
  assert.equal(stats.totals.requests, 1)
  assert.equal(foldLiveEvent(stats, 'session-b', event(6, time, 'deepseek-flash', { inputTokens: 10, outputTokens: 5 }), pricing), true)
  assert.equal(stats.totals.requests, 2)
  assert.equal(stats.totals.tokens, 103015)
})

test('events already covered by a snapshot are ignored live', () => {
  const stats = createStats()
  const time = Date.parse('2026-12-14T10:00:00+08:00')
  foldSnapshot(stats, { inheritedEventCount: 0, events: [event(0, time)] }, pricing, 'session-c')
  assert.equal(foldLiveEvent(stats, 'session-c', event(0, time), pricing), false)
  assert.equal(foldLiveEvent(stats, 'session-c', event(1, time), pricing), true)
  assert.equal(stats.totals.requests, 2)
})

test('an unknown model is counted and marked as an estimate', () => {
  const stats = createStats()
  const time = Date.parse('2026-12-14T13:00:00+08:00')
  foldLiveEvent(stats, 'session-d', event(1, time, 'some-unknown-model'), pricing)
  const summary = snapshotSummary(stats, state(time), time)
  assert.equal(summary.allTime.requests, 1)
  assert.equal(summary.pricing.estimatedRequests, 1)
  assert.equal(summary.models[0].estimated, true)
  assert.deepEqual(summary.pricing.unpricedModels, ['some-unknown-model'])
})

test('usage without a positive token count is ignored', () => {
  const stats = createStats()
  const time = Date.parse('2026-12-14T10:00:00+08:00')
  const empty = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 }
  assert.equal(foldLiveEvent(stats, 'session-e', event(1, time, 'deepseek-flash', empty), pricing), false)
  assert.equal(stats.totals.requests, 0)
})
