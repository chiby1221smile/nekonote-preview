(function () {
  'use strict';

  var TU = window.TextUtil;
  var INK = '#1d4b49';
  var SUB = '#3b6361';
  var ORG = '#b34c00';
  var PAPER = '#e6e8d2';
  var CARD = '#eef0dd';
  var BOX = '#c4cba9';
  var LINE_COL = '#7c9a93';
  var FONT = '"Hiragino Maru Gothic ProN","BIZ UDPGothic","Yu Gothic UI","Meiryo",sans-serif';
  var SVG_FONT = 'Hiragino Maru Gothic ProN, BIZ UDPGothic, Yu Gothic UI, Meiryo, sans-serif';

  var ON_SVG = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6"/><path d="M18.5 6.5a8 8 0 0 1 0 11"/></svg>';
  var OFF_SVG = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6"/><path d="M22 9l-5 6"/></svg>';
  var TRI_SVG = '<svg class="tri" viewBox="0 0 24 22" aria-hidden="true"><path d="M12 1L23 21H1Z" fill="#b34c00"/><rect x="11" y="8" width="2" height="7" fill="#eef0dd"/><rect x="11" y="16.5" width="2" height="2.2" fill="#eef0dd"/></svg>';

  var state = {
    name: '',
    qi: 0,
    ai: [],
    lines: [],
    rows: [],
    stamp: null,
    dateStr: '',
    model: '',
    busy: false,
    opening: false,
    lockUntil: 0,
    lastVariant: {},
    typing: null,
    timers: [],
    saving: false,
    saveGen: 0,
    objectUrls: [],
    files: [],
    snapshot: null
  };

  var ac = null;
  var soundOn = true;
  var composingName = false;
  var downloading = false;
  var measureCanvas = null;

  function $(id) {
    return document.getElementById(id);
  }

  function isReduced() {
    return Boolean(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function isTouch() {
    return Boolean(window.matchMedia && matchMedia('(pointer:coarse)').matches);
  }

  function isLine() {
    return /Line\//.test(navigator.userAgent || '');
  }

  function getTexts() {
    return window.TEXTS || {};
  }

  function getLimits() {
    var tx = getTexts();
    return tx.limits || {
      nameMaxChars: 20, nameMaxUnits: 60, freeMaxChars: 60, freeMaxUnits: 180,
      imgWidth: 1080, imgHeight: 1350, bodyBottom: 1232, fontMin: 40, fontMax: 60,
      clickLockMs: 300, saveTimeoutMs: 10000, dlGapMs: 400
    };
  }

  function T(path) {
    var cur = getTexts();
    var parts = String(path || '').split('.');
    for (var i = 0; i < parts.length; i++) {
      if (cur == null || typeof cur !== 'object') return '';
      cur = cur[parts[i]];
    }
    return typeof cur === 'string' ? cur : '';
  }

  function applyTexts() {
    var nodes = document.querySelectorAll('[data-t]');
    var siteVars = { title: T('site.title'), url: T('site.url') };
    Array.prototype.forEach.call(nodes, function (el) {
      var key = el.getAttribute('data-t');
      var val = T(key);
      if (key === 'start.kicker') {
        val = TU.fill(val, siteVars);
      }
      el.textContent = val;
    });
    var nm = $('nm');
    if (nm) nm.placeholder = T('start.namePlaceholder');
    var pic = $('pic');
    if (pic) pic.setAttribute('aria-label', T('result.partsAlt'));
    var sx = $('saveShareX');
    if (sx) sx.textContent = T('save.shareX');
    var sl = $('saveShareLine');
    if (sl) sl.textContent = T('save.shareLine');
  }

  function later(fn, ms) {
    var id = setTimeout(function () {
      state.timers = state.timers.filter(function (t) { return t !== id; });
      fn();
    }, ms);
    state.timers.push(id);
  }

  function clearTimers() {
    state.timers.forEach(clearTimeout);
    state.timers = [];
  }

  function vib(p) {
    try {
      if (navigator.vibrate) navigator.vibrate(p);
    } catch (e) {}
  }

  function A() {
    if (!ac) {
      try {
        var Ctx = window.AudioContext || window.webkitAudioContext;
        ac = Ctx ? new Ctx() : null;
      } catch (e) {
        ac = null;
        return null;
      }
    }
    if (ac && ac.state === 'suspended') {
      try { ac.resume(); } catch (e) {}
    }
    return ac;
  }

  function noise(dur, freq, vol) {
    if (!soundOn || !ac) return;
    try {
      var n = Math.floor(ac.sampleRate * dur);
      var b = ac.createBuffer(1, n, ac.sampleRate);
      var d = b.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      var s = ac.createBufferSource();
      s.buffer = b;
      var f = ac.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq;
      var g = ac.createGain();
      g.gain.value = vol;
      s.connect(f);
      f.connect(g);
      g.connect(ac.destination);
      s.start();
    } catch (e) {}
  }

  function beep(f1, f2, dur, vol, type) {
    if (!soundOn || !ac) return;
    try {
      var o = ac.createOscillator();
      var g = ac.createGain();
      var t = ac.currentTime;
      o.type = type || 'sine';
      o.frequency.setValueAtTime(f1, t);
      o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(ac.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    } catch (e) {}
  }

  function tick() { noise(0.025, 3200, 0.05); }
  function pop() { beep(380, 720, 0.12, 0.07); }
  function blip() { beep(520, 640, 0.06, 0.05); }
  function bad() {
    beep(180, 120, 0.14, 0.06, 'square');
    later(function () { beep(180, 120, 0.14, 0.06, 'square'); }, 170);
  }
  function thump() {
    beep(110, 38, 0.22, 0.16);
    noise(0.1, 900, 0.08);
  }

  function paintSnd() {
    var snd = $('snd');
    snd.innerHTML = soundOn ? ON_SVG : OFF_SVG;
    snd.setAttribute('aria-pressed', String(soundOn));
    snd.setAttribute('aria-label', soundOn ? T('snd.off') : T('snd.on'));
  }

  function burst(x, y, n, spread) {
    if (isReduced()) return;
    var fx = $('fx');
    for (var i = 0; i < n; i++) {
      var p = document.createElement('i');
      var a = Math.random() * Math.PI * 2;
      var r = (0.4 + Math.random()) * spread;
      p.style.left = x + 'px';
      p.style.top = y + 'px';
      fx.appendChild(p);
      (function (el, ang, dist) {
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            el.style.transform = 'translate(' + Math.cos(ang) * dist + 'px,' + Math.sin(ang) * dist + 'px) ' + 'rotate(' + (Math.random() * 360) + 'deg)';
            el.style.opacity = '0';
          });
        });
      })(p, a, r);
      (function (el) {
        setTimeout(function () {
          if (el.parentNode) el.parentNode.removeChild(el);
        }, 800);
      })(p);
    }
  }

  function go(id) {
    ['s-start', 's-play', 's-result'].forEach(function (s) {
      $(s).classList.toggle('on', s === id);
    });
    window.scrollTo(0, 0);
    document.body.classList.toggle('res', id === 's-result');
  }

  function flushTyping() {
    if (state.typing) {
      clearInterval(state.typing.id);
      state.typing.el.textContent = state.typing.text;
      state.typing = null;
    }
  }

  function revokeUrls(urls) {
    if (!urls) return;
    urls.forEach(function (u) {
      try { URL.revokeObjectURL(u); } catch (e) {}
    });
  }

  function resetSaveBtn() {
    var sb = $('saveBtn');
    if (sb) {
      sb.disabled = false;
      sb.textContent = T('result.saveBtn');
    }
  }

  function hideSavePanel() {
    revokeUrls(state.objectUrls);
    state.objectUrls = [];
    state.files = [];
    downloading = false;
    var imgs = $('saveImgs');
    if (imgs) imgs.replaceChildren();
    var panel = $('savePanel');
    if (panel) panel.hidden = true;
    var sf = $('saveShareFail');
    if (sf) sf.hidden = true;
    var fl = $('saveFail');
    if (fl) fl.hidden = true;
  }

  function clearPaperRows() {
    state.rows.forEach(function (r) {
      if (r && r.parentNode) r.parentNode.removeChild(r);
    });
    state.rows = [];
    var pe = $('paperEmpty');
    if (pe) pe.hidden = false;
  }

  function resetAll() {
    clearTimers();
    flushTyping();
    clearPaperRows();
    state.saveGen++;
    state.saving = false;
    resetSaveBtn();
    hideSavePanel();
    state.ai = [];
    state.lines = [];
    state.qi = 0;
    state.busy = false;
    state.opening = false;
    state.lockUntil = 0;
    state.stamp = null;
    state.snapshot = null;
    $('box').classList.remove('open', 'shake');
  }

  function goStart() {
    resetAll();
    $('err').hidden = true;
    $('field').classList.remove('bad');
    go('s-start');
  }

  function failEmpty() {
    var box = $('box');
    box.classList.remove('shake');
    void box.offsetWidth;
    box.classList.add('shake');
    $('err').hidden = false;
    $('field').classList.add('bad');
    bad();
    vib([40, 30, 40]);
    later(function () { box.classList.remove('shake'); }, 560);
  }

  function tryOpen() {
    if (state.opening) return;
    A();
    var nm = $('nm');
    var v = TU.commitName(nm.value, getLimits());
    if (!v) {
      failEmpty();
      return;
    }
    state.name = v;
    nm.value = v;
    state.opening = true;
    var box = $('box');
    box.classList.add('open');
    pop();
    vib(20);
    var r = box.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + 50, 12, 70);
    later(startPlay, 1000);
  }

  function onNameKeydown(e) {
    if (e.key === 'Enter') {
      if (e.isComposing || e.keyCode === 229 || composingName) return;
      e.preventDefault();
      tryOpen();
    }
  }

  function onNameInput() {
    $('err').hidden = true;
    $('field').classList.remove('bad');
    if (composingName) return;
    var nm = $('nm');
    var lim = getLimits();
    var c = TU.clampText(nm.value, lim.nameMaxChars, lim.nameMaxUnits);
    if (c !== nm.value) nm.value = c;
  }

  function startPlay() {
    state.opening = false;
    state.qi = 0;
    state.ai = [];
    state.lines = [];
    clearPaperRows();
    go('s-play');
    renderQ();
  }

  function renderQ() {
    var qs = getTexts().questions || [];
    var d = qs[state.qi];
    if (!d) return;
    var k = state.qi + 1;
    $('qno').textContent = TU.fill(T('play.qno'), { k: k });
    $('prog').textContent = TU.fill(T('play.prog'), { k: k });
    var qt = $('qtext');
    qt.textContent = d.q || '';
    var opts = $('opts');
    opts.replaceChildren();
    if (d.free) {
      var ta = document.createElement('textarea');
      ta.rows = 2;
      ta.placeholder = T('free.placeholder');
      ta.setAttribute('aria-label', T('free.ariaLabel'));
      var compFree = false;
      var clampFree = function () {
        if (compFree) return;
        var lim = getLimits();
        var c = TU.clampText(ta.value, lim.freeMaxChars, lim.freeMaxUnits);
        if (c !== ta.value) ta.value = c;
      };
      ta.addEventListener('compositionstart', function () { compFree = true; });
      ta.addEventListener('compositionend', function () { compFree = false; clampFree(); });
      ta.addEventListener('input', clampFree);
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn';
      b.textContent = T('free.button');
      b.addEventListener('click', function () { submitFree(ta.value); });
      opts.appendChild(ta);
      opts.appendChild(b);
    } else {
      (d.options || []).forEach(function (o, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'opt';
        b.textContent = o.label;
        b.addEventListener('click', function () { answer(i); });
        opts.appendChild(b);
      });
    }
    try { qt.focus({ preventScroll: true }); } catch (e) { qt.focus(); }
  }

  function answer(i) {
    if (state.busy || Date.now() < state.lockUntil) return;
    state.lockUntil = Date.now() + getLimits().clickLockMs;
    A();
    var qs = getTexts().questions || [];
    var d = qs[state.qi];
    if (!d || !d.options || !d.options[i]) return;
    var o = d.options[i];
    var vKey = state.qi + ':' + i;
    var vi = TU.pickVariant(state.lastVariant[vKey], Math.random);
    state.lastVariant[vKey] = vi;
    var text = TU.fill(o.lines[vi] || '', { n: state.name });
    var line = {
      head: d.head,
      text: o.sym ? (T('result.thSym') + '：' + o.sym + '\n' + T('result.thFix') + '：' + text) : text
    };
    if (o.sym) {
      line.sym = o.sym;
      line.fix = text;
    }
    state.ai[state.qi] = i;
    state.lines[state.qi] = line;
    blip();
    vib(8);
    printRow(line);
    state.qi++;
    renderQ();
  }

  function submitFree(v) {
    if (state.busy || Date.now() < state.lockUntil) return;
    state.lockUntil = Date.now() + getLimits().clickLockMs;
    state.busy = true;
    A();
    var t = TU.commitFree(v, getLimits());
    var text;
    if (!t) {
      text = T('free.emptyLine');
    } else {
      var vi = TU.pickVariant(state.lastVariant.free, Math.random);
      state.lastVariant.free = vi;
      var lead = vi === 0 ? T('owner.freeLeadA') : T('owner.freeLeadB');
      text = TU.fill(T('free.lineFormat'), { lead: lead, t: t });
    }
    var qs = getTexts().questions || [];
    var head = (qs[5] && qs[5].head) ? qs[5].head : '';
    var line = { head: head, text: text, free: t };
    state.lines[5] = line;
    blip();
    vib(8);
    printRow(line);
    var dur = isReduced() ? 0 : TU.graphemes(text).length * 26;
    later(showResult, dur + 900);
  }

  function printRow(line) {
    flushTyping();
    var paper = $('paper');
    var pe = $('paperEmpty');
    if (pe) pe.hidden = true;
    var r = document.createElement('div');
    r.className = 'row';
    var h = document.createElement('b');
    h.textContent = '■ ' + line.head;
    var s = document.createElement('span');
    r.appendChild(h);
    r.appendChild(s);
    paper.appendChild(r);
    state.rows.push(r);
    paper.scrollTop = paper.scrollHeight;
    if (isReduced()) {
      s.textContent = line.text;
      return;
    }
    var chars = TU.graphemes(line.text);
    var i = 0;
    var tp = { el: s, text: line.text, id: 0 };
    state.typing = tp;
    tp.id = setInterval(function () {
      i++;
      s.textContent = chars.slice(0, i).join('');
      if (i % 2 === 0) tick();
      paper.scrollTop = paper.scrollHeight;
      if (i >= chars.length) {
        clearInterval(tp.id);
        if (state.typing === tp) state.typing = null;
      }
    }, 26);
  }

  function onBack() {
    if (state.busy) return;
    if (state.qi === 0) {
      goStart();
      return;
    }
    flushTyping();
    state.qi--;
    var r = state.rows.pop();
    if (r && r.parentNode) r.parentNode.removeChild(r);
    var pe = $('paperEmpty');
    if (pe) pe.hidden = state.rows.length > 0;
    state.lines.length = state.qi;
    state.ai.length = state.qi;
    renderQ();
  }

  function modelOf(n) {
    var h = 7;
    Array.from(String(n || '')).forEach(function (c) {
      h = (h * 31 + c.codePointAt(0)) % 100000;
    });
    return 'TR-' + String(1000 + (h % 9000)) + '-' + 'ABCDEFGHJK'.charAt(h % 10);
  }

  function getMeasureCtx() {
    var lim = getLimits();
    if (!measureCanvas) {
      measureCanvas = document.createElement('canvas');
      measureCanvas.width = lim.imgWidth;
      measureCanvas.height = lim.imgHeight;
    }
    return measureCanvas.getContext('2d');
  }

  function stampCharOf(nameStr, ctx) {
    var gs = TU.graphemes(nameStr || '');
    var ch = gs[0] || '印';
    var c = ctx || getMeasureCtx();
    c.font = 'bold 66px ' + FONT;
    if (c.measureText(ch).width === 0) return '印';
    return ch;
  }

  function personSvg(ai, forImage) {
    var a = ai || [];
    var e0 = a[0];
    var e4 = a[4];
    var eyes = e0 === 2
      ? '<path d="M134 52q6 5 12 0M174 52q6 5 12 0" fill="none"/>'
      : e0 === 1
        ? '<path d="M134 51h12M174 51h12" fill="none"/><path d="M135 51a5 5 0 0 0 10 0z M175 51a5 5 0 0 0 10 0z" fill="#1d4b49"/>'
        : '<circle cx="140" cy="50" r="4.5" fill="#1d4b49"/><circle cx="180" cy="50" r="4.5" fill="#1d4b49"/>';
    var mouth = e4 === 2
      ? '<ellipse cx="160" cy="70" rx="5" ry="4"/>'
      : '<path d="M148 68q12 6 24 0" fill="none"/>';
    var sweat = e4 === 0 ? '<path d="M208 34q-5 8 0 11q5-3 0-11z" fill="#eef0dd"/>' : '';
    var zzz = e0 === 2 ? '<path d="M210 8h9l-9 9h9" fill="none" stroke-width="2"/>' : '';
    var fontAttr = forImage ? (' font-family="' + SVG_FONT + '"') : '';
    var s = '<g fill="#e6e8d2" stroke="#1d4b49" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">'
      + '<path d="M286 205c-26 0-36-6-44-14s-18-30-32-30" fill="none"/><rect x="284" y="197" width="18" height="16" rx="3" fill="#1d4b49"/><path d="M302 201h6M302 209h6" fill="none"/>'
      + '<rect x="128" y="176" width="20" height="34" rx="6"/><rect x="172" y="176" width="20" height="34" rx="6"/>'
      + '<path d="M110 106L84 148"/><path d="M210 106L236 148"/>'
      + '<rect x="110" y="94" width="100" height="84" rx="16"/>'
      + '<rect x="150" y="86" width="20" height="10"/>'
      + '<rect x="120" y="22" width="80" height="64" rx="18"/>'
      + '<path d="M160 22V10" fill="none"/><circle cx="160" cy="8" r="4" fill="#1d4b49"/>'
      + eyes + mouth + '<path d="M126 62h8M186 62h8" fill="none" stroke-width="2"/>' + sweat + zzz
      + '<circle cx="160" cy="120" r="12"/><circle cx="160" cy="120" r="5" fill="#1d4b49"/>'
      + '<path d="M134 148h52M134 156h52M134 164h52" fill="none" stroke-width="2"/>'
      + '<circle cx="80" cy="158" r="10"/><circle cx="80" cy="158" r="4" fill="#1d4b49"/>'
      + '<circle cx="240" cy="158" r="10"/><circle cx="240" cy="158" r="4" fill="#1d4b49"/>'
      + '</g>'
      + '<g stroke="#1d4b49" stroke-width="1.5" fill="none"><path d="M54 36L120 46"/><path d="M270 90L172 118"/><path d="M44 196L73 165"/><path d="M296 160V196"/></g>'
      + '<g fill="#1d4b49"><circle cx="120" cy="46" r="3"/><circle cx="172" cy="118" r="3"/><circle cx="73" cy="165" r="3"/><circle cx="296" cy="196" r="3"/></g>'
      + '<g fill="#eef0dd" stroke="#1d4b49" stroke-width="1.5"><circle cx="42" cy="34" r="13"/><circle cx="282" cy="88" r="13"/><circle cx="32" cy="204" r="13"/><circle cx="296" cy="148" r="13"/></g>'
      + '<g fill="#1d4b49" font-size="14" font-weight="800" text-anchor="middle"' + fontAttr + '><text x="42" y="39">1</text><text x="282" y="93">2</text><text x="32" y="209">3</text><text x="296" y="153">4</text></g>';
    if (forImage) {
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 230" width="640" height="460">' + s + '</svg>';
    }
    return s;
  }

  function buildDoc(snapshot) {
    var snap = snapshot || {};
    var n = String(snap.name || '');
    var mdl = snap.model || modelOf(n);
    var now = new Date();
    var dt = snap.dateStr || TU.fill(T('result.dateFormat'), {
      y: now.getFullYear(),
      mo: now.getMonth() + 1,
      d: now.getDate()
    });
    var lns = snap.lines || [];
    var tx = getTexts();
    var partsArr = (tx.result && Array.isArray(tx.result.parts)) ? tx.result.parts.slice() : ['', '', '', ''];
    var tf = (tx.result && Array.isArray(tx.result.troubleFixed)) ? tx.result.troubleFixed : [['', ''], ['', '']];
    var l0 = (lns[0] && lns[0].text) || '';
    var l1 = (lns[1] && lns[1].text) || '';
    var l2 = (lns[2] && lns[2].text) || '';
    var l3 = (lns[3] && lns[3].text) || '';
    var l4sym = (lns[4] && lns[4].sym) || '';
    var l4fix = (lns[4] && (lns[4].fix || lns[4].text)) || '';
    var freeVal = (lns[5] && lns[5].free) ? lns[5].free : '';
    var modelLabel = TU.fill(T('result.modelLabel'), { model: mdl });
    var coverSub = T('result.coverSub');
    return {
      ai: Array.isArray(snap.ai) ? snap.ai.slice() : [],
      lead: T('result.coverLead'),
      titleLine1: TU.fill(T('result.coverTitle1'), { n: n }),
      titleLine2: T('result.coverTitle2'),
      modelLabel: modelLabel,
      coverSub: coverSub,
      modelLine: modelLabel + '　' + coverSub,
      parts: partsArr,
      use: [l0, l2],
      warn: [l1, T('result.warnFixed')],
      table: [
        [l4sym, l4fix],
        [tf[0] ? tf[0][0] : '', tf[0] ? tf[0][1] : ''],
        [tf[1] ? tf[1][0] : '', tf[1] ? tf[1][1] : '']
      ],
      care: l3,
      warranty: {
        name: n,
        model: mdl,
        term: T('owner.warrantyTerm'),
        date: dt,
        note: freeVal || T('result.noteEmpty')
      },
      stamp: snap.stamp || null
    };
  }

  function addDocLi(parent, text, withTri) {
    var e = document.createElement('li');
    if (withTri) {
      e.insertAdjacentHTML('beforeend', TRI_SVG);
      var s = document.createElement('span');
      s.setAttribute('data-doc', '');
      s.textContent = text;
      e.appendChild(s);
    } else {
      e.setAttribute('data-doc', '');
      e.textContent = text;
    }
    parent.appendChild(e);
  }

  function addDocRow(tb, a, b) {
    var tr = document.createElement('tr');
    var t1 = document.createElement('td');
    var t2 = document.createElement('td');
    t1.setAttribute('data-doc', '');
    t2.setAttribute('data-doc', '');
    t1.textContent = a;
    t2.textContent = b;
    tr.appendChild(t1);
    tr.appendChild(t2);
    tb.appendChild(tr);
  }

  function resetStampBtnDom(sb) {
    sb.replaceChildren();
    var s0 = document.createElement('span');
    s0.textContent = T('result.stampBtn.0');
    var br = document.createElement('br');
    var s1 = document.createElement('span');
    s1.textContent = T('result.stampBtn.1');
    sb.appendChild(s0);
    sb.appendChild(br);
    sb.appendChild(s1);
  }

  function showResult() {
    state.busy = false;
    state.model = modelOf(state.name);
    var d = new Date();
    state.dateStr = TU.fill(T('result.dateFormat'), {
      y: d.getFullYear(),
      mo: d.getMonth() + 1,
      d: d.getDate()
    });
    state.stamp = null;
    state.snapshot = {
      name: state.name,
      model: state.model,
      dateStr: state.dateStr,
      ai: state.ai.slice(),
      lines: state.lines.slice(),
      stamp: null
    };
    hideSavePanel();

    var doc = buildDoc(state.snapshot);
    $('pic').innerHTML = personSvg(doc.ai, false);
    $('pic').setAttribute('aria-label', T('result.partsAlt'));

    $('rcoverLead').textContent = doc.lead;
    $('rn').textContent = doc.titleLine1;
    $('rcoverTitle2').textContent = doc.titleLine2;
    $('rm').textContent = doc.modelLabel;
    $('rcoverSub').textContent = doc.coverSub;

    var partItems = $('rparts').querySelectorAll('li');
    Array.prototype.forEach.call(partItems, function (liEl, idx) {
      liEl.textContent = doc.parts[idx] || '';
    });

    var use = $('ruse');
    var warn = $('rwarn');
    var tb = $('rtbl');
    use.replaceChildren();
    warn.replaceChildren();
    tb.replaceChildren();

    doc.use.forEach(function (u) { addDocLi(use, u, false); });
    doc.warn.forEach(function (w) { addDocLi(warn, w, true); });
    doc.table.forEach(function (r) { addDocRow(tb, r[0], r[1]); });

    $('rcare').textContent = doc.care;
    $('rn2').textContent = doc.warranty.name;
    $('rm2').textContent = doc.warranty.model;
    $('rterm').textContent = doc.warranty.term;
    $('rdate').textContent = doc.warranty.date;
    $('rnote').textContent = doc.warranty.note;

    var sb = $('stampbtn');
    sb.disabled = false;
    resetStampBtnDom(sb);
    var face = $('face');
    face.hidden = true;
    face.classList.remove('hit');
    $('shint').textContent = T('result.stampHint');
    resetSaveBtn();

    go('s-result');
    var h1 = $('coverH1');
    try { h1.focus({ preventScroll: true }); } catch (e) { h1.focus(); }
    pop();
  }

  function onStamp(e) {
    if (state.stamp) return;
    A();
    var sb = $('stampbtn');
    var r = sb.getBoundingClientRect();
    var w = r.width || 280;
    var h = r.height || 130;
    var x;
    var y;
    if (e.detail === 0 || (!e.clientX && !e.clientY)) {
      x = w / 2;
      y = h / 2;
    } else {
      x = e.clientX - r.left;
      y = e.clientY - r.top;
    }
    x = Math.max(42, Math.min(w - 42, x));
    y = Math.max(42, Math.min(h - 42, y));
    var sx = w > 84 ? (x - 42) / (w - 84) : 0.5;
    var sy = h > 84 ? (y - 42) / (h - 84) : 0.5;
    sx = Math.max(0, Math.min(1, sx));
    sy = Math.max(0, Math.min(1, sy));
    state.stamp = { sx: sx, sy: sy };
    if (state.snapshot) state.snapshot.stamp = state.stamp;

    var f = $('face');
    $('sf').textContent = stampCharOf(state.name);
    f.style.left = (x - 42) + 'px';
    f.style.top = (y - 42) + 'px';
    f.hidden = false;
    f.classList.remove('hit');
    void f.offsetWidth;
    f.classList.add('hit');
    sb.disabled = true;
    sb.textContent = '';
    thump();
    vib(35);
    burst(r.left + x, r.top + y, 16, 60);
    var docEl = $('doc');
    if (!isReduced()) {
      docEl.classList.remove('bump');
      void docEl.offsetWidth;
      docEl.classList.add('bump');
      later(function () { docEl.classList.remove('bump'); }, 450);
    }
    $('shint').textContent = T('result.stampDone');

    state.saveGen++;
    state.saving = false;
    resetSaveBtn();
    hideSavePanel();
  }

  function onAgain() {
    A();
    blip();
    $('nm').value = '';
    state.name = '';
    goStart();
  }

  function maxWidthOfLines(ctx, ls) {
    var m = 0;
    for (var i = 0; i < ls.length; i++) {
      var w = ctx.measureText(ls[i]).width;
      if (w > m) m = w;
    }
    return m;
  }

  function drawWarnIcon(ctx, x, top, s) {
    ctx.fillStyle = ORG;
    ctx.beginPath();
    ctx.moveTo(x + s / 2, top);
    ctx.lineTo(x + s, top + s * 0.9);
    ctx.lineTo(x, top + s * 0.9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = CARD;
    ctx.fillRect(x + s / 2 - 3, top + s * 0.32, 6, s * 0.28);
    ctx.fillRect(x + s / 2 - 3, top + s * 0.66, 6, s * 0.12);
  }

  function drawStampGraphic(ctx, cx, cy, ch, mark) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-8 * Math.PI / 180);
    ctx.globalAlpha = 0.9;
    ctx.setLineDash([]);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(0, 0, 112, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 66px ' + FONT;
    ctx.fillText(ch, 0, -28);
    ctx.font = 'bold 34px ' + FONT;
    ctx.fillText(mark, 0, 42);
    ctx.restore();
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
  }

  function runPage(ctx, idx, doc, param, pic, draw) {
    var lim = getLimits();
    var W = lim.imgWidth;
    var H = lim.imgHeight;
    var MX = 70;
    var CW = 940;
    var items = [];
    var coverTitleLines = null;
    var y = 0;

    function pushItem(kind, text, fontSize, x, w, limitRight) {
      items.push({
        kind: kind,
        text: text,
        fontSize: fontSize,
        x: x,
        w: w,
        limitRight: limitRight
      });
    }

    function head1(title) {
      y += 34;
      ctx.font = 'bold 48px ' + FONT;
      var hw = ctx.measureText(title).width;
      pushItem('text', title, 48, MX + 40, hw, MX + CW);
      if (draw) {
        ctx.fillStyle = INK;
        ctx.fillRect(MX, y + 12, 24, 24);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(title, MX + 40, y);
      }
      y += 62;
      if (draw) {
        ctx.fillStyle = INK;
        ctx.fillRect(MX, y, CW, 4);
      }
      y += 22;
    }

    function para(text, x, maxW, fontStr, fsNum, lh, color) {
      ctx.font = fontStr;
      var ls = TU.wrapLines(ctx, text, maxW);
      if (ls.length === 0) ls = [''];
      var mw = maxWidthOfLines(ctx, ls);
      pushItem('text', ls.join('\n'), fsNum, x, mw, x + maxW);
      if (draw) {
        ctx.fillStyle = color || INK;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ls.forEach(function (l, i) {
          ctx.fillText(l, x, y + i * lh);
        });
      }
      y += ls.length * lh;
      return ls.length;
    }

    if (draw) {
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.setLineDash([]);
      ctx.strokeRect(24, 24, W - 48, H - 48);
      ctx.lineWidth = 2;
      ctx.strokeRect(36, 36, W - 72, H - 72);
      ctx.save();
      ctx.beginPath();
      ctx.rect(36, 36, W - 72, lim.bodyBottom - 36);
      ctx.clip();
    }

    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    if (idx === 0) {
      var dw = param;
      y = 56;
      ctx.font = 'bold 92px ' + FONT;
      var t1Lines = TU.wrapLines(ctx, doc.titleLine1, 880);
      if (t1Lines.length === 0) t1Lines = [doc.titleLine1];
      var t1MaxW = maxWidthOfLines(ctx, t1Lines);
      var t2W = ctx.measureText(doc.titleLine2).width;
      coverTitleLines = t1Lines.concat([doc.titleLine2]);
      var cardH = 24 + 40 + 10 + coverTitleLines.length * 102 + 10 + 64 + 24;

      if (draw) {
        ctx.fillStyle = CARD;
        ctx.fillRect(MX, y, CW, cardH);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.strokeRect(MX, y, CW, cardH);
        ctx.lineWidth = 2;
        ctx.strokeRect(MX + 10, y + 10, CW - 20, cardH - 20);
      }

      var cy = y + 24;
      ctx.font = '40px ' + FONT;
      var leadW = ctx.measureText(doc.lead).width;
      pushItem('text', doc.lead, 40, W / 2 - leadW / 2, leadW, MX + CW);
      if (draw) {
        ctx.textAlign = 'center';
        ctx.fillStyle = SUB;
        ctx.fillText(doc.lead, W / 2, cy);
      }
      cy += 40 + 10;

      pushItem('text', t1Lines.join('\n'), 92, W / 2 - t1MaxW / 2, t1MaxW, MX + CW);
      pushItem('text', doc.titleLine2, 92, W / 2 - t2W / 2, t2W, MX + CW);
      if (draw) {
        ctx.font = 'bold 92px ' + FONT;
        ctx.fillStyle = INK;
        ctx.textAlign = 'center';
        coverTitleLines.forEach(function (l, i) {
          ctx.fillText(l, W / 2, cy + i * 102);
        });
      }
      cy += coverTitleLines.length * 102 + 10;

      ctx.font = 'bold 44px ' + FONT;
      var mt = doc.modelLine;
      var mtW = ctx.measureText(mt).width;
      var mw = mtW + 60;
      pushItem('text', mt, 44, W / 2 - mtW / 2, mtW, MX + CW);
      if (draw) {
        ctx.textAlign = 'center';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.strokeRect(W / 2 - mw / 2, cy, mw, 64);
        ctx.fillStyle = INK;
        ctx.fillText(mt, W / 2, cy + 8);
        ctx.textAlign = 'left';
      }
      y += cardH;

      head1(T('result.secParts'));
      var dh = Math.round(dw * 230 / 320);
      if (draw) {
        ctx.fillStyle = CARD;
        ctx.fillRect(MX, y, CW, dh + 30);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.strokeRect(MX, y, CW, dh + 30);
        if (pic) {
          ctx.drawImage(pic, MX + (CW - dw) / 2, y + 15, dw, dh);
        }
      }
      y += dh + 30 + 18;

      doc.parts.forEach(function (p, i) {
        var px = MX + 16 + (i % 2) * 470;
        var py = y + Math.floor(i / 2) * 56;
        ctx.font = 'bold 40px ' + FONT;
        var numStr = String(i + 1);
        var numW = ctx.measureText(numStr).width;
        var partW = ctx.measureText(p).width;
        var colLimit = (i % 2 === 0) ? (MX + 16 + 470) : (MX + CW);
        pushItem('num', numStr, 40, px, numW, px + 38);
        pushItem('text', p, 40, px + 38, partW, colLimit);
        if (draw) {
          ctx.fillStyle = INK;
          ctx.textAlign = 'left';
          ctx.fillText(numStr, px, py);
          ctx.fillText(p, px + 38, py);
        }
      });
      y += 112;
    } else if (idx === 1) {
      var fs2 = param;
      var lh2 = Math.round(fs2 * 1.4);
      y = 64;
      head1(T('result.secUse'));
      doc.use.forEach(function (t, i) {
        ctx.font = 'bold ' + fs2 + 'px ' + FONT;
        var numStr = (i + 1) + '.';
        var nw = ctx.measureText(numStr).width;
        pushItem('num', numStr, fs2, MX, nw, MX + 64);
        if (draw) {
          ctx.fillStyle = INK;
          ctx.textAlign = 'left';
          ctx.fillText(numStr, MX, y);
        }
        para(t, MX + 64, CW - 64, fs2 + 'px ' + FONT, fs2, lh2);
        y += 18;
      });
      head1(T('result.secWarn'));
      doc.warn.forEach(function (t) {
        if (draw) drawWarnIcon(ctx, MX, y + 4, 52);
        para(t, MX + 76, CW - 76, fs2 + 'px ' + FONT, fs2, lh2);
        y += 18;
      });
    } else if (idx === 2) {
      var fs3 = param;
      var lh3 = Math.round(fs3 * 1.4);
      y = 64;
      head1(T('result.secTrouble'));
      var c1 = fs3 * 6 + 32;
      var c2 = CW - c1;
      var hh = lh3 + 20;
      ctx.font = 'bold ' + fs3 + 'px ' + FONT;
      var thSym = T('result.thSym');
      var thFix = T('result.thFix');
      pushItem('text', thSym, fs3, MX + 16, ctx.measureText(thSym).width, MX + c1 - 16);
      pushItem('text', thFix, fs3, MX + c1 + 16, ctx.measureText(thFix).width, MX + CW - 16);
      if (draw) {
        ctx.fillStyle = BOX;
        ctx.fillRect(MX, y, CW, hh);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.strokeRect(MX, y, CW, hh);
        ctx.beginPath();
        ctx.moveTo(MX + c1, y);
        ctx.lineTo(MX + c1, y + hh);
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.fillText(thSym, MX + 16, y + 10);
        ctx.fillText(thFix, MX + c1 + 16, y + 10);
      }
      y += hh;
      doc.table.forEach(function (r) {
        ctx.font = fs3 + 'px ' + FONT;
        var a = TU.wrapLines(ctx, r[0], c1 - 32);
        var b = TU.wrapLines(ctx, r[1], c2 - 32);
        if (a.length === 0) a = [''];
        if (b.length === 0) b = [''];
        var rowH = Math.max(a.length, b.length) * lh3 + 24;
        pushItem('text', a.join('\n'), fs3, MX + 16, maxWidthOfLines(ctx, a), MX + c1 - 16);
        pushItem('text', b.join('\n'), fs3, MX + c1 + 16, maxWidthOfLines(ctx, b), MX + CW - 16);
        if (draw) {
          ctx.fillStyle = CARD;
          ctx.fillRect(MX, y, CW, rowH);
          ctx.strokeStyle = INK;
          ctx.lineWidth = 3;
          ctx.strokeRect(MX, y, CW, rowH);
          ctx.beginPath();
          ctx.moveTo(MX + c1, y);
          ctx.lineTo(MX + c1, y + rowH);
          ctx.stroke();
          ctx.fillStyle = INK;
          a.forEach(function (l, i) { ctx.fillText(l, MX + 16, y + 12 + i * lh3); });
          b.forEach(function (l, i) { ctx.fillText(l, MX + c1 + 16, y + 12 + i * lh3); });
        }
        y += rowH;
      });
      head1(T('result.secCare'));
      para(doc.care, MX, CW, fs3 + 'px ' + FONT, fs3, lh3);
    } else {
      var fs4 = param;
      var lh4 = Math.round(fs4 * 1.4);
      y = 64;
      head1(T('result.secWarranty'));
      var wrows = [
        [T('result.wName'), doc.warranty.name],
        [T('result.wModel'), doc.warranty.model],
        [T('result.wTerm'), doc.warranty.term],
        [T('result.wDate'), doc.warranty.date],
        [T('result.wNote'), doc.warranty.note]
      ];
      var lab = fs4 * 4 + 24;
      var vw = CW - 48 - lab;
      ctx.font = 'bold ' + fs4 + 'px ' + FONT;
      var wrappedVals = wrows.map(function (r) {
        var ls = TU.wrapLines(ctx, r[1], vw);
        return ls.length > 0 ? ls : [''];
      });
      var hs = wrappedVals.map(function (ls) { return ls.length * lh4 + 20; });
      var sum = hs.reduce(function (acc, hVal) { return acc + hVal; }, 0);
      var zoneH = 300;
      var cardH4 = 24 + sum + 16 + zoneH + 24;
      var cardTop = y;

      if (draw) {
        ctx.fillStyle = CARD;
        ctx.fillRect(MX, cardTop, CW, cardH4);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;
        ctx.setLineDash([]);
        ctx.strokeRect(MX, cardTop, CW, cardH4);
      }

      var ry = cardTop + 24;
      wrows.forEach(function (r, i) {
        ctx.font = fs4 + 'px ' + FONT;
        var lw = ctx.measureText(r[0]).width;
        pushItem('text', r[0], fs4, MX + 24, lw, MX + 24 + lab);
        if (draw) {
          ctx.fillStyle = SUB;
          ctx.textAlign = 'left';
          ctx.fillText(r[0], MX + 24, ry + 8);
        }
        ctx.font = 'bold ' + fs4 + 'px ' + FONT;
        var vLines = wrappedVals[i];
        var vwMax = maxWidthOfLines(ctx, vLines);
        pushItem('text', vLines.join('\n'), fs4, MX + 24 + lab, vwMax, MX + CW - 24);
        if (draw) {
          ctx.fillStyle = INK;
          ctx.textAlign = 'left';
          vLines.forEach(function (l, li) {
            ctx.fillText(l, MX + 24 + lab, ry + 8 + li * lh4);
          });
        }
        ry += hs[i];
        if (draw) {
          ctx.strokeStyle = LINE_COL;
          ctx.lineWidth = 2;
          ctx.setLineDash([3, 6]);
          ctx.beginPath();
          ctx.moveTo(MX + 24, ry - 4);
          ctx.lineTo(MX + CW - 24, ry - 4);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      });

      var zx = MX + 24;
      var zw = CW - 48;
      var zy = ry + 16;
      if (draw) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.setLineDash([16, 10]);
        ctx.strokeRect(zx, zy, zw, zoneH);
        ctx.setLineDash([]);
      }
      if (doc.stamp) {
        var cx = zx + 112 + doc.stamp.sx * (zw - 224);
        var cy4 = zy + 112 + doc.stamp.sy * (zoneH - 224);
        var sch = stampCharOf(doc.warranty.name, ctx);
        var smark = T('result.stampMark');
        ctx.font = 'bold 66px ' + FONT;
        var scw = ctx.measureText(sch).width;
        pushItem('stamp', sch, 66, cx - scw / 2, scw, zx + zw);
        ctx.font = 'bold 34px ' + FONT;
        var smw = ctx.measureText(smark).width;
        pushItem('stamp', smark, 34, cx - smw / 2, smw, zx + zw);
        if (draw) drawStampGraphic(ctx, cx, cy4, sch, smark);
      } else if (draw) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.setLineDash([16, 10]);
        ctx.beginPath();
        ctx.arc(zx + zw / 2, zy + zoneH / 2, 112, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      y = cardTop + cardH4;
    }

    var bottom = y;
    if (draw) {
      ctx.restore();
      ctx.strokeStyle = LINE_COL;
      ctx.lineWidth = 2;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(MX, 1250);
      ctx.lineTo(MX + CW, 1250);
      ctx.stroke();
    }

    ctx.font = '28px ' + FONT;
    var pagenoStr = (idx + 1) + '/4';
    var pagenoW = ctx.measureText(pagenoStr).width;
    var pagenoLeft = MX + CW - pagenoW;
    var ftTpl = T('save.footerTemplate');
    var ftStr = ftTpl ? TU.fill(ftTpl, { title: T('site.title'), url: T('site.url') }) : '';
    if (ftStr !== '') {
      var ftW = ctx.measureText(ftStr).width;
      pushItem('footer', ftStr, 28, MX, ftW, pagenoLeft);
      if (draw) {
        ctx.fillStyle = SUB;
        ctx.textBaseline = 'top';
        ctx.textAlign = 'left';
        ctx.fillText(ftStr, MX, 1262);
      }
    }
    pushItem('pageno', pagenoStr, 28, pagenoLeft, pagenoW, MX + CW);
    if (draw) {
      ctx.fillStyle = SUB;
      ctx.textBaseline = 'top';
      ctx.textAlign = 'right';
      ctx.fillText(pagenoStr, MX + CW, 1262);
      ctx.textAlign = 'left';
    }

    return {
      bottom: bottom,
      items: items,
      coverTitleLines: coverTitleLines
    };
  }

  function buildLayout(snapshot) {
    var doc = buildDoc(snapshot);
    var lim = getLimits();
    var ctx = getMeasureCtx();
    var pages = [];
    var minFont = Infinity;

    var chosenPicW = 300;
    var res0 = null;
    for (var pw = 880; pw >= 300; pw -= 10) {
      var r0 = runPage(ctx, 0, doc, pw, null, false);
      res0 = r0;
      chosenPicW = pw;
      if (r0.bottom <= lim.bodyBottom) break;
    }
    pages.push({
      picW: chosenPicW,
      bottom: res0.bottom,
      items: res0.items,
      coverTitleLines: res0.coverTitleLines
    });

    for (var pIdx = 1; pIdx < 4; pIdx++) {
      var chosenFs = lim.fontMin;
      var resP = null;
      for (var fs = lim.fontMax; fs >= lim.fontMin; fs -= 2) {
        var rp = runPage(ctx, pIdx, doc, fs, null, false);
        resP = rp;
        chosenFs = fs;
        if (rp.bottom <= lim.bodyBottom) break;
      }
      pages.push({
        font: chosenFs,
        bottom: resP.bottom,
        items: resP.items
      });
    }

    pages.forEach(function (pg) {
      pg.items.forEach(function (it) {
        if ((it.kind === 'text' || it.kind === 'num') && it.fontSize < minFont) {
          minFont = it.fontSize;
        }
      });
    });
    if (!isFinite(minFont)) minFont = lim.fontMin;

    return {
      pages: pages,
      minFont: minFont,
      coverTitleLines: pages[0].coverTitleLines
    };
  }

  function loadPic(ai) {
    return new Promise(function (resolve) {
      var im = new Image();
      im.onload = function () { resolve(im); };
      im.onerror = function () { resolve(null); };
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(personSvg(ai, true));
    });
  }

  function renderPages(snapshot) {
    var doc = buildDoc(snapshot);
    var layout = buildLayout(snapshot);
    var lim = getLimits();
    return loadPic(doc.ai).then(function (pic) {
      var canvases = [];
      for (var i = 0; i < 4; i++) {
        var c = document.createElement('canvas');
        c.width = lim.imgWidth;
        c.height = lim.imgHeight;
        var prm = i === 0 ? layout.pages[0].picW : layout.pages[i].font;
        runPage(c.getContext('2d'), i, doc, prm, pic, true);
        canvases.push(c);
      }
      return canvases;
    });
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve) {
      try {
        canvas.toBlob(function (b) { resolve(b || null); }, 'image/png');
      } catch (e) {
        resolve(null);
      }
    });
  }

  function setImageSrc(img, url, blob) {
    void blob;
    img.src = url;
  }

  function canShareFiles(files) {
    try {
      return Boolean(files && files.length === 4 && navigator.share && navigator.canShare && navigator.canShare({ files: files }));
    } catch (e) {
      return false;
    }
  }

  function showShare(files) {
    return isTouch() && canShareFiles(files);
  }

  function sharePayload(files) {
    var txt = TU.fill(T('save.shareText'), { title: T('site.title') }) + '\n' + T('site.url');
    return { files: files, text: txt };
  }

  function setShareLinks() {
    var shareText = TU.fill(T('save.shareText'), { title: T('site.title') });
    var url = T('site.url');
    var sx = $('saveShareX');
    var sl = $('saveShareLine');
    sx.textContent = T('save.shareX');
    sl.textContent = T('save.shareLine');
    sx.href = T('save.shareXBase') + '?text=' + encodeURIComponent(shareText + '\n' + url);
    sl.href = T('save.shareLineBase') + '?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(shareText);
    $('saveShareNote').textContent = T('save.shareNote');
  }

  function showSavePanel(blobs, urls, files) {
    $('saveFail').hidden = true;
    $('saveShareFail').hidden = true;
    var touch = isTouch();
    var hint = $('saveHint');
    hint.textContent = touch ? T('save.hintTouch') : T('save.hintMouse');
    hint.hidden = false;

    var dlBtn = $('saveDl');
    var shBtn = $('saveShare');
    dlBtn.hidden = touch;
    var useShareBtn = showShare(files);
    shBtn.hidden = !useShareBtn;
    $('saveActions').hidden = (dlBtn.hidden && shBtn.hidden);

    if (useShareBtn) {
      $('saveShareLinks').hidden = true;
    } else {
      setShareLinks();
      $('saveShareLinks').hidden = false;
    }

    var box = $('saveImgs');
    box.replaceChildren();
    var imgLim = getLimits();
    for (var i = 0; i < 4; i++) {
      var im = document.createElement('img');
      im.alt = T('save.imgAlt') + ' ' + (i + 1) + '/4';
      // 読み込む前から縦横比どおりの高さを取る（案内の位置が画面の上に送られるように）
      im.width = imgLim.imgWidth;
      im.height = imgLim.imgHeight;
      setImageSrc(im, urls[i], blobs[i]);
      box.appendChild(im);
    }
    box.hidden = false;
    $('savePanel').hidden = false;
    hint.scrollIntoView({ block: 'start', behavior: isReduced() ? 'auto' : 'smooth' });
  }

  function showSaveFail() {
    revokeUrls(state.objectUrls);
    state.objectUrls = [];
    state.files = [];
    $('saveHint').hidden = true;
    $('saveActions').hidden = true;
    $('saveShareFail').hidden = true;
    var box = $('saveImgs');
    box.replaceChildren();
    box.hidden = true;
    $('saveShareLinks').hidden = true;
    var fl = $('saveFail');
    fl.hidden = false;
    $('savePanel').hidden = false;
    fl.scrollIntoView({ block: 'start', behavior: isReduced() ? 'auto' : 'smooth' });
  }

  function startSave() {
    if (state.saving || !state.snapshot) return;
    A();
    state.saving = true;
    var sb = $('saveBtn');
    sb.disabled = true;
    sb.textContent = T('save.making');
    var gen = ++state.saveGen;
    var lim = getLimits();
    var snap = state.snapshot;
    var timerId = 0;

    var timeoutPromise = new Promise(function (_, reject) {
      timerId = setTimeout(function () { reject(new Error('timeout')); }, lim.saveTimeoutMs);
    });

    var workPromise = renderPages(snap).then(function (canvases) {
      return Promise.all(canvases.map(canvasToBlob));
    }).then(function (blobs) {
      if (!blobs || blobs.length !== 4 || blobs.some(function (b) { return !b; })) {
        throw new Error('blob');
      }
      return blobs;
    });

    Promise.race([workPromise, timeoutPromise]).then(function (blobs) {
      clearTimeout(timerId);
      if (gen !== state.saveGen) return;
      revokeUrls(state.objectUrls);
      var urls = blobs.map(function (b) { return URL.createObjectURL(b); });
      state.objectUrls = urls;
      var prefix = T('save.fileNamePrefix');
      var files = [];
      for (var k = 0; k < 4; k++) {
        try {
          files.push(new File([blobs[k]], prefix + snap.model + '-' + (k + 1) + '.png', { type: 'image/png' }));
        } catch (e) {}
      }
      state.files = files;
      showSavePanel(blobs, urls, files);
    }).catch(function () {
      clearTimeout(timerId);
      if (gen !== state.saveGen) return;
      showSaveFail();
    }).then(function () {
      if (gen === state.saveGen) {
        state.saving = false;
        resetSaveBtn();
      }
    });
  }

  function onShare() {
    if (!state.files || state.files.length !== 4 || !navigator.share) return;
    var failEl = $('saveShareFail');
    failEl.hidden = true;
    function handleErr(err) {
      if (err && err.name === 'AbortError') return;
      failEl.hidden = false;
    }
    var p;
    try {
      p = navigator.share(sharePayload(state.files));
    } catch (err) {
      handleErr(err);
      return;
    }
    if (p && typeof p.catch === 'function') {
      p.catch(handleErr);
    }
  }

  function onDownload() {
    if (downloading || !state.objectUrls || state.objectUrls.length !== 4 || !state.snapshot) return;
    downloading = true;
    var urls = state.objectUrls.slice();
    var prefix = T('save.fileNamePrefix');
    var mdl = state.snapshot.model;
    var gap = getLimits().dlGapMs;
    var gen = state.saveGen;
    function step(idx) {
      if (gen !== state.saveGen) {
        downloading = false;
        return;
      }
      var a = document.createElement('a');
      a.href = urls[idx];
      a.download = prefix + mdl + '-' + (idx + 1) + '.png';
      a.hidden = true;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (idx + 1 < 4) {
        later(function () { step(idx + 1); }, gap);
      } else {
        downloading = false;
      }
    }
    step(0);
  }

  function init() {
    applyTexts();
    paintSnd();

    document.addEventListener('pointerdown', A);
    $('snd').addEventListener('click', function () {
      A();
      soundOn = !soundOn;
      paintSnd();
      if (soundOn) blip();
    });

    var nm = $('nm');
    nm.addEventListener('compositionstart', function () { composingName = true; });
    nm.addEventListener('compositionend', function () { composingName = false; onNameInput(); });
    nm.addEventListener('input', onNameInput);
    nm.addEventListener('keydown', onNameKeydown);

    $('open').addEventListener('click', tryOpen);
    $('back').addEventListener('click', onBack);
    $('stampbtn').addEventListener('click', onStamp);
    $('saveBtn').addEventListener('click', startSave);
    $('saveRetry').addEventListener('click', startSave);
    $('saveShare').addEventListener('click', onShare);
    $('saveDl').addEventListener('click', onDownload);
    $('again').addEventListener('click', onAgain);

    var ln = $('lineNotice');
    var lnText = T('start.lineNotice');
    ln.hidden = !(isLine() && lnText !== '');

    go('s-start');

    window.__torisetsu = {
      buildLayout: buildLayout,
      renderPages: renderPages,
      state: state
    };
  }

  init();
})();
