(() => {
  'use strict';
  const params = new URLSearchParams(location.search);
  if (params.get('embed') !== '1') return;
  document.documentElement.classList.add('embedded');
  const apply = () => document.body && document.body.classList.add('embedded');
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply, {once:true});
  else apply();

  // Let the parent main page follow symbol changes without coupling the APIs.
  window.marketMainSelectSymbol = (symbol, market) => {
    if (!window.parent || window.parent === window) return;
    window.parent.postMessage({type:'market-symbol-selected', symbol:String(symbol || ''), market:String(market || '')}, location.origin);
  };
})();
