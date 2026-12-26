
/* Fire Bug v37.5 — Cockpit radio preset assignment (Radio 1–4) shared by the Cockpit Frequency Card and Base/HMGB Comms. */
(function () {
  'use strict';
  var KEY = 'hlog.freqRadioPresets.v375';
  function isDemo() { try { return new URLSearchParams(location.search).get('demo') === '1'; } catch (e) { return false; } }
  function k() { return isDemo() ? 'demo.' + KEY : KEY; }
  function loadMap() { try { return JSON.parse(localStorage.getItem(k()) || '{}') || {}; } catch (e) { return {}; } }
  function saveMap(m) { try { localStorage.setItem(k(), JSON.stringify(m)); } catch (e) {} }
  function rowKey(r) {
    var l = String((r && r.label) || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (l) return 'l:' + l;
    return 'f:' + String((r && r.rx) || '') + '|' + String((r && r.id) || '');
  }
  function defaultFor(r) {
    var l = String((r && r.label) || '').toLowerCase();
    if (/air[\s-]*to[\s-]*air|victor|\ba\/a\b/.test(l)) return 1;
    if (/air[\s-]*to[\s-]*ground|\bag\b|deck|flight following/.test(l)) return 2;
    if (/ctaf|tower|unicom|atis|awos|asos|ground contact|clearance/.test(l)) return 3;
    if (/dispatch|base|command|repeater/.test(l)) return 4;
    return 0;
  }
  function get(r) {
    var m = loadMap();
    var key = rowKey(r);
    if (Object.prototype.hasOwnProperty.call(m, key)) return +m[key] || 0;
    return defaultFor(r);
  }
  function set(r, n) {
    var m = loadMap();
    n = +n || 0;
    m[rowKey(r)] = (n >= 1 && n <= 4) ? n : 0;
    saveMap(m);
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function control(r, i, scope) {
    var n = get(r);
    var opts = '<option value="0"' + (n === 0 ? ' selected' : '') + '>\u2014</option>';
    for (var j = 1; j <= 4; j++) opts += '<option value="' + j + '"' + (n === j ? ' selected' : '') + '>R' + j + '</option>';
    return '<label class="freqradio' + (n ? ' r' + n : ' rnone') + '" title="Cockpit radio preset">' +
      '<span class="freqradiobadge" aria-hidden="true">' + (n ? 'R' + n : 'R\u2013') + '</span>' +
      '<select class="freqradiosel" data-radio-i="' + i + '" data-radio-scope="' + esc(scope || 'cockpit') + '" aria-label="Radio preset for ' + esc(r.label || 'frequency') + '">' + opts + '</select></label>';
  }
  document.addEventListener('change', function (ev) {
    var s = ev.target;
    if (!s || !s.classList || !s.classList.contains('freqradiosel')) return;
    ev.stopPropagation();
    var scope = s.dataset.radioScope;
    var rows = null;
    try {
      if (scope === 'cockpit' && window.FBFreqRows) rows = window.FBFreqRows();
      else if (window.FBHmgbRows) rows = window.FBHmgbRows(scope);
    } catch (e) {}
    var r = rows && rows[+s.dataset.radioI];
    if (!r) return;
    set(r, s.value);
    var lab = s.closest('.freqradio');
    var n = +s.value || 0;
    if (lab) {
      lab.className = 'freqradio' + (n ? ' r' + n : ' rnone');
      var b = lab.querySelector('.freqradiobadge');
      if (b) b.textContent = n ? 'R' + n : 'R\u2013';
    }
    // keep the same frequency's badge in sync on the other card
    document.querySelectorAll('.freqradiosel').forEach(function (o) {
      if (o === s) return;
      var orows = null;
      try { orows = o.dataset.radioScope === 'cockpit' ? (window.FBFreqRows && window.FBFreqRows()) : (window.FBHmgbRows && window.FBHmgbRows(o.dataset.radioScope)); } catch (e) {}
      var orow = orows && orows[+o.dataset.radioI];
      if (orow && rowKey(orow) === rowKey(r)) {
        o.value = String(n);
        var ol = o.closest('.freqradio');
        if (ol) { ol.className = 'freqradio' + (n ? ' r' + n : ' rnone'); var ob = ol.querySelector('.freqradiobadge'); if (ob) ob.textContent = n ? 'R' + n : 'R\u2013'; }
      }
    });
  }, true);
  window.FBRadioPreset = { get: get, set: set, control: control, rowKey: rowKey, defaultFor: defaultFor };
})();

/* v37.5 — Pilot roster chips for Load Calc & PPC Pilot(s) fields */
(function () {
  'use strict';
  function isDemo() { try { return new URLSearchParams(location.search).get('demo') === '1'; } catch (e) { return false; } }
  function load(k, fb) { try { var v = localStorage.getItem(isDemo() ? 'demo.' + k : k); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function wt(o) { if (!o) return ''; var v = o.weight || o.weightLbs || o.wt || o.bodyWeight || ''; return v ? String(v) : ''; }
  function roster(tail) {
    tail = String(tail || '').trim().toUpperCase();
    var out = [], seen = {};
    function add(name, role, weight, src) {
      name = String(name || '').trim();
      if (!name) return;
      var k = name.toLowerCase();
      if (seen[k]) { if (!seen[k].weight && weight) seen[k].weight = weight; return; }
      var p = { name: name, role: role || '', weight: weight || '', src: src };
      seen[k] = p; out.push(p);
    }
    var prof = load('hlog.sb.profile.v1', {}) || {};
    var hs = load('hlog.hmgb.v36', null);
    if (prof.handle || prof.name) add(prof.name || prof.handle, prof.role || 'Me', wt(prof), 'profile');
    if (hs && hs.myName) add(hs.myName, hs.role || 'Me', wt(hs), 'profile');
    if (hs && hs.bases) {
      Object.keys(hs.bases).forEach(function (id) {
        var b = hs.bases[id];
        if (!b || !b.crew) return;
        var bt = String((b.ship && b.ship.tail) || '').trim().toUpperCase();
        if (tail && bt && bt !== tail) return;
        ['pic', 'sic'].forEach(function (slot) { var p = b.crew[slot]; if (p) add(p.name, slot.toUpperCase(), wt(p), 'ship'); });
      });
    }
    var cs = load('hlog.crew.v37', null);
    if (cs && Array.isArray(cs.members)) {
      cs.members.forEach(function (m) {
        if (!m) return;
        var mt = String(m.ship || '').trim().toUpperCase();
        if (tail && mt && mt !== tail) return;
        if (!/^(PIC|SIC)$/i.test(String(m.role || ''))) return;
        add(m.name, String(m.role).toUpperCase(), wt(m), 'crew');
      });
    }
    return out;
  }
  function chipsHtml(tail, current, scope) {
    var list = roster(tail);
    var cur = String(current || '').toLowerCase();
    var h = '<div class="pilotchips" data-pilot-scope="' + esc(scope) + '"><span class="pilotchips-lbl">TAP CREW TO FILL PILOT(S)</span>';
    if (!list.length) return h + '<span class="muted small">No assigned crew yet — type pilot names above. Crew appears here once assigned to this aircraft.</span></div>';
    list.forEach(function (p, i) {
      var on = cur.indexOf(p.name.toLowerCase()) >= 0;
      h += '<button type="button" class="pilotchip' + (on ? ' active' : '') + '" data-pilot-name="' + esc(p.name) + '" data-pilot-role="' + esc(p.role) + '" data-pilot-wt="' + esc(p.weight) + '" aria-pressed="' + on + '">' + (on ? '&#10003; ' : '') + esc(p.name) + (p.role ? ' <small>' + esc(p.role) + '</small>' : '') + (p.weight ? ' <small>' + esc(p.weight) + ' lb</small>' : '') + '</button>';
    });
    return h + '</div>';
  }
  function toggleName(current, name) {
    var parts = String(current || '').split(/\s*[\/,;&]\s*|\s+\+\s+/).map(function (x) { return x.trim(); }).filter(Boolean);
    var idx = -1;
    parts.forEach(function (x, i) { if (x.toLowerCase() === name.toLowerCase()) idx = i; });
    if (idx >= 0) parts.splice(idx, 1); else parts.push(name);
    return parts.join(' / ');
  }
  window.FBPilotRoster = { roster: roster, chipsHtml: chipsHtml, toggleName: toggleName };
})();

/* v37.5 — In-app print preview overlay (Load Calc + PPC) with Back / Share / Print */
(function () {
  'use strict';
  var cur = null;
  function toast(m) { var t = document.getElementById('toast'), tm = document.getElementById('toastMsg'); if (!t || !tm) return; tm.textContent = m; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 2800); }
  function copy(t) {
    function fb() { var ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('data-no-upper', '1'); document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} document.body.removeChild(ta); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast('Copied — paste into Messages or Mail'); }, function () { fb(); toast('Copied — paste into Messages or Mail'); });
    else { fb(); toast('Copied — paste into Messages or Mail'); }
  }
  function close() {
    var el = document.getElementById('fbPrintPreview');
    if (el) el.remove();
    document.body.classList.remove('fb-preview-open');
    cur = null;
  }
  function open(opts) {
    close();
    cur = opts;
    var el = document.createElement('div');
    el.id = 'fbPrintPreview';
    el.className = 'fbprintpreview';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', opts.title || 'Print preview');
    el.innerHTML = '<div class="fbprintbar">' +
      '<button type="button" class="btn fbprintback" data-fbprint="back">\u2190 Back to App</button>' +
      '<button type="button" class="btn fbprintshare" data-fbprint="share">Share / Send</button>' +
      '<button type="button" class="btn primary fbprintdo" data-fbprint="print">Print / Save PDF</button>' +
      '</div><div class="fbprintbody"><style>' + (opts.css || '') + '</style>' + (opts.html || '') + '</div>';
    document.body.appendChild(el);
    document.body.classList.add('fb-preview-open');
    el.scrollTop = 0;
  }
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-fbprint]');
    if (!b) return;
    ev.preventDefault();
    var a = b.dataset.fbprint;
    if (a === 'back') { close(); return; }
    if (a === 'print') { try { window.print(); } catch (e) {} return; }
    if (a === 'share') {
      var text = '';
      try { text = typeof cur.shareText === 'function' ? cur.shareText() : String(cur.shareText || ''); } catch (e) {}
      if (navigator.share) {
        navigator.share({ title: (cur && cur.shareTitle) || 'Fire Bug', text: text }).then(function () { toast('Shared'); }, function (err) { if (err && err.name === 'AbortError') return; copy(text); });
      } else copy(text);
    }
  }, true);
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && document.getElementById('fbPrintPreview')) close(); });
  window.FBPrintPreview = { open: open, close: close };
})();
