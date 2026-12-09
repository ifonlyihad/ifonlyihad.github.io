(() => {
  'use strict';

  // One SSE connection per page. The integrated workspace uses batch delivery
  // so hundreds of symbols do not create hundreds of DOM CustomEvents/frame.
  const BATCH_ONLY = document.body?.dataset?.marketLiveMode === 'batch';
  const LIVE_COALESCE_MS = 120;
  const LIVE_BATCH_PER_FRAME = 64;
  const FALLBACK_POLL_MS = 10000;
  const STREAM_STALE_MS = 45000;
  const RECONNECT_MIN_MS = 2000;
  const RECONNECT_MAX_MS = 15000;
  const MAX_LATEST = 20000; // 보유·관심 + 나머지 전체 종목(약 9천 개)이 서로 밀려나지 않게

  const state = {
    source: null,
    connected: false,
    lastEventAt: 0,
    lastStreamAt: 0,
    retryTimer: 0,
    retryAttempt: 0,
    pollTimer: 0,
    pollInFlight: false,
    flushTimer: 0,
    flushRAF: 0,
    stateTimer: 0,
    latest: new Map(),
    pending: new Map(),
    stopped: false
  };

  function keyOf(item) {
    return `${String(item?.market || '').trim().toUpperCase()}|${String(item?.symbol || '').trim().toUpperCase()}`;
  }

  function normalize(item) {
    if (!item || typeof item !== 'object') return null;
    const market = String(item.market || '').trim().toUpperCase();
    const symbol = String(item.symbol || '').trim().toUpperCase();
    const price = Number(item.price ?? item.close ?? 0);
    if (!market || !symbol || !Number.isFinite(price) || price <= 0) return null;
    return {
      ...item,
      market,
      symbol,
      provider: String(item.provider || '').trim().toLowerCase(),
      price,
      open: Number(item.open || 0),
      high: Number(item.high || 0),
      low: Number(item.low || 0),
      change_val: Number(item.change_val ?? item.change_value ?? 0),
      change_rate: Number(item.change_rate || 0),
      volume: Number(item.volume || 0),
      bar_volume: Number(item.bar_volume || 0),
      captured_at: String(item.captured_at || ''),
      received_at: String(item.received_at || '')
    };
  }

  function sameQuote(a, b) {
    if (!a || !b) return false;
    return String(a.captured_at || '') === String(b.captured_at || '') &&
      Number(a.price || 0) === Number(b.price || 0) &&
      Number(a.volume || 0) === Number(b.volume || 0) &&
      Number(a.change_rate || 0) === Number(b.change_rate || 0);
  }

  function deriveBarVolume(quote, previous) {
    if (quote.provider !== 'naver') return;
    const currentSession = String(quote.captured_at || '').slice(0, 10);
    const previousSession = String(previous?.captured_at || '').slice(0, 10);
    if (previous && currentSession && currentSession === previousSession && quote.volume >= Number(previous.volume || 0)) {
      quote.bar_volume = Math.max(0, quote.volume - Number(previous.volume || 0));
      return;
    }
    if (!Number.isFinite(Number(quote.bar_volume)) || Number(quote.bar_volume) < 0 || !previous || currentSession !== previousSession) {
      quote.bar_volume = 0;
    }
  }

  function trimLatestIfNeeded() {
    if (state.latest.size <= MAX_LATEST) return;
    const removeCount = state.latest.size - MAX_LATEST;
    let removed = 0;
    for (const key of state.latest.keys()) {
      state.latest.delete(key);
      if (++removed >= removeCount) break;
    }
  }

  function scheduleStatePulse(source) {
    if (state.stateTimer) return;
    state.stateTimer = window.setTimeout(() => {
      state.stateTimer = 0;
      window.dispatchEvent(new CustomEvent('market-live-state', {
        detail: {
          connected: state.connected,
          source: source || 'quote',
          lastEventAt: state.lastEventAt,
          lastStreamAt: state.lastStreamAt,
          pending: state.pending.size
        }
      }));
    }, 1000);
  }

  function dispatchPendingFrame() {
    state.flushRAF = 0;
    if (!state.pending.size) return;
    const batch = [];
    for (const [key, quote] of state.pending) {
      state.pending.delete(key);
      batch.push(quote);
      if (batch.length >= LIVE_BATCH_PER_FRAME) break;
    }
    if (batch.length) {
      // Workspace modules consume one event per frame. Legacy/standalone pages
      // continue receiving the original per-quote event contract.
      window.dispatchEvent(new CustomEvent('market-live-batch', {detail: batch}));
      if (!BATCH_ONLY) {
        for (const quote of batch) {
          window.dispatchEvent(new CustomEvent('market-live-quote', {detail: quote}));
        }
      }
    }
    if (state.pending.size) state.flushRAF = requestAnimationFrame(dispatchPendingFrame);
  }

  function scheduleQuoteFlush() {
    if (state.flushTimer || state.flushRAF) return;
    state.flushTimer = window.setTimeout(() => {
      state.flushTimer = 0;
      if (!state.flushRAF) state.flushRAF = requestAnimationFrame(dispatchPendingFrame);
    }, LIVE_COALESCE_MS);
  }

  function store(item, source = 'quote', dispatch = true) {
    const quote = normalize(item);
    if (!quote) return null;
    const key = keyOf(quote);
    const previous = state.latest.get(key);
    deriveBarVolume(quote, previous);

    const previousID = Number(previous?.event_id || 0);
    const nextID = Number(quote.event_id || 0);
    if (previous && nextID > 0 && previousID >= nextID) return previous;
    if (previous && nextID <= 0 && sameQuote(previous, quote)) return previous;

    state.latest.set(key, quote);
    trimLatestIfNeeded();
    state.lastEventAt = Date.now();
    state.lastStreamAt = Date.now();
    if (dispatch) {
      state.pending.set(key, quote);
      scheduleQuoteFlush();
    }
    scheduleStatePulse(source);
    return quote;
  }

  function handleSnapshot(event) {
    state.lastStreamAt = Date.now();
    try {
      const rows = JSON.parse(event.data || '[]');
      if (Array.isArray(rows)) {
        // Snapshot seeds browser RAM only. Never fan out hundreds of startup
        // quote events; each module reads MarketLive.latest after bootstrap.
        for (const item of rows) store(item, 'snapshot', false);
        window.dispatchEvent(new CustomEvent('market-live-snapshot', {detail: {count: rows.length}}));
      }
    } catch (error) {
      console.error('[LIVE SSE] snapshot parse', error);
    }
  }

  function handleQuote(event) {
    state.lastStreamAt = Date.now();
    try {
      store(JSON.parse(event.data || '{}'), 'quote', true);
    } catch (error) {
      console.error('[LIVE SSE] quote parse', error);
    }
  }


  function handleQuoteBatch(event) {
    state.lastStreamAt = Date.now();
    try {
      const rows = JSON.parse(event.data || '[]');
      if (!Array.isArray(rows)) return;
      for (const item of rows) store(item, 'quote-batch', true);
    } catch (error) {
      console.error('[LIVE SSE] quote batch parse', error);
    }
  }

  function handleScreenRefresh(event) {
    state.lastStreamAt = Date.now();
    try {
      const detail = JSON.parse(event.data || '{}');
      window.dispatchEvent(new CustomEvent('market-screen-refresh', {detail}));
    } catch (error) {
      console.error('[LIVE SSE] screen refresh parse', error);
    }
  }

  function handleHeartbeat() {
    state.lastStreamAt = Date.now();
    if (!state.connected) setConnected(true, 'heartbeat');
  }

  function setConnected(value, source = 'sse') {
    const next = Boolean(value);
    const changed = state.connected !== next;
    state.connected = next;
    if (next) {
      state.lastStreamAt = Date.now();
      state.retryAttempt = 0;
    }
    if (changed || source !== 'quote') {
      window.dispatchEvent(new CustomEvent('market-live-state', {
        detail: {
          connected: state.connected,
          source,
          lastEventAt: state.lastEventAt,
          lastStreamAt: state.lastStreamAt,
          pending: state.pending.size
        }
      }));
    }
  }

  async function pollFallback(force = false) {
    if (state.pollInFlight || document.hidden || state.stopped) return;
    const stale = !state.lastStreamAt || Date.now() - state.lastStreamAt > STREAM_STALE_MS;
    if (!force && state.connected && !stale) return;
    state.pollInFlight = true;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      let response;
      try {
        response = await fetch('/api/dash3/live', {cache: 'no-store', signal: controller.signal});
      } finally {
        clearTimeout(timer);
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const rows = await response.json();
      if (Array.isArray(rows)) {
        for (const item of rows) store(item, 'db-fallback', true);
      }
    } catch (error) {
      if (error?.name !== 'AbortError') console.warn('[LIVE FALLBACK]', error?.message || error);
    } finally {
      state.pollInFlight = false;
    }
  }

  function ensureFallbackTimer() {
    if (state.pollTimer) return;
    state.pollTimer = window.setInterval(() => pollFallback(false), FALLBACK_POLL_MS);
  }

  function scheduleReconnect() {
    if (state.stopped || state.retryTimer) return;
    const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_MIN_MS * Math.pow(1.7, Math.min(state.retryAttempt, 5)));
    state.retryAttempt++;
    state.retryTimer = window.setTimeout(() => {
      state.retryTimer = 0;
      connect();
    }, Math.round(delay));
  }

  function connect() {
    if (state.stopped) return;
    if (state.retryTimer) {
      clearTimeout(state.retryTimer);
      state.retryTimer = 0;
    }
    if (state.source) {
      try { state.source.close(); } catch (_) {}
      state.source = null;
    }
    let source;
    try {
      source = new EventSource(BATCH_ONLY ? '/api/live/events?batch=1' : '/api/live/events');
    } catch (_) {
      setConnected(false, 'sse-create-failed');
      pollFallback(false);
      scheduleReconnect();
      return;
    }
    state.source = source;
    source.addEventListener('open', () => {
      if (state.source !== source) return;
      setConnected(true, 'sse');
    });
    source.addEventListener('snapshot', handleSnapshot);
    source.addEventListener('quote', handleQuote);
    source.addEventListener('quote-batch', handleQuoteBatch);
    source.addEventListener('screen-refresh', handleScreenRefresh);
    source.addEventListener('heartbeat', handleHeartbeat);
    source.addEventListener('error', () => {
      if (state.source !== source) return;
      setConnected(false, 'sse-error');
      try { source.close(); } catch (_) {}
      state.source = null;
      // EventSource already has its own reconnect behavior. Because we close it
      // deliberately, reconnect here with bounded backoff to avoid repeatedly
      // parsing snapshots/polling DB while the server is unavailable.
      pollFallback(false);
      scheduleReconnect();
    });
  }

  window.MarketLive = {
    get connected() { return state.connected; },
    get lastEventAt() { return state.lastEventAt; },
    get lastStreamAt() { return state.lastStreamAt; },
    get latest() { return state.latest; },
    get batchOnly() { return BATCH_ONLY; },
    get(market, symbol) {
      return state.latest.get(`${String(market || '').toUpperCase()}|${String(symbol || '').toUpperCase()}`) || null;
    },
    reconnect() {
      state.retryAttempt = 0;
      connect();
    },
    poll: () => pollFallback(true)
  };

  function start() {
    connect();
    ensureFallbackTimer();
    window.setTimeout(() => pollFallback(false), 1500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, {once: true});
  } else {
    start();
  }
  // 관리자 화면은 화면에 들어올 때마다 이 스크립트를 다시 실행한다. 내릴 때 연결을 닫지 않으면 실시간 연결이 쌓인다.
  window.addEventListener('admin-screen-unmount', () => {
    state.stopped = true;
    clearTimeout(state.retryTimer);
    clearInterval(state.pollTimer);
    if (state.source) { try { state.source.close(); } catch (_) {} state.source = null; }
  }, {once: true});
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) pollFallback(false);
  });
  window.addEventListener('beforeunload', () => {
    state.stopped = true;
    clearTimeout(state.retryTimer);
    clearInterval(state.pollTimer);
    clearTimeout(state.flushTimer);
    clearTimeout(state.stateTimer);
    if (state.flushRAF) cancelAnimationFrame(state.flushRAF);
    state.pending.clear();
    if (state.source) {
      try { state.source.close(); } catch (_) {}
      state.source = null;
    }
  });
})();
