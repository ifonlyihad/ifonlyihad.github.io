/* 홈 2번 영역(소득세와 건보료 박스 안): 대표 사례 그래프 1개 (막대 7개, 축 한 쌍). 월 300만원 기준, 추정치 고정값.
 * - 첫 막대: 현재선택(지역가입자, 비교 기준). 나머지 6개는 대표 사례.
 * - y축: 200만~300만 구간 확대(1번 차트처럼 초록색을 짧게). 왼쪽 % (월 300만원 대비), 오른쪽 금액(만원).
 * - 라벨(건강보험료·소득세 값): 현재선택 막대에만, 각 항목이 있는 높이에 맞춰 표시.
 * - 막대 칸에 마우스오버: 툴팁(1번 차트와 같은 모양)과 왼쪽 카드에 그 칸의 금액 표시. 클릭: 고정.
 * - 막대 위 마우스오버: 왼쪽 "건강보험료(월)" 카드 아래 안내문 카드 표시.
 * 값은 계산엔진(2026 규칙) 결과를 옮긴 고정값이다.
 */
(function () {
  'use strict';

  var TOTAL = 300;          // 만원/월 (연 3,600만원). 왼쪽 % 기준
  var AXIS_MIN = 200;       // 만원/월. 축 아래쪽 (확대)
  var AXIS_MAX = 300;       // 만원/월. 축 위쪽
  var SPAN = AXIS_MAX - AXIS_MIN;

  // 막대 7개. tax, health: 연 금액(원). gross: 연 총수입(원). 엔진 결과 그대로.
  var BARS = [
    { name: '현재선택', title: '현재선택 · 지역가입자 (비교 기준)', incomeLabel: '현재선택', gross: 36000000,
      tax: 2360000, health: 2190000, label: true,
      comp: [['금융소득', 8000000], ['공적연금', 12000000], ['사적연금', 15000000]],
      note: '지역가입자 현재 설정 값입니다. 다른 막대를 비교하는 기준입니다. 총수입 3,600만원(월 300만원) 기준이며 추정치입니다.' },
    { name: '근로', title: '근로 · 직장가입자', incomeLabel: '근로소득', gross: 36000000, tax: 1094896, health: 1464264,
      note: '직장가입자, 연 급여 3,600만원 가정. 소득세는 근로소득공제·기본공제·근로세액공제 후 추정. 건보료는 본인 부담 3.595% + 장기요양. 국민연금(약 14.3만원)과 고용보험은 넣지 않았습니다. 추정치입니다.' },
    { name: '사업 60%', title: '사업 · 지역가입 · 경비 60%', incomeLabel: '사업소득', gross: 36000000, tax: 683799, health: 1171411,
      note: '지역가입자 사업소득자, 수입 3,600만원 중 60%를 필요경비로 가정했습니다. 실제 경비율은 업종별로 다릅니다. 건보료는 소득 기준 7.19% + 장기요양이며, 본인 건보료는 필요경비로 차감했습니다. 추정치입니다.' },
    { name: '사업 0%', title: '사업 · 지역가입 · 경비 0', incomeLabel: '사업소득', gross: 36000000, tax: 3258993, health: 2928528,
      note: '경비를 0으로 가정한 상한 사례입니다. 소득세는 수입 전액 기준이며, 국민연금 보험료와 건보료를 공제한 뒤 계산했습니다. 실제로는 경비를 인정받는 경우가 많아 차이가 큽니다. 추정치입니다.' },
    { name: '공적연금', title: '공적연금 · 지역가입', incomeLabel: '공적연금', gross: 36000000, tax: 2826879, health: 1464264,
      note: '국민연금 연 3,600만원을 받는 지역가입자 가정입니다. 건보료는 연금의 50%(1,800만원)에 7.19% + 장기요양을 적용했습니다. 2,000만원 기준은 직장가입자에게만 적용합니다. 소득세는 연금소득공제 후 계산. 추정치입니다.' },
    { name: '종합과세', title: '사적연금 · 종합과세 선택', incomeLabel: '사적연금', gross: 36000000, tax: 3151500, health: 0,
      note: '연금저축·IRP에서 연 3,600만원을 인출한다고 가정합니다. 1,500만원을 넘으면 종합과세와 16.5% 분리과세 중 고를 수 있습니다. 사적연금은 건보료 대상이 아닙니다. 추정치입니다.' },
    { name: '16.5% 분리', title: '사적연금 · 16.5% 분리과세 선택', incomeLabel: '사적연금', gross: 36000000, tax: 5940000, health: 0,
      note: '같은 연 3,600만원 인출을 16.5% 분리과세로 고른 경우입니다. 종합과세보다 세금이 큽니다. 사적연금은 건보료 대상이 아닙니다. 추정치입니다.' }
  ];

  var SEGS = ['rest', 'tax', 'health']; // 아래부터 쌓는 순서: 실수령액 → 소득세 → 건강보험료
  var SEG_NAME = { rest: '실수령액', tax: '소득세', health: '건강보험료' };
  var SEG_COLOR = { rest: '#b9d3c2', tax: '#ecd6a8', health: '#e4b8ab' };

  function man(annualWon) { return annualWon / 12 / 10000; } // 연 원 → 월 만원
  function grossM(b) { return man(b.gross); }                 // 월 총수입 (만원)
  function vals(b) {
    var tm = man(b.tax), hm = man(b.health);
    return { tax: tm, health: hm, rest: Math.max(0, grossM(b) - tm - hm) };
  }
  function annualWon(b, key) {
    if (key === 'rest') return b.gross - b.tax - b.health;
    return b[key];
  }
  function won(v) { return Math.round(v).toLocaleString('ko-KR') + '만 원'; }
  function fmtMonth(v) { return (Math.round(v * 10) / 10).toFixed(1) + '만 원'; }
  function pct(v, b) { return (Math.round(v / grossM(b) * 1000) / 10).toFixed(1) + '%'; }
  // 축 좌표: 값(만원) → 축 안의 % 위치 (AXIS_MIN~AXIS_MAX 구간)
  function axisPos(m) { return (m - AXIS_MIN) / SPAN * 100; }

  // 막대 한 칸의 세 조각. 아래부터 쌓고, 축 구간(AXIS_MIN~AXIS_MAX)으로 잘라 표시한다.
  function segRanges(v) {
    var out = {}, base = 0;
    SEGS.forEach(function (k) {
      var lo = base, hi = base + v[k];
      base = hi;
      var a = Math.max(lo, AXIS_MIN), z = Math.min(hi, AXIS_MAX);
      out[k] = { lo: a, hi: z, mid: (lo + hi) / 2, empty: z <= a };
    });
    return out;
  }

  function render(root) {
    var n = BARS.length;
    var cols = BARS.map(function (b, i) {
      var v = vals(b), r = segRanges(v);
      var vis = SEGS.filter(function (k) { return !r[k].empty; });
      var topK = vis[vis.length - 1], botK = vis[0];
      var segs = SEGS.map(function (key) {
        if (r[key].empty) return '';
        var bottom = axisPos(r[key].lo), h = axisPos(r[key].hi) - bottom;
        var cls = 'tc5-seg tc5-s-' + key + (key === topK ? ' tc5-top' : '') + (key === botK ? ' tc5-bot' : '');
        return '<div class="' + cls + '" data-b="' + i + '" data-s="' + key + '" style="bottom:' + bottom + '%;height:' + h + '%"></div>';
      }).join('');
      var lbl = '';
      if (b.label) { // 현재선택에만 라벨 (각 항목의 실제 높이에 맞춤)
        ['health', 'tax'].forEach(function (k) {
          var y = axisPos(r[k].mid);
          lbl += '<div class="tc5-ld-l" style="bottom:' + y + '%"></div>' +
                 '<div class="tc5-lt-l" style="bottom:' + y + '%"><span>' + SEG_NAME[k] + '</span><br><span>' + Math.round(v[k]) + '만</span></div>';
        });
      }
      return '<div class="tc5-col" data-b="' + i + '" style="left:' + (i * 100 / n) + '%;width:' + (100 / n) + '%">' +
             '<div class="tc5-bar">' + segs + '</div>' + lbl + '</div>';
    }).join('');
    var names = BARS.map(function (b) { return '<span>' + b.name + '</span>'; }).join('');
    var ticks = [200, 225, 250, 275, 300];
    var grid = ticks.map(function (m) { return '<div class="tc5-gl" style="bottom:' + axisPos(m) + '%"></div>'; }).join('');
    var yl = ticks.map(function (m) { return '<span style="bottom:' + axisPos(m) + '%">' + Math.round(m / TOTAL * 100) + '%</span>'; }).join('');
    var yr = ticks.map(function (m) { return '<span style="bottom:' + axisPos(m) + '%">' + m + '만</span>'; }).join('');
    root.innerHTML =
      '<div class="tc5-caption"><b>대표 사례</b><span>월 300만원 · 추정치(고정값)</span></div>' +
      '<div class="tc5-frame">' +
        '<div class="tc5-yl">' + yl + '</div>' +
        '<div class="tc5-plot">' + grid + cols + '</div>' +
        '<div class="tc5-yr">' + yr + '</div>' +
        '<div class="tc5-xl">' + names + '</div>' +
        '<div class="tc5-tip p27-tip" hidden></div>' +
      '</div>';
  }

  // 툴팁: 1번 차트 툴팁과 같은 구성. 비교 기준(현재설정) 표는 넣지 않는다.
  function tipHtml(b, cur, idx) {
    var v = vals(b);
    var hl = function (k) { return cur === k ? ' on' : ''; };
    function row(key) {
      return '<div class="t-row' + hl(key) + '"><span>' + SEG_NAME[key] + '</span><b>' +
             fmtMonth(v[key]) + '(월) <small>연 ' + won(annualWon(b, key) / 10000) + '</small></b></div>';
    }
    var netRow = '<div class="t-row' + hl('rest') + '"><span>실수령액 1년</span><b>' + won(annualWon(b, 'rest') / 10000) + ' <small>' + pct(v.rest, b) + '</small></b></div>' +
      '<div class="t-row"><span>실수령액 한 달</span><b>' + fmtMonth(v.rest) + '</b></div>';
    var comp;
    if (b.comp) {
      comp = b.comp.map(function (c) {
        return '<div class="t-row"><span>' + c[0] + '</span><b>' + won(c[1] / 10000) + ' <small>' + (Math.round(c[1] / b.gross * 1000) / 10).toFixed(1) + '%</small></b></div>';
      }).join('');
    } else {
      comp = '<div class="t-row"><span>' + b.incomeLabel + '</span><b>' + won(b.gross / 10000) + ' <small>100%</small></b></div>';
    }
    var seg = cur || 'rest';
    var cmp = '';
    if (idx !== 0) { // 현재선택과 비교 (현재선택 막대에는 넣지 않는다)
      var base = vals(BARS[0]);
      var bv = { gross: grossM(b), tax: v.tax, health: v.health, rest: v.rest };
      var cv = { gross: grossM(BARS[0]), tax: base.tax, health: base.health, rest: base.rest };
      var CN = [['gross', '총수입'], ['tax', '소득세'], ['health', '건강보험료'], ['rest', '실수령액']];
      cmp = '<div class="t-sep"></div><div class="t-h">현재선택(' + won(grossM(BARS[0])) + ')과 비교 — 이 막대는 현재선택보다</div>' +
        CN.map(function (c) {
          var d = bv[c[0]] - cv[c[0]];
          var same = Math.abs(d) < 0.05;
          var sign = same ? '±0' : (d > 0 ? '+' : '−') + fmtMonth(Math.abs(d));
          var word = same ? '같음' : (d > 0 ? '많음' : '적음');
          return '<div class="t-row"><span>' + c[1] + '</span><b>' + sign + ' <small>' + word + '</small></b></div>';
        }).join('');
    }
    return '<div class="t-name">' + b.title + '</div>' +
      '<div class="t-big">' + won(b.gross / 10000) + '</div>' +
      '<div class="t-sub">1년 총수입 (세금·건보료 내기 전) · 한 달 ' + won(grossM(b)) + '</div>' +
      '<div class="t-sel"><i style="background:' + SEG_COLOR[seg] + '"></i>' + SEG_NAME[seg] + ' <b>' + pct(v[seg], b) + '</b></div>' +
      row('tax') + row('health') + netRow +
      '<div class="t-sep"></div>' +
      '<div class="t-h">총수입 구성 (1년)</div>' + comp + cmp;
  }

  // 왼쪽 카드(실수령액·소득세·건강보험료, 월) 찾기: 라벨 글자로 찾는다
  var kpiSaved = null;
  function kpiTargets() {
    var out = {};
    var cards = document.querySelectorAll('#v2Kpis .p27-kpi');
    Array.prototype.forEach.call(cards, function (card) {
      var leaves = Array.prototype.filter.call(card.querySelectorAll('*'), function (e) { return e.childElementCount === 0 && e.textContent.trim(); });
      if (leaves.length < 3) return;
      var label = leaves[0].textContent.trim();
      var key = null;
      if (label.indexOf('실수령액') === 0) key = 'rest';
      else if (label.indexOf('소득세') === 0) key = 'tax';
      else if (label.indexOf('건강보험료') === 0) key = 'health';
      if (key) out[key] = { card: card, value: leaves[1], sub: leaves[2] };
    });
    return out;
  }
  function saveKpis(t) {
    if (kpiSaved) return;
    kpiSaved = {};
    Object.keys(t).forEach(function (k) { kpiSaved[k] = { value: t[k].value.textContent, sub: t[k].sub.textContent }; });
  }
  // only: 이 칸의 키만 금액을 바꾸고, 나머지는 원래 값으로 둔다
  function setKpi(only, b) {
    var t = kpiTargets();
    if (!Object.keys(t).length) return;
    saveKpis(t);
    var v = only ? vals(b) : null;
    Object.keys(t).forEach(function (k) {
      if (only && k === only.key) {
        t[k].value.textContent = fmtMonth(v[k]);
        t[k].sub.textContent = '총수입의 ' + pct(v[k], b);
      } else {
        t[k].value.textContent = kpiSaved[k].value;
        t[k].sub.textContent = kpiSaved[k].sub;
      }
    });
  }

  // 왼쪽 "건강보험료(월)" 카드 아래 안내문 카드
  function noteCard() {
    var el = document.getElementById('tc5NoteCard');
    if (el) return el;
    var kpis = document.getElementById('v2Kpis');
    if (!kpis) return null;
    el = document.createElement('div');
    el.id = 'tc5NoteCard';
    el.className = 'p27-kpi tc5-note-card';
    el.hidden = true;
    kpis.appendChild(el);
    return el;
  }

  function apply(root, st) {
    var act = st.hover || st.pin;
    Array.prototype.forEach.call(root.querySelectorAll('.tc5-seg'), function (el) {
      var on = act && String(act.b) === el.getAttribute('data-b') && act.s === el.getAttribute('data-s');
      el.classList.toggle('is-on', !!on);
    });
    if (act && act.s) {
      setKpi({ key: act.s }, BARS[act.b]);
    } else {
      setKpi(null, null);
    }
    var tip = root.querySelector('.tc5-tip');
    var nc = noteCard();
    if (act) {
      tip.innerHTML = tipHtml(BARS[act.b], act.s, act.b);
      if (nc) { nc.innerHTML = '<div class="tc5-note-title">' + BARS[act.b].title + '</div><div class="tc5-note-body">' + BARS[act.b].note + '</div>'; nc.hidden = false; }
    } else {
      tip.hidden = true;
      if (nc) nc.hidden = true;
    }
  }

  function bind(root) {
    var frame = root.querySelector('.tc5-frame');
    var tip = root.querySelector('.tc5-tip');
    var st = { hover: null, pin: null };

    frame.addEventListener('mouseover', function (e) {
      var seg = e.target.closest ? e.target.closest('.tc5-seg') : null;
      if (seg) st.hover = { b: +seg.getAttribute('data-b'), s: seg.getAttribute('data-s') };
      else st.hover = null;
      apply(root, st);
      if (st.hover) tip.hidden = false;
    });
    frame.addEventListener('mousemove', function (e) {
      if (tip.hidden) return;
      var r = frame.getBoundingClientRect();
      tip.style.left = (e.clientX - r.left + 14) + 'px';
      tip.style.top = (e.clientY - r.top + 14) + 'px';
    });
    frame.addEventListener('mouseleave', function () { st.hover = null; tip.hidden = true; apply(root, st); });

    frame.addEventListener('click', function (e) {
      var seg = e.target.closest ? e.target.closest('.tc5-seg') : null;
      if (!seg) return;
      var next = { b: +seg.getAttribute('data-b'), s: seg.getAttribute('data-s') };
      var same = st.pin && st.pin.b === next.b && st.pin.s === next.s;
      st.pin = same ? null : next;
      tip.hidden = true; // 클릭하면 툴팁은 숨기고, 왼쪽 카드 값만 고정
      apply(root, st);
    });
  }

  function init() {
    var root = document.getElementById('tc5Root');
    if (!root) return;
    render(root);
    bind(root);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
