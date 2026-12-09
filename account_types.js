/* 계좌 종류: 코드와 종류별 자산 종류는 서버(account_type_assets 테이블)에서 읽는다. 화면에는 코드를 고정하지 않고 이름만 붙인다.
   저장 값은 코드(GENERAL, ISA, PENSION_SAVINGS, IRP, DEPOSIT …). 예전 한글 이름('종합' 등)으로 저장된 값은 읽을 때 코드로 바꾼다. */
(function () {
  'use strict';
  var NAMES = { GENERAL: ['일반', '일반 계좌'], ISA: ['ISA', 'ISA'], PENSION_SAVINGS: ['개인연금', '개인연금'], IRP: ['퇴직연금', '퇴직연금(IRP)'], DEPOSIT: ['정기예금', '정기예금'], US_STOCK: ['해외주식', '해외주식'], CASH: ['현금', '현금'], OTHER: ['기타', '기타'] };
  var LEGACY = { '일반': 'GENERAL', '종합': 'GENERAL', 'ISA': 'ISA', '개인연금': 'PENSION_SAVINGS', '퇴직연금': 'IRP', 'IRP': 'IRP', '정기예금': 'DEPOSIT' };
  var AT = { list: [], map: {} };
  function label(code) { var n = NAMES[code]; if (!n) return code || ''; return typeof __T === 'function' ? __T('acctype.' + code, n[0]) : n[0]; }
  AT.code = function (v) { v = String(v == null ? '' : v).trim(); return AT.map[v] ? v : (NAMES[v] ? v : (LEGACY[v] || 'GENERAL')); };
  AT.label = function (v) { return label(AT.code(v)); };
  AT.assets = function (v) { var c = AT.code(v); for (var i = 0; i < AT.list.length; i++) if (AT.list[i].code === c) return AT.list[i].assets; return []; };
  AT.options = function (sel) { return AT.list.map(function (a) { return '<option value="' + a.code + '"' + (a.code === sel ? ' selected' : '') + '>' + label(a.code) + '</option>'; }).join(''); };
  AT.ready = fetch('/api/v1/public/account-types').then(function (r) { return r.ok ? r.json() : { account_types: [] }; }).then(function (j) { AT.list = j.account_types || []; AT.list.forEach(function (a) { AT.map[a.code] = a; }); }).catch(function () { /* 목록이 비면 화면에서 알린다 */ });
  window.AccountTypes = AT;
})();
