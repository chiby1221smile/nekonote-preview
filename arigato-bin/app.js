(function () {
  'use strict';

  var KEY = 'arigato-bin-test-v1';
  var LOGKEY = 'arigato-bin-test-log-v1';
  var BROKENKEY = 'arigato-bin-test-broken';
  var PROBEKEY = 'arigato-bin-test-probe';
  var MARK = 'ありがとうの瓶 控え v1';
  var MAX_LOG = 100;
  var MAX_ITEMS = 1000;
  var MAX_TEXT = 500;
  var MAX_NAME = 20;
  var MAX_FILE = 10 * 1024 * 1024;

  // ダミーの例文（決まった短い文）
  var SAMPLES = [
    '資料、とても分かりやすかったです。ありがとうございました。',
    '先日はお力添えをいただき、本当に助かりました。',
    'あなたの一言で、今日も頑張れました。',
    '丁寧に教えてくれて嬉しかったです。',
    '話を聞いてもらえて、気持ちが軽くなりました。',
    '素早い対応、ありがとうございます。',
    'いつも笑顔をもらっています。',
    '細かいところまで気づいてくれて感動しました。'
  ];

  function $(id) { return document.getElementById(id); }

  var el = {
    env: $('env'), warn: $('warn'), count: $('count'), words: $('words'),
    add: $('add'), ext: $('ext'),
    share: $('share'), shareNote: $('shareNote'), download: $('download'), copy: $('copy'),
    fallback: $('fallback'),
    file: $('file'), paste: $('paste'), load: $('load'), loadResult: $('loadResult'),
    log: $('log'), copyLog: $('copyLog'), clear: $('clear')
  };

  // ---------- 開き方の判定 ----------
  function detectEnv() {
    var ua = navigator.userAgent || '';
    if (/Line\//i.test(ua)) { return 'LINEの中'; }
    if (/Instagram/i.test(ua)) { return 'Instagramの中'; }
    if (/FBAN|FBAV|FB_IAB|FBIOS/.test(ua)) { return 'Facebookの中'; }
    if (/Twitter/i.test(ua)) { return 'Xの中'; }
    var standalone = false;
    try {
      standalone = navigator.standalone === true ||
        (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    } catch (e) { standalone = false; }
    var isIOS = /iPhone|iPad|iPod/.test(ua) ||
      (/Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1);
    if (isIOS) {
      if (standalone) { return 'iPhoneのホーム画面'; }
      if (/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo|Brave/.test(ua)) { return 'iPhoneのほかのブラウザ'; }
      return 'iPhoneのSafari';
    }
    if (/Android/.test(ua)) {
      return standalone ? 'Androidのホーム画面' : 'Androidのブラウザ';
    }
    return 'パソコン';
  }
  var ENV = detectEnv();

  // ---------- 保存 ----------
  var mem = { v: 1, items: [], cur: 0 };   // メモリ上の写し
  var unsaved = false;                      // 書けなかった分がメモリにだけある
  var writable = true;                      // 直近の書き込みが通ったか
  var logs = [];                            // 記録（新しい順）

  function hasId(items, id) {
    for (var k = 0; k < items.length; k++) { if (items[k].i === id) { return true; } }
    return false;
  }

  // 保存を読む。ok=false は読めなかった。data=null は何も入っていない
  function readStored() {
    var raw;
    try { raw = localStorage.getItem(KEY); } catch (e) { return { ok: false, data: null }; }
    if (raw === null) { return { ok: true, data: null }; }
    try {
      var p = JSON.parse(raw);
      if (p && typeof p === 'object' && Array.isArray(p.items)) {
        if (typeof p.cur !== 'number') { p.cur = 0; }
        return { ok: true, data: p };
      }
    } catch (e2) { /* 壊れている */ }
    try { localStorage.setItem(BROKENKEY, raw); } catch (e3) { /* 取っておけなくてもよい */ }
    return { ok: true, data: null };
  }

  // 読み直し→この操作だけ足し引き→書く
  function mutate(fn) {
    var r = readStored();
    var data = r.data || { v: 1, items: [], cur: 0 };
    if (unsaved || !r.ok || !r.data) {
      for (var k = 0; k < mem.items.length; k++) {
        if (!hasId(data.items, mem.items[k].i)) { data.items.push(mem.items[k]); }
      }
    }
    var out = fn(data);
    mem = data;
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      unsaved = false;
      writable = true;
    } catch (e) {
      unsaved = true;
      writable = false;
    }
    render();
    return out;
  }

  function probeWritable() {
    try {
      localStorage.setItem(PROBEKEY, '1');
      localStorage.removeItem(PROBEKEY);
      return true;
    } catch (e) { return false; }
  }

  // ---------- 記録 ----------
  function loadLogs() {
    try {
      var raw = localStorage.getItem(LOGKEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (Array.isArray(p)) { logs = p.slice(0, MAX_LOG); }
      }
    } catch (e) { logs = []; }
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function logLine(entry) {
    var d = new Date(entry.t);
    return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ' ' + entry.e + '　' + entry.m;
  }

  function addLog(msg) {
    logs.unshift({ t: Date.now(), e: ENV, m: msg });
    if (logs.length > MAX_LOG) { logs.length = MAX_LOG; }
    try { localStorage.setItem(LOGKEY, JSON.stringify(logs)); } catch (e) { /* メモリだけで続ける */ }
    renderLog();
  }

  // ---------- 画面 ----------
  function sortedItems() {
    return mem.items.slice().sort(function (a, b) { return (b.d || 0) - (a.d || 0); });
  }

  function render() {
    el.env.textContent = ENV;
    el.warn.hidden = writable;
    el.count.textContent = mem.items.length + '通';
    while (el.words.firstChild) { el.words.removeChild(el.words.firstChild); }
    var list = sortedItems().slice(0, 5);
    for (var k = 0; k < list.length; k++) {
      var li = document.createElement('li');
      li.textContent = list[k].t;
      el.words.appendChild(li);
    }
    rebuildExport();
  }

  function renderLog() {
    while (el.log.firstChild) { el.log.removeChild(el.log.firstChild); }
    for (var k = 0; k < logs.length; k++) {
      var li = document.createElement('li');
      li.textContent = logLine(logs[k]);
      el.log.appendChild(li);
    }
  }

  // ---------- 控えの中身 ----------
  var shareFile = null;
  var exportText = '';

  function dateStamp() {
    var d = new Date();
    return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
  }

  function buildExportText() {
    var items = sortedItems().reverse().map(function (it) {
      var o = { i: it.i, t: it.t };
      if (it.n) { o.n = it.n; }
      o.d = it.d;
      return o;
    });
    return MARK + '\n' + JSON.stringify({ v: 1, saved: Date.now(), items: items });
  }

  // 共有は押した直後に呼ぶ必要があるので、ファイルは前もって作っておく
  function rebuildExport() {
    exportText = buildExportText();
    try {
      shareFile = new File([exportText], 'arigato-bin_' + dateStamp() + '.txt', { type: 'text/plain' });
    } catch (e) { shareFile = null; }
    var canShare = false;
    try {
      canShare = !!(shareFile && navigator.share && navigator.canShare &&
        navigator.canShare({ files: [shareFile] }));
    } catch (e2) { canShare = false; }
    el.share.disabled = !canShare;
    el.shareNote.hidden = canShare;
  }

  // ---------- 入れる ----------
  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function addDummies() {
    var pool = SAMPLES.slice();
    var picked = [];
    for (var k = 0; k < 3; k++) {
      var at = Math.floor(Math.random() * pool.length);
      picked.push(pool.splice(at, 1)[0]);
    }
    var total = mutate(function (data) {
      var now = Date.now();
      for (var m = 0; m < picked.length; m++) {
        data.items.push({ i: newId(), t: picked[m], d: now + m, j: data.cur });
      }
      return data.items.length;
    });
    addLog('ダミーの言葉を入れた（3通足して' + total + '通' + (writable ? '' : '・保存できず') + '）');
  }

  // ---------- 共有 ----------
  var sharing = false;

  function doShare() {
    if (sharing || el.share.disabled || !shareFile) { return; }
    sharing = true;
    var p;
    try {
      p = navigator.share({ files: [shareFile] });
    } catch (e) {
      sharing = false;
      addLog('共有で出す → できなかった（' + (e && e.name ? e.name : 'エラー') + '）');
      return;
    }
    p.then(function () {
      sharing = false;
      addLog('共有で出す → 最後まで終わった');
    }, function (err) {
      sharing = false;
      if (err && err.name === 'AbortError') {
        addLog('共有で出す → 取りやめた');
      } else {
        addLog('共有で出す → できなかった（' + (err && err.name ? err.name : 'エラー') + '）');
      }
    });
  }

  // ---------- ダウンロード ----------
  function doDownload() {
    addLog('ダウンロードで出す → 押した');
    try {
      var blob = new Blob([exportText], { type: 'text/plain' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'arigato-bin_' + dateStamp() + '.txt';
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    } catch (e) {
      addLog('ダウンロードで出す → できなかった（' + (e && e.name ? e.name : 'エラー') + '）');
    }
  }

  // ---------- コピー ----------
  // 戻り値：'clipboard' | 'exec' | 'manual'（中身を欄に出して選んだ状態）
  function copyText(text, done) {
    function viaTextarea() {
      el.fallback.hidden = false;
      el.fallback.value = text;
      el.fallback.focus();
      el.fallback.select();
      try { el.fallback.setSelectionRange(0, text.length); } catch (e) { /* 無視 */ }
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      if (ok) {
        el.fallback.hidden = true;
        el.fallback.value = '';
        done('exec');
      } else {
        done('manual');
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      var p;
      try { p = navigator.clipboard.writeText(text); } catch (e) { viaTextarea(); return; }
      p.then(function () {
        el.fallback.hidden = true;
        done('clipboard');
      }, viaTextarea);
    } else {
      viaTextarea();
    }
  }

  function copyResultWord(r) {
    if (r === 'manual') { return '中身を出して選んだ状態にした'; }
    return 'コピーできた（' + r + '）';
  }

  function doCopy() {
    copyText(exportText, function (r) {
      addLog('文字でコピー → ' + copyResultWord(r));
    });
  }

  // ---------- 読み込み ----------
  function cleanText(s) {
    return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '');
  }

  function showLoad(msg) { el.loadResult.textContent = msg; }

  function failLoad(msg) {
    showLoad(msg);
    addLog('読み込み → ' + msg);
  }

  function importText(raw) {
    if (typeof raw !== 'string' || raw.length > MAX_FILE) {
      failLoad('この控えは読み込めません');
      return;
    }
    var text = raw.replace(/^\uFEFF/, '');
    var nl = text.indexOf('\n');
    if (nl < 0 || text.slice(0, nl).replace(/\r$/, '').trim() !== MARK) {
      failLoad('この控えは読み込めません');
      return;
    }
    var body;
    try { body = JSON.parse(text.slice(nl + 1)); } catch (e) { body = null; }
    if (!body || typeof body !== 'object' || !Array.isArray(body.items) || typeof body.v !== 'number') {
      failLoad('この控えは読み込めません');
      return;
    }
    if (body.v >= 2) {
      failLoad('新しい版の控えです');
      return;
    }
    var valid = [];
    for (var k = 0; k < body.items.length; k++) {
      var it = body.items[k];
      if (!it || typeof it.i !== 'string' || !it.i || it.i.length > 64) { continue; }
      if (typeof it.t !== 'string') { continue; }
      var t = cleanText(it.t);
      if (!t || t.length > MAX_TEXT) { continue; }
      if (typeof it.d !== 'number' || !isFinite(it.d)) { continue; }
      var n = (typeof it.n === 'string') ? cleanText(it.n) : '';
      if (n.length > MAX_NAME) { continue; }
      var o = { i: it.i, t: t, d: it.d };
      if (n) { o.n = n; }
      valid.push(o);
    }
    var result = { added: 0, dup: 0, over: false };
    // 1000通を超えるときは何も変えない
    var cur = readStored();
    var existing = (cur.data ? cur.data.items : []).concat(mem.items);
    var willAdd = 0;
    var seen = {};
    for (var m = 0; m < valid.length; m++) {
      if (!hasId(existing, valid[m].i) && !seen[valid[m].i]) { willAdd++; seen[valid[m].i] = true; }
    }
    if (mem.items.length + willAdd > MAX_ITEMS) {
      failLoad('1000通を超えるため読み込めません');
      return;
    }
    mutate(function (data) {
      for (var q = 0; q < valid.length; q++) {
        if (hasId(data.items, valid[q].i)) { result.dup++; continue; }
        valid[q].j = data.cur;
        data.items.push(valid[q]);
        result.added++;
      }
    });
    var msg = result.added + '通を足しました（重なり' + result.dup + '通）';
    showLoad(msg);
    addLog('読み込み → ' + result.added + '通を足した（重なり' + result.dup + '）');
  }

  function onFile() {
    var f = el.file.files && el.file.files[0];
    if (!f) { return; }
    if (f.size > MAX_FILE) {
      failLoad('この控えは読み込めません');
      el.file.value = '';
      return;
    }
    var fr = new FileReader();
    fr.onload = function () {
      importText(String(fr.result));
      el.file.value = '';
    };
    fr.onerror = function () {
      failLoad('この控えは読み込めません');
      el.file.value = '';
    };
    fr.readAsText(f);
  }

  // ---------- 記録コピー・全部消す ----------
  function doCopyLog() {
    var lines = logs.map(logLine);
    var text = lines.join('\n') + '\n\nUser-Agent: ' + (navigator.userAgent || '');
    copyText(text, function (r) {
      addLog('記録をコピー → ' + copyResultWord(r));
    });
  }

  var armed = false;
  var armTimer = null;

  function disarm() {
    armed = false;
    if (armTimer) { clearTimeout(armTimer); armTimer = null; }
    el.clear.textContent = '全部消す';
    el.clear.classList.remove('armed');
  }

  function doClear() {
    if (!armed) {
      armed = true;
      el.clear.textContent = '本当に消す';
      el.clear.classList.add('armed');
      armTimer = setTimeout(disarm, 3000);
      return;
    }
    disarm();
    try { localStorage.removeItem(KEY); } catch (e) { /* 無視 */ }
    try { localStorage.removeItem(LOGKEY); } catch (e2) { /* 無視 */ }
    try { localStorage.removeItem(BROKENKEY); } catch (e3) { /* 無視 */ }
    mem = { v: 1, items: [], cur: 0 };
    unsaved = false;
    logs = [];
    showLoad('');
    el.fallback.hidden = true;
    el.fallback.value = '';
    writable = probeWritable();
    render();
    renderLog();
  }

  // ---------- 開いたとき ----------
  function start() {
    try { el.ext.href = location.href.split('#')[0].split('?')[0] + '?openExternalBrowser=1'; } catch (e) { /* 相対のまま */ }
    writable = probeWritable();
    loadLogs();
    var r = readStored();
    if (r.data) { mem = r.data; }
    render();
    renderLog();

    el.add.addEventListener('click', addDummies);
    el.ext.addEventListener('click', function () { addLog('SafariやChromeで開く → 押した'); });
    el.share.addEventListener('click', doShare);
    el.download.addEventListener('click', doDownload);
    el.copy.addEventListener('click', doCopy);
    el.file.addEventListener('change', onFile);
    el.load.addEventListener('click', function () { importText(el.paste.value); });
    el.copyLog.addEventListener('click', doCopyLog);
    el.clear.addEventListener('click', doClear);

    var logged = false;
    function logOpen(persistWord) {
      if (logged) { return; }
      logged = true;
      addLog('開いた（' + mem.items.length + '通・保存は' + (writable ? '書ける' : '書けない') +
        '・persist は ' + persistWord +
        (/openExternalBrowser=1/.test(location.search) ? '・「SafariやChromeで開く」の行き先' : '') + '）');
    }
    var persistFn = navigator.storage && navigator.storage.persist;
    if (persistFn) {
      var pr;
      try { pr = navigator.storage.persist(); } catch (e2) { pr = null; }
      if (pr && pr.then) {
        pr.then(function (ok) { logOpen(ok ? 'true' : 'false'); }, function () { logOpen('なし'); });
        setTimeout(function () { logOpen('未回答'); }, 3000);
      } else {
        logOpen('なし');
      }
    } else {
      logOpen('なし');
    }
  }

  start();
})();
