(function () {
  'use strict';

  const KEY = 'market-dashboard-workspace-v1';
  const CHANNEL = 'market-dashboard-workspace-v57';
  const DEFAULT_STATE = {
    version: 57,
    selection_seq: 0,
    scope: 'all',
    search: '',
    selected: null,
    ai_search: null,
    source: '',
    updated_at: ''
  };
  let channel = null;
  try { if ('BroadcastChannel' in window) channel = new BroadcastChannel(CHANNEL); } catch (_) {}

  function normalizeSelected(value) {
    if (!value || typeof value !== 'object') return null;
    const symbol = String(value.symbol || '').trim().toUpperCase();
    if (!symbol) return null;
    const marketValue = String(value.market || '').trim().toUpperCase();
    const market = marketValue === 'KR' || /^\d{6}$/.test(symbol) ? 'KR' : marketValue === 'US' ? 'US' : 'US';
    return {
      symbol,
      market,
      name: String(value.name || '').trim(),
      price: Number(value.price || 0),
      change_rate: Number(value.change_rate || value.return_rate || 0)
    };
  }

  function normalizeState(value) {
    const parsed = value && typeof value === 'object' ? value : {};
    return {
      ...DEFAULT_STATE,
      ...parsed,
      version: 57,
      selection_seq: Number.isInteger(Number(parsed.selection_seq)) ? Number(parsed.selection_seq) : 0,
      scope: String(parsed.scope || 'all').trim().toLowerCase() || 'all',
      search: String(parsed.search || ''),
      selected: normalizeSelected(parsed.selected),
      ai_search: parsed.ai_search && typeof parsed.ai_search === 'object' ? parsed.ai_search : null,
      source: String(parsed.source || '')
    };
  }

  function load() {
    try { return normalizeState(JSON.parse(localStorage.getItem(KEY) || '{}')); }
    catch (_) { return {...DEFAULT_STATE}; }
  }

  function emit(next, remote) {
    window.dispatchEvent(new CustomEvent('dashboard-workspace-change', {detail: next}));
    if (!remote && channel) {
      try { channel.postMessage({type:'workspace-state', state:next}); } catch (_) {}
    }
  }

  function save(state) {
    const next = normalizeState({...state, updated_at: new Date().toISOString()});
    localStorage.setItem(KEY, JSON.stringify(next));
    emit(next, false);
    return next;
  }

  function update(patch) { return save({...load(), ...(patch || {})}); }

  function clear() {
    localStorage.removeItem(KEY);
    const next = {...DEFAULT_STATE};
    emit(next, false);
  }

  function selectedKey(selected) {
    const item = normalizeSelected(selected);
    return item ? `${item.market}:${item.symbol}` : '';
  }

  window.DashboardWorkspace = {
    key: KEY,
    channel: CHANNEL,
    load,
    save,
    update,
    clear,
    normalizeSelected,
    setScope(scope) {
      const current=load(), next=String(scope || 'all').trim().toLowerCase() || 'all';
      return current.scope===next ? current : save({...current,scope:next,source:'scope'});
    },
    setSearch(search) {
      const current=load(), next=String(search || '');
      return current.search===next ? current : save({...current,search:next,source:'search'});
    },
    setSelected(selected, source='selection') {
      const current = load();
      const nextSelected = normalizeSelected(selected);
      const a=current.selected,b=nextSelected;
      if ((!a&&!b) || (a&&b&&a.symbol===b.symbol&&a.market===b.market&&a.name===b.name&&a.price===b.price&&a.change_rate===b.change_rate)) return current;
      return save({...current, selected: nextSelected, selection_seq: (Number(current.selection_seq) || 0) + 1, source});
    },
    setAISearch(query) {
      const current=load(), next=query && typeof query === 'object' ? query : null;
      try { if(JSON.stringify(current.ai_search)===JSON.stringify(next)) return current; } catch (_) {}
      return save({...current,ai_search:next,source:'ai-search'});
    },
    selectedKey
  };

  window.addEventListener('storage', event => {
    if (event.key === KEY) emit(load(), true);
  });
  if (channel) {
    channel.addEventListener('message', event => {
      if (event.data?.type !== 'workspace-state') return;
      const next = normalizeState(event.data.state);
      emit(next, true);
    });
  }
})();
