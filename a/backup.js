/* 백업·불러오기: 이 PC 브라우저에 저장한 입력값 전부(IndexedDB + localStorage)를 JSON 파일 하나로 내보내고 다시 불러온다. */
(function () {
  'use strict';
  var NAMES = ['ifo-lite-assets', 'ifonlyi-local-data-v1', 'ifonlyi-local-taxcalc-v1'];
  var req = function (r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); };
  var done = function (t) { return new Promise(function (res, rej) { t.oncomplete = res; t.onerror = t.onabort = function () { rej(t.error); }; }); };

  function existing() {
    return indexedDB.databases().then(function (l) {
      return l.map(function (d) { return d.name; }).filter(function (n) { return NAMES.indexOf(n) >= 0; });
    });
  }
  function dump(name) {
    return req(indexedDB.open(name)).then(function (db) {
      var names = Array.prototype.slice.call(db.objectStoreNames), out = { name: name, version: db.version, stores: [] };
      if (!names.length) { db.close(); return out; }
      var t = db.transaction(names, 'readonly');
      return Promise.all(names.map(function (n) {
        var s = t.objectStore(n), idx = Array.prototype.map.call(s.indexNames, function (i) { var x = s.index(i); return { name: i, keyPath: x.keyPath, unique: x.unique, multiEntry: x.multiEntry }; });
        return Promise.all([req(s.getAll()), req(s.getAllKeys())]).then(function (r) { return { name: n, keyPath: s.keyPath, autoIncrement: s.autoIncrement, indexes: idx, rows: r[0], keys: r[1] }; });
      })).then(function (stores) { db.close(); out.stores = stores; return out; });
    });
  }
  function restore(d) {
    var open = indexedDB.open(d.name); // 지금 버전을 알아낸 뒤, 필요하면 올려서 연다
    return req(open).then(function (db) {
      var missing = d.stores.some(function (s) { return !db.objectStoreNames.contains(s.name); }), v = Math.max(db.version, d.version);
      if (!missing && db.version >= d.version) return db;
      if (missing && v === db.version) v++;
      db.close();
      var again = indexedDB.open(d.name, v);
      again.onupgradeneeded = function () {
        d.stores.forEach(function (s) {
          if (again.result.objectStoreNames.contains(s.name)) return;
          var opt = { autoIncrement: s.autoIncrement }; if (s.keyPath != null) opt.keyPath = s.keyPath;
          var st = again.result.createObjectStore(s.name, opt);
          s.indexes.forEach(function (i) { st.createIndex(i.name, i.keyPath, { unique: i.unique, multiEntry: i.multiEntry }); });
        });
      };
      return req(again);
    }).then(function (db) {
      if (!d.stores.length) { db.close(); return; }
      var t = db.transaction(d.stores.map(function (s) { return s.name; }), 'readwrite'), p = done(t);
      d.stores.forEach(function (s) {
        var st = t.objectStore(s.name); st.clear();
        s.rows.forEach(function (row, i) { if (s.keyPath != null) st.put(row); else st.put(row, s.keys[i]); });
      });
      return p.then(function () { db.close(); });
    });
  }

  var B = window.LiteBackup = {
    export: function () {
      return existing().then(function (l) { return Promise.all(l.map(dump)); }).then(function (dbs) {
        var local = {};
        for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); local[k] = localStorage.getItem(k); }
        return { app: 'ifonlyi-lite', format: 1, created: new Date().toISOString(), databases: dbs, localStorage: local };
      });
    },
    import: function (b) {
      if (!b || b.app !== 'ifonlyi-lite' || b.format !== 1 || !Array.isArray(b.databases)) return Promise.reject(new Error('이 앱의 백업 파일이 아닙니다.'));
      return b.databases.reduce(function (p, d) { return p.then(function () { return restore(d); }); }, Promise.resolve()).then(function () {
        localStorage.clear();
        Object.keys(b.localStorage || {}).forEach(function (k) { localStorage.setItem(k, b.localStorage[k]); });
      });
    }
  };

  function install() {
    var path = location.pathname.replace(/\/+$/, '');
    if (path !== '/settings' && path !== '/account') return;
    var main = document.querySelector('main'); if (!main) return;
    var box = document.createElement('div'); box.className = 'v3-callout'; box.style.marginBottom = '14px';
    box.innerHTML = '<strong>백업</strong> 입력한 계좌·자산·설정은 이 PC 에만 저장됩니다. 파일로 내보내 두면 다시 불러올 수 있어요.' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px"><button type="button" class="v3-btn primary" id="bkOut">백업 파일 내보내기</button><button type="button" class="v3-btn" id="bkIn">백업 불러오기</button><input type="file" id="bkFile" accept=".json,application/json" hidden></div><p class="v3-foot" id="bkMsg" role="status" style="margin:8px 0 0"></p>';
    main.insertBefore(box, main.firstChild);
    var msg = box.querySelector('#bkMsg'), file = box.querySelector('#bkFile');
    box.querySelector('#bkOut').addEventListener('click', function () {
      B.export().then(function (b) {
        var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(b)], { type: 'application/json' }));
        a.download = 'ifonlyi-backup-' + b.created.slice(0, 10) + '.json'; document.body.appendChild(a); a.click(); a.remove();
        msg.textContent = '백업 파일을 만들었어요: ' + a.download;
      }).catch(function (e) { msg.textContent = '백업하지 못했어요: ' + e.message; });
    });
    box.querySelector('#bkIn').addEventListener('click', function () { file.value = ''; file.click(); });
    file.addEventListener('change', function () {
      var f = file.files[0]; if (!f) return;
      if (!window.confirm('지금 저장된 내용을 백업 파일 내용으로 바꿀까요? 지금 내용은 지워집니다.')) return;
      f.text().then(function (t) { return B.import(JSON.parse(t)); }).then(function () { location.reload(); }).catch(function (e) { msg.textContent = '불러오지 못했어요: ' + e.message; });
    });
  }
  // app-shell 이 main 을 감싼 뒤에 붙인다
  if (document.readyState === 'complete') install(); else window.addEventListener('load', install);
})();
