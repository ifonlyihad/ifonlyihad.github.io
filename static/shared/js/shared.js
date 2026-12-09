/* PROJECT-V29-V3-STATIC-REORG-20260723 */
/* ──────────────────────────────────────────────
   shared.js — ETF Dashboard 공용 유틸리티
   dash.html / admin.html / portfolio.html 모두 사용
   ────────────────────────────────────────────── */

/* ── HTML 이스케이프 ── */
function esc(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* ── 수익률 CSS 클래스 ── */
function retClass(r) { return r > 0 ? 'up' : r < 0 ? 'dn' : 'st'; }

/* ── 숫자 포맷 ── */
function fmtMoney(v) { return (v || 0).toLocaleString(undefined, {maximumFractionDigits: 0}); }
function fmtCashDisplay(v) { return (v || 0).toLocaleString('en-US', {maximumFractionDigits: 2}); }

/* ── CSS 변수 읽기 ── */
function cssVar(name) { return getComputedStyle(document.body).getPropertyValue(name).trim(); }

/* ── 국내 종목 판별 (6자리 영숫자, 숫자 포함) ── */
function isDomesticTicker(code) {
  if (code.length !== 6) return false;
  let hasDigit = false;
  for (const c of code) {
    if (c >= '0' && c <= '9') hasDigit = true;
    else if (!(c >= 'A' && c <= 'Z')) return false;
  }
  return hasDigit;
}

/* ── 테마 ──
   각 페이지에서 onThemeChange() 함수를 정의하면
   테마 변경 시 자동으로 호출됨 (차트 재렌더 등)
*/
const THEME_ORDER = ['dark','beige','gray','darkgray','green','blue','purple','orange','warmwhite'];
const THEME_LABELS = {
  dark: 'DARK', beige: 'BEIGE', gray: 'GRAY', darkgray: 'DARK GRAY',
  green: 'GREEN', blue: 'BLUE', purple: 'PURPLE', orange: 'ORANGE', warmwhite: 'WARM WHITE'
};

function setTheme(theme) {
  document.body.className = 'theme-' + theme;
  const pfRoot = document.getElementById('pfRoot');
  if (pfRoot) pfRoot.className = 'pf-root theme-' + theme;
  localStorage.setItem('ifpf_theme', theme);
  const btn = document.getElementById('themeBtn');
  if (btn) btn.textContent = '🎨 ' + (THEME_LABELS[theme] || theme.toUpperCase());
  if (typeof onThemeChange === 'function') onThemeChange();
}

function toggleTheme() {
  const current = localStorage.getItem('ifpf_theme') || 'warmwhite';
  const idx = THEME_ORDER.indexOf(current);
  setTheme(THEME_ORDER[(idx + 1) % THEME_ORDER.length]);
}

/* ── API 호출 ──
   모든 fetch 요청은 이 함수를 통해 처리.
   실패 시 alert 표시 후 throw.
*/
async function api(method, path, body) {
  const opt = {method, headers: {'Content-Type': 'application/json'}, cache: 'no-store'};
  if (body !== undefined) opt.body = JSON.stringify(body);
  const res = await fetch(path, opt);
  const raw = await res.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (_) { data = {}; }
  if (!res.ok) {
    const message = data.error || raw.trim() || res.statusText;
    alert('실패: ' + message);
    throw new Error(message);
  }
  return data;
}



/* 메인 내비게이션 정규화 — 메인 대시보드와 카드뷰 메뉴 통일 */
document.addEventListener('DOMContentLoaded', function () {
  const nav = document.querySelector('nav');
  if (!nav) return;

  nav.querySelectorAll('a[href="/dash3"], a[href="/tab"], a[href="/old_dash"], a[href="/dashboard-v5"]').forEach(a => a.remove());

  const main = nav.querySelector('a[href="/"]');
  if (main) {
    main.textContent = '📊 대시보드';
    main.classList.toggle('active', location.pathname === '/' || location.pathname === '/dash3' || location.pathname === '/dash');
  }

  let card = nav.querySelector('a[href="/cardview"]');
  if (!card) {
    card = document.createElement('a');
    card.href = '/cardview';
    card.textContent = '🗂️ 카드뷰';
    if (main && main.nextSibling) nav.insertBefore(card, main.nextSibling);
    else nav.insertBefore(card, nav.firstChild);
  }
  card.classList.toggle('active', location.pathname === '/cardview' || location.pathname === '/old_dash' || location.pathname === '/dashboard-v5');
});
