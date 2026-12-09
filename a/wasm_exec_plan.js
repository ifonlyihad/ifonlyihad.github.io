/* Rust 계산 WASM(rust/wasm) 연결. 화면의 기존 불러오기 코드(new Go → instantiate → go.run)를 그대로 쓰도록 같은 이름을 쓴다. */
(function () {
  'use strict';
  var NAMES = { ifoCalculate: 'ifo_calculate', ifoPlanCalculate: 'ifo_plan', ifoThCalc: 'ifo_th_calc', ifoThSummary: 'ifo_th_summary', ifoThSearch: 'ifo_th_search', ifoRetireCalculate: 'ifo_retire' };
  function call(x, name, text) {
    var input = new TextEncoder().encode(text);
    var ptr = x.alloc(input.length);
    new Uint8Array(x.memory.buffer, ptr, input.length).set(input);
    var packed = x[name](ptr, input.length), out = Number(packed >> 32n), len = Number(packed & 0xffffffffn);
    var result = new TextDecoder().decode(new Uint8Array(x.memory.buffer, out, len));
    x.dealloc(out, len);
    return result;
  }
  // 간편 은퇴 계산은 연도를 비우면 올해로 본다(WASM 에는 시계가 없다)
  function withYear(text) {
    try { var e = JSON.parse(text); if (e.request && !e.request.taxYear) { e.request.taxYear = new Date().getFullYear(); return JSON.stringify(e); } } catch (_) { /* 그대로 넘긴다 */ }
    return text;
  }
  globalThis.Go = function () {
    this.importObject = {};
    this.run = function (instance) {
      var x = instance.exports;
      Object.keys(NAMES).forEach(function (k) {
        globalThis[k] = function (text) { return call(x, NAMES[k], k === 'ifoRetireCalculate' ? withYear(String(text)) : String(text)); };
      });
    };
  };
})();
