/**
 * Client half of the DeepSeek API usage monitor.
 *
 * A compact card in the sidebar footer above Settings. It shows today's CNY
 * cost and token count; pointing at it (or focusing it) opens the detailed
 * panel with the input/output/cache split, month and lifetime totals, the last
 * days, and the per-model breakdown.
 *
 * The card does not compute usage; the Host half folds the provider-reported
 * usage from the Session log and serves it at `/usage-monitor/summary`.
 */
window.__ModuleLoader__.load({
  id: '@local/deepseek-api-usage-monitor',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'deepseek-api-usage-monitor'
    const SUMMARY_URL = '/usage-monitor/summary'
    const REFRESH_URL = '/usage-monitor/refresh'
    const POPOVER_WIDTH = 316

    const EN = {
      'title': 'DeepSeek API usage',
      'today': 'Today',
      'monthCost': 'Month ¥{cost}',
      'unavailable': 'Usage unavailable',
      'loading': 'Counting…',
      'refresh': 'Refresh usage',
      'inputMiss': 'Input · cache miss',
      'cacheHit': 'Input · cache hit',
      'output': 'Output',
      'requests': '{count} calls',
      'cacheRate': 'Cache hit {rate}',
      'month': 'This month',
      'allTime': 'All time',
      'lastDays': 'Recent days',
      'models': 'Models',
      'pricingNote': 'List prices · updated {date}',
      'peakNote': 'Peak-hours billing doubles the rate on Beijing workdays 09–12 and 14–18.',
      'estimatedNote': '{count} calls had no price match and were estimated at {model}.',
      'failedNote': '{count} Session logs could not be read.',
      'scanning': 'Counting {scanned}/{total} Sessions…',
      'sourceNote': 'Usage source: this machine’s Session logs',
      'empty': 'No usage recorded yet',
      'retry': 'Retry',
      'errorBanner': 'Usage could not be loaded ({detail})',
      'stale': 'Last refresh failed',
      'ariaOpen': 'Show DeepSeek API usage details',
      'refreshing': 'Refreshing…',
      'status.live': 'Live',
      'status.building': 'Counting',
      'status.stale': 'Refresh failed',
      'status.error': 'Unavailable',
      'cacheShort': 'cache {rate}',
      'brand': 'DeepSeek API',
      'tokensShort': '{count} tok',
      'estimateNote': 'Estimated from official list prices — not a bill (no discounts or grants).',
      'modelsAllTime': 'Models · all time',
      'updatedAt': 'Updated {time}',
      'peakCost': 'Peak ¥{cost}',
      'balance': 'Balance',
      'balanceBreakdown': 'Top-up {toppedUp} · granted {granted}',
      'balanceSource': 'via {source}',
      'sourceAccount': 'DeepSeek account',
      'sourceApiKey': 'API key',
      'balanceLoading': 'Reading balance…',
      'balanceUnavailable': 'No DeepSeek credential is configured (account sign-in or API key).',
      'balanceFailed': 'Balance unavailable ({detail})',
      'balanceStale': 'Balance refresh failed — showing the last value',
      'balanceLow': 'Low balance — API calls may fail',
      'balanceUsdOnly': 'No CNY wallet; showing the USD balance.',
      'balanceOther': 'Also {currency} {amount}',
    }

    const ZH = {
      'title': 'DeepSeek API 用量',
      'today': '今日',
      'monthCost': '本月 ¥{cost}',
      'unavailable': '用量不可用',
      'loading': '统计中…',
      'refresh': '刷新用量',
      'inputMiss': '输入 · 未命中缓存',
      'cacheHit': '输入 · 命中缓存',
      'output': '输出',
      'requests': '{count} 次调用',
      'cacheRate': '缓存命中 {rate}',
      'month': '本月',
      'allTime': '累计',
      'lastDays': '近 7 天',
      'models': '模型',
      'pricingNote': '官方刊例价 · {date} 更新',
      'peakNote': '高峰时段（北京时间工作日 9–12 时、14–18 时）按双倍价计费。',
      'estimatedNote': '{count} 次调用未匹配到价格，按 {model} 估算。',
      'failedNote': '{count} 个会话日志读取失败。',
      'scanning': '正在统计 {scanned}/{total} 个会话…',
      'sourceNote': '用量来源：本机会话日志',
      'empty': '还没有用量记录',
      'retry': '重试',
      'errorBanner': '用量数据读取失败（{detail}）',
      'stale': '上次刷新失败',
      'ariaOpen': '查看 DeepSeek API 用量详情',
      'refreshing': '刷新中…',
      'status.live': '实时',
      'status.building': '统计中',
      'status.stale': '刷新失败',
      'status.error': '不可用',
      'cacheShort': '缓存 {rate}',
      'brand': 'DeepSeek API',
      'tokensShort': '{count} tok',
      'estimateNote': '按官方刊例价估算，非官方账单（未计折扣、赠金）。',
      'modelsAllTime': '模型 · 累计',
      'updatedAt': '更新于 {time}',
      'peakCost': '峰值 ¥{cost}',
      'balance': '余额',
      'balanceBreakdown': '充值 {toppedUp} · 赠送 {granted}',
      'balanceSource': '来源：{source}',
      'sourceAccount': 'DeepSeek 账号',
      'sourceApiKey': 'API Key',
      'balanceLoading': '读取余额…',
      'balanceUnavailable': '未配置 DeepSeek 凭据（账号登录或 API Key）。',
      'balanceFailed': '余额读取失败（{detail}）',
      'balanceStale': '余额刷新失败，显示上次结果',
      'balanceLow': '余额不足，API 调用可能失败',
      'balanceUsdOnly': '账户没有人民币钱包，显示美元余额。',
      'balanceOther': '另有 {currency} {amount}',
    }

    const EMPTY_BUCKET = {
      cost: 0,
      tokens: 0,
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      requests: 0,
      estimatedCost: 0,
      estimatedRequests: 0,
      cacheHitRate: 0,
    }

    function bucketOf(value) {
      return value !== null && typeof value === 'object' ? Object.assign({}, EMPTY_BUCKET, value) : EMPTY_BUCKET
    }

    function formatMoney(value) {
      const n = Number.isFinite(value) && value > 0 ? value : 0
      if (n >= 1) return n.toFixed(2)
      if (n >= 0.01) return n.toFixed(3)
      if (n > 0) return n.toFixed(4)
      return '0.00'
    }

    function formatTokens(value) {
      const n = Number.isFinite(value) && value > 0 ? value : 0
      if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`
      if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`
      if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)}K`
      return String(Math.round(n))
    }

    function formatPercent(rate) {
      const n = Number.isFinite(rate) ? rate : 0
      return `${Math.round(n * 100)}%`
    }

    function formatBalance(value) {
      const n = Number.isFinite(value) && value >= 0 ? value : 0
      if (n >= 1000) return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      return n.toFixed(2)
    }

    function formatClock(ms) {
      const value = Number(ms)
      return Number.isFinite(value)
        ? new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : '—'
    }

    function balanceText(balance) {
      if (balance === null || balance === undefined || typeof balance !== 'object') return '—'
      if (balance.state === 'ready' && Number.isFinite(Number(balance.total))) {
        return `${balance.currency === 'CNY' ? '¥' : '$'}${formatBalance(Number(balance.total))}`
      }
      if (balance.state === 'loading') return '…'
      return '—'
    }

    function costLabel(bucket, t) {
      if (bucket.requests === 0) return '¥0.00'
      const prefix = bucket.estimatedRequests > 0 ? '≈' : ''
      return `${prefix}¥${formatMoney(bucket.cost)}`
    }

    function dayNumber(day) {
      return typeof day === 'string' && day.length >= 10 ? day.slice(8, 10) : ''
    }

    function statusOf(data, failure, building) {
      if (building || data?.building === true) return 'building'
      if (failure !== null && data === null) return 'error'
      if (failure !== null) return 'stale'
      return 'live'
    }

    function RefreshIcon() {
      return h('svg', { viewBox: '0 0 20 20', width: 14, height: 14, 'aria-hidden': true, focusable: false },
        h('path', {
          d: 'M15.5 10a5.5 5.5 0 1 1-1.6-3.9M15.5 4.2v3.2h-3.2',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': 1.6,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }))
    }

    function Spark(props) {
      const days = Array.isArray(props.days) ? props.days : []
      const height = props.height ?? 16
      const max = days.reduce((top, day) => Math.max(top, Number(day?.cost) || 0), 0.000001)
      return h('span', { className: 'dsum-spark', style: { height: `${height}px` }, 'aria-hidden': true },
        days.map((day, index) => {
          const cost = Number(day?.cost) || 0
          const size = cost > 0 ? Math.max(2, Math.round(Math.sqrt(cost / max) * height)) : 2
          return h('span', { key: day?.day ?? index, className: 'dsum-spark-slot' },
            h('span', {
              className: 'dsum-spark-bar',
              style: { height: `${size}px`, opacity: cost > 0 ? 0.45 + 0.55 * (cost / max) : 0.18 },
            }))
        }))
    }

    function TokenRow(props) {
      const { label, value, total, tone } = props
      const share = total > 0 ? Math.max(1.5, (value / total) * 100) : 0
      return h('div', { className: 'dsum-kv-row' },
        h('span', { className: 'dsum-kv-label' }, label),
        h('span', { className: 'dsum-kv-track' }, h('span', { className: 'dsum-kv-fill', 'data-tone': tone, style: { width: `${share}%` } })),
        h('span', { className: 'dsum-kv-value' }, formatTokens(value)))
    }

    function TokenBreakdown(props) {
      const bucket = bucketOf(props.bucket)
      const total = bucket.input + bucket.cacheRead + bucket.output
      return h('div', { className: 'dsum-kv' },
        h(TokenRow, { label: props.t('inputMiss'), value: bucket.input, total, tone: 'brand' }),
        h(TokenRow, { label: props.t('cacheHit'), value: bucket.cacheRead, total, tone: 'success' }),
        h(TokenRow, { label: props.t('output'), value: bucket.output, total, tone: 'warn' }))
    }

    function DayChart(props) {
      const days = Array.isArray(props.days) ? props.days : []
      const max = days.reduce((top, day) => Math.max(top, Number(day?.cost) || 0), 0.000001)
      const barWidth = 10
      const gap = 3
      const height = 44
      const width = Math.max(1, days.length * (barWidth + gap) - gap)
      return h('div', { className: 'dsum-chart' },
        h('svg', {
          className: 'dsum-chart-svg',
          viewBox: `0 0 ${width} ${height}`,
          preserveAspectRatio: 'none',
          'aria-hidden': true,
        }, days.map((day, index) => {
          const cost = Number(day?.cost) || 0
          const size = cost > 0 ? Math.max(2, Math.sqrt(cost / max) * height) : 2
          return h('rect', {
            key: day.day,
            x: index * (barWidth + gap),
            y: height - size,
            width: barWidth,
            height: size,
            rx: 1.5,
            fill: 'var(--dsw-alias-brand-primary)',
            opacity: cost > 0 ? 0.92 : 0.2,
          })
        })),
        h('div', { className: 'dsum-chart-days' }, days.map((day) => h('span', {
          key: day.day,
          className: 'dsum-chart-day',
          title: `${day.day} · ¥${formatMoney(day?.cost)}`,
        }, dayNumber(day.day)))))
    }

    function TotalRow(props) {
      return h('div', { className: 'dsum-total-row' },
        h('span', { className: 'dsum-total-label' }, props.label),
        h('span', { className: 'dsum-total-cost' }, costLabel(bucketOf(props.bucket), props.t)),
        h('span', { className: 'dsum-total-tokens' }, formatTokens(bucketOf(props.bucket).tokens)))
    }

    function ModelList(props) {
      const models = Array.isArray(props.models) ? props.models : []
      if (models.length === 0) return h('div', { className: 'dsum-empty' }, props.t('empty'))
      const maxCost = models.reduce((top, model) => Math.max(top, Number(model.cost) || 0), 0.000001)
      return h('div', { className: 'dsum-models' }, models.slice(0, 4).map((model) => {
        const cost = Number(model.cost) || 0
        return h('div', { className: 'dsum-model', key: model.id },
          h('div', { className: 'dsum-model-head' },
            h('span', { className: 'dsum-model-name', title: model.id }, model.label || model.id),
            h('span', { className: 'dsum-model-cost' }, `${model.estimated ? '≈' : ''}¥${formatMoney(cost)}`)),
          h('div', { className: 'dsum-model-meta' },
            h('span', { className: 'dsum-model-track' }, h('span', { className: 'dsum-model-fill', style: { width: `${Math.max(2, (cost / maxCost) * 100)}%` } })),
            h('span', { className: 'dsum-model-tokens' }, `${formatTokens(model.tokens)} · ${props.t('cacheShort', { rate: formatPercent(model.cacheHitRate ?? 0) })}`)))
      }))
    }

    const CSS = [
      '.dsum-root{display:block;width:100%;min-width:0;position:relative;z-index:3;font-size:12px;line-height:1.35}',
      '.dsum-root[data-rail="true"]{width:auto;display:flex;justify-content:center}',
      '.dsum-card{box-sizing:border-box;display:flex;flex-direction:column;gap:6px;width:100%;margin:0;padding:8px 10px;',
      'border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);isolation:isolate;',
      'color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;appearance:none;',
      'transition:background-color .12s ease,border-color .12s ease}',
      '.dsum-card:hover{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2)}',
      '.dsum-card:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.dsum-card[data-state="error"],.dsum-card[data-state="stale"]{border-color:var(--dsw-alias-state-warn-primary)}',
      '.dsum-root[data-rail="true"] .dsum-card{width:36px;height:36px;padding:0;align-items:center;justify-content:center;gap:1px;border-radius:10px}',
      '.dsum-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;min-width:0}',
      '.dsum-kicker{display:inline-flex;align-items:center;gap:5px;color:var(--dsw-alias-label-secondary);font-size:10px;white-space:nowrap}',
      '.dsum-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-idle-primary);flex:none}',
      '.dsum-dot[data-state="live"]{background:var(--dsw-alias-state-success-primary)}',
      '.dsum-dot[data-state="building"]{background:var(--dsw-alias-brand-primary)}',
      '.dsum-dot[data-state="stale"],.dsum-dot[data-state="error"]{background:var(--dsw-alias-state-warn-primary)}',
      '.dsum-cost{font-size:15px;font-weight:600;letter-spacing:.01em;white-space:nowrap;margin-left:auto;font-variant-numeric:tabular-nums}',
      '.dsum-cost-period{font-size:10px;font-weight:400;color:var(--dsw-alias-label-secondary);margin-right:3px}',
      '.dsum-tokens{color:var(--dsw-alias-label-secondary);font-size:10px;white-space:nowrap;font-variant-numeric:tabular-nums}',
      '.dsum-foot{display:flex;align-items:center;gap:8px;min-width:0}',
      '.dsum-spark{display:inline-flex;align-items:flex-end;gap:3px;flex:1;min-width:0;overflow:hidden;',
      'border-bottom:1px solid var(--dsw-alias-border-l1);padding-bottom:1px;box-sizing:content-box}',
      '.dsum-spark-slot{display:flex;align-items:flex-end;justify-content:center;flex:1;min-width:0;height:100%}',
      '.dsum-spark-bar{display:block;width:100%;max-width:8px;border-radius:1px;background:var(--dsw-alias-brand-primary);flex:none}',
      '.dsum-month{color:var(--dsw-alias-label-secondary);font-size:11px;white-space:nowrap;font-variant-numeric:tabular-nums}',
      '.dsum-chevron{flex:none;font-size:12px;line-height:1;color:var(--dsw-alias-label-secondary)}',
      '.dsum-balance-line{display:flex;align-items:baseline;gap:6px;min-width:0}',
      '.dsum-balance-label{font-size:10px;color:var(--dsw-alias-label-secondary);white-space:nowrap}',
      '.dsum-balance-value{margin-left:auto;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.dsum-balance-value[data-state="failed"],.dsum-balance-value[data-state="unavailable"]{color:var(--dsw-alias-label-secondary);font-weight:400}',
      '.dsum-rail-glyph{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary);line-height:1}',
      '.dsum-rail-spark{display:flex;align-items:flex-end;gap:1px;height:9px}',
      '.dsum-rail-spark .dsum-spark-bar{width:2px;max-width:2px;border-radius:1px}',
      '.dsum-pop{position:fixed;z-index:70;box-sizing:border-box;display:flex;flex-direction:column;gap:10px;',
      'padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-overlay);',
      'color:var(--dsw-alias-label-primary);overflow:auto;overscroll-behavior:contain;',
      'box-shadow:0 12px 32px color-mix(in srgb, var(--dsw-alias-label-primary) 16%, transparent)}',
      '.dsum-pop-head{display:flex;align-items:center;gap:6px;min-width:0}',
      '.dsum-pop-title{font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.dsum-pop-status{margin-left:auto;color:var(--dsw-alias-label-secondary);font-size:10px;white-space:nowrap}',
      '.dsum-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;margin:0;',
      'border:none;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;flex:none}',
      '.dsum-icon-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
      '.dsum-icon-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.dsum-icon-btn[disabled]{opacity:.5;cursor:default}',
      '.dsum-hero{display:flex;align-items:baseline;gap:8px}',
      '.dsum-hero-cost{font-size:22px;font-weight:650;letter-spacing:.01em;font-variant-numeric:tabular-nums}',
      '.dsum-hero-tokens{margin-left:auto;color:var(--dsw-alias-label-secondary);font-size:11px;font-variant-numeric:tabular-nums}',
      '.dsum-hero-sub{display:flex;gap:10px;color:var(--dsw-alias-label-secondary);font-size:10px;flex-wrap:wrap}',
      '.dsum-balance-head{display:flex;align-items:baseline;gap:8px}',
      '.dsum-balance-amount{margin-left:auto;font-size:16px;font-weight:650;letter-spacing:.01em;font-variant-numeric:tabular-nums}',
      '.dsum-kv{display:flex;flex-direction:column;gap:5px;margin-top:2px}',
      '.dsum-kv-row{display:flex;align-items:center;gap:6px;font-size:10px;color:var(--dsw-alias-label-secondary)}',
      '.dsum-kv-label{flex:none;white-space:nowrap}',
      '.dsum-kv-track{flex:1;min-width:10px;height:4px;border-radius:2px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}',
      '.dsum-kv-fill{display:block;height:100%;border-radius:2px;background:var(--dsw-alias-brand-primary)}',
      '.dsum-kv-fill[data-tone="success"]{background:var(--dsw-alias-state-success-primary)}',
      '.dsum-kv-fill[data-tone="warn"]{background:var(--dsw-alias-state-warn-primary)}',
      '.dsum-kv-value{flex:none;min-width:44px;text-align:right;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}',
      '.dsum-section{display:flex;flex-direction:column;gap:6px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1)}',
      '.dsum-section-title{font-size:10px;font-weight:600;color:var(--dsw-alias-label-secondary);letter-spacing:.02em}',
      '.dsum-section-title-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px}',
      '.dsum-section-hint{font-size:9px;color:var(--dsw-alias-label-secondary);white-space:nowrap;font-variant-numeric:tabular-nums}',
      '.dsum-total-row{display:flex;align-items:baseline;gap:8px;font-size:11px}',
      '.dsum-total-label{color:var(--dsw-alias-label-secondary);flex:none}',
      '.dsum-total-cost{margin-left:auto;font-weight:600;font-variant-numeric:tabular-nums}',
      '.dsum-total-tokens{color:var(--dsw-alias-label-secondary);min-width:52px;text-align:right;font-variant-numeric:tabular-nums}',
      '.dsum-chart{display:flex;flex-direction:column;gap:4px;padding-top:4px}',
      '.dsum-chart-svg{display:block;width:100%;height:44px}',
      '.dsum-chart-days{display:flex;gap:3px}',
      '.dsum-chart-day{flex:1;min-width:0;text-align:center;font-size:9px;color:var(--dsw-alias-label-secondary);line-height:1;font-variant-numeric:tabular-nums}',
      '.dsum-models{display:flex;flex-direction:column;gap:7px}',
      '.dsum-model{display:flex;flex-direction:column;gap:3px}',
      '.dsum-model-head{display:flex;align-items:baseline;gap:8px;font-size:11px}',
      '.dsum-model-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dsum-model-cost{margin-left:auto;font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums}',
      '.dsum-model-meta{display:flex;align-items:center;gap:6px;font-size:10px;color:var(--dsw-alias-label-secondary)}',
      '.dsum-model-track{flex:1;min-width:10px;height:3px;border-radius:2px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}',
      '.dsum-model-fill{display:block;height:100%;border-radius:2px;background:var(--dsw-alias-brand-primary);opacity:.85}',
      '.dsum-model-tokens{flex:none;white-space:nowrap;font-variant-numeric:tabular-nums}',
      '.dsum-note{color:var(--dsw-alias-label-secondary);font-size:10px;line-height:1.45}',
      '.dsum-warn{color:var(--dsw-alias-state-warn-primary);font-size:10px;line-height:1.45}',
      '.dsum-error{display:flex;flex-direction:column;gap:6px;font-size:11px;color:var(--dsw-alias-label-secondary)}',
      '.dsum-button{appearance:none;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);',
      'color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;padding:4px 10px;border-radius:7px;cursor:pointer;align-self:flex-start}',
      '.dsum-button:hover{background:var(--dsw-alias-bg-layer-2)}',
      '.dsum-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.dsum-empty{font-size:11px;color:var(--dsw-alias-label-secondary)}',
      '@media (prefers-reduced-motion: reduce){.dsum-card{transition:none}}',
    ].join('')

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)

        ctx.effect(() => {
          const disposers = [
            ctx.locale.register(NS, 'en', EN),
            ctx.locale.register(NS, 'zh', ZH),
          ]
          return () => {
            for (const dispose of disposers) dispose()
          }
        }, 'deepseek-api-usage-monitor: locale')

        function UsageMonitor(props) {
          const wide = props === null || props === undefined || props.wide !== false
          const [data, setData] = React.useState(null)
          const [failure, setFailure] = React.useState(null)
          const [busy, setBusy] = React.useState(false)
          const [open, setOpen] = React.useState(false)
          const [pinned, setPinned] = React.useState(false)
          const [anchor, setAnchor] = React.useState(null)
          const [, setLocaleRevision] = React.useState(0)

          const cardRef = React.useRef(null)
          const rootRef = React.useRef(null)
          const hoverTimerRef = React.useRef(null)
          const pinnedRef = React.useRef(false)
          const inFlightRef = React.useRef(false)
          const mountedRef = React.useRef(true)

          React.useEffect(() => () => {
            mountedRef.current = false
          }, [])

          React.useEffect(() => ctx.locale.subscribe(() => {
            setLocaleRevision((revision) => revision + 1)
          }), [])

          React.useEffect(() => {
            pinnedRef.current = pinned
          }, [pinned])

          const measure = React.useCallback(() => {
            const node = cardRef.current
            if (node === null) return null
            const rect = node.getBoundingClientRect()
            const next = { top: rect.top, left: rect.left, width: rect.width }
            setAnchor(next)
            return next
          }, [])

          const load = React.useCallback(async (refresh) => {
            if (inFlightRef.current) return
            inFlightRef.current = true
            setBusy(true)
            try {
              const response = await fetch(refresh === true ? REFRESH_URL : SUMMARY_URL, {
                cache: 'no-store',
                credentials: 'same-origin',
                headers: { accept: 'application/json' },
              })
              if (!response.ok) throw new Error(`HTTP ${response.status}`)
              const payload = await response.json()
              if (payload === null || typeof payload !== 'object' || payload.ok !== true) {
                throw new Error('invalid payload')
              }
              if (!mountedRef.current) return
              setData(payload)
              setFailure(null)
            } catch (cause) {
              if (!mountedRef.current) return
              setFailure(cause instanceof Error ? cause.message : String(cause))
            } finally {
              inFlightRef.current = false
              if (mountedRef.current) setBusy(false)
            }
          }, [])

          React.useEffect(() => {
            let stopped = false
            let timer
            const tick = async () => {
              if (stopped) return
              const hidden = typeof document !== 'undefined' && document.hidden
              if (!hidden) await load(false)
              if (stopped) return
              timer = setTimeout(tick, open ? 8000 : 30000)
            }
            void tick()
            return () => {
              stopped = true
              clearTimeout(timer)
            }
          }, [load, open])

          React.useEffect(() => {
            if (!open) return undefined
            const onPointerDown = (event) => {
              const root = rootRef.current
              if (root !== null && event.target instanceof Node && root.contains(event.target)) return
              setPinned(false)
              setOpen(false)
            }
            const onKeyDown = (event) => {
              if (event.key === 'Escape') {
                setPinned(false)
                setOpen(false)
              }
            }
            const onLayout = () => {
              if (measure() === null) return
            }
            document.addEventListener('pointerdown', onPointerDown, true)
            document.addEventListener('keydown', onKeyDown)
            window.addEventListener('resize', onLayout)
            window.addEventListener('scroll', onLayout, true)
            return () => {
              document.removeEventListener('pointerdown', onPointerDown, true)
              document.removeEventListener('keydown', onKeyDown)
              window.removeEventListener('resize', onLayout)
              window.removeEventListener('scroll', onLayout, true)
            }
          }, [open, measure])

          React.useEffect(() => () => clearTimeout(hoverTimerRef.current), [])

          const cancelClose = () => {
            clearTimeout(hoverTimerRef.current)
          }

          const openNow = () => {
            cancelClose()
            measure()
            setOpen(true)
          }

          const scheduleClose = () => {
            clearTimeout(hoverTimerRef.current)
            hoverTimerRef.current = setTimeout(() => {
              if (!pinnedRef.current) setOpen(false)
            }, 180)
          }

          const togglePin = () => {
            cancelClose()
            if (pinnedRef.current) {
              setPinned(false)
              pinnedRef.current = false
              setOpen(false)
              return
            }
            measure()
            setPinned(true)
            pinnedRef.current = true
            setOpen(true)
          }

          const onRefresh = (event) => {
            event.preventDefault()
            event.stopPropagation()
            void load(true)
          }

          const status = statusOf(data, failure, busy && data === null)
          const today = bucketOf(data?.today)
          const month = bucketOf(data?.month)
          const allTime = bucketOf(data?.allTime)
          const days = Array.isArray(data?.days) ? data.days.slice(-7) : []
          const models = Array.isArray(data?.models) ? data.models : []
          const pricing = data?.pricing !== null && typeof data?.pricing === 'object' ? data.pricing : {}
          const scan = data?.scan !== null && typeof data?.scan === 'object' ? data.scan : {}
          const balance = data?.balance !== null && typeof data?.balance === 'object' ? data.balance : null
          const building = data?.building === true || (busy && data === null)
          const updatedAt = formatClock(data?.generatedAt)
          const peakDayCost = days.reduce((top, day) => Math.max(top, Number(day?.cost) || 0), 0)

          let popover = null
          if (open && anchor !== null) {
            const viewportWidth = typeof window === 'undefined' ? POPOVER_WIDTH + 16 : window.innerWidth
            const viewportHeight = typeof window === 'undefined' ? 800 : window.innerHeight
            const left = Math.min(Math.max(8, anchor.left), Math.max(8, viewportWidth - POPOVER_WIDTH - 8))
            const bottom = Math.max(8, viewportHeight - anchor.top)
            const maxHeight = Math.max(220, Math.min(500, anchor.top - 12))
            popover = h('div', {
              className: 'dsum-pop',
              role: 'dialog',
              'aria-label': t('title'),
              style: { left: `${left}px`, bottom: `${bottom}px`, width: `${POPOVER_WIDTH}px`, maxHeight: `${maxHeight}px` },
              onMouseEnter: cancelClose,
              onMouseLeave: scheduleClose,
            },
            h('div', { className: 'dsum-pop-head' },
              h('span', { className: 'dsum-dot', 'data-state': status, 'aria-hidden': true }),
              h('span', { className: 'dsum-pop-title' }, t('title')),
              h('span', { className: 'dsum-pop-status' }, t(`status.${status}`)),
              h('button', {
                className: 'dsum-icon-btn',
                type: 'button',
                title: t('refresh'),
                'aria-label': t('refresh'),
                onClick: onRefresh,
                disabled: busy || building,
              }, h(RefreshIcon))),

            failure !== null
              ? h('div', { className: 'dsum-warn' }, t('errorBanner', { detail: failure }))
              : null,

            building
              ? h('div', { className: 'dsum-note' }, t('scanning', {
                scanned: scan.scanned ?? 0,
                total: scan.sessions ?? 0,
              }))
              : null,

            data === null
              ? h('div', { className: 'dsum-note' }, t('loading'))
              : h('div', null,
                h('span', { className: 'dsum-section-title' }, t('today')),
                h('div', { className: 'dsum-hero' },
                  h('span', { className: 'dsum-hero-cost' }, costLabel(today, t)),
                  h('span', { className: 'dsum-hero-tokens' }, formatTokens(today.tokens))),
                h('div', { className: 'dsum-hero-sub' },
                  h('span', null, t('requests', { count: today.requests })),
                h('span', null, t('cacheRate', { rate: formatPercent(today.cacheHitRate) }))),
                h(TokenBreakdown, { bucket: today, t })),

            h('div', { className: 'dsum-section' },
              h('div', { className: 'dsum-balance-head' },
                h('span', { className: 'dsum-section-title' }, t('balance')),
                h('span', { className: 'dsum-balance-amount' }, balanceText(balance))),
              balance === null || balance.state === 'loading'
                ? h('div', { className: 'dsum-note' }, t('balanceLoading'))
                : balance.state === 'unavailable'
                  ? h('div', { className: 'dsum-note' }, t('balanceUnavailable'))
                  : balance.state === 'failed'
                    ? h('div', { className: 'dsum-warn' }, t('balanceFailed', { detail: balance.error ?? '—' }))
                    : h('div', null,
                      balance.currency === 'CNY'
                        ? h('div', { className: 'dsum-note' }, t('balanceBreakdown', {
                          toppedUp: `¥${formatBalance(Number(balance.toppedUp) || 0)}`,
                          granted: `¥${formatBalance(Number(balance.granted) || 0)}`,
                        }))
                        : h('div', { className: 'dsum-note' }, t('balanceUsdOnly')),
                      balance.available === false
                        ? h('div', { className: 'dsum-warn' }, t('balanceLow'))
                        : null),
              balance !== null && balance.stale === true
                ? h('div', { className: 'dsum-warn' }, t('balanceStale'))
                : null,
              balance !== null && Array.isArray(balance.others) && balance.others.length > 0
                ? h('div', { className: 'dsum-note' }, balance.others.map((wallet) => t('balanceOther', {
                  currency: wallet.currency,
                  amount: `${wallet.currency === 'CNY' ? '¥' : '$'}${formatBalance(Number(wallet.total) || 0)}`,
                })).join(' · '))
                : null,
              balance !== null && typeof balance.source === 'string'
                ? h('div', { className: 'dsum-note' }, t('balanceSource', {
                  source: t(balance.source === 'account' ? 'sourceAccount' : 'sourceApiKey'),
                }))
                : null,
              balance !== null && balance.fetchedAt !== null && balance.fetchedAt !== undefined
                ? h('div', { className: 'dsum-note' }, t('updatedAt', { time: formatClock(balance.fetchedAt) }))
                : null),

            h('div', { className: 'dsum-section' },
              h(TotalRow, { label: t('month'), bucket: month, t }),
              h(TotalRow, { label: t('allTime'), bucket: allTime, t })),

            h('div', { className: 'dsum-section' },
              h('div', { className: 'dsum-section-title-row' },
                h('span', { className: 'dsum-section-title' }, t('lastDays')),
                h('span', { className: 'dsum-section-hint' }, t('peakCost', { cost: formatMoney(peakDayCost) }))),
              h(DayChart, { days })),

            h('div', { className: 'dsum-section' },
              h('span', { className: 'dsum-section-title' }, t('modelsAllTime')),
              h(ModelList, { models, t })),

            h('div', { className: 'dsum-section' },
              h('div', { className: 'dsum-note' }, t('pricingNote', { date: pricing.updated ?? '—' })),
              h('div', { className: 'dsum-note' }, t('estimateNote')),
              h('div', { className: 'dsum-note' }, t('peakNote')),
              allTime.estimatedRequests > 0
                ? h('div', { className: 'dsum-warn' }, t('estimatedNote', {
                  count: allTime.estimatedRequests,
                  model: pricing.fallbackModel ?? 'deepseek-flash',
                }))
                : null,
              (scan.failed ?? 0) > 0
                ? h('div', { className: 'dsum-warn' }, t('failedNote', { count: scan.failed }))
                : null,
              failure !== null ? h('div', { className: 'dsum-warn' }, t('stale')) : null,
              h('div', { className: 'dsum-note' }, t('updatedAt', { time: updatedAt })),
              h('div', { className: 'dsum-note' }, t('sourceNote'))))
          }

          const cardContent = wide
            ? [
              h('div', { className: 'dsum-head', key: 'head' },
                h('span', { className: 'dsum-kicker' },
                  h('span', { className: 'dsum-dot', 'data-state': status, 'aria-hidden': true }),
                  t('brand')),
                data === null
                  ? h('span', { className: 'dsum-cost' }, failure === null ? '—' : t('unavailable'))
                  : h('span', { className: 'dsum-cost' },
                    h('span', { className: 'dsum-cost-period' }, t('today')),
                    `${today.estimatedRequests > 0 ? '≈' : ''}¥${formatMoney(today.cost)}`),
                data === null ? null : h('span', { className: 'dsum-tokens' }, t('tokensShort', { count: formatTokens(today.tokens) }))),
              h('div', { className: 'dsum-foot', key: 'foot' },
                h(Spark, { days, height: 16 }),
                h('span', { className: 'dsum-month' }, data === null
                  ? (failure === null ? t('loading') : t('unavailable'))
                  : t('monthCost', { cost: `${month.estimatedRequests > 0 ? '≈' : ''}${formatMoney(month.cost)}` })),
                h('span', { className: 'dsum-chevron', 'aria-hidden': true }, '›')),
              h('div', { className: 'dsum-balance-line', key: 'balance' },
                h('span', { className: 'dsum-balance-label' }, t('balance')),
                h('span', { className: 'dsum-balance-value', 'data-state': balance?.state ?? 'none' }, balanceText(balance))),
            ]
            : [
              h('span', { className: 'dsum-rail-spark', key: 'spark' }, (days.length > 0 ? days.slice(-4) : [0, 0, 0, 0]).map((day, index) => {
                const cost = Number(day?.cost) || 0
                const max = Math.max(0.000001, ...days.map((item) => Number(item?.cost) || 0))
                return h('span', {
                  key: index,
                  className: 'dsum-spark-bar',
                  style: { height: `${Math.max(2, Math.round(Math.sqrt(cost / max) * 9))}px`, opacity: cost > 0 ? 0.9 : 0.2 },
                })
              })),
              h('span', { className: 'dsum-rail-glyph', key: 'glyph' }, '¥'),
            ]

          return h('div', {
            className: 'dsum-root',
            ref: rootRef,
            'data-rail': wide ? 'false' : 'true',
            onMouseEnter: openNow,
            onMouseLeave: scheduleClose,
            onBlur: (event) => {
              if (event.currentTarget.contains(event.relatedTarget)) return
              scheduleClose()
            },
          },
          h('style', null, CSS),
          h('button', {
            ref: cardRef,
            type: 'button',
            className: 'dsum-card',
            'data-state': status,
            'aria-expanded': open,
            'aria-haspopup': 'dialog',
            'aria-label': `${t('ariaOpen')} · ${t(`status.${status}`)}`,
            onClick: togglePin,
            onFocus: openNow,
          }, cardContent),
          popover)
        }

        ctx.effect(() => ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'deepseek-api-usage-monitor',
          order: -40,
        }, UsageMonitor)), 'deepseek-api-usage-monitor: sidebar card')
      },
    }
  },
})
