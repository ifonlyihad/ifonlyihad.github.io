/* IFOnlyI 오프라인용 서비스워커 (2026-11-20)
 * 원칙: 항상 네트워크를 먼저 시도하고(그래서 서버를 고치면 바로 새 화면), 실패했을 때만 마지막으로 저장해 둔 사본을 쓴다.
 * 저장하는 것: 화면(HTML)·화면 파일(, /static/)·WASM, 공개 API(/api/v1/public/*, /api/v1/assets/*: 종목·현재가·일봉·환율·기준표).
 * 저장하지 않는 것: 로그인·관리자·개인 데이터 API(/api/v1/auth, /api/v1/admin, 그 밖의 /api/*), POST 등 쓰기 요청.
 * 내 계좌·보유종목·포트폴리오는 원래 브라우저(IndexedDB)에 있으므로 따로 저장하지 않는다. */
const VERSION = 'v21-sample';
const STATIC = 'ifo-static-' + VERSION;
const API = 'ifo-api-' + VERSION;
const PAGES = ['/', 'portfolio.html', 'pf-list.html', 'pf-accounts.html', 'pf-trades.html', 'pf-divs.html', 'import.html', 'templates.html', 'plan27.html', 'plan27-detail.html', 'easy-tax.html', 'retire.html', 'retire-detail.html', 'settings.html', 'mypage.html', 'assets.html', 'performance.html', 'fees.html', 'tax.html', 'simulate.html', 'data.html', 'account.html', 'glossary.html'];

const isStatic = u => u.pathname.startsWith('') || u.pathname.startsWith('static/');
const isPage = u => PAGES.includes(u.pathname);
const isPublicApi = u => u.pathname.startsWith('/api/v1/public/') || u.pathname === '/api/v1/assets/dashboard' || u.pathname.startsWith('/api/v1/assets/');
// 일봉 요청은 from 날짜가 매일 바뀌므로, 저장 키에서 from 을 뺀다(오프라인일 때는 마지막으로 받은 일봉을 쓴다).
function apiKey(u) {
  const k = new URL(u.href);
  if (k.pathname === '/api/v1/public/asset_bars') k.searchParams.delete('from');
  return k.href;
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(STATIC);
    const seen = new Set();
    await Promise.allSettled(PAGES.map(async p => {
      const r = await fetch(p, { cache: 'no-store' });
      if (!r.ok) return;
      const html = await r.clone().text();
      await c.put(p, r);
      // 화면이 쓰는 파일(…, /static/…)을 함께 저장
      for (const m of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)) {
        const u = new URL(m[1], self.location.origin);
        if (u.origin === self.location.origin && isStatic(u) && !seen.has(u.pathname)) {
          seen.add(u.pathname);
          try { const f = await fetch(u.href); if (f.ok) await c.put(u.pathname + u.search, f); } catch (_) {}
        }
      }
    }));
    // WASM 은 화면 코드가 직접 불러오므로 미리 저장
    for (const w of ['taxengine.wasm', 'taxengine_plan.wasm', 'taxengine_retire.wasm', 'wasm_exec.js', 'wasm_exec_plan.js', 'pubdata.js']) {
      try { const f = await fetch(w); if (f.ok) await c.put(w, f); } catch (_) {}
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== STATIC && k !== API && k.startsWith('ifo-')) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function networkFirst(req, cacheName, key, ignoreSearch) {
  const c = await caches.open(cacheName);
  try {
    const r = await fetch(req);
    if (r && r.ok) c.put(key, r.clone()).catch(() => {});
    return r;
  } catch (err) {
    const hit = await c.match(key, { ignoreSearch: !!ignoreSearch });
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin) return;
  if (u.pathname === '/sw.js' || u.pathname.startsWith('/admin') || u.pathname.startsWith('/api/v1/admin') || u.pathname.startsWith('/api/v1/auth')) return;
  if (isStatic(u)) { e.respondWith(networkFirst(req, STATIC, u.pathname + u.search, true)); return; }
  if (isPage(u) && (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html'))) { e.respondWith(networkFirst(req, STATIC, u.pathname, false)); return; }
  if (isPublicApi(u)) { e.respondWith(networkFirst(req, API, apiKey(u), false)); return; }
});
