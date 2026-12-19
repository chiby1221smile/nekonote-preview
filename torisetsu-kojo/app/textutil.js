(function () {
  'use strict';

  var NOSTART = '。、，．,.！？!?）」』〕】ー々ぁぃぅぇぉっゃゅょァィゥェォッャュョ…・：；';
  var FILL_ORDER = ['title', 'url', 'k', 'model', 'y', 'mo', 'd', 'lead', 'n', 't'];
  var segmenter = (typeof Intl !== 'undefined' && Intl.Segmenter)
    ? new Intl.Segmenter('ja', { granularity: 'grapheme' })
    : null;

  var PREPEND_CODES = [
    0x0600, 0x0601, 0x0602, 0x0603, 0x0604, 0x0605, 0x06DD, 0x070F,
    0x0890, 0x0891, 0x08E2, 0x0D4E, 0x110BD, 0x110CD, 0x111C2, 0x111C3,
    0x113D1, 0x1193F, 0x11941, 0x11A84, 0x11A85, 0x11A86, 0x11A87, 0x11A88,
    0x11A89, 0x11D46, 0x11F02
  ];

  var unicodeProps = null;
  try {
    unicodeProps = {
      ctrl: new RegExp('^(?![\\u000D\\u000A\\u200C\\u200D\\u{E0020}-\\u{E007F}])[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}\\u{E0000}-\\u{E001F}\\u{E0080}-\\u{E00FF}\\u{E01F0}-\\u{E0FFF}\\u2060-\\u206F\\uFFF0-\\uFFF8]$', 'u'),
      ext: new RegExp('^[\\p{Grapheme_Extend}\\p{Emoji_Modifier}]$', 'u'),
      sm: new RegExp('^(?![\\u102B\\u102C\\u1038\\u1062-\\u1064\\u1067-\\u106D\\u1083\\u1087-\\u108C\\u108F\\u109A-\\u109C\\u1A61\\u1A63\\u1A64\\uAA7B\\uAA7D\\u{11720}\\u{11721}])(?:\\p{Mc}|[\\u0E33\\u0EB3])$', 'u'),
      pic: new RegExp('^\\p{Extended_Pictographic}$', 'u')
    };
  } catch (e) {
    unicodeProps = null;
  }

  function isPrepend(code) {
    return PREPEND_CODES.indexOf(code) !== -1;
  }

  function isControl(ch, code) {
    return !isPrepend(code) && unicodeProps.ctrl.test(ch);
  }

  function hangulType(code) {
    if ((code >= 0x1100 && code <= 0x115F) || (code >= 0xA960 && code <= 0xA97C)) return 'L';
    if ((code >= 0x1160 && code <= 0x11A7) || (code >= 0xD7B0 && code <= 0xD7C6)) return 'V';
    if ((code >= 0x11A8 && code <= 0x11FF) || (code >= 0xD7CB && code <= 0xD7FB)) return 'T';
    if (code >= 0xAC00 && code <= 0xD7A3) {
      return ((code - 0xAC00) % 28 === 0) ? 'LV' : 'LVT';
    }
    return '';
  }

  function isRegionalIndicator(code) {
    return code >= 0x1F1E6 && code <= 0x1F1FF;
  }

  function fallbackGraphemes(str) {
    if (!unicodeProps) return Array.from(str);
    var cps = Array.from(str);
    if (cps.length === 0) return [];
    var out = [];
    var cur = '';
    var prevCode = -1;
    var prevCtrl = false;
    var prevPrep = false;
    var prevH = '';
    var gb11State = 0;
    var riCount = 0;

    for (var i = 0; i < cps.length; i++) {
      var ch = cps[i];
      var code = ch.codePointAt(0);
      var currCr = (code === 0x0D);
      var currLf = (code === 0x0A);
      var currZwj = (code === 0x200D);
      var currPrep = isPrepend(code);
      var currCtrl = (!currCr && !currLf && !currZwj && !currPrep) ? isControl(ch, code) : false;
      var currExt = (!currZwj && !currCtrl) ? unicodeProps.ext.test(ch) : false;
      var currSm = (!currExt && !currZwj && !currCtrl) ? unicodeProps.sm.test(ch) : false;
      var currPic = unicodeProps.pic.test(ch);
      var currRi = isRegionalIndicator(code);
      var currH = hangulType(code);
      var join = false;

      if (i > 0) {
        if (prevCode === 0x0D && currLf) {
          join = true;
        } else if (prevCode === 0x0D || prevCode === 0x0A || prevCtrl || currCr || currLf || currCtrl) {
          join = false;
        } else if (prevH === 'L' && (currH === 'L' || currH === 'V' || currH === 'LV' || currH === 'LVT')) {
          join = true;
        } else if ((prevH === 'LV' || prevH === 'V') && (currH === 'V' || currH === 'T')) {
          join = true;
        } else if ((prevH === 'LVT' || prevH === 'T') && currH === 'T') {
          join = true;
        } else if (currExt || currZwj || currSm) {
          join = true;
        } else if (prevPrep) {
          join = true;
        } else if (gb11State === 2 && currPic) {
          join = true;
        } else if (currRi && (riCount % 2 === 1)) {
          join = true;
        }
      }

      if (i === 0 || join) {
        cur += ch;
      } else {
        out.push(cur);
        cur = ch;
        gb11State = 0;
        riCount = 0;
      }

      if (currPic) {
        gb11State = 1;
      } else if (currExt && gb11State === 1) {
        gb11State = 1;
      } else if (currZwj && gb11State === 1) {
        gb11State = 2;
      } else {
        gb11State = 0;
      }

      riCount = currRi ? (riCount + 1) : 0;
      prevCode = code;
      prevCtrl = currCtrl;
      prevPrep = currPrep;
      prevH = currH;
    }

    if (cur !== '') out.push(cur);
    return out;
  }

  function graphemes(s) {
    var str = String(s == null ? '' : s);
    if (!str) return [];
    if (segmenter) {
      return Array.from(segmenter.segment(str), function (x) { return x.segment; });
    }
    return fallbackGraphemes(str);
  }

  function clampText(s, maxChars, maxUnits) {
    var gs = graphemes(s);
    var out = '';
    var count = 0;
    for (var i = 0; i < gs.length; i++) {
      var g = gs[i];
      if (count + 1 > maxChars) break;
      if (out.length + g.length > maxUnits) break;
      out += g;
      count++;
    }
    return out;
  }

  function sanitize(s) {
    var str = String(s == null ? '' : s);
    str = str.replace(/[\r\n\t]+/g, ' ');
    str = str.replace(/[\u0000-\u001F\u007F-\u009F\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g, '');
    str = str.replace(/^[\s\u200D]+|[\s\u200D]+$/g, '');
    return str;
  }

  function getLimits(lim) {
    if (lim) return lim;
    if (typeof window !== 'undefined' && window.TEXTS && window.TEXTS.limits) {
      return window.TEXTS.limits;
    }
    return {
      nameMaxChars: 20,
      nameMaxUnits: 60,
      freeMaxChars: 60,
      freeMaxUnits: 180
    };
  }

  function commitName(s, lim) {
    var l = getLimits(lim);
    return clampText(sanitize(s), l.nameMaxChars, l.nameMaxUnits);
  }

  function commitFree(s, lim) {
    var l = getLimits(lim);
    return clampText(sanitize(s), l.freeMaxChars, l.freeMaxUnits);
  }

  function buildKeyList(vars) {
    var keys = FILL_ORDER.slice();
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        if (keys.indexOf(k) === -1) keys.push(k);
      });
    }
    return keys;
  }

  function fillAt(str, keys, idx, vars) {
    if (idx >= keys.length) return str;
    var key = keys[idx];
    var token = '{' + key + '}';
    if (str.indexOf(token) === -1) return fillAt(str, keys, idx + 1, vars);
    var val = (vars && vars[key] != null) ? String(vars[key]) : '';
    var parts = str.split(token);
    for (var i = 0; i < parts.length; i++) {
      parts[i] = fillAt(parts[i], keys, idx + 1, vars);
    }
    return parts.join(val);
  }

  function fill(tpl, vars) {
    var str = String(tpl == null ? '' : tpl);
    var v = vars || {};
    return fillAt(str, buildKeyList(v), 0, v);
  }

  function pickVariant(last, rng) {
    if (last === 0 || last === 1) return 1 - last;
    var r = typeof rng === 'function' ? rng : Math.random;
    return r() < 0.5 ? 0 : 1;
  }

  function isNoStart(ch) {
    return Boolean(ch) && NOSTART.indexOf(ch) !== -1;
  }

  function wrapLines(ctx, text, maxW) {
    var gs = graphemes(text);
    if (gs.length === 0) return [];
    var fw = ctx.measureText('あ').width;
    var brk = maxW > fw * 1.5 ? maxW - fw : maxW;
    var out = [];
    var outG = [];
    var pos = 0;

    while (pos < gs.length) {
      var lineStart = pos;
      var cur = [gs[pos]];
      pos++;

      while (pos < gs.length) {
        if (ctx.measureText(cur.join('') + gs[pos]).width <= brk) {
          cur.push(gs[pos]);
          pos++;
        } else {
          break;
        }
      }

      if (pos < gs.length && isNoStart(gs[pos])) {
        var singleNoStart = (pos + 1 >= gs.length || !isNoStart(gs[pos + 1]));
        if (singleNoStart && ctx.measureText(cur.join('') + gs[pos]).width <= maxW) {
          cur.push(gs[pos]);
          pos++;
        } else {
          var moveIdx = -1;
          for (var k = cur.length - 1; k >= 1; k--) {
            if (!isNoStart(cur[k])) {
              moveIdx = k;
              break;
            }
          }
          if (moveIdx >= 1) {
            cur = cur.slice(0, moveIdx);
            pos = lineStart + moveIdx;
          }
        }
      }

      out.push(cur.join(''));
      outG.push(cur);
    }

    // 仕上げ：最後の行が1文字だけ（行頭禁則の字を除く）のとき、1つ前の行の最後の字を1つ送る
    if (outG.length >= 2) {
      var lastG = outG[outG.length - 1];
      var prevG = outG[outG.length - 2];
      var lastCore = 0;
      for (var m = 0; m < lastG.length; m++) {
        if (!isNoStart(lastG[m])) lastCore++;
      }
      if (lastCore <= 1 && prevG.length >= 3 && !isNoStart(prevG[prevG.length - 1])) {
        var moved = prevG[prevG.length - 1];
        var newLast = [moved].concat(lastG);
        if (ctx.measureText(newLast.join('')).width <= maxW) {
          out[out.length - 2] = prevG.slice(0, -1).join('');
          out[out.length - 1] = newLast.join('');
        }
      }
    }

    return out;
  }

  var api = {
    NOSTART: NOSTART,
    graphemes: graphemes,
    clampText: clampText,
    sanitize: sanitize,
    commitName: commitName,
    commitFree: commitFree,
    fill: fill,
    pickVariant: pickVariant,
    wrapLines: wrapLines
  };

  if (typeof window !== 'undefined') {
    window.TextUtil = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
