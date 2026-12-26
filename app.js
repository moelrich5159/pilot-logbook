/* Helicopter Digital Logbook — offline-first PWA.
 * All flight data lives only in this browser's localStorage and (optionally)
 * the pilot's private Google Sheet via their own Apps Script web app.
 * No personal data, sheet IDs or tokens are stored in this code. */
(function () {
  'use strict';

  // ======================= Demo Mode (?demo=1) — v24 =======================
  // Sandboxed practice copy: every localStorage key is prefixed with 'demo.' so the real logbook,
  // Hobbs, tails, fires, dip sites and Google sync settings are never read or written.
  const IS_DEMO = new URLSearchParams(location.search).get('demo') === '1';
  var DEMO_PREFIX = 'demo.';
  function lsKey(key) { return IS_DEMO ? DEMO_PREFIX + key : key; }
  var DEMO_SYNC_MSG = 'Demo mode \u2014 Google sync disabled';

  // ======================= v36.1: auto-UPPERCASE every user text input =======================
  // Delegated so inputs created later (HMGB tab, Duty Day, weather, etc.) are covered too.
  // Cursor position is preserved (mapped through toUpperCase) so editing mid-string never jumps.
  // Excluded: url / password / number / date / time / file / hidden (and other non-text types),
  // plus anything marked data-no-upper="1" (QR payload import, export previews) so case-exact text stays intact.
  var UPPER_SKIP_TYPES = { url: 1, password: 1, number: 1, date: 1, time: 1, file: 1, hidden: 1, 'datetime-local': 1, month: 1, week: 1, color: 1, range: 1, checkbox: 1, radio: 1, button: 1, submit: 1, reset: 1, image: 1 };
  function upperEligible(el) {
    if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return false;
    if (el.getAttribute('data-no-upper') === '1' || (el.closest && el.closest('[data-no-upper="1"]'))) return false;
    if (el.readOnly || el.disabled) return false;
    if (el.tagName === 'INPUT') {
      var t = String(el.getAttribute('type') || 'text').toLowerCase();
      if (UPPER_SKIP_TYPES[t]) return false;
    }
    return true;
  }
  function forceUpper(el) {
    if (!upperEligible(el)) return;
    var v = el.value;
    if (typeof v !== 'string' || !v) return;
    var up = v.toUpperCase();
    if (up === v) return;
    var s = null, e = null, dir;
    try { s = el.selectionStart; e = el.selectionEnd; dir = el.selectionDirection; } catch (err) { s = null; }
    el.value = up;
    if (s !== null && s !== undefined && e !== null && e !== undefined) {
      // Some characters change length when uppercased; map the caret through the same transform.
      var ns = v.slice(0, s).toUpperCase().length, ne = v.slice(0, e).toUpperCase().length;
      try { el.setSelectionRange(ns, ne, dir); } catch (err2) { /* inputs without selection support */ }
    }
  }
  document.addEventListener('input', function (ev) { if (ev.isComposing) return; forceUpper(ev.target); }, true);
  document.addEventListener('compositionend', function (ev) { forceUpper(ev.target); }, true);

  var LS = {
    entries: 'hlog.entries.v1',
    deleted: 'hlog.deleted.v1',
    settings: 'hlog.settings.v1',
    types: 'hlog.customTypes.v1',
    theme: 'hlog.theme.v1',
    tails: 'hlog.tails.v1',
    lastTail: 'hlog.lastTail.v1',
    hobbs: 'hlog.tailHobbs.v1',
    ops: 'hlog.opsFlight.v1'
  };
  var BASE_TYPES = ['S-70', 'UH-60', 'Bell 206', 'Bell 205'];
  var CSV_HEADERS = ['Entry ID', 'Date', 'Aircraft Type', 'Tail / Reg', 'Route', 'Total Hrs', 'PIC', 'SIC',
    'Cross-Country', 'Night', 'NVG', 'Actual Inst', 'Sim Inst', 'MTP', 'Day Ldg', 'Night Ldg',
    'Overwater', 'Overwater Hrs', 'Long Line / Vert Ref', 'Long Line Hrs', 'Line Length',
    'Mountain / High-DA', 'Mountain Hrs', 'External Load', 'External Load Hrs', 'Hoist',
    'Fire / Suppression', 'Alaska', 'Combat', 'Remarks', 'Synced At', 'Category',
    'Long Line / Bucket', 'Tanked', 'Total Hooks', 'Drops', 'Start Hobbs', 'End Hobbs'];
  var FILTERS = ['All', 'S-70', 'Bell 206', 'Bell 205', 'Fixed Wing', 'Overwater', 'Long Line', 'Mountain', 'NVG', 'XC', 'Alaska', 'Unsynced'];

  var state = {
    entries: [],
    deleted: [],
    settings: { sheetUrl: '', scriptUrl: '', token: '', autoSync: true },
    customTypes: [],
    tails: [],
    lastTail: '',
    view: 'log',
    filter: 'All',
    search: '',
    editingId: null,
    modalId: null,
    syncing: false
  };

  // ---------------- utils ----------------
  function $(id) { return document.getElementById(id); }
  function load(key, fallback) {
    try { var v = localStorage.getItem(lsKey(key)); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function save(key, val) {
    try { localStorage.setItem(lsKey(key), JSON.stringify(val)); return true; }
    catch (e) { toast('Could not save on this device: ' + e.message); return false; }
  }
  function num(v) {
    if (v === '' || v === null || v === undefined) return 0;
    if (typeof v === 'boolean') return v ? 1 : 0;
    var n = parseFloat(String(v).replace(',', '.'));
    return isNaN(n) ? 0 : Math.round(n * 10) / 10;
  }
  function int(v) { var n = parseInt(v, 10); return isNaN(n) ? 0 : n; }
  function bool(v) {
    if (v === true) return true;
    var s = String(v === null || v === undefined ? '' : v).trim().toUpperCase();
    return s === 'TRUE' || s === 'YES' || s === 'Y' || s === 'X' || s === '1' || s === '✓';
  }
  function fmt(n) { return (Math.round((n || 0) * 10) / 10).toFixed(1); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function nowISO() { return new Date().toISOString(); }
  function uid() {
    var r = '';
    try { var a = new Uint8Array(6); crypto.getRandomValues(a); for (var i = 0; i < a.length; i++) r += pad(a[i].toString(16)).slice(-2); }
    catch (e) { r = Math.random().toString(16).slice(2, 14); }
    return 'FL-' + Date.now().toString(36).toUpperCase() + '-' + r.toUpperCase();
  }
  function normalizeDate(v) {
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'number') { // spreadsheet serial date
      var d = new Date(Math.round((v - 25569) * 86400 * 1000));
      return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
    }
    var s = String(v).trim();
    var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]);
    m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
    if (m) { var y = +m[3]; if (y < 100) y += y > 50 ? 1900 : 2000; return y + '-' + pad(+m[1]) + '-' + pad(+m[2]); }
    var d2 = new Date(s);
    if (!isNaN(d2.getTime())) return d2.getFullYear() + '-' + pad(d2.getMonth() + 1) + '-' + pad(d2.getDate());
    return s;
  }
  var toastTimer;
  var toastActionFn = null;
  function toast(msg, action) {
    var t = $('toast');
    $('toastMsg').textContent = msg;
    var ab = $('toastAction');
    if (action) {
      ab.textContent = action.label; ab.classList.remove('hidden'); toastActionFn = action.fn;
      t.classList.add('actionable');
    } else {
      ab.classList.add('hidden'); toastActionFn = null; t.classList.remove('actionable');
    }
    t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2800);
  }
  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/plain' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 500);
  }

  // ---------------- persistence ----------------
  function persistEntries() { save(LS.entries, state.entries); save(LS.deleted, state.deleted); }
  function persistSettings() { save(LS.settings, state.settings); }

  // v33: ICAO airports + fuel stops (stored on the device; fuel is appended to Remarks when syncing to the sheet).
  // v33: place codes are ICAO airports, or an off-airport LZ label ("LZ" = Off-Airport LZ, "LZ:<name>" = custom helibase / LZ name).
  var LZ_CODE = 'LZ';
  var LZ_RADIUS_NM = 3;
  function normIcao(v) {
    v = String(v || '').trim();
    if (/^lz(:.*)?$/i.test(v)) { var nm = v.indexOf(':') >= 0 ? v.slice(v.indexOf(':') + 1).trim().slice(0, 40) : ''; return nm ? 'LZ:' + nm : 'LZ'; }
    if (/^off-airport lz$/i.test(v)) return 'LZ';
    v = v.toUpperCase();
    return /^[A-Z0-9]{3,4}$/.test(v) ? v : '';
  }
  function isLz(code) { return /^LZ(:|$)/.test(String(code || '')); }
  function placeLabel(code) {
    code = String(code || '');
    if (code === 'LZ') return 'Off-Airport LZ';
    if (code.indexOf('LZ:') === 0) return code.slice(3);
    return code;
  }
  // Classify a GPS fix: within 3 NM of an ICAO airport -> that airport; otherwise an off-airport LZ.
  function classifyFix(lat, lon) {
    var near = findNearestAirports(lat, lon, 1)[0];
    if (!near) return null;
    var nm = near.nm;
    var nmTxt = (nm < 10 ? nm.toFixed(1) : Math.round(nm)) + ' NM';
    if (nm <= LZ_RADIUS_NM) return { code: near.airport.icao, near: near, off: false, ref: '' };
    return { code: LZ_CODE, near: near, off: true, ref: 'Off-Airport LZ (' + nmTxt + ' from ' + placeLabel(near.airport.icao) + ')' };
  }
  function normFuelStops(list) {
    if (typeof list === 'string') { try { list = JSON.parse(list); } catch (x) { list = []; } }
    if (!Array.isArray(list)) return [];
    return list.map(function (f) {
      f = f || {};
      var src = String(f.source || '').toLowerCase() === 'airport' ? 'Airport' : 'Company';
      var o = { gallons: Math.round(num(f.gallons) * 10) / 10, source: src, icao: normIcao(f.icao), time: f.time ? String(f.time) : '' };
      if (f.hotRefuel === true || f.hotRefuel === 'true' || f.hot === true) o.hotRefuel = true;
      return o;
    }).filter(function (f) { return f.gallons > 0; });
  }
  function fuelStopText(f) { return f.gallons.toLocaleString() + ' gal ' + f.source + (f.icao ? ' @ ' + placeLabel(f.icao) : '') + (f.hotRefuel ? ' (Hot)' : ''); }
  function fuelStopsText(list) { return (list && list.length) ? 'Fuel: ' + list.map(fuelStopText).join('; ') : ''; }
  function fuelStopsGallons(list) { return Math.round((list || []).reduce(function (a, f) { return a + (f.gallons || 0); }, 0) * 10) / 10; }
  // Pull: the sheet only keeps Remarks, so rebuild fuel stops from "Fuel: 185 gal Company @ KBOI; ...".
  function fuelStopsFromRemarks(remarks) {
    var m = String(remarks || '').match(/Fuel:\s*([^|\n]+)/i);
    if (!m) return [];
    var out = [];
    m[1].split(';').forEach(function (part) {
      part = part.trim();
      var hot = /\(Hot\)\s*$/i.test(part);
      part = part.replace(/\s*\(Hot\)\s*$/i, '').trim();
      // v34: also reads off-airport places ("@ Off-Airport LZ", "@ <LZ name>") and the "(Hot)" hot-refuel tag.
      var x = part.match(/^([\d,.]+)\s*gal\s*(Company|Airport)?\s*(?:@\s*(.+?))?\s*$/i);
      if (!x) return;
      var place = (x[3] || '').trim(), code = normIcao(place);
      if (!code && place) code = normIcao('LZ:' + place);
      out.push({ gallons: num(x[1].replace(/,/g, '')), source: x[2] || 'Company', icao: code, time: '', hotRefuel: hot });
    });
    return normFuelStops(out);
  }
  function normalizeEntry(e) {
    if (e && (!e.fuelStops || !e.fuelStops.length) && /Fuel:/i.test(String(e.remarks || ''))) {
      e = Object.assign({}, e, { fuelStops: fuelStopsFromRemarks(e.remarks) });
    }
    var o = {
      id: String(e.id || uid()),
      date: normalizeDate(e.date),
      aircraftType: String(e.aircraftType || '').trim(),
      category: normCategory(e.category),
      tail: String(e.tail || '').trim(),
      route: String(e.route || '').trim(),
      totalHrs: num(e.totalHrs), pic: num(e.pic), sic: num(e.sic), xc: num(e.xc),
      night: num(e.night), nvg: num(e.nvg), actualInst: num(e.actualInst), simInst: num(e.simInst), mtp: num(e.mtp),
      dayLdg: int(e.dayLdg), nightLdg: int(e.nightLdg),
      overwater: bool(e.overwater), overwaterHrs: num(e.overwaterHrs),
      longLine: bool(e.longLine), longLineHrs: num(e.longLineHrs), lineLength: String(e.lineLength || '').trim(),
      mountain: bool(e.mountain), mountainHrs: num(e.mountainHrs),
      externalLoad: bool(e.externalLoad), externalLoadHrs: num(e.externalLoadHrs),
      hoist: bool(e.hoist), fire: bool(e.fire), alaska: bool(e.alaska), combat: bool(e.combat),
      combatHrs: num(e.combatHrs),
      tankedHrs: num(e.tankedHrs), hooks: int(e.hooks), drops: int(e.drops),
      startHobbs: hobbsVal(e.startHobbs), endHobbs: hobbsVal(e.endHobbs),
      altitudeFt: int(e.altitudeFt), fuelBurnRate: int(e.fuelBurnRate),
      remarks: String(e.remarks || ''),
      depIcao: normIcao(e.depIcao), arrIcao: normIcao(e.arrIcao),
      fuelStops: normFuelStops(e.fuelStops),
      syncedAt: e.syncedAt ? String(e.syncedAt) : '',
      dirty: e.dirty === undefined ? true : !!e.dirty,
      updatedAt: e.updatedAt || nowISO()
    };
    // Hours logged imply the flag.
    if (o.overwaterHrs > 0) o.overwater = true;
    if (o.longLineHrs > 0) o.longLine = true;
    if (o.mountainHrs > 0) o.mountain = true;
    if (o.externalLoadHrs > 0) o.externalLoad = true;
    // Combat column may hold combat hours (baseline) instead of a yes/no flag.
    var combatRaw = e.combat;
    if (typeof combatRaw === 'number' && combatRaw > 1) { o.combatHrs = num(combatRaw); o.combat = true; }
    else if (typeof combatRaw === 'string' && /^\d+(\.\d+)?$/.test(combatRaw.trim()) && parseFloat(combatRaw) > 1) { o.combatHrs = num(combatRaw); o.combat = true; }
    if (o.combatHrs > 0) o.combat = true;
    return o;
  }
  // Hobbs readings keep one decimal; blank stays blank.
  function hobbsVal(v) {
    if (v === '' || v === null || v === undefined) return '';
    var n = parseFloat(String(v).replace(',', '.'));
    return isNaN(n) ? '' : Math.round(n * 10) / 10;
  }
  function hobbsStr(v) { return v === '' || v === null || v === undefined ? '' : fmt(v); }
  function normCategory(v) {
    if (v === true) return 'Fixed Wing';
    var s = String(v === null || v === undefined ? '' : v).trim().toLowerCase();
    if (s.indexOf('fixed') >= 0 || s.indexOf('asel') >= 0 || s.indexOf('airplane') >= 0 || s.indexOf('plane') >= 0 || s === 'fw') return 'Fixed Wing';
    return 'Rotorcraft';
  }
  function isFW(e) { return e.category === 'Fixed Wing'; }
  function sortEntries() {
    state.entries.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return (a.updatedAt || '') < (b.updatedAt || '') ? -1 : 1;
    });
  }
  function syncConfigured() { if (IS_DEMO) return false; return !!(state.settings.scriptUrl && state.settings.token); }
  function entryStatus(e) {
    if (!e.dirty && e.syncedAt) return 'synced';
    if (syncConfigured()) return 'pending';
    return 'local';
  }
  function statusLabel(s) { return s === 'synced' ? 'Synced' : s === 'pending' ? 'Pending Sync' : 'Local'; }
  function pendingEntries() { return state.entries.filter(function (e) { return e.dirty || !e.syncedAt; }); }

  // ---------------- navigation ----------------
  function showView(v, opts) {
    opts = opts || {};
    var prev = state.view;
    state.view = v;
    if (!opts.fromPop && prev && prev !== v && window.history && history.pushState) {
      try { history.pushState({ view: v }, '', location.pathname + location.search + '#' + v); } catch (_) {}
    }
    if (v === 'gps') v = 'cockpit'; // v36.4: GPS Converter lives on the Cockpit tab
    ['log', 'history', 'totals', 'limits', 'fuel', 'backup', 'gps', 'duty', 'hmgb', 'cockpit'].forEach(function (k) { if ($('view-' + k)) $('view-' + k).classList.toggle('active', k === v); });
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) { b.classList.toggle('active', b.dataset.view === v); });
    if (v === 'history') renderHistory();
    if (v === 'totals') renderTotals();
    if (v === 'backup') renderBackup();
    if (v === 'limits') renderLimits();
    if (v === 'duty') renderDuty();
    if (v === 'hmgb' && window.FBHmgb) window.FBHmgb.render();
    if (v === 'cockpit') { renderFuel(); startFuelTicker(); renderDip(); renderFreqCard(); renderCockpitStrip(); }
    if (v === 'fuel') { renderFuel(); renderFlightTimer(); startFuelTicker(); renderDip(); renderOpsAircraft(); loadOpsStartHobbs(); renderOpsTiles(); renderOpsPreview(); }
    if (typeof renderCockpitHud === 'function') renderCockpitHud();
    if (v === 'log' && !state.editingId && $('fHobbsEnd').value === '') prefillFormHobbs();
    if (v === 'log' && typeof refreshQuickBtns === 'function') refreshQuickBtns();
    window.scrollTo(0, 0);
  }

  // ---------------- aircraft types ----------------
  function allTypes() {
    var list = BASE_TYPES.slice();
    state.customTypes.forEach(function (t) { if (list.indexOf(t) < 0) list.push(t); });
    state.entries.forEach(function (e) { if (e.aircraftType && list.indexOf(e.aircraftType) < 0) list.push(e.aircraftType); });
    return list;
  }
  function renderTypeSelect(selected, selId) {
    var sel = $(selId || 'fType');
    var cur = selected || sel.value || 'S-70';
    var html = allTypes().map(function (t) { return '<option value="' + esc(t) + '">' + esc(t) + '</option>'; }).join('');
    html += '<option value="__custom">+ Add Custom Type</option>';
    sel.innerHTML = html;
    if (cur && cur !== '__custom') {
      if (!Array.prototype.some.call(sel.options, function (o) { return o.value === cur; })) {
        sel.insertAdjacentHTML('afterbegin', '<option value="' + esc(cur) + '">' + esc(cur) + '</option>');
      }
      sel.value = cur;
    }
  }
  function cleanTail(t) { return String(t || '').trim().toUpperCase(); }
  function allTails() {
    var list = [];
    function add(t) { t = cleanTail(t); if (t && list.indexOf(t) < 0) list.push(t); }
    state.tails.forEach(add);
    // Most recently flown tails first, then the rest.
    for (var i = state.entries.length - 1; i >= 0; i--) add(state.entries[i].tail);
    return list;
  }
  function rememberTail(t, makeLast) {
    t = cleanTail(t);
    if (!t) return;
    if (state.tails.indexOf(t) < 0) { state.tails.push(t); save(LS.tails, state.tails); }
    if (makeLast) { state.lastTail = t; save(LS.lastTail, t); }
  }
  function collectTailsFromEntries() {
    var changed = false;
    state.entries.forEach(function (e) {
      var t = cleanTail(e.tail);
      if (t && state.tails.indexOf(t) < 0) { state.tails.push(t); changed = true; }
    });
    if (changed) save(LS.tails, state.tails);
  }
  function renderTailSelect(selected, selId, newRowId) {
    var sel = $(selId || 'fTail');
    var newRow = $(newRowId || 'newTailRow');
    var tails = allTails();
    var cur = selected === undefined ? sel.value : selected;
    if (cur === undefined || cur === null) cur = '';
    cur = cur === '__new' ? '__new' : cleanTail(cur);
    if (cur && cur !== '__new' && tails.indexOf(cur) < 0) tails.unshift(cur);
    var html = '';
    if (!tails.length) html += '<option value="">— No tails yet —</option>';
    html += tails.map(function (t) { return '<option value="' + esc(t) + '">' + esc(t) + '</option>'; }).join('');
    html += '<option value="__new">+ Add New Tail…</option>';
    sel.innerHTML = html;
    if (!tails.length) cur = '__new';
    else if (!cur || (cur !== '__new' && tails.indexOf(cur) < 0)) cur = tails[0];
    sel.value = cur;
    newRow.classList.toggle('hidden', cur !== '__new');
  }
  function renderAllTailSelects() {
    renderTailSelect();
    if ($('opsTail')) renderOpsAircraft();
  }
  // Tail chosen on the form: from the dropdown, or the inline new-tail input.
  function formTail() {
    var v = $('fTail').value;
    if (v === '__new' || v === '') return cleanTail($('newTailInput').value);
    return cleanTail(v);
  }
  function addTailFromInput() {
    var t = cleanTail($('newTailInput').value);
    if (!t) { toast('Type a tail number first'); $('newTailInput').focus(); return; }
    rememberTail(t, true);
    $('newTailInput').value = '';
    renderTailSelect(t);
    if (!state.editingId) prefillFormHobbs();
    if ($('opsTail')) { renderOpsAircraft(undefined, t); opsTailChanged(); }
    toast('Tail ' + t + ' saved');
  }

  // ---------------- form ----------------
  var FLAG_FIELDS = {
    overwater: { cb: 'fOverwater', hrs: 'fOverwaterHrs' },
    longLine: { cb: 'fLongLine', hrs: 'fLongLineHrs' },
    mountain: { cb: 'fMountain', hrs: 'fMountainHrs' },
    externalLoad: { cb: 'fExternalLoad', hrs: 'fExternalLoadHrs' }
  };
  function refreshToggleUI() {
    Array.prototype.forEach.call(document.querySelectorAll('.toggle'), function (card) {
      var cb = card.querySelector('input[type=checkbox]');
      card.classList.toggle('on', cb.checked);
      var sub = card.querySelector('.subhrs');
      if (sub) sub.classList.toggle('hidden', !cb.checked);
    });
    if ($('fMountainHrsDirect') && document.activeElement !== $('fMountainHrsDirect')) mirrorMtnHrs('fMountainHrs', 'fMountainHrsDirect');
  }
  function resetForm() {
    formExtManualOff = false;
    state.editingId = null;
    $('flightForm').reset();
    $('entryId').value = '';
    $('fDate').value = todayISO();
    renderTypeSelect('S-70');
    $('fFixedWing').checked = false;
    $('customTypeRow').classList.add('hidden');
    $('logTitle').textContent = 'Log Flight';
    $('saveBtn').textContent = 'Save Flight';
    $('cancelEditBtn').classList.add('hidden');
    $('formWarn').classList.add('hidden');
    refreshToggleUI();
    $('newTailInput').value = '';
    renderTailSelect(state.lastTail || undefined);
    formOrig = null;
    $('fBucketChk').checked = false; $('fTankedChk').checked = false;
    owManual = false; owAutoApplied = false;
    formMtnOv = ''; formMtnAuto = false;
    if ($('fAlt')) $('fAlt').value = '';
    formFuelStops = []; formFlowIds = { dep: '', arr: '' }; renderFormFuel();
    if ($('fuelBug') && $('fuelBug').parentNode !== $('opsFlowCard') && $('addFuelBtn')) { $('opsFlowCard').insertBefore($('fuelBug'), $('fuelStopList')); closeFuelBug(); }
    $('fHobbsStart').value = ''; $('fHobbsEnd').value = '';
    prefillFormHobbs();
    updateFormMissionState();
    if (typeof syncFormAutoMountain === 'function') syncFormAutoMountain();
  }
  function setVal(id, v) { $(id).value = (v === 0 || v) ? v : ''; }
  function loadEntryIntoForm(e) {
    state.editingId = e.id;
    $('entryId').value = e.id;
    $('fDate').value = e.date;
    renderTypeSelect(e.aircraftType || 'S-70');
    $('fFixedWing').checked = isFW(e);
    renderTailSelect(cleanTail(e.tail) || ''); $('fRoute').value = e.route;
    setVal('fTotal', e.totalHrs || '');
    setVal('fPic', e.pic || ''); setVal('fSic', e.sic || ''); setVal('fXc', e.xc || '');
    setVal('fMtp', e.mtp || '');
    setVal('fDayLdg', e.dayLdg || ''); setVal('fNightLdg', e.nightLdg || '');
    $('fOverwater').checked = e.overwater; setVal('fOverwaterHrs', e.overwaterHrs || '');
    $('fLongLine').checked = e.longLine; setVal('fLongLineHrs', e.longLineHrs || ''); $('fLineLength').value = e.lineLength || '';
    $('fMountain').checked = e.mountain; setVal('fMountainHrs', e.mountainHrs || '');
    $('fExternalLoad').checked = e.externalLoad; setVal('fExternalLoadHrs', e.externalLoadHrs || '');
    $('fHoist').checked = e.hoist; $('fFire').checked = e.fire; $('fAlaska').checked = e.alaska;
    $('fRemarks').value = e.remarks;
    formFuelStops = normFuelStops(e.fuelStops); formFlowIds = { dep: e.depIcao || '', arr: e.arrIcao || '' }; renderFormFuel();
    $('fBucketChk').checked = (e.longLineHrs || 0) > 0;
    $('fTankedChk').checked = (e.tankedHrs || 0) > 0;
    // v33: a saved flight with Bucket/Tanked but External Load off was unchecked manually: keep it off.
    formExtManualOff = ((e.longLineHrs || 0) > 0 || (e.tankedHrs || 0) > 0) && !e.externalLoad && !(e.externalLoadHrs > 0);
    formOrig = { longLineHrs: e.longLineHrs || 0, tankedHrs: e.tankedHrs || 0, totalHrs: e.totalHrs || 0,
      bucket: (e.longLineHrs || 0) > 0, tanked: (e.tankedHrs || 0) > 0, startHobbs: e.startHobbs, endHobbs: e.endHobbs,
      altitudeFt: e.altitudeFt || 0, fuelBurnRate: e.fuelBurnRate || 0, depIcao: e.depIcao || '', arrIcao: e.arrIcao || '' };
    $('fHobbsStart').value = hobbsStr(e.startHobbs); $('fHobbsEnd').value = hobbsStr(e.endHobbs);
    updateFormHobbsNote();
    updateFormMissionState();
    setVal('fHooks', e.hooks || '');
    setVal('fDrops', e.drops || '');
    if (state.logMode === 'split') setLogMode('single');
    $('moreFields').open = !!(e.mtp || e.alaska || e.hoist || e.overwater || e.mountain || e.sic);
    owManual = true; // editing an existing entry: keep its saved Overwater as-is
    formMtnOv = ''; formMtnAuto = false;
    if ($('fAlt')) { $('fAlt').value = e.altitudeFt ? e.altitudeFt : ''; paintMtnPill('fMountainBtn', 'fMountainLabel', 'fMountainWhy', formMountainEval()); }
    owAutoApplied = false;
    $('logTitle').textContent = 'Edit Flight';
    $('saveBtn').textContent = 'Update Flight';
    $('cancelEditBtn').classList.remove('hidden');
    refreshToggleUI();
    showView('log');
  }
  var formOrig = null;
  // Checkbox missions: checked = the full flight time. Editing an older entry whose bucket/tanked hours were
  // only part of the flight keeps those partial hours unless the flight time itself changes.
  function missionHrsFromCheck(checked, total, kind) {
    if (!checked) return 0;
    if (state.editingId && formOrig && formOrig[kind] && formOrig[kind === 'bucket' ? 'longLineHrs' : 'tankedHrs'] > 0 &&
        formOrig[kind === 'bucket' ? 'longLineHrs' : 'tankedHrs'] < formOrig.totalHrs - 0.05 && Math.abs(total - formOrig.totalHrs) < 0.05) return formOrig[kind === 'bucket' ? 'longLineHrs' : 'tankedHrs'];
    return total;
  }
  function updateFormMissionState() {
    var b = $('fBucketChk').checked, t = $('fTankedChk').checked;
    var total = num($('fTotal').value);
    var parts = [];
    if (b) parts.push('Long Line / Bucket ' + fmt(missionHrsFromCheck(true, total, 'bucket')) + ' hrs');
    if (t) parts.push('Tanked ' + fmt(missionHrsFromCheck(true, total, 'tanked')) + ' hrs');
    $('fBucketChk').closest('.missioncheck').classList.toggle('on', b);
    $('fTankedChk').closest('.missioncheck').classList.toggle('on', t);
  }
  // Fire sorties log 50% of flight time as Overwater (rounded to 0.1 hr), unless the pilot typed an Overwater override.
  var owManual = false;
  var owAutoApplied = false;
  function halfOverwater(hrs) { return Math.round(num(hrs) * 0.5 * 10) / 10; }
  function formIsFireForOverwater() {
    return $('fFire').checked || $('fBucketChk').checked || $('fTankedChk').checked;
  }
  function syncFormAutoOverwater() {
    if (state.editingId || owManual) return;
    if (formIsFireForOverwater()) {
      var ow = halfOverwater($('fTotal').value);
      $('fOverwater').checked = ow > 0;
      $('fOverwaterHrs').value = ow > 0 ? fmt(ow) : '';
      owAutoApplied = ow > 0;
    } else if (owAutoApplied) {
      $('fOverwater').checked = false;
      $('fOverwaterHrs').value = '';
      owAutoApplied = false;
    }
    refreshToggleUI();
  }
  function applyFormAutoOverwater(e) {
    if (state.editingId || owManual) return;
    if (formIsFireForOverwater()) {
      var ow = halfOverwater(e.totalHrs);
      e.overwaterHrs = ow;
      e.overwater = ow > 0;
    } else if (owAutoApplied) {
      e.overwaterHrs = 0;
      e.overwater = false;
    }
  }
  function readForm() {
    var type = $('fType').value;
    var e = {
      id: state.editingId || uid(),
      date: $('fDate').value,
      aircraftType: type === '__custom' ? '' : type,
      category: $('fFixedWing').checked ? 'Fixed Wing' : 'Rotorcraft',
      tail: formTail(),
      route: $('fRoute').value.trim(),
      totalHrs: num($('fTotal').value),
      pic: num($('fPic').value), sic: num($('fSic').value), xc: num($('fXc').value),
      night: 0, nvg: 0, actualInst: 0,
      simInst: 0, mtp: num($('fMtp').value),
      dayLdg: int($('fDayLdg').value), nightLdg: int($('fNightLdg').value),
      overwater: $('fOverwater').checked, overwaterHrs: $('fOverwater').checked ? num($('fOverwaterHrs').value) : 0,
      longLine: $('fBucketChk').checked,
      longLineHrs: missionHrsFromCheck($('fBucketChk').checked, num($('fTotal').value), 'bucket'),
      lineLength: $('fLongLine').checked ? $('fLineLength').value : '',
      mountain: $('fMountain').checked, mountainHrs: $('fMountain').checked ? (num($('fMountainHrs').value) || num($('fTotal').value)) : 0,
      externalLoad: $('fExternalLoad').checked, externalLoadHrs: $('fExternalLoad').checked ? num($('fExternalLoadHrs').value) : 0,
      hoist: $('fHoist').checked, fire: $('fFire').checked, alaska: $('fAlaska').checked, combat: false,
      tankedHrs: missionHrsFromCheck($('fTankedChk').checked, num($('fTotal').value), 'tanked'), hooks: int($('fHooks').value), drops: int($('fDrops').value),
      startHobbs: hobbsVal($('fHobbsStart').value), endHobbs: hobbsVal($('fHobbsEnd').value),
      remarks: $('fRemarks').value.trim(),
      dirty: true,
      updatedAt: nowISO()
    };
    // Night, NVG, instrument, combat and night landings are no longer on the form: keep whatever the edited entry already has.
    if (state.editingId) {
      var prev = state.entries.find(function (x) { return x.id === state.editingId; });
      if (prev) {
        e.night = prev.night || 0; e.nvg = prev.nvg || 0; e.actualInst = prev.actualInst || 0; e.simInst = prev.simInst || 0;
        e.combat = !!prev.combat; e.combatHrs = prev.combatHrs || 0;
      }
    }
    applyFormAutoOverwater(e);
    if (!state.editingId && !formMtnOv && formMountainEval().on) {
      e.mountain = true;
      if (!(e.mountainHrs > 0)) e.mountainHrs = e.totalHrs;
    }
    if (state.editingId && formOrig) { e.altitudeFt = formOrig.altitudeFt; e.fuelBurnRate = formOrig.fuelBurnRate; }
    if ($('fAlt') && $('fAlt').value !== '') e.altitudeFt = int($('fAlt').value);
    else if ($('fAlt') && !state.editingId) e.altitudeFt = 0;
    e.fuelStops = formFuelStops.slice();
    e.depIcao = formFlowIds.dep; e.arrIcao = formFlowIds.arr;
    if (state.editingId && formOrig) { if (!e.depIcao) e.depIcao = formOrig.depIcao || ''; if (!e.arrIcao) e.arrIcao = formOrig.arrIcao || ''; }
    // v33: logging a flight means the pilot landed — default to at least 1 landing.
    if (!state.editingId && !e.dayLdg && !e.nightLdg && e.category !== 'Fixed Wing') e.dayLdg = 1;
    // Fast fire logging: a new rotorcraft sortie with PIC and SIC left blank is logged as PIC.
    if (!state.editingId && !e.pic && !e.sic && e.totalHrs > 0 && e.category !== 'Fixed Wing') e.pic = e.totalHrs;
    applyMissionExternalLoad(e);
    // v33: Bucket or Tanked means an external load. Auto-log it unless the pilot manually unchecked External Load.
    if (($('fBucketChk').checked || $('fTankedChk').checked) && !formExtManualOff && e.totalHrs > 0) {
      e.externalLoad = true;
      if (!(e.externalLoadHrs > 0)) e.externalLoadHrs = e.totalHrs;
    }
    if (formExtManualOff && state.editingId && !$('fExternalLoad').checked) { e.externalLoad = false; e.externalLoadHrs = 0; }
    return e;
  }
  // Future Long Line / Bucket or Tanked work is external load: count it toward External Load (on top of the 150.0 carry-over).
  // v33: manual External Load uncheck tracking on the Log Flight / Edit Flight form.
  var formExtManualOff = false;
  function syncFormAutoExternalLoad() {
    if (!$('fExternalLoad')) return;
    if (($('fBucketChk').checked || $('fTankedChk').checked) && !formExtManualOff) {
      $('fExternalLoad').checked = true;
      if (!$('fExternalLoadHrs').value && $('fTotal').value) $('fExternalLoadHrs').value = $('fTotal').value;
      refreshToggleUI();
    }
  }
  function applyMissionExternalLoad(e) {
    if (e.id === 'MIL-BASE-UH60') return e;
    var mission = Math.round(((e.longLineHrs || 0) + (e.tankedHrs || 0)) * 10) / 10;
    if (e.totalHrs > 0 && mission > e.totalHrs) mission = e.totalHrs; // both boxes checked: never more than the flight
    if (mission > (e.externalLoadHrs || 0)) { e.externalLoadHrs = mission; e.externalLoad = true; }
    return e;
  }
  function validate(e) {
    var errs = [];
    if (!e.date) errs.push('Date is required.');
    if (!e.aircraftType) errs.push('Choose an aircraft type.');
    if (!(e.totalHrs > 0)) errs.push('Enter total flight time.');
    var warn = [];
    if (e.pic + e.sic > e.totalHrs + 0.05) warn.push('PIC + SIC exceeds total time.');
    ['night', 'nvg', 'xc', 'mtp'].forEach(function (k) { if (e[k] > e.totalHrs + 0.05) warn.push(k.toUpperCase() + ' exceeds total time.'); });
    return { errs: errs, warn: warn };
  }
  function onSave(ev) {
    ev.preventDefault();
    var e = readForm();
    var v = validate(e);
    var box = $('formWarn');
    if (v.errs.length) { box.textContent = v.errs.join(' '); box.classList.remove('hidden'); return; }
    if (v.warn.length && !box.dataset.confirmed) {
      box.textContent = v.warn.join(' ') + ' Tap Save again to keep it anyway.';
      box.classList.remove('hidden'); box.dataset.confirmed = '1'; return;
    }
    delete box.dataset.confirmed;
    box.classList.add('hidden');
    var wasEdit = !!state.editingId;
    if (wasEdit) {
      var idx = state.entries.findIndex(function (x) { return x.id === e.id; });
      if (idx >= 0) { e.syncedAt = state.entries[idx].syncedAt; state.entries[idx] = normalizeEntry(e); }
      else state.entries.push(normalizeEntry(e));
    } else {
      e.syncedAt = '';
      state.entries.push(normalizeEntry(e));
    }
    // Re-adding an ID that was deleted cancels the pending deletion.
    state.deleted = state.deleted.filter(function (id) { return id !== e.id; });
    sortEntries();
    persistEntries();
    rememberTail(e.tail, true);
    rollTailHobbs(e.tail, e.endHobbs !== '' ? e.endHobbs : e.startHobbs);
    var fromOps = opsDraftPending;
    opsDraftPending = false;
    resetForm();
    if (fromOps) clearOpsSortieAfterLog(e);
    else if (!wasEdit) { formMtnOv = ''; formMtnAuto = false; }
    syncFormAutoMountain();
    updateSyncPill();
    var msg = (wasEdit ? 'Flight updated' : 'Flight saved') + ' · ' + fmt(e.totalHrs) + ' hrs ' + e.aircraftType;
    if (syncConfigured() && state.settings.autoSync && navigator.onLine) {
      toast(msg + ' · syncing…');
      syncPending(true);
    } else {
      toast(msg + (syncConfigured() ? ' · pending sync' : ' · saved on this device'));
    }
  }

  // ---------------- history ----------------
  function renderPills() {
    var types = allTypes();
    var list = FILTERS.slice();
    types.forEach(function (t) { if (list.indexOf(t) < 0 && t !== 'UH-60') list.push(t); });
    if (list.indexOf('UH-60') < 0) list.splice(2, 0, 'UH-60');
    $('filterPills').innerHTML = list.map(function (f) {
      return '<button type="button" class="pill' + (state.filter === f ? ' active' : '') + '" data-filter="' + esc(f) + '">' + esc(f) + '</button>';
    }).join('');
  }
  function matchesFilter(e, f) {
    switch (f) {
      case 'All': return true;
      case 'Overwater': return e.overwater;
      case 'Long Line': return e.longLine;
      case 'Mountain': return e.mountain;
      case 'NVG': return e.nvg > 0;
      case 'XC': return e.xc > 0;
      case 'Alaska': return e.alaska;
      case 'Fixed Wing': return isFW(e);
      case 'Unsynced': return entryStatus(e) !== 'synced';
      default: return e.aircraftType === f;
    }
  }
  function renderHistory() {
    renderPills();
    var q = state.search.trim().toLowerCase();
    var list = state.entries.filter(function (e) { return matchesFilter(e, state.filter); });
    if (q) list = list.filter(function (e) {
      return [e.date, e.aircraftType, e.category, e.tail, e.route, e.remarks, e.lineLength].join(' ').toLowerCase().indexOf(q) >= 0;
    });
    list = list.slice().reverse();
    var hrs = list.reduce(function (s, e) { return s + e.totalHrs; }, 0);
    $('histCount').textContent = list.length + ' flight' + (list.length === 1 ? '' : 's') + ' · ' + fmt(hrs) + ' hrs';
    if (!list.length) {
      $('entryList').innerHTML = '<div class="empty">' + (state.entries.length ? 'No flights match this filter.' : 'No flights logged yet. Use “Log Flight” to add your first entry.') + '</div>';
      return;
    }
    $('entryList').innerHTML = list.map(function (e) { return logbookCardHTML(e); }).join('');
  }

  // ======================= v30: human-interface Logbook cards & Flight Detail =======================
  // Pull "Fire: X" / "Dips/Drops: N (Site × n, ...)" back out of the auto-built sortie remarks.
  function remarksField(remarks, label) {
    var re = new RegExp('(?:^|\\|)\\s*' + label + '\\s*:\\s*([^|]*)', 'i');
    var m = String(remarks || '').match(re);
    return m ? m[1].trim() : '';
  }
  function entryFireName(e) {
    var f = remarksField(e.remarks, 'Fire');
    if (f) return f;
    if (e.fire && e.route && /fire/i.test(e.route) && !/[\u2013\u2014-]/.test(e.route)) return e.route;
    return '';
  }
  function entryDipSites(e) {
    var d = remarksField(e.remarks, 'Dips\\/Drops');
    var m = d.match(/\(([^)]*)\)/);
    if (!m) return '';
    return m[1].split(',').map(function (s) { return s.replace(/\s*[\u00d7x]\s*\d+\s*$/, '').trim(); }).filter(Boolean).join(', ');
  }
  function hobbsLogged(e) { return e.startHobbs !== '' && e.startHobbs !== undefined && e.endHobbs !== '' && e.endHobbs !== undefined; }
  function timerLogged(e) { return !hobbsLogged(e) && /Flight Timer/i.test(e.remarks || ''); }
  function hobbsRange(e) { return hobbsStr(e.startHobbs) + ' \u2192 ' + hobbsStr(e.endHobbs); }
  function isBucket(e) { return (e.longLineHrs || 0) > 0 || (!!e.longLine && !(e.tankedHrs > 0)); }

  // Active mission / rig pills — only attributes that actually apply (never "No" / "0.0").
  function missionPills(e) {
    var p = [];
    function add(t, mission) { p.push({ t: t, c: mission ? 'mission' : '' }); }
    if (e.fire) add('FIRE', true);
    if (e.tankedHrs > 0) add('TANKED \u00b7 ' + fmt(e.tankedHrs), true);
    if ((e.longLineHrs || 0) > 0 && (e.fire || e.drops > 0 || e.tankedHrs > 0)) add('BUCKET \u00b7 ' + fmt(e.longLineHrs) + (e.lineLength ? ' \u00b7 ' + e.lineLength : ''), true);
    else if ((e.longLineHrs || 0) > 0) add('LONG LINE / VERT REF \u00b7 ' + fmt(e.longLineHrs) + (e.lineLength ? ' \u00b7 ' + e.lineLength : ''), true);
    else if (e.longLine) add('LONG LINE / VERT REF' + (e.lineLength ? ' \u00b7 ' + e.lineLength : ''), true);
    if (e.externalLoad || e.externalLoadHrs > 0) add('EXT LOAD' + (e.externalLoadHrs > 0 ? ' \u00b7 ' + fmt(e.externalLoadHrs) : ''), true);
    if (e.overwater || e.overwaterHrs > 0) add('OVERWATER' + (e.overwaterHrs > 0 ? ' \u00b7 ' + fmt(e.overwaterHrs) : ''));
    if (e.mountain || e.mountainHrs > 0) add('MOUNTAIN' + (e.mountainHrs > 0 ? ' \u00b7 ' + fmt(e.mountainHrs) : ''));
    if (e.xc > 0) add('XC \u00b7 ' + fmt(e.xc));
    if (e.night > 0) add('NIGHT \u00b7 ' + fmt(e.night));
    if (e.nvg > 0) add('NVG \u00b7 ' + fmt(e.nvg));
    if (e.actualInst > 0 || e.simInst > 0) add('INST \u00b7 ' + fmt((e.actualInst || 0) + (e.simInst || 0)));
    if (e.mtp > 0) add('MTP \u00b7 ' + fmt(e.mtp));
    if (e.hoist) add('HOIST');
    if (e.combat) add('COMBAT' + (e.combatHrs > 0 ? ' \u00b7 ' + fmt(e.combatHrs) : ''));
    if (e.alaska) add('ALASKA');
    if (isFW(e)) add('FIXED WING');
    return p;
  }
  function pillsHTML(pills) {
    if (!pills.length) return '';
    return '<div class="fdpills">' + pills.map(function (p) { return '<span class="fdpill' + (p.c ? ' ' + p.c : '') + '">' + esc(p.t) + '</span>'; }).join('') + '</div>';
  }

  function logbookCardHTML(e) {
    var chips = [];
    if (e.drops > 0) chips.push({ t: e.drops + (e.drops === 1 ? ' drop' : ' drops'), c: 'key' });
    if (e.hooks > 0) chips.push({ t: e.hooks + (e.hooks === 1 ? ' hook' : ' hooks'), c: 'key' });
    if (hobbsLogged(e)) chips.push({ t: 'Hobbs ' + hobbsRange(e), c: 'key' });
    else if (timerLogged(e)) chips.push({ t: 'Timer', c: '' });
    if (e.fire) chips.push({ t: 'Fire', c: 'mission' });
    if (e.tankedHrs > 0) chips.push({ t: 'Tanked', c: 'mission' });
    if ((e.longLineHrs || 0) > 0 || e.longLine) chips.push({ t: (e.fire || e.drops > 0 || e.tankedHrs > 0) ? 'Bucket' : 'Long Line / Vert Ref', c: 'mission' });
    if (e.sic > 0) chips.push({ t: 'SIC ' + fmt(e.sic), c: '' });
    var fire = entryFireName(e);
    var sub = [];
    if (fire) sub.push(fire);
    if (e.route && e.route !== fire && sub.indexOf(e.route) < 0) sub.push(e.route);
    var sites = entryDipSites(e);
    if (sites && !/^unnamed dip site$/i.test(sites)) sub.push('Dip: ' + sites);
    if (!sub.length && e.remarks && !/\|/.test(e.remarks)) sub.push(e.remarks);
    var st = entryStatus(e);
    return '<div class="entry lcard" data-id="' + esc(e.id) + '">' +
      '<div class="lcmain">' +
        '<div class="d">' + esc(e.date) + ' \u00b7 ' + esc(e.aircraftType || '\u2014') + (e.tail ? ' \u00b7 ' + esc(e.tail) : '') + (isFW(e) ? ' \u00b7 Fixed Wing' : '') + '</div>' +
        (sub.length ? '<div class="meta lcsub">' + esc(sub.join(' \u00b7 ')) + '</div>' : '') +
      '</div>' +
      '<div class="lcright"><div class="hrs">' + fmt(e.totalHrs) + '<span class="hrsu">h</span></div>' +
        (st !== 'synced' ? '<span class="badge ' + st + '">' + statusLabel(st) + '</span>' : '<span class="badge synced">Synced</span>') +
      '</div>' +
      (chips.length ? '<div class="tags lcchips">' + chips.map(function (c) { return '<span class="tag' + (c.c ? ' ' + c.c : '') + '">' + esc(c.t) + '</span>'; }).join('') + '</div>' : '') +
      '</div>';
  }

  // Remarks typed by the auto sortie builder ("Dips/Drops: 10 (Unnamed dip site x 10) | Tanked | Fuel burn: 800 lbs/hr | Hobbs ...")
  // only repeat numbers already shown in the tiles and pills, so the detail screen skips them; hand-written remarks still show.
  function remarksAreAutoSummary(e) {
    var r = String(e.remarks || '').trim();
    if (!r) return false;
    var parts = r.split('|').map(function (x) { return x.trim(); }).filter(Boolean);
    return parts.length > 0 && parts.every(function (x) {
      return /^(Fire:|Dips\/Drops:|Hooks:|Fuel burn:|Fuel:\s*[\d,.]+\s*gal|Altitude:|Hobbs \d|Flight Timer )/.test(x) || /^(Tanked|Long Line \/ Bucket|Long Line\/Bucket|Bucket|Tanked \+ Long Line \/ Bucket|Tanked \+ Bucket)$/i.test(x);
    });
  }
  function auditRows(e) {
    return [
      ['Date', e.date], ['Aircraft', e.aircraftType], ['Category', e.category || 'Rotorcraft'], ['Tail / Reg', e.tail], ['Route', e.route],
      ['Total Hrs', fmt(e.totalHrs)], ['PIC', fmt(e.pic)], ['SIC', fmt(e.sic)], ['Cross-Country', fmt(e.xc)],
      ['Night (Unaided)', fmt(e.night)], ['NVG', fmt(e.nvg)], ['Actual Inst', fmt(e.actualInst)], ['Sim Inst', fmt(e.simInst)],
      ['MTP', fmt(e.mtp)], ['Day / Night Ldg', e.dayLdg + ' / ' + e.nightLdg],
      ['Overwater', e.overwater ? 'Yes \u00b7 ' + fmt(e.overwaterHrs) : 'No'],
      ['Long Line / Vert Ref', e.longLine ? 'Yes \u00b7 ' + fmt(e.longLineHrs) + (e.lineLength ? ' \u00b7 ' + e.lineLength : '') : 'No'],
      ['Mountain / High-DA', e.mountain ? 'Yes \u00b7 ' + fmt(e.mountainHrs) : 'No'],
      ['External Load', e.externalLoad ? 'Yes \u00b7 ' + fmt(e.externalLoadHrs) : 'No'],
      ['Long Line / Bucket', fmt(e.longLineHrs || 0)], ['Tanked', fmt(e.tankedHrs || 0)], ['Total Hooks', String(e.hooks || 0)], ['Drops', String(e.drops || 0)],
      ['Start Hobbs', e.startHobbs === '' ? '\u2014' : hobbsStr(e.startHobbs)], ['End Hobbs', e.endHobbs === '' ? '\u2014' : hobbsStr(e.endHobbs)],
      ['Fuel Stops', e.fuelStops && e.fuelStops.length ? e.fuelStops.map(fuelStopText).join('; ') : '\u2014'],
      ['Altitude', e.altitudeFt ? e.altitudeFt.toLocaleString() + ' ft' : '\u2014'], ['Fuel Burn', e.fuelBurnRate ? e.fuelBurnRate.toLocaleString() + ' lbs/hr' : '\u2014'],
      ['Hoist', e.hoist ? 'Yes' : 'No'], ['Fire / Suppression', e.fire ? 'Yes' : 'No'],
      ['Alaska', e.alaska ? 'Yes' : 'No'], ['Combat', e.combat ? 'Yes' : 'No'],
      ['Remarks', e.remarks || '\u2014'],
      ['Sync', statusLabel(entryStatus(e)) + (e.syncedAt ? ' \u00b7 ' + e.syncedAt : '')], ['Entry ID', e.id]
    ];
  }

  function openModal(id) {
    var e = state.entries.find(function (x) { return x.id === id; });
    if (!e) return;
    state.modalId = id;
    resetDeleteArm();
    var title = [e.date, e.aircraftType || '\u2014', e.tail].filter(Boolean).join(' \u00b7 ');

    // Hero KPIs
    var picLine = [];
    if (e.pic > 0) picLine.push('PIC ' + fmt(e.pic));
    if (e.sic > 0) picLine.push('SIC ' + fmt(e.sic));
    if (!picLine.length && !isFW(e)) picLine.push('PIC 0.0');
    var tiles = '<div class="fdtile fdprimary"><div class="fdl">Flight Time</div><div class="fdv">' + fmt(e.totalHrs) + '<span class="fdu">hrs</span></div>' +
      (picLine.length ? '<div class="fds">' + esc(picLine.join(' \u00b7 ')) + '</div>' : '') + '</div>';
    var nTiles = 1;
    if (e.drops > 0 || e.hooks > 0) {
      nTiles++;
      var main, sub = '';
      if (e.drops > 0) { main = String(e.drops); sub = e.drops === 1 ? 'Drop' : 'Drops'; }
      else if (e.hooks > 0) { main = String(e.hooks); sub = e.hooks === 1 ? 'Hook' : 'Hooks'; }
      else { main = '\u2014'; sub = 'Drops'; }
      if (e.drops > 0 && e.hooks > 0) sub = 'Drops \u00b7 ' + e.hooks + (e.hooks === 1 ? ' Hook' : ' Hooks');
      tiles += '<div class="fdtile fddrops"><div class="fdl">Dips / Drops</div><div class="fdv">' + esc(main) + '</div><div class="fds">' + esc(sub) + '</div></div>';
    }
    if (hobbsLogged(e)) {
      nTiles++;
      tiles += '<div class="fdtile fdhobbs"><div class="fdl">Hobbs</div><div class="fdv fdhv"><span>' + esc(hobbsStr(e.startHobbs)) + '</span><span class="fdarrow">\u2192</span><span>' + esc(hobbsStr(e.endHobbs)) + '</span></div>' +
        '<div class="fds">' + esc(fmt(Math.round((e.endHobbs - e.startHobbs) * 10) / 10) + ' hrs on Hobbs') + '</div></div>';
    } else if (timerLogged(e)) {
      nTiles++;
      tiles += '<div class="fdtile fdhobbs"><div class="fdl">Hobbs</div><div class="fdv fdtxt">Timer</div><div class="fds">Hobbs not logged</div></div>';
    } else if (e.startHobbs !== '' && e.startHobbs !== undefined) {
      nTiles++;
      tiles += '<div class="fdtile fdhobbs"><div class="fdl">Start Hobbs</div><div class="fdv">' + esc(hobbsStr(e.startHobbs)) + '</div></div>';
    }

    // Pertinent sortie / USFS details — only populated rows
    var rows = [];
    var fire = entryFireName(e);
    if (fire) rows.push(['Fire', fire]);
    if (e.route && e.route !== fire) rows.push([fire ? 'Route' : (e.fire ? 'Fire / Route' : 'Route'), e.route]);
    var sites = entryDipSites(e);
    if (sites && !/^unnamed dip site$/i.test(sites)) rows.push(['Dip Site', sites]);
    if (e.fuelBurnRate) rows.push(['Fuel Burn', e.fuelBurnRate.toLocaleString() + ' lbs/hr']);
    if (e.depIcao || e.arrIcao) rows.push(['Airports', [e.depIcao, e.arrIcao].filter(Boolean).map(placeLabel).join(' \u2192 ')]);
    if (e.altitudeFt) rows.push(['Altitude', e.altitudeFt.toLocaleString() + ' ft']);
    if (e.dayLdg > 0 || e.nightLdg > 0) rows.push(['Landings', [e.dayLdg > 0 ? e.dayLdg + ' Day' : '', e.nightLdg > 0 ? e.nightLdg + ' Night' : ''].filter(Boolean).join(' \u00b7 ')]);
    if (e.fuelStops && e.fuelStops.length) rows.push(['Fuel', e.fuelStops.map(fuelStopText).join(' + ') + (e.fuelStops.length > 1 ? ' \u00b7 Total ' + fuelStopsGallons(e.fuelStops).toLocaleString() + ' gal' : ''), 'wide']);
    if (e.remarks && !remarksAreAutoSummary(e)) rows.push(['Remarks', e.remarks, 'wide']);
    var st = entryStatus(e);
    var details = '<div class="fdcard">' + rows.map(function (r) {
      return '<div class="fdrow' + (r[2] === 'wide' ? ' wide' : '') + '"><span class="fdk">' + esc(r[0]) + '</span><span class="fdval">' + esc(r[1]) + '</span></div>';
    }).join('') +
      '<div class="fdrow fdsync"><span class="fdk">Sync</span><span class="badge ' + st + '">' + esc(statusLabel(st)) + '</span></div></div>';

    var pills = pillsHTML(missionPills(e));
    var audit = '<details class="fdaudit"><summary>All Logged Fields (Audit)</summary><div class="detailgrid">' +
      auditRows(e).map(function (r) { return '<div><span>' + esc(r[0]) + '</span>' + esc(r[1] || '\u2014') + '</div>'; }).join('') + '</div></details>';

    $('entryDetail').innerHTML =
      '<div class="fdhead"><h3 id="fdTitle">' + esc(title) + (isFW(e) ? ' \u00b7 Fixed Wing' : '') + '</h3>' +
        '<button type="button" class="fdclose" id="fdCloseX" aria-label="Close flight detail">\u2715</button></div>' +
      '<div class="fdkpis n' + nTiles + '">' + tiles + '</div>' +
      pills + details + audit;
    $('entryModal').setAttribute('aria-labelledby', 'fdTitle');
    $('entryModal').classList.remove('hidden');
    var mc = $('entryModal').querySelector('.modalcard'); if (mc) mc.scrollTop = 0;
  }
  function closeModal() { $('entryModal').classList.add('hidden'); state.modalId = null; resetDeleteArm(); }
  var deleteArmedId = null;
  function resetDeleteArm() {
    deleteArmedId = null;
    var b = $('deleteEntryBtn');
    if (b) { b.textContent = 'Delete'; b.classList.remove('confirming'); b.setAttribute('aria-label', 'Delete flight'); }
    if ($('cancelDeleteBtn')) $('cancelDeleteBtn').classList.add('hidden');
    if ($('editEntryBtn')) $('editEntryBtn').classList.remove('hidden');
    if ($('closeModalBtn')) $('closeModalBtn').classList.remove('hidden');
  }
  function armDelete(id) {
    deleteArmedId = id;
    var b = $('deleteEntryBtn');
    b.textContent = 'Confirm Delete?';
    b.classList.add('confirming');
    b.setAttribute('aria-label', 'Confirm delete flight');
    $('cancelDeleteBtn').classList.remove('hidden');
    $('editEntryBtn').classList.add('hidden');
    $('closeModalBtn').classList.add('hidden');
  }
  function deleteEntry(id) {
    var e = state.entries.find(function (x) { return x.id === id; });
    if (!e) return;
    // v33: no window.confirm() — iPhone Safari/PWA can suppress it, which made Delete do nothing.
    // First tap arms an in-app "Confirm Delete?"; the second tap deletes.
    if (deleteArmedId !== id) { armDelete(id); return; }
    resetDeleteArm();
    state.entries = state.entries.filter(function (x) { return x.id !== id; });
    if (e.syncedAt && state.deleted.indexOf(id) < 0) state.deleted.push(id);
    persistEntries();
    closeModal();
    renderHistory(); renderTotals(); if (typeof renderLimits === 'function') renderLimits(); if (typeof renderDuty === 'function') renderDuty(); if (typeof renderMatocLimit === 'function') renderMatocLimit(); updateSyncPill();
    toast('Flight deleted' + (e.syncedAt && syncConfigured() ? ' · will be removed from Google Sheet on next sync' : ''));
    if (e.syncedAt && syncConfigured() && state.settings.autoSync && navigator.onLine) syncPending(true);
  }

  // ---------------- totals ----------------
  function extLoadOf(e) {
    var base = e.externalLoadHrs || 0;
    if (e.id === 'MIL-BASE-UH60') return base;
    var m = Math.round(((e.longLineHrs || 0) + (e.tankedHrs || 0)) * 10) / 10;
    if (e.totalHrs > 0 && m > e.totalHrs) m = e.totalHrs;
    return Math.max(base, m);
  }
  function computeTotals(list) {
    var t = { total: 0, pic: 0, sic: 0, xc: 0, night: 0, nvg: 0, actualInst: 0, simInst: 0, mtp: 0, dayLdg: 0, nightLdg: 0,
      overwaterHrs: 0, longLineHrs: 0, mountainHrs: 0, externalLoadHrs: 0,
      overwater: 0, longLine: 0, mountain: 0, externalLoad: 0, hoist: 0, fire: 0, alaska: 0, combat: 0, combatHrs: 0, flights: list.length,
      rotor: 0, fixedWing: 0, rotorFlights: 0, fwFlights: 0 };
    list.forEach(function (e) {
      // Fixed Wing (C172 discovery flight) is tracked only under Fixed Wing; never in Total Time, PIC, or landings.
      if (!isFW(e)) { t.total += e.totalHrs; t.pic += e.pic; t.dayLdg += e.dayLdg; t.nightLdg += e.nightLdg; }
      t.sic += e.sic; t.xc += e.xc; t.night += e.night; t.nvg += e.nvg;
      t.actualInst += e.actualInst; t.simInst += e.simInst; t.mtp += e.mtp;
      t.overwaterHrs += e.overwaterHrs; t.longLineHrs += e.longLineHrs; t.mountainHrs += e.mountainHrs; t.externalLoadHrs += extLoadOf(e);
      t.tankedHrs = (t.tankedHrs || 0) + (e.tankedHrs || 0); t.hooks = (t.hooks || 0) + (e.hooks || 0); t.drops = (t.drops || 0) + (e.drops || 0);
      if (e.overwater) t.overwater++; if (e.longLine) t.longLine++; if (e.mountain) t.mountain++; if (e.externalLoad) t.externalLoad++;
      if (isFW(e)) { t.fixedWing += e.totalHrs; t.fwFlights++; } else { t.rotor += e.totalHrs; t.rotorFlights++; }
      if (e.hoist) t.hoist++; if (e.fire) t.fire++; if (e.alaska) t.alaska++; if (e.combat) t.combat++;
      t.combatHrs += e.combatHrs || 0;
    });
    return t;
  }
  function typeBreakdown() {
    var map = {};
    allTypes().forEach(function (t) { map[t] = []; });
    state.entries.forEach(function (e) { var k = e.aircraftType || 'Other'; (map[k] = map[k] || []).push(e); });
    return Object.keys(map).map(function (k) { var t = computeTotals(map[k]); t.type = k; return t; });
  }

  function shiftISO(iso, days) {
    var p = String(iso || '').split('-');
    var d = new Date(+p[0], (+p[1]) - 1, +p[2]);
    d.setDate(d.getDate() + days);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function rollingWindow(days) {
    var end = todayISO();
    var start = shiftISO(end, -days);
    var list = state.entries.filter(function (e) { return e.date && e.date >= start && e.date <= end; });
    var t = computeTotals(list);
    t.list = list;
    t.start = start;
    t.end = end;
    t.days = days;
    t.instrument = t.actualInst + t.simInst;
    t.landings = t.dayLdg + t.nightLdg;
    return t;
  }
  function renderRolling() {
    var strip = $('rollStrip');
    var table = $('rollingTable');
    if (!strip || !table) return;
    var all = computeTotals(state.entries);
    var w30 = rollingWindow(30);
    var w90 = rollingWindow(90);
    var w365 = rollingWindow(365);
    var tiles = [
      ['Total Rotary', fmt(all.total), 'All time'],
      ['Total PIC', fmt(all.pic), 'All time'],
      ['30-Day', fmt(w30.total), w30.start + ' to ' + w30.end],
      ['90-Day', fmt(w90.total), w90.start + ' to ' + w90.end],
      ['Annual', fmt(w365.total), w365.start + ' to ' + w365.end]
    ];
    strip.innerHTML = tiles.map(function (k) {
      return '<div class="rolltile"><div class="v">' + k[1] + '</div><div class="l">' + esc(k[0]) + '</div><div class="d">' + esc(k[2]) + '</div></div>';
    }).join('');
    var cols = [
      ['Last 30 Days', w30],
      ['Last 90 Days', w90],
      ['Annual (365 Days)', w365]
    ];
    function typeHrs(t, names) {
      return t.list.filter(function (e) { return !isFW(e) && names.indexOf(e.aircraftType) >= 0; })
        .reduce(function (a, e) { return a + e.totalHrs; }, 0);
    }
    // Sliding windows show active metrics only. Combat, Night, NVG, MTP, and Instrument stay on the career totals above.
    var rows = [
      ['Window', function (t) { return t.start + ' to ' + t.end; }],
      ['Total Rotary', function (t) { return fmt(t.total); }],
      ['Total PIC', function (t) { return fmt(t.pic); }],
      ['Vertical Reference', function (t) { return fmt(t.longLineHrs); }],
      ['Mountain', function (t) { return fmt(t.mountainHrs); }],
      ['Cross Country', function (t) { return fmt(t.xc); }],
      ['Overwater', function (t) { return fmt(t.overwaterHrs); }],
      ['S-70 / UH-60', function (t) { return fmt(typeHrs(t, ['S-70', 'UH-60'])); }],
      ['Bell 206', function (t) { return fmt(typeHrs(t, ['Bell 206'])); }],
      ['Bell 205', function (t) { return fmt(typeHrs(t, ['Bell 205'])); }],
      ['Day Landings', function (t) { return String(t.dayLdg); }],
      ['Flights', function (t) { return String(t.rotorFlights); }]
    ];
    var html = '';
    cols.forEach(function (c) {
      html += '<div class="rollblock"><div class="rollblocktitle">' + esc(c[0]) + '</div><table class="data"><tbody>';
      rows.forEach(function (r) {
        html += '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1](c[1])) + '</td></tr>';
      });
      html += '</tbody></table></div>';
    });
    table.outerHTML = '<div id="rollingTable">' + html + '</div>';
    var note = $('rollingNote');
    if (note) note.textContent = 'Sliding windows from ' + todayISO() + ', for experience-report questionnaires.';
  }

  function renderTotals() {
    var t = computeTotals(state.entries);
    function typeHrsAll(names) {
      return state.entries.filter(function (e) { return !isFW(e) && names.indexOf(e.aircraftType) >= 0; })
        .reduce(function (a, e) { return a + e.totalHrs; }, 0);
    }
    // Primary block, ordered for aerial firefighting / USFS experience reports.
    var kpis = [
      ['Total Rotary', fmt(t.rotor)], ['Total PIC', fmt(t.pic)], ['Vertical Reference', fmt(t.longLineHrs)],
      ['Mountain', fmt(t.mountainHrs)], ['Cross Country', fmt(t.xc)], ['Overwater', fmt(t.overwaterHrs)],
      ['External Load', fmt(t.externalLoadHrs)],
      ['S-70 / UH-60', fmt(typeHrsAll(['S-70', 'UH-60']))]
    ];
    $('kpiGrid').innerHTML = kpis.map(function (k) { return '<div class="kpi"><div class="v">' + k[1] + '</div><div class="l">' + k[0] + '</div></div>'; }).join('');
    if ($('resumeGrid')) {
      var resume = [
        ['SIC', fmt(t.sic)], ['Bell 206', fmt(typeHrsAll(['Bell 206']))], ['Bell 205', fmt(typeHrsAll(['Bell 205']))],
        ['Combat', fmt(t.combatHrs)], ['Night (Unaided)', fmt(t.night)], ['NVG', fmt(t.nvg)], ['Night Total', fmt(t.night + t.nvg)],
        ['MTP', fmt(t.mtp)], ['Actual Inst', fmt(t.actualInst)], ['Sim Inst', fmt(t.simInst)], ['Instrument Total', fmt(t.actualInst + t.simInst)],
        ['External Load', fmt(t.externalLoadHrs)], ['Landings (Day / Night)', t.dayLdg + ' / ' + t.nightLdg],
        ['Fixed Wing', fmt(t.fixedWing)]
      ];
      $('resumeGrid').innerHTML = resume.map(function (k) { return '<div class="kpi"><div class="v">' + k[1] + '</div><div class="l">' + k[0] + '</div></div>'; }).join('');
    }
    var counts = [['Flights', t.rotorFlights], ['Overwater Flights', t.overwater], ['Long Line Flights', t.longLine], ['Mountain Flights', t.mountain],
      ['Ext Load Flights', t.externalLoad], ['Hoist Flights', t.hoist], ['Fire Flights', t.fire], ['Alaska Flights', t.alaska]];
    $('countGrid').innerHTML = counts.map(function (k) { return '<div class="kpi"><div class="v">' + k[1] + '</div><div class="l">' + k[0] + '</div></div>'; }).join('');
    var rows = typeBreakdown();
    var html = '<thead><tr><th>Type</th><th>Total</th><th>PIC</th><th>SIC</th><th>XC</th><th>NVG</th><th>Mtn</th><th>LL</th><th>O/W</th><th>Flts</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      var rowTotal = (r.fwFlights && !r.rotorFlights) ? r.fixedWing : r.total; // show Fixed Wing hours on its own type row
      html += '<tr><td>' + esc(r.type) + '</td><td>' + fmt(rowTotal) + '</td><td>' + fmt(r.pic) + '</td><td>' + fmt(r.sic) + '</td><td>' + fmt(r.xc) + '</td><td>' + fmt(r.nvg) + '</td><td>' + fmt(r.mountainHrs) + '</td><td>' + fmt(r.longLineHrs) + '</td><td>' + fmt(r.overwaterHrs) + '</td><td>' + r.flights + '</td></tr>';
    });
    html += '<tr class="total"><td>Total</td><td>' + fmt(t.total) + '</td><td>' + fmt(t.pic) + '</td><td>' + fmt(t.sic) + '</td><td>' + fmt(t.xc) + '</td><td>' + fmt(t.nvg) + '</td><td>' + fmt(t.mountainHrs) + '</td><td>' + fmt(t.longLineHrs) + '</td><td>' + fmt(t.overwaterHrs) + '</td><td>' + t.flights + '</td></tr></tbody>';
    $('typeTable').innerHTML = html;
    renderRolling();
    buildPrint();
  }

  // Jeppesen-style printed pages: 14 entry rows per landscape page, grouped headers,
  // and TOTALS THIS PAGE / AMT. FORWARDED / TOTALS TO DATE footer rows with the
  // certification + PILOT'S SIGNATURE box at the bottom right of every page.
  var JCOLS = [
    { k: 'date', w: 5.2 }, { k: 'aircraftType', w: 5.2 }, { k: 'tail', w: 5.6 }, { k: 'from', w: 5.6 }, { k: 'to', w: 5.6 },
    { k: 'totalHrs', w: 4.6, n: 1 }, { k: 'fw', w: 4.3, n: 1 }, { k: 'rotor', w: 4.5, n: 1 },
    { k: 'mountainHrs', w: 4.0, n: 1 }, { k: 'nvg', w: 3.8, n: 1 }, { k: 'overwaterHrs', w: 4.2, n: 1 }, { k: 'longLineHrs', w: 4.2, n: 1 }, { k: 'externalLoadHrs', w: 4.0, n: 1 },
    { k: 'dayLdg', w: 3.3, n: 0 }, { k: 'nightLdg', w: 3.3, n: 0 },
    { k: 'night', w: 4.0, n: 1 }, { k: 'actualInst', w: 4.0, n: 1 }, { k: 'simInst', w: 4.0, n: 1 },
    { k: 'xc', w: 4.2, n: 1 }, { k: 'pic', w: 4.2, n: 1 }, { k: 'sic', w: 4.0, n: 1 }, { k: 'mtp', w: 3.8, n: 1 },
    { k: 'remarks', w: 19.4 }
  ];
  var JNUM = JCOLS.filter(function (c) { return c.n !== undefined; }).map(function (c) { return c.k; });
  function splitRoute(route) {
    var s = String(route || '').trim();
    if (!s) return ['', ''];
    var m = s.split(/\s*(?:–|—|->|→|-)\s*/);
    if (m.length >= 2) return [m[0], m.slice(1).join(' – ')];
    m = s.split(/\s+to\s+/i);
    if (m.length >= 2) return [m[0], m.slice(1).join(' to ')];
    return [s, ''];
  }
  function jVal(e, k) {
    if (k === 'fw') return isFW(e) ? e.totalHrs : 0;
    if (k === 'rotor') return isFW(e) ? 0 : e.totalHrs;
    return e[k];
  }
  function jDate(d) {
    var m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? (+m[2]) + '/' + (+m[3]) : String(d || '');
  }
  function jNumCell(k, v, blankZero) {
    var c = JCOLS.filter(function (x) { return x.k === k; })[0];
    if (!v && blankZero) return '<td></td>';
    return '<td>' + (c.n === 0 ? String(Math.round(v || 0)) : fmt(v)) + '</td>';
  }
  function buildPrint() {
    var list = state.entries.slice();
    var per = 14;
    var pages = Math.max(1, Math.ceil(list.length / per));
    var html = '';
    var fwd = {};
    JNUM.forEach(function (k) { fwd[k] = 0; });
    var colgroup = '<colgroup>' + JCOLS.map(function (c) { return '<col style="width:' + c.w + '%">'; }).join('') + '</colgroup>';
    var thead = '<thead>' +
      '<tr class="grp">' +
        '<th rowspan="2">Date</th><th rowspan="2">Aircraft<br>Make &amp;<br>Model</th><th rowspan="2">Aircraft<br>Ident</th>' +
        '<th colspan="2">Route of Flight</th>' +
        '<th rowspan="2" class="vert"><span>Total Duration of Flight</span></th>' +
        '<th colspan="2">Aircraft Category and Class</th>' +
        '<th colspan="5">Mission / Custom</th>' +
        '<th colspan="2">Landings</th>' +
        '<th colspan="3">Conditions of Flight</th>' +
        '<th colspan="4">Type of Piloting Time</th>' +
        '<th rowspan="2">Remarks &amp; Endorsements</th>' +
      '</tr>' +
      '<tr class="sub">' +
        '<th>From</th><th>To</th>' +
        '<th class="vert"><span>Fixed Wing (ASEL)</span></th><th class="vert"><span>Rotorcraft</span></th>' +
        '<th class="vert"><span>Mtn / High-DA</span></th><th class="vert"><span>NVG</span></th><th class="vert"><span>Overwater</span></th><th class="vert"><span>Long Line / Vert Ref</span></th><th class="vert"><span>External Load</span></th>' +
        '<th class="vert"><span>Day</span></th><th class="vert"><span>Night</span></th>' +
        '<th class="vert"><span>Night</span></th><th class="vert"><span>Actual Instrument</span></th><th class="vert"><span>Simulated Instrument</span></th>' +
        '<th class="vert"><span>Cross Country</span></th><th class="vert"><span>Pilot in Command</span></th><th class="vert"><span>Second in Command</span></th><th class="vert"><span>Maint. Test Pilot</span></th>' +
      '</tr></thead>';
    function footRow(label, totals, blank) {
      var h = '<tr class="ft"><td class="lbl" colspan="5">' + label + '</td>';
      JCOLS.slice(5, JCOLS.length - 1).forEach(function (c) { h += blank ? '<td></td>' : jNumCell(c.k, totals[c.k], false); });
      return h;
    }
    for (var p = 0; p < pages; p++) {
      var chunk = list.slice(p * per, p * per + per);
      var years = {};
      chunk.forEach(function (e) { var y = String(e.date || '').slice(0, 4); if (/^\d{4}$/.test(y)) years[y] = true; });
      var yearTxt = Object.keys(years).sort().join(' / ') || String(new Date().getFullYear());
      var brought = {};
      JNUM.forEach(function (k) { brought[k] = fwd[k]; });
      var pg = {};
      JNUM.forEach(function (k) { pg[k] = 0; });
      var body = '';
      for (var i = 0; i < per; i++) {
        var e = chunk[i];
        if (!e) { body += '<tr class="ent">' + JCOLS.map(function () { return '<td>&nbsp;</td>'; }).join('') + '</tr>'; continue; }
        var rt = splitRoute(e.route);
        var mission = [];
        if (e.longLine && e.lineLength) mission.push('LL ' + e.lineLength);
        if (e.hoist) mission.push('Hoist');
        if (e.fire) mission.push('Fire');
        if (e.alaska) mission.push('Alaska');
        if (e.combat) mission.push('Combat');
        body += '<tr class="ent">';
        body += '<td>' + esc(jDate(e.date)) + '</td><td>' + esc(e.aircraftType) + '</td><td>' + esc(e.tail) + '</td>';
        body += '<td>' + esc(rt[0]) + '</td><td>' + esc(rt[1]) + '</td>';
        JCOLS.slice(5, JCOLS.length - 1).forEach(function (c) {
          var v = jVal(e, c.k) || 0;
          pg[c.k] += v;
          body += jNumCell(c.k, v, true);
        });
        body += '<td class="rmk">' + esc([mission.join(', '), e.remarks].filter(Boolean).join(' — ')) + '</td></tr>';
      }
      var toDate = {};
      JNUM.forEach(function (k) { toDate[k] = brought[k] + pg[k]; fwd[k] = toDate[k]; });
      var foot = footRow('TOTALS THIS PAGE', pg, false) + '<td class="cert" rowspan="3">' +
        '<div>I certify that the entries in this log are correct.</div>' +
        '<div class="sigline"></div><div class="siglbl">PILOT\'S SIGNATURE</div></td></tr>';
      foot += footRow('AMT. FORWARDED', brought, p === 0) + '</tr>';
      foot += footRow('TOTALS TO DATE', toDate, false) + '</tr>';
      html += '<div class="jpage"><div class="jhead"><span class="jy">YEAR ' + esc(yearTxt) + '</span><span class="jt">PILOT LOGBOOK</span><span>Page ' + (p + 1) + ' of ' + pages + '</span></div>' +
        '<table class="jlog">' + colgroup + thead + '<tbody>' + body + foot + '</tbody></table>' +
        '<div class="jfoot"><span>Rotorcraft ' + fmt(toDate.rotor) + ' · Fixed Wing ' + fmt(toDate.fw) + ' · Total ' + fmt(toDate.totalHrs) + ' hrs to date</span><span>Printed ' + todayISO() + '</span></div></div>';
    }
    $('printTables').innerHTML = html;
    $('printSummary').innerHTML = '';
    $('printMeta').textContent = '';
  }

  // ---------------- CSV / JSON ----------------
  function csvCell(v) {
    var s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function entryToCsvRow(e) {
    return [e.id, e.date, e.aircraftType, e.tail, e.route, fmt(e.totalHrs), fmt(e.pic), fmt(e.sic), fmt(e.xc), fmt(e.night), fmt(e.nvg),
      fmt(e.actualInst), fmt(e.simInst), fmt(e.mtp), e.dayLdg, e.nightLdg,
      e.overwater ? 'TRUE' : 'FALSE', fmt(e.overwaterHrs), e.longLine ? 'TRUE' : 'FALSE', fmt(e.longLineHrs), e.lineLength,
      e.mountain ? 'TRUE' : 'FALSE', fmt(e.mountainHrs), e.externalLoad ? 'TRUE' : 'FALSE', fmt(e.externalLoadHrs),
      e.hoist ? 'TRUE' : 'FALSE', e.fire ? 'TRUE' : 'FALSE', e.alaska ? 'TRUE' : 'FALSE', (e.combatHrs > 0 ? fmt(e.combatHrs) : (e.combat ? 'TRUE' : 'FALSE')),
      e.remarks, e.syncedAt || '', e.category || 'Rotorcraft',
      fmt(e.longLineHrs), fmt(e.tankedHrs || 0), e.hooks || 0, e.drops || 0, hobbsStr(e.startHobbs), hobbsStr(e.endHobbs)];
  }
  function exportCsv() {
    var lines = [CSV_HEADERS.map(csvCell).join(',')];
    state.entries.forEach(function (e) { lines.push(entryToCsvRow(e).map(csvCell).join(',')); });
    download('helicopter-logbook-' + todayISO() + '.csv', '\ufeff' + lines.join('\r\n'), 'text/csv;charset=utf-8');
    ioStatus('CSV exported (' + state.entries.length + ' entries, 38 columns).', 'ok');
  }
  function exportJson() {
    var dutyBk = dutyStore();
    var data = { app: 'Helicopter Digital Logbook', version: 1, exportedAt: nowISO(), entries: state.entries, deletedIds: state.deleted, customTypes: state.customTypes, dutyDays: { days: dutyBk.days, offDays: dutyBk.offDays }, weather: wxStore() };
    download('helicopter-logbook-backup-' + todayISO() + '.json', JSON.stringify(data, null, 2), 'application/json');
    ioStatus('JSON backup exported (' + state.entries.length + ' entries).', 'ok');
  }
  function parseCsv(text) {
    var rows = [], row = [], cur = '', q = false;
    text = text.replace(/^\ufeff/, '');
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cur); rows.push(row); row = []; cur = '';
      } else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim() !== ''; }); });
  }
  var HEADER_MAP = {
    'entry id': 'id', 'id': 'id', 'date': 'date', 'aircraft type': 'aircraftType', 'type': 'aircraftType', 'make / model': 'aircraftType', 'aircraft': 'aircraftType',
    'tail / reg': 'tail', 'tail': 'tail', 'reg': 'tail', 'aircraft ident': 'tail', 'route': 'route', 'route (from – to)': 'route',
    'total hrs': 'totalHrs', 'total': 'totalHrs', 'total time': 'totalHrs', 'duration': 'totalHrs', 'pic': 'pic', 'sic': 'sic',
    'cross-country': 'xc', 'cross country': 'xc', 'xc': 'xc', 'night': 'night', 'night (unaided)': 'night', 'nvg': 'nvg',
    'actual inst': 'actualInst', 'actual instrument': 'actualInst', 'sim inst': 'simInst', 'simulated instrument': 'simInst', 'mtp': 'mtp',
    'day ldg': 'dayLdg', 'day landings': 'dayLdg', 'night ldg': 'nightLdg', 'night landings': 'nightLdg',
    'overwater': 'overwater', 'overwater hrs': 'overwaterHrs', 'long line / vert ref': 'longLine', 'long line': 'longLine', 'long line hrs': 'longLineHrs',
    'line length': 'lineLength', 'mountain / high-da': 'mountain', 'mountain': 'mountain', 'mountain hrs': 'mountainHrs',
    'external load': 'externalLoad', 'external load hrs': 'externalLoadHrs', 'hoist': 'hoist', 'fire / suppression': 'fire', 'fire': 'fire',
    'alaska': 'alaska', 'combat': 'combat', 'remarks': 'remarks', 'remarks / mission notes': 'remarks', 'synced at': 'syncedAt', 'category': 'category', 'aircraft category': 'category',
    'long line / bucket': 'bucketHrs', 'tanked': 'tankedHrs', 'tanked hrs': 'tankedHrs', 'total hooks': 'hooks', 'hooks': 'hooks', 'drops': 'drops', 'drops per sortie': 'drops',
    'start hobbs': 'startHobbs', 'hobbs start': 'startHobbs', 'end hobbs': 'endHobbs', 'hobbs end': 'endHobbs', 'ending hobbs': 'endHobbs'
  };
  function csvToEntries(text) {
    var rows = parseCsv(text);
    if (!rows.length) return [];
    var heads = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
    var keys = heads.map(function (h) { return HEADER_MAP[h] || null; });
    if (keys.indexOf('date') < 0) throw new Error('CSV needs a header row that includes "Date".');
    return rows.slice(1).map(function (r) {
      var o = {};
      keys.forEach(function (k, i) { if (k) o[k] = r[i]; });
      if (!o.id) o.id = uid();
      // "Long Line / Bucket" mirrors Long Line Hrs; use it only if Long Line Hrs is blank.
      if (o.bucketHrs !== undefined && !(num(o.longLineHrs) > 0) && num(o.bucketHrs) > 0) { o.longLineHrs = o.bucketHrs; o.longLine = true; }
      o.dirty = !o.syncedAt;
      return o;
    }).filter(function (o) { return o.date || o.totalHrs; });
  }
  function mergeImported(list) {
    var added = 0, updated = 0;
    list.forEach(function (raw) {
      var e = normalizeEntry(raw);
      var idx = state.entries.findIndex(function (x) { return x.id === e.id; });
      if (idx >= 0) { state.entries[idx] = e; updated++; } else { state.entries.push(e); added++; }
      state.deleted = state.deleted.filter(function (id) { return id !== e.id; });
    });
    sortEntries(); persistEntries();
    collectTailsFromEntries();
    renderTailSelect(state.lastTail || undefined);
    return { added: added, updated: updated };
  }
  function ioStatus(msg, cls) { var b = $('ioStatus'); b.textContent = msg; b.className = 'statusbox' + (cls ? ' ' + cls : ''); }
  function onImportFile(ev) {
    var file = ev.target.files && ev.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var text = String(reader.result || '');
        var list, deleted = [];
        if (/\.json$/i.test(file.name) || text.trim().charAt(0) === '{' || text.trim().charAt(0) === '[') {
          var data = JSON.parse(text);
          list = Array.isArray(data) ? data : (data.entries || []);
          if (!Array.isArray(data)) mergeDutyBackup(data);
          if (!Array.isArray(data) && Array.isArray(data.customTypes)) {
            data.customTypes.forEach(function (t) { if (state.customTypes.indexOf(t) < 0) state.customTypes.push(t); });
            save(LS.types, state.customTypes);
          }
        } else list = csvToEntries(text);
        if (!list.length) throw new Error('No entries found in file.');
        var r = mergeImported(list);
        renderTypeSelect(); updateSyncPill();
        ioStatus('Imported ' + list.length + ' entries: ' + r.added + ' added, ' + r.updated + ' updated.', 'ok');
        toast('Imported ' + r.added + ' new, ' + r.updated + ' updated');
      } catch (err) {
        ioStatus('Import failed: ' + err.message, 'err');
      }
      ev.target.value = '';
    };
    reader.readAsText(file);
  }

  // ---------------- Google Sheets sync ----------------
  function syncStatus(msg, cls) { var b = $('syncStatus'); b.textContent = msg; b.className = 'statusbox' + (cls ? ' ' + cls : ''); }
  function updateSyncPill() {
    var pill = $('syncPill');
    var pend = pendingEntries().length + state.deleted.length;
    pill.className = 'syncpill';
    if (!syncConfigured()) { pill.textContent = 'Local'; }
    else if (pend) { pill.textContent = pend + ' pending'; pill.classList.add('pending'); }
    else { pill.textContent = 'Synced'; pill.classList.add('ok'); }
    var n = state.entries.length;
    $('headerSub').textContent = 'Offline-ready \u00b7 Encrypted Cloud Sync \u00b7 v37.5';
  }
  function readSettingsForm() {
    if ($('sSheetUrl')) state.settings.sheetUrl = $('sSheetUrl').value.trim();
    if ($('sScriptUrl')) state.settings.scriptUrl = $('sScriptUrl').value.trim();
    if ($('sToken')) state.settings.token = $('sToken').value.trim();
    if ($('sAutoSync')) state.settings.autoSync = $('sAutoSync').checked;
  }
  function renderBackup() {
    if ($('sSheetUrl')) $('sSheetUrl').value = state.settings.sheetUrl || '';
    if ($('sScriptUrl')) $('sScriptUrl').value = state.settings.scriptUrl || '';
    if ($('sToken')) $('sToken').value = state.settings.token || '';
    if ($('sAutoSync')) $('sAutoSync').checked = state.settings.autoSync !== false;
    var open = $('openSheetBtn');
    if (/^https:\/\/docs\.google\.com\//.test(state.settings.sheetUrl || '')) { open.href = state.settings.sheetUrl; open.classList.remove('hidden'); }
    else open.classList.add('hidden');
    var pend = pendingEntries().length;
    if (connectNotice) syncStatus(connectNotice.msg, connectNotice.cls); // v32: keep the 1-tap connect result visible across re-renders
    else syncStatus((syncConfigured() ? 'Google Sheets sync configured.' : 'Not configured yet. Flights are saved safely on this device.') +
      '\n' + state.entries.length + ' flights on this device · ' + pend + ' pending sync' + (state.deleted.length ? ' · ' + state.deleted.length + ' deletion(s) pending' : '') +
      (state.settings.lastSync ? '\nLast sync: ' + state.settings.lastSync : ''));
    var st = $('storageStatus');
    var bytes = 0;
    try { bytes = JSON.stringify(state.entries).length; } catch (e) {}
    st.textContent = state.entries.length + ' flights stored in this browser (~' + Math.round(bytes / 1024) + ' KB). ' +
      'Tip: export a JSON or CSV backup regularly, and keep Google Sheets sync on so your logbook never lives in only one place.';
    if (navigator.storage && navigator.storage.persisted) {
      navigator.storage.persisted().then(function (p) { st.textContent += p ? '\nPersistent storage: granted.' : '\nPersistent storage: not granted (installing to Home Screen helps protect data).'; });
    }
  }
  function scriptUrlWith(params) {
    var u = state.settings.scriptUrl;
    var qs = Object.keys(params).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
    return u + (u.indexOf('?') >= 0 ? '&' : '?') + qs;
  }
  function parseJsonResponse(res) {
    return res.text().then(function (t) {
      try { return JSON.parse(t); }
      catch (e) { throw new Error('Unexpected response from Google (check the Web App URL and that access is set to "Anyone").'); }
    });
  }
  function testConnection() {
    if (IS_DEMO) { syncStatus(DEMO_SYNC_MSG, 'err'); toast(DEMO_SYNC_MSG); return; }
    readSettingsForm(); persistSettings();
    if (!state.settings.scriptUrl || !state.settings.token) { syncStatus('Enter the Apps Script Web App URL and passphrase first.', 'err'); return; }
    syncStatus('Testing connection…');
    fetch(scriptUrlWith({ action: 'ping', token: state.settings.token }), { method: 'GET', redirect: 'follow' })
      .then(parseJsonResponse)
      .then(function (r) {
        if (r.ok) { syncStatus('Connected ✓ Google Sheet "Logbook" tab has ' + r.count + ' entries.', 'ok'); toast('Connection OK'); }
        else syncStatus('Connection failed: ' + (r.error || 'unknown error'), 'err');
        renderBackup();
        syncStatus($('syncStatus').textContent, $('syncStatus').className.replace('statusbox', '').trim());
      })
      .catch(function (err) { syncStatus('Connection failed: ' + err.message, 'err'); });
  }
  function syncPending(silent) {
    if (IS_DEMO) { if (!silent) { syncStatus(DEMO_SYNC_MSG, 'err'); toast(DEMO_SYNC_MSG); } return Promise.resolve(); }
    if (state.syncing) return Promise.resolve();
    if (!silent) { readSettingsForm(); persistSettings(); }
    if (!syncConfigured()) { if (!silent) syncStatus('Enter the Apps Script Web App URL and passphrase first.', 'err'); return Promise.resolve(); }
    if (!navigator.onLine) { if (!silent) syncStatus('Offline — flights stay queued and will sync when you are back online.', 'err'); return Promise.resolve(); }
    var pend = pendingEntries();
    if (!pend.length && !state.deleted.length) { if (!silent) syncStatus('Everything is already synced.', 'ok'); updateSyncPill(); return Promise.resolve(); }
    state.syncing = true;
    if (!silent) syncStatus('Syncing ' + pend.length + ' flight(s)…');
    var payload = {
      token: state.settings.token,
      action: 'upsert',
      entries: pend.map(function (e) {
        var c = {}; Object.keys(e).forEach(function (k) { c[k] = e[k]; }); delete c.dirty; delete c.updatedAt;
        var ft = fuelStopsText(c.fuelStops);
        if (ft && !/Fuel:\s*[\d,.]+\s*gal/i.test(String(c.remarks || ''))) c.remarks = c.remarks ? c.remarks + ' | ' + ft : ft;
        delete c.fuelStops; delete c.depIcao; delete c.arrIcao;
        return c;
      }),
      deletedIds: state.deleted.slice()
    };
    return fetch(state.settings.scriptUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    })
      .then(parseJsonResponse)
      .then(function (r) {
        if (!r.ok) throw new Error(r.error || 'Sync failed');
        var ids = r.syncedIds || pend.map(function (e) { return e.id; });
        state.entries.forEach(function (e) { if (ids.indexOf(e.id) >= 0) { e.dirty = false; e.syncedAt = r.syncedAt || nowISO(); } });
        state.deleted = [];
        state.settings.lastSync = new Date().toLocaleString();
        persistEntries(); persistSettings();
        updateSyncPill();
        if (state.view === 'history') renderHistory();
        if (!silent) { renderBackup(); syncStatus('Synced ✓ ' + (r.upserted || 0) + ' saved to Google Sheet' + (r.deleted ? ', ' + r.deleted + ' deleted' : '') + '.', 'ok'); }
        else toast('Synced ' + (r.upserted || 0) + ' to Google Sheet');
      })
      .catch(function (err) {
        if (!silent) syncStatus('Sync failed: ' + err.message + '\nYour flights are still saved on this device.', 'err');
        else toast('Saved on device · sync pending');
        var pill = $('syncPill'); pill.classList.add('err');
      })
      .then(function () { state.syncing = false; });
  }
  function pullFromSheet() {
    if (IS_DEMO) { syncStatus(DEMO_SYNC_MSG, 'err'); toast(DEMO_SYNC_MSG); return; }
    readSettingsForm(); persistSettings();
    if (!syncConfigured()) { syncStatus('Enter the Apps Script Web App URL and passphrase first.', 'err'); return; }
    if (!confirm('Pull all flights from your Google Sheet? Entries already on this device are updated from the sheet unless they have unsynced edits.')) return;
    syncStatus('Pulling from Google Sheet…');
    fetch(scriptUrlWith({ action: 'pull', token: state.settings.token }), { method: 'GET', redirect: 'follow' })
      .then(parseJsonResponse)
      .then(function (r) {
        if (!r.ok) throw new Error(r.error || 'Pull failed');
        var remote = r.entries || [];
        var added = 0, updated = 0, kept = 0;
        var remoteIds = {};
        remote.forEach(function (raw) {
          var e = normalizeEntry(raw);
          e.dirty = false;
          if (!e.syncedAt) e.syncedAt = r.serverTime || nowISO();
          remoteIds[e.id] = true;
          if (state.deleted.indexOf(e.id) >= 0) return; // deleted locally, pending removal
          var idx = state.entries.findIndex(function (x) { return x.id === e.id; });
          if (idx < 0) { state.entries.push(e); added++; }
          else if (state.entries[idx].dirty) kept++;
          else {
            var loc = state.entries[idx];
            if (e.startHobbs === '' && loc.startHobbs !== '' && loc.startHobbs !== undefined) e.startHobbs = loc.startHobbs;
            if (e.endHobbs === '' && loc.endHobbs !== '' && loc.endHobbs !== undefined) e.endHobbs = loc.endHobbs;
            if (!e.altitudeFt && loc.altitudeFt) e.altitudeFt = loc.altitudeFt;
            if (!e.fuelBurnRate && loc.fuelBurnRate) e.fuelBurnRate = loc.fuelBurnRate;
            if (!e.depIcao && loc.depIcao) e.depIcao = loc.depIcao;
            if (!e.arrIcao && loc.arrIcao) e.arrIcao = loc.arrIcao;
            if ((!e.fuelStops || !e.fuelStops.length) && loc.fuelStops && loc.fuelStops.length) e.fuelStops = loc.fuelStops;
            state.entries[idx] = e; updated++;
          }
        });
        // Entries that were synced before but no longer exist in the sheet were deleted elsewhere.
        var removed = 0;
        state.entries = state.entries.filter(function (x) {
          if (x.syncedAt && !x.dirty && !remoteIds[x.id]) { removed++; return false; }
          return true;
        });
        sortEntries(); persistEntries(); collectTailsFromEntries(); updateSyncPill(); renderTypeSelect();
        renderBackup();
        syncStatus('Restored from Google Sheet ✓ ' + remote.length + ' rows: ' + added + ' added, ' + updated + ' updated, ' + removed + ' removed' + (kept ? ', ' + kept + ' kept local unsynced edits' : '') + '.', 'ok');
      })
      .catch(function (err) { syncStatus('Pull failed: ' + err.message, 'err'); });
  }

  // ---------------- Apps Script code (for copy button) ----------------
  var scriptCodeCache = null;
  function copyScript() {
    var done = function (code) {
      var fallback = function () {
        var ta = document.createElement('textarea');
        ta.value = code; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); toast('Apps Script code copied'); } catch (e) { toast('Copy failed — open google-apps-script.gs'); }
        document.body.removeChild(ta);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(function () { toast('Apps Script code copied'); }, fallback);
      else fallback();
    };
    if (scriptCodeCache) return done(scriptCodeCache);
    fetch('./google-apps-script.gs').then(function (r) { return r.text(); }).then(function (t) { scriptCodeCache = t; done(t); })
      .catch(function () { toast('Could not load the script. Connect once while online.'); });
  }


  // ---------------- reconciled logbook seed ----------------
  var SEED_URL = './reconciled-seed.json';
  var seedCache = null;
  function fetchSeed() {
    if (seedCache) return Promise.resolve(seedCache);
    return fetch(SEED_URL, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('Could not load the reconciled logbook (' + r.status + ').');
      return r.json();
    }).then(function (data) {
      var list = Array.isArray(data) ? data : (data.entries || []);
      if (!list.length) throw new Error('Reconciled logbook file is empty.');
      seedCache = list;
      return list;
    });
  }
  function seedSignature(list) {
    return list.map(function (e) { return e.id; }).sort().join('|');
  }
  function alreadyLoaded(list) {
    if (state.entries.length !== list.length) return false;
    var have = {};
    state.entries.forEach(function (e) { have[e.id] = e; });
    return list.every(function (raw) {
      var e = have[raw.id];
      if (!e) return false;
      var want = normalizeEntry(raw);
      return Math.abs((e.totalHrs || 0) - want.totalHrs) < 0.05 && Math.abs((e.pic || 0) - want.pic) < 0.05 && Math.abs((e.mtp || 0) - want.mtp) < 0.05 &&
        Math.abs((e.sic || 0) - want.sic) < 0.05 && Math.abs((e.overwaterHrs || 0) - want.overwaterHrs) < 0.05 &&
        Math.abs((e.longLineHrs || 0) - want.longLineHrs) < 0.05 && isFW(e) === isFW(want);
    });
  }
  function applySeed(list) {
    state.entries = list.map(function (raw) {
      var e = normalizeEntry(raw);
      e.dirty = false;
      if (!e.syncedAt) e.syncedAt = 'seed';
      return e;
    });
    state.deleted = [];
    sortEntries();
    persistEntries();
    collectTailsFromEntries();
    if (!state.lastTail && state.entries.length) {
      for (var ti = 0; ti < state.entries.length; ti++) {
        var ct = cleanTail(state.entries[ti].tail);
        if (ct) { state.lastTail = ct; save(LS.lastTail, ct); break; }
      }
    }
    renderTypeSelect();
    renderTailSelect(state.lastTail || undefined);
    if (typeof renderOpsAircraft === 'function') {
      renderOpsAircraft(undefined, opsTail() || state.lastTail || undefined);
      if (typeof loadOpsStartHobbs === 'function') loadOpsStartHobbs();
      if (typeof renderOpsPreview === 'function') renderOpsPreview();
    }
    updateSyncPill();
    updateSeedBanner();
    if (state.view === 'history') renderHistory();
    if (state.view === 'totals') renderTotals();
    if (state.view === 'backup') renderBackup();
  }
  function updateSeedBanner() {
    var b = $('seedBanner');
    if (!b) return;
    b.classList.toggle('hidden', state.entries.length > 0);
  }
  function loadReconciledLogbook(opts) {
    opts = opts || {};
    return fetchSeed().then(function (list) {
      if (alreadyLoaded(list)) {
        if (!opts.silent) toast('Reconciled logbook is already loaded');
        updateSeedBanner();
        return false;
      }
      if (state.entries.length && !opts.skipConfirm) {
        var ok = confirm('Replace the ' + state.entries.length + ' flight' + (state.entries.length === 1 ? '' : 's') + ' on this device with the reconciled logbook (1,721.3 hrs)?');
        if (!ok) return false;
      }
      applySeed(list);
      if (!opts.silent) toast('Reconciled logbook loaded · 1,721.3 hrs');
      return true;
    }).catch(function (err) {
      if (!opts.silent) toast(err.message || 'Could not load the reconciled logbook');
      return false;
    });
  }
  function autoLoadSeedIfEmpty() {
    if (state.entries.length) { updateSeedBanner(); return Promise.resolve(false); }
    return loadReconciledLogbook({ silent: true, skipConfirm: true }).then(function (loaded) {
      updateSeedBanner();
      if (loaded && state.view === 'totals') renderTotals();
      if (loaded && state.view === 'history') renderHistory();
      return loaded;
    });
  }

  // ======================= Split Day Total =======================
  state.logMode = 'single';
  var splitRows = [];
  function setLogMode(mode) {
    state.logMode = mode;
    $('splitPanel').classList.toggle('hidden', mode !== 'split');
    $('flightForm').classList.toggle('splitmode', mode === 'split');
    Array.prototype.forEach.call(document.querySelectorAll('#logModeSwitch .modebtn'), function (b) {
      b.classList.toggle('active', b.dataset.logmode === mode);
    });
    var cap = $('logModeCaption');
    if (cap) cap.textContent = mode === 'split' ? 'One flight split across PIC/SIC or multiple legs/missions.' : 'One flight logged as a single sortie.';
    if (mode === 'split') {
      if (state.editingId) resetForm();
      if (!splitRows.length) { splitRows = [newSplitRow('Ferry'), newSplitRow('Fire')]; }
      renderSplitRows();
    }
  }
  function newSplitRow(kind) { return { kind: kind || 'Fire', hrs: '', bucket: false, tanked: false, hooks: '', drops: '', note: '', role: 'PIC', route: '', start: '', stop: '' }; }
  function renderSplitRows() {
    var html = splitRows.map(function (r, i) {
      var kinds = ['Ferry', 'Fire', 'Maintenance Test Flight', 'Other', 'Recon'].map(function (k) {
        return '<option' + (k === r.kind ? ' selected' : '') + '>' + k + '</option>';
      }).join('');
      var role = r.role === 'SIC' ? 'SIC' : 'PIC';
      return '<div class="card sprow" data-i="' + i + '">' +
        '<div class="sphead"><strong>Leg ' + (i + 1) + '</strong>' +
        (splitRows.length > 1 ? '<button type="button" class="spremove" data-i="' + i + '" aria-label="Remove leg ' + (i + 1) + '">\u00d7</button>' : '') + '</div>' +
        '<div class="grid2">' +
          '<label class="field"><span>Mission</span><select class="spkind" data-i="' + i + '">' + kinds + '</select></label>' +
          '<label class="field"><span>Role</span><select class="sprole" data-i="' + i + '"><option' + (role === 'PIC' ? ' selected' : '') + '>PIC</option><option' + (role === 'SIC' ? ' selected' : '') + '>SIC</option></select></label>' +
        '</div>' +
        '<div class="grid2">' +
          '<label class="field"><span>Start Hobbs <small>(optional)</small></span><input type="number" class="spstart" data-i="' + i + '" inputmode="decimal" step="0.1" min="0" placeholder="0.0" value="' + esc(r.start || '') + '"></label>' +
          '<label class="field"><span>Stop Hobbs <small>(optional)</small></span><input type="number" class="spstop" data-i="' + i + '" inputmode="decimal" step="0.1" min="0" placeholder="0.0" value="' + esc(r.stop || '') + '"></label>' +
        '</div>' +
        '<label class="field"><span>Duration (hrs)</span><input type="number" class="sphrs" data-i="' + i + '" inputmode="decimal" step="0.1" min="0" placeholder="0.0" value="' + esc(r.hrs) + '"></label>' +
        '<label class="field"><span>Route / Mission</span><input type="text" class="sproute" data-i="' + i + '" maxlength="80" placeholder="e.g. KBJC \u2013 FIRE \u2013 KBJC" value="' + esc(r.route || '') + '"></label>' +
        '<label class="field spnotefield"><span>Note / custom sortie</span><input type="text" class="spnote" data-i="' + i + '" maxlength="120" placeholder="' + (r.kind === 'Other' ? 'Describe sortie\u2026' : 'Note / custom sortie (optional)') + '" value="' + esc(r.note || '') + '"></label>' +
        '<div class="missionchecks">' +
          '<label class="missioncheck' + (r.bucket ? ' on' : '') + '"><input type="checkbox" class="spbucket" data-i="' + i + '"' + (r.bucket ? ' checked' : '') + '><span>Long Line / Bucket</span></label>' +
          '<label class="missioncheck' + (r.tanked ? ' on' : '') + '"><input type="checkbox" class="sptanked" data-i="' + i + '"' + (r.tanked ? ' checked' : '') + '><span>Tanked</span></label>' +
        '</div>' +
        '<div class="grid2">' +
          '<label class="field"><span>Total Hooks</span><input type="number" class="sphooks" data-i="' + i + '" inputmode="numeric" step="1" min="0" placeholder="0" value="' + esc(r.hooks) + '"></label>' +
          '<label class="field"><span>Drops</span><input type="number" class="spdrops" data-i="' + i + '" inputmode="numeric" step="1" min="0" placeholder="0" value="' + esc(r.drops) + '"></label>' +
        '</div>' +
        '<button type="button" class="btn small spfill" data-i="' + i + '">Fill Remaining</button>' +
      '</div>';
    }).join('');
    $('spRows').innerHTML = html;
    updateSplitRemain();
  }
  function splitAllocated() {
    return Math.round(splitRows.reduce(function (a, r) { return a + num(r.hrs); }, 0) * 10) / 10;
  }
  function updateSplitRemain() {
    var box = $('spRemain');
    var day = num($('spDayTotal').value);
    var alloc = splitAllocated();
    var rem = Math.round((day - alloc) * 10) / 10;
    box.classList.remove('ok', 'over', 'under');
    var badge = $('spTotalBadge');
    if (badge) badge.innerHTML = 'TOTAL FLIGHT TIME <b>' + fmt(alloc) + '</b> hr';
    if (!(day > 0)) { box.textContent = 'Legs total ' + fmt(alloc) + ' hr. Enter the day total to check the split.'; return rem; }
    if (Math.abs(rem) < 0.05) { box.textContent = '0.0 hrs left \u00b7 all ' + fmt(day) + ' hrs allocated'; box.classList.add('ok'); }
    else if (rem > 0) { box.textContent = fmt(rem) + ' hrs left to allocate (' + fmt(alloc) + ' of ' + fmt(day) + ')'; box.classList.add('under'); }
    else { box.textContent = fmt(-rem) + ' hrs over the day total (' + fmt(alloc) + ' of ' + fmt(day) + ')'; box.classList.add('over'); }
    return rem;
  }
  function onSplitInput(ev) {
    var t = ev.target;
    var i = t.dataset ? +t.dataset.i : NaN;
    if (isNaN(i) || !splitRows[i]) return;
    if (t.classList.contains('sphrs')) { splitRows[i].hrs = t.value; updateSplitRemain(); return; }
    if (t.classList.contains('spstart') || t.classList.contains('spstop')) {
      if (t.classList.contains('spstart')) splitRows[i].start = t.value; else splitRows[i].stop = t.value;
      var a = parseFloat(splitRows[i].start), b = parseFloat(splitRows[i].stop);
      if (isFinite(a) && isFinite(b) && b >= a) {
        splitRows[i].hrs = fmt(b - a);
        var hrsEl = t.closest('.sprow') && t.closest('.sprow').querySelector('.sphrs');
        if (hrsEl) hrsEl.value = splitRows[i].hrs;
      }
      updateSplitRemain();
      return;
    }
    if (t.classList.contains('sprole')) { splitRows[i].role = t.value === 'SIC' ? 'SIC' : 'PIC'; return; }
    if (t.classList.contains('sproute')) { splitRows[i].route = t.value; return; }
    else if (t.classList.contains('spbucket')) {
      splitRows[i].bucket = t.checked;
      renderSplitRows(); return;
    }
    else if (t.classList.contains('sptanked')) {
      splitRows[i].tanked = t.checked;
      renderSplitRows(); return;
    }
    else if (t.classList.contains('sphooks')) splitRows[i].hooks = t.value;
    else if (t.classList.contains('spdrops')) splitRows[i].drops = t.value;
    else if (t.classList.contains('spnote')) { splitRows[i].note = t.value; return; }
    else if (t.classList.contains('spkind')) {
      // Sortie Type never touches the Long Line / Bucket or Tanked checkboxes; those stay under the pilot's control.
      splitRows[i].kind = t.value;
      var noteEl = t.closest('.sprow') && t.closest('.sprow').querySelector('.spnote');
      if (noteEl) noteEl.placeholder = t.value === 'Other' ? 'Describe sortie\u2026' : 'Note / custom sortie (optional)';
    }
    updateSplitRemain();
  }
  function onSplitClick(ev) {
    var b = ev.target.closest('button');
    if (!b) return;
    var i = +b.dataset.i;
    if (b.classList.contains('spremove')) { splitRows.splice(i, 1); renderSplitRows(); }
    else if (b.classList.contains('spfill')) {
      var others = splitRows.reduce(function (a, r, j) { return j === i ? a : a + num(r.hrs); }, 0);
      var rem = Math.round((num($('spDayTotal').value) - others) * 10) / 10;
      if (rem < 0) rem = 0;
      splitRows[i].hrs = rem ? fmt(rem) : '';
      renderSplitRows();
    }
  }
  function saveSplit() {
    var warn = $('spWarn');
    var errs = [];
    var date = $('fDate').value;
    var type = $('fType').value === '__custom' ? '' : $('fType').value;
    var day = num($('spDayTotal').value);
    if (!date) errs.push('Date is required.');
    if (!type) errs.push('Choose an aircraft type.');
    if (!(day > 0)) errs.push('Enter the day total flight time.');
    var used = splitRows.filter(function (r) { return num(r.hrs) > 0; });
    if (used.length < 1) errs.push('Enter flight time for at least one sortie.');
    var rem = Math.round((day - splitAllocated()) * 10) / 10;
    if (day > 0 && Math.abs(rem) >= 0.05) errs.push('Sorties add up to ' + fmt(splitAllocated()) + ' hrs, not the day total of ' + fmt(day) + ' hrs (' + fmt(Math.abs(rem)) + ' hrs ' + (rem > 0 ? 'left' : 'over') + ').');
    if (errs.length) { warn.textContent = errs.join(' '); warn.classList.remove('hidden'); return; }
    warn.classList.add('hidden');
    var fw = $('fFixedWing').checked;
    var tail = formTail();
    var route = $('fRoute').value.trim();
    var n = used.length;
    used.forEach(function (r, i) {
      var hrs = num(r.hrs);
      var bucket = r.bucket ? hrs : 0, tanked = r.tanked ? hrs : 0;
      var note = String(r.note || '').trim();
      var e = normalizeEntry({
        id: uid() + '-' + (i + 1),
        date: date, aircraftType: type, category: fw ? 'Fixed Wing' : 'Rotorcraft', tail: tail, route: String(r.route || '').trim() || route,
        totalHrs: hrs, pic: (fw || r.role === 'SIC') ? 0 : hrs, sic: (!fw && r.role === 'SIC') ? hrs : 0,
        longLine: bucket > 0, longLineHrs: bucket, tankedHrs: tanked, hooks: int(r.hooks), drops: int(r.drops),
        fire: r.kind === 'Fire' || bucket > 0 || tanked > 0 || int(r.drops) > 0,
        remarks: 'Sortie ' + (i + 1) + ' of ' + n + ' \u00b7 ' + r.kind + (note ? ' \u00b7 ' + note : '') + ' \u00b7 day total ' + fmt(day),
        syncedAt: '', dirty: true
      });
      if (r.kind === 'Fire') {
        var ow = halfOverwater(hrs);
        e.overwaterHrs = ow;
        e.overwater = ow > 0;
      }
      if (r.kind === 'Maintenance Test Flight') e.mtp = hrs;
      applyMissionExternalLoad(e);
      state.entries.push(e);
    });
    sortEntries();
    persistEntries();
    rememberTail(tail, true);
    splitRows = [];
    $('spDayTotal').value = '';
    resetForm();
    setLogMode('single');
    updateSyncPill();
    var msg = n + ' sorties saved \u00b7 ' + fmt(day) + ' hrs on ' + date;
    if (syncConfigured() && state.settings.autoSync && navigator.onLine) { toast(msg + ' \u00b7 syncing\u2026'); syncPending(true); }
    else toast(msg + (syncConfigured() ? ' \u00b7 pending sync' : ' \u00b7 saved on this device'));
  }
  // ======================= USFS flight & duty limits =======================
  var USFS_REF = [
    ['Daily flight time', 'Max 8.0 hrs per day. Point-to-point flights (airport to airport, heliport to heliport) with a pilot and co-pilot: max 10.0 hrs. A flight that departs Airport A, works a fire, then goes to Airport B is not point-to-point.', 'B.24(a)(3)'],
    ['"36 in 6"', '36 or more flight hours in any 6 consecutive duty days = off duty the next calendar day for rest; a new 6-day cycle begins after that day off.', 'B.24(a)(4)'],
    ['6-day hard cap', 'Flight time shall not exceed 42.0 hrs in any 6 consecutive days.', 'B.24(a)(4)'],
    ['Duty day', 'Assigned duty of any kind shall not exceed 14 hrs in any 24-hour period. Duty = flight time, ground duty of any kind, and standby or alert.', 'B.24(b)(1), (b)(5)'],
    ['Rest', 'Minimum 10 consecutive hours of rest (off duty) before any assigned duty period.', 'B.24(b)(2)'],
    ['Days off', 'Two calendar days of rest (off duty) during any 14 consecutive days. Days off may be staggered; 12-on/2-off and 12-on/12-off are listed as acceptable schedules.', 'B.24(b)(3)'],
    ['Travel', 'Local travel up to 30 min each way between lodging and work site is not duty; if one-way travel exceeds 30 min, all of that travel counts as duty.', 'B.24(b)(1)'],
    ['What counts', 'All flight time except personal pleasure flying counts, including commuting to/from the Host Base on a duty day. Flight hours run liftoff to touchdown on the aircraft hour meter.', 'B.24(a)(1), (a)(2)'],
    ['Pilot as mechanic', 'Mechanic duties over 2 hrs count as flight hours 1:1 toward flight hour limitations.', 'B.24(e)'],
    ['Relief pilot', 'Relief, additional, or substitute pilots give the helicopter manager a record of all duty and flight hours for the previous 14 days on arrival.', 'B.24(f)']
  ];
  function dayStats(iso) {
    var d = { date: iso, hrs: 0, bucket: 0, tanked: 0, hooks: 0, drops: 0, sorties: 0 };
    state.entries.forEach(function (e) {
      if (e.date !== iso || isFW(e)) return;
      d.hrs += e.totalHrs || 0; d.bucket += e.longLineHrs || 0; d.tanked += e.tankedHrs || 0;
      d.hooks += e.hooks || 0; d.drops += e.drops || 0; d.sorties++;
    });
    d.hrs = Math.round(d.hrs * 10) / 10;
    return d;
  }
  function lastDays(n) {
    var today = todayISO(), out = [];
    for (var i = 0; i < n; i++) out.push(dayStats(shiftISO(today, -i)));
    return out;
  }
  function sumHrs(days) { return Math.round(days.reduce(function (a, d) { return a + d.hrs; }, 0) * 10) / 10; }
  function usfsLimits() {
    var d6 = lastDays(6), d14 = lastDays(14);
    var today = d6[0].hrs;
    var six = sumHrs(d6);
    var dropTomorrow = d6[5].hrs;
    var flown14 = d14.filter(function (d) { return d.hrs > 0; }).length;
    return {
      today: today, todayLeft: Math.round((8 - today) * 10) / 10,
      six: six, sixLeft: Math.round((36 - six) * 10) / 10, sixToCap: Math.round((42 - six) * 10) / 10, dropTomorrow: dropTomorrow,
      sixTomorrowIfNoFly: Math.round((six - dropTomorrow) * 10) / 10,
      flown14: flown14, noFlight14: 14 - flown14, hrs14: sumHrs(d14),
      d6: d6, d14: d14
    };
  }
  function bar(value, limit, status) {
    var pct = Math.max(0, Math.min(100, limit ? (value / limit) * 100 : 0));
    return '<div class="limbar"><div class="limfill ' + status + '" style="width:' + pct.toFixed(1) + '%"></div></div>';
  }
  function shortDate(iso) {
    var p = iso.split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] + ' ' + (+p[1]) + '/' + (+p[2]);
  }
  function dayTable(days) {
    var html = '<thead><tr><th>Date</th><th>Flight Hrs</th><th>Bucket / Tanked</th><th>Hooks</th><th>Drops</th></tr></thead><tbody>';
    var tot = { hrs: 0, bt: 0, hooks: 0, drops: 0 };
    days.forEach(function (d, i) {
      tot.hrs += d.hrs; tot.bt += d.bucket + d.tanked; tot.hooks += d.hooks; tot.drops += d.drops;
      html += '<tr' + (i === 0 ? ' class="todayrow"' : '') + '><td>' + esc(shortDate(d.date)) + (i === 0 ? ' (today)' : '') + '</td><td>' + fmt(d.hrs) + '</td><td>' + fmt(d.bucket + d.tanked) + '</td><td>' + d.hooks + '</td><td>' + d.drops + '</td></tr>';
    });
    html += '<tr class="total"><td>Total</td><td>' + fmt(tot.hrs) + '</td><td>' + fmt(tot.bt) + '</td><td>' + tot.hooks + '</td><td>' + tot.drops + '</td></tr></tbody>';
    return html;
  }
  function renderLimits() {
    if (!$('limitsCards')) return;
    var L = usfsLimits();
    var tStat = L.today > 8 ? 'red' : (L.today >= 6.5 ? 'amber' : 'green');
    var sStat = L.six > 42 ? 'red' : (L.six >= 30 ? 'amber' : 'green');
    var fStat = L.flown14 >= 13 ? 'red' : (L.flown14 === 12 ? 'amber' : 'green');
    var sixNote;
    if (L.six > 42) sixNote = 'Over the 42.0 hr hard cap for 6 consecutive days.';
    else if (L.six >= 36) sixNote = '36.0 reached: next calendar day must be off duty for rest (then a new 6-day cycle begins). Hard cap 42.0.';
    else sixNote = fmt(L.sixLeft) + ' hrs before the 36.0 hr "next day off" trigger \u00b7 ' + fmt(L.sixToCap) + ' hrs before the 42.0 hr hard cap.';
    var html = '';
    html += '<div class="card limcard ' + tStat + '"><div class="limtop"><span class="limlabel">Today\'s Flight Time</span><span class="limstat ' + tStat + '">' + (tStat === 'red' ? 'OVER 8.0' : (tStat === 'amber' ? 'NEAR LIMIT' : 'OK')) + '</span></div>' +
      '<div class="limbig"><span id="limToday">' + fmt(L.today) + '</span> <small>/ 8.0 hrs</small></div>' +
      bar(L.today, 8, tStat) +
      '<div class="limsub">' + (L.todayLeft >= 0 ? fmt(L.todayLeft) + ' hrs remaining today' : fmt(-L.todayLeft) + ' hrs over the daily limit') + ' \u00b7 10.0 hr max only for two-pilot point-to-point flights</div></div>';
    html += '<div class="card limcard ' + sStat + '"><div class="limtop"><span class="limlabel">Rolling 6 Days ("36 in 6")</span><span class="limstat ' + sStat + '">' + (L.six > 42 ? 'OVER 42' : (L.six >= 36 ? 'DAY OFF NEXT' : 'OK')) + '</span></div>' +
      '<div class="limbig"><span id="limSix">' + fmt(L.six) + '</span> <small>/ 36.0 hrs</small></div>' +
      bar(L.six, 36, sStat) +
      '<div class="limsub">' + esc(sixNote) + '</div>' +
      '<div class="limsub">Rolling off tomorrow: <strong>' + fmt(L.dropTomorrow) + ' hrs</strong> (flown ' + esc(shortDate(L.d6[5].date)) + '). With no flying tomorrow the 6-day total would be ' + fmt(L.sixTomorrowIfNoFly) + ' hrs.</div></div>';
    html += '<div class="card limcard ' + fStat + '"><div class="limtop"><span class="limlabel">Rolling 14 Days</span><span class="limstat ' + fStat + '">' + (fStat === 'red' ? 'CHECK DAYS OFF' : 'OK') + '</span></div>' +
      '<div class="limbig"><span id="limFlown14">' + L.flown14 + '</span> <small>days flown / 12 max</small></div>' +
      bar(L.flown14, 12, fStat) +
      '<div class="limsub">' + fmt(L.hrs14) + ' flight hrs in the last 14 days \u00b7 ' + L.noFlight14 + ' day' + (L.noFlight14 === 1 ? '' : 's') + ' with no logged flight.</div>' +
      '<div class="limsub">Rule: 2 calendar days off in any 14 consecutive days. A day with no flight is not automatically a day off, so confirm off-duty days with your duty log.</div></div>';
    $('limitsCards').innerHTML = html;
    $('lim6Table').innerHTML = dayTable(L.d6);
    $('lim14Table').innerHTML = dayTable(L.d14);
    $('limAsOf').textContent = 'Live from your logged flights, as of ' + todayISO() + '. Rotorcraft flight time only.';
    $('limRefTable').innerHTML = '<thead><tr><th>Limit</th><th>Rule</th><th>Ref</th></tr></thead><tbody>' + USFS_REF.map(function (r) {
      return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td><td>' + esc(r[2]) + '</td></tr>';
    }).join('') + '</tbody>';
  }

  // ======================= Start Flight / Live Flight Timer (v26) =======================
  // hlog.flightTimer.v1 = { running, startTime, endTime }. Epoch ms, so screen lock and reloads keep the tally.
  // Saved through load()/save(), so ?demo=1 stores it under the demo. prefix.
  var FLIGHT_TIMER_LS = 'hlog.flightTimer.v1';
  function flightTimerState() {
    var t = load(FLIGHT_TIMER_LS, null) || {};
    return {
      running: !!t.running,
      startTime: +t.startTime || null,
      endTime: +t.endTime || null
    };
  }
  function saveFlightTimer(t) {
    save(FLIGHT_TIMER_LS, {
      running: !!t.running,
      startTime: t.startTime || null,
      endTime: t.endTime || null
    });
  }
  // Wheels-Up time when Start Flight was used; otherwise the older Start Fuel clock.
  function effectiveFlightStartTime() {
    var t = flightTimerState();
    if (t.startTime) return t.startTime;
    var f = fuelState();
    return f.startTime || 0;
  }
  function effectiveFlightElapsedMs() {
    var t = flightTimerState();
    if (t.startTime) {
      var end = (!t.running && t.endTime) ? t.endTime : Date.now();
      return Math.max(0, end - t.startTime);
    }
    return elapsedMs();
  }
  function flightTallyText(ms) {
    var s = Math.floor(Math.max(0, ms) / 1000);
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    if (h > 0) return h + 'h ' + pad(m) + 'm ' + pad(sec) + 's';
    return m + 'm ' + pad(sec) + 's';
  }
  function flightDoneText(ms) {
    var mins = Math.floor(Math.max(0, ms) / 60000);
    var h = Math.floor(mins / 60);
    var m = mins % 60;
    if (h > 0) return h + 'h ' + pad(m) + 'm';
    return m + 'm';
  }
  function flightHrsText(ms) {
    return (Math.round((Math.max(0, ms) / 3600000) * 10) / 10).toFixed(1) + ' hrs';
  }
  function flightTimerHours() {
    var t = flightTimerState();
    if (!t.startTime) return null;
    var ms = effectiveFlightElapsedMs();
    return Math.max(0.1, Math.round((ms / 3600000) * 10) / 10);
  }
  function renderFlightTimer() {
    if (!$('flightTimerCard')) return;
    var t = flightTimerState();
    var idle = !t.startTime;
    var stopped = !!t.startTime && !t.running && !!t.endTime;
    var running = !!t.startTime && !stopped;
    if (typeof renderShutdownControls === 'function') { renderShutdownControls(); renderMatocLimit(); }
    $('ftIdle').classList.toggle('hidden', !idle);
    if ($('ftLandWrap')) $('ftLandWrap').classList.toggle('hidden', idle && !flowState().tookOff);
    $('flightTimerCard').classList.toggle('inflight', running);
    if (typeof renderCockpitStrip === 'function') renderCockpitStrip();
    $('ftRunning').classList.toggle('hidden', !running);
    $('ftStopped').classList.toggle('hidden', !stopped);
    if (running) {
      var ms = Math.max(0, Date.now() - t.startTime);
      $('ftTally').textContent = flightTallyText(ms);
      $('ftHrs').textContent = flightHrsText(ms);
      $('ftWheels').textContent = 'Takeoff ' + clockHM(t.startTime) + ' LCL';
    } else if (stopped) {
      var done = Math.max(0, t.endTime - t.startTime);
      $('ftDone').textContent = 'Flight Complete \u00b7 ' + flightDoneText(done) + ' (' + flightHrsText(done) + ') \u00b7 Takeoff ' + clockHM(t.startTime) + ' \u2192 Land ' + clockHM(t.endTime) + ' LCL';
    }
  }
  function startFlightTimer() {
    var now = Date.now();
    saveFlightTimer({ running: true, startTime: now, endTime: null });
    var f = fuelState();
    f.frozenAt = 0;
    if (f.start === '') saveFuel(f);
    if (f.start !== '') {
      f.startTime = now;
      if (f.checkTime && f.checkTime < now) { f.checkTime = 0; f.current = ''; }
      saveFuel(f);
    }
    if (typeof unlockCockpitAudio === 'function') unlockCockpitAudio();
    if (typeof resetCockpitAlerts === 'function') resetCockpitAlerts(false);
    renderFlightTimer();
    renderFuel();
    if (typeof renderCockpitHud === 'function') renderCockpitHud();
    renderOpsPreviewSafe();
    startFuelTicker();
    if (IS_DEMO) renderDemoStatus();
    toast('Takeoff stamped \u00b7 ' + clockHM(now) + ' LCL');
  }
  function parseTakeoffHHMM(raw) {
    var digits = String(raw || '').replace(/\D/g, '');
    if (digits.length < 3 || digits.length > 4) return { err: 'Enter 24-hr time as HHMM (e.g. 1715 or 0630)' };
    if (digits.length === 3) digits = '0' + digits;
    var h = parseInt(digits.slice(0, 2), 10);
    var m = parseInt(digits.slice(2, 4), 10);
    if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return { err: 'Invalid time \u2014 use 24-hr HHMM (0000\u20132359)' };
    var now = Date.now();
    var d = new Date(now);
    d.setHours(h, m, 0, 0);
    var ts = d.getTime();
    // Midnight rollover: if entered time is >12h ahead of now (e.g. 23:45 entered at 00:15), treat as yesterday.
    if (ts > now + 12 * 3600000) ts -= 24 * 3600000;
    if (ts > now + 60000) return { err: 'Takeoff time is in the future \u2014 check 24-hr HHMM' };
    if (ts > now) ts = now;
    return { ts: ts };
  }
  function setManualTakeoffTime(raw) {
    var parsed = parseTakeoffHHMM(raw);
    if (parsed.err) { toast(parsed.err); return false; }
    var ts = parsed.ts;
    var t = flightTimerState();
    var stopped = !!t.startTime && !t.running && !!t.endTime && ts <= t.endTime;
    saveFlightTimer({ running: !stopped, startTime: ts, endTime: stopped ? t.endTime : null });
    var f = fuelState();
    f.frozenAt = stopped ? (t.endTime || Date.now()) : 0;
    if (f.start === '') saveFuel(f);
    if (f.start !== '') {
      f.startTime = ts;
      if (f.checkTime && f.checkTime < ts) { f.checkTime = 0; f.current = ''; }
      saveFuel(f);
    }
    if (typeof unlockCockpitAudio === 'function') unlockCockpitAudio();
    if (typeof resetCockpitAlerts === 'function') resetCockpitAlerts(false);
    renderFlightTimer();
    renderFuel();
    if (typeof renderCockpitHud === 'function') renderCockpitHud();
    if (typeof checkCockpitAlerts === 'function') checkCockpitAlerts();
    renderOpsPreviewSafe();
    startFuelTicker();
    if (IS_DEMO) renderDemoStatus();
    toast('Takeoff time set \u00b7 ' + clockHM(ts) + ' LCL');
    return true;
  }
  function endFlightTimer() {
    var t = flightTimerState();
    if (!t.startTime || !t.running) return;
    t.running = false;
    t.endTime = Date.now();
    saveFlightTimer(t);
    freezeFuelClock(t.endTime);
    renderFlightTimer();
    if (typeof renderCockpitHud === 'function') renderCockpitHud();
    renderOpsPreviewSafe();
    toast('Flight ended \u00b7 ' + flightDoneText(t.endTime - t.startTime));
  }
  function resumeFlightTimer() {
    var t = flightTimerState();
    if (!t.startTime) return;
    thawFuelClock(Date.now());
    t.running = true;
    t.endTime = null;
    saveFlightTimer(t);
    renderFlightTimer();
    toast('Flight timer resumed');
  }
  function resetFlightTimer(silent) {
    saveFlightTimer({ running: false, startTime: null, endTime: null });
    freezeFuelClock(Date.now());
    if (typeof resetCockpitAlerts === 'function') resetCockpitAlerts(false);
    renderFlightTimer();
    if (typeof renderCockpitHud === 'function') renderCockpitHud();
    renderOpsPreviewSafe();
    if (!silent) toast('Flight timer reset \u00b7 tap START FLIGHT');
  }
  function initFlightTimer() {
    if (!$('flightTimerCard')) return;
    $('ftStartBtn').addEventListener('click', startFlightTimer);
    if ($('ftSetTakeoffBtn')) $('ftSetTakeoffBtn').addEventListener('click', function () { openKeypad('takeoff'); });
    if ($('ftEditTakeoffBtn')) $('ftEditTakeoffBtn').addEventListener('click', function () { openKeypad('takeoff'); });
    if ($('ftEditStoppedBtn')) $('ftEditStoppedBtn').addEventListener('click', function () { openKeypad('takeoff'); });
    // v34: the timer card's End Flight = SHUTDOWN (stops clock, counts the landing, post-shutdown FUEL?).
    if ($('ftEndBtn')) $('ftEndBtn').addEventListener('click', function () { if ($('shutdownBtn')) onShutdownTap(); else endFlightTimer(); });
    $('ftResetBtn').addEventListener('click', function () {
      if (flightTimerState().startTime && !confirm('Reset Flight Timer? This clears the active flight clock.')) return;
      resetFlightTimer(false);
    });
    $('ftResumeBtn').addEventListener('click', resumeFlightTimer);
    $('ftNewBtn').addEventListener('click', function () {
      if (flightTimerState().startTime && !confirm('Start a new flight? This clears the completed flight timer.')) return;
      resetFlightTimer(false);
    });
    renderFlightTimer();
  }

  // ======================= Instant Fuel Check (internal UTC clock) =======================
  // hlog.fuelCheck.v2 = { start, startTime, current, checkTime, reserve }
  // startTime / checkTime are Date.now() epoch ms (UTC), so screen lock and time-zone changes never skew elapsed time.
  var FUEL_LS = { check: 'hlog.fuelCheck.v2', prefs: 'hlog.fuelPrefs.v1' };
  var fuelTick = null;
  function fuelState() {
    var f = load(FUEL_LS.check, null) || {};
    return {
      start: f.start === undefined || f.start === null ? '' : String(f.start),
      startTime: +f.startTime || 0,
      current: f.current === undefined || f.current === null ? '' : String(f.current),
      checkTime: +f.checkTime || 0,
      rtbMin: f.rtbMin === undefined || f.rtbMin === null ? '' : String(f.rtbMin),
      // v36.7: when the live fuel clock was frozen on landing / shutdown (0 = not frozen).
      frozenAt: +f.frozenAt || 0
    };
  }
  function saveFuel(f) { save(FUEL_LS.check, f); }
  function hm(hours) {
    if (!isFinite(hours) || hours < 0) return '\u2014';
    var mins = Math.floor(hours * 60 + 1e-6);
    return Math.floor(mins / 60) + 'h ' + pad(mins % 60) + 'm';
  }
  // v36.7: live fuel burn only runs while a flight is airborne (TAKEOFF pressed, flight timer running,
  // not shut down). On the ground (before TAKEOFF, after SHUTDOWN / End Flight, after logging, or a fresh
  // open with no active flight) the fuel clock is frozen, so parked time is never counted as fuel burned.
  function fuelAirborne() {
    var t = flightTimerState();
    if (!t.startTime || !t.running) return false;
    try { if (flowState().shutdown) return false; } catch (e) {}
    return true;
  }
  // Moment the fuel clock is read at: now when airborne; otherwise the freeze stamp, the landing time,
  // or (stale pre-v36.7 data with no active flight) the last fuel check.
  function fuelClockNow(f) {
    f = f || fuelState();
    if (fuelAirborne()) return Date.now();
    var at = f.frozenAt || 0;
    if (!at) { var t = flightTimerState(); if (t.endTime && !t.running) at = t.endTime; }
    if (!at) at = f.checkTime || f.startTime || Date.now();
    if (f.checkTime && at < f.checkTime) at = f.checkTime;
    if (f.startTime && at < f.startTime) at = f.startTime;
    return at;
  }
  // Freeze the live fuel clock (SHUTDOWN / End Flight / Reset / logging a flight).
  function freezeFuelClock(at) {
    var f = fuelState();
    if (f.frozenAt) return;
    f.frozenAt = at || Date.now();
    saveFuel(f);
  }
  // Resume a frozen fuel clock without counting time spent parked on the ground.
  function thawFuelClock(now) {
    now = now || Date.now();
    var f = fuelState();
    if (!f.startTime && !f.checkTime) return;
    var at = fuelClockNow(f);
    var gap = Math.max(0, now - at);
    if (gap > 0) {
      if (f.startTime) f.startTime += gap;
      if (f.checkTime) f.checkTime += gap;
    }
    f.frozenAt = 0;
    saveFuel(f);
  }
  function elapsedMs(f) {
    f = f || fuelState();
    return f.startTime ? Math.max(0, fuelClockNow(f) - f.startTime) : 0;
  }
  function timerElapsedMs() { return elapsedMs(); }
  function clockHM(ms) {
    try { var d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); } catch (e) { return ''; }
  }
  function numOrNaN(v) { return v === '' || v === null || v === undefined ? NaN : parseFloat(v); }
  // Burn-rate computation from the last Current Fuel check.
  function fuelCalc() {
    var f = fuelState();
    var start = numOrNaN(f.start), cur = numOrNaN(f.current);
    var out = { f: f, ok: false, msg: '', start: start, cur: cur };
    if (!f.startTime || isNaN(start)) { out.msg = 'Tap START FUEL to begin.'; return out; }
    if (!f.checkTime || isNaN(cur)) { out.msg = 'Tap CURRENT FUEL anytime to check burn rate.'; return out; }
    var mins = Math.max(0, f.checkTime - f.startTime) / 60000;
    out.mins = mins;
    out.burned = start - cur;
    if (out.burned < 0) { out.msg = 'Current fuel is higher than Start Fuel. Check the reading or tap Refuel / Reset.'; return out; }
    if (out.burned === 0) { out.msg = 'No fuel burned yet between Start Fuel and Current Fuel.'; return out; }
    if (mins < 1) { out.msg = 'Less than 1 minute since Start Fuel \u2014 check again shortly.'; return out; }
    out.rate = out.burned / (mins / 60);
    // v33: true 450 lb reserve floor. Usable fuel = current fuel - 450 lbs.
    var rsv = reserveLbs();
    out.companyFloor = rsv;
    out.timeReserveLbs = rsv;
    out.reserve = rsv;
    out.floorGoverns = true;
    // Live countdown: subtract time passed since the last check.
    var sinceCheckHrs = Math.max(0, fuelClockNow(f) - f.checkTime) / 3600000;
    out.live = fuelAirborne();
    out.endure = cur / out.rate - sinceCheckHrs;
    out.toRes = (cur - out.reserve) / out.rate - sinceCheckHrs;
    out.ok = true;
    return out;
  }
  function startFuelTicker() {
    if (fuelTick) clearInterval(fuelTick);
    fuelTick = setInterval(function () {
      var hasActive = state.view === 'fuel' || state.view === 'gps' || flightTimerState().running || (typeof cockpitAlarmState === 'function' && cockpitAlarmState() && !cockpitAlarmState().fired);
      if (!hasActive) return;
      if (state.view === 'fuel') {
        renderFuel();
        renderFlightTimer();
      }
      if (typeof renderCockpitHud === 'function') renderCockpitHud();
      if (typeof checkCockpitAlerts === 'function') checkCockpitAlerts();
      if (typeof updateActiveAlertModalClock === 'function') updateActiveAlertModalClock();
    }, 1000);
  }
  function renderFuelTiles() {
    var f = fuelState();
    $('fbStart').value = f.start; $('fbEnd').value = f.current;
    if ($('fbRtbMin')) $('fbRtbMin').value = f.rtbMin;

    $('fbStartDisp').textContent = f.start === '' ? '\u2014' : Math.round(+f.start).toLocaleString();
    $('fbEndDisp').textContent = f.current === '' ? '\u2014' : Math.round(+f.current).toLocaleString();
    if ($('fbRtbDisp')) {
      $('fbRtbDisp').textContent = f.rtbMin === '' ? '\u2014' : String(Math.round(+f.rtbMin));
      $('fbRtbTile').classList.toggle('set', f.rtbMin !== '');
    }
    $('fbStartTile').classList.toggle('set', f.start !== '');
    $('fbEndTile').classList.toggle('set', f.current !== '');
  }
  function renderFuel() {
    if (!$('fbOut')) return;
    renderFuelTiles();
    var c = fuelCalc();
    var f = c.f;
    var set = function (id, v) { $(id).textContent = v; };
    var badge = $('fbElapsedBadge');
    var airborne = fuelAirborne();
    if (f.startTime) {
      var el = elapsedMs(f);
      badge.textContent = airborne ? ('Elapsed: ' + hm(el / 3600000) + ' \u00b7 since ' + clockHM(f.startTime))
        : ('ON GROUND \u00b7 fuel clock frozen' + (el > 0 ? ' at ' + hm(el / 3600000) : ''));
      badge.classList.toggle('live', airborne);
    } else { badge.textContent = airborne ? 'Not started' : 'ON GROUND \u00b7 not airborne'; badge.classList.remove('live'); }
    var box = $('fbReserveBox');
    box.classList.remove('st-green', 'st-amber', 'st-red');
    if (!c.ok) {
      set('fbRate', '\u2014'); set('fbRateMin', 'lbs/hr'); set('fbEndure', '\u2014'); set('fbToReserve', '\u2014');
      set('fbReserveNote', reserveLabelText());
      renderRtb(c);
      $('fbBurned').textContent = (!isNaN(c.burned) && f.checkTime) ? Math.round(c.burned).toLocaleString() + ' lbs' : '\u2014';
      $('fbCheckStamp').textContent = f.checkTime ? 'Checked ' + clockHM(f.checkTime) : '';
      $('fbMsg').textContent = c.msg;
      $('fbMsg').classList.remove('warn');
      renderOpsPreviewSafe();
      return;
    }
    set('fbRate', Math.round(c.rate).toLocaleString());
    set('fbRateMin', 'lbs/hr \u00b7 ' + (Math.round(c.rate / 60 * 10) / 10).toFixed(1) + ' lbs/min');
    set('fbEndure', c.endure <= 0 ? '0h 00m' : hm(c.endure));
    set('fbToReserve', c.toRes <= 0 ? '0h 00m' : hm(c.toRes));
    set('fbReserveNote', reserveLabelText() + (airborne ? ' \u00b7 live' : ' \u00b7 planned'));
    renderRtb(c);
    if (!airborne) { /* v36.7: on the ground, planning numbers only, no red/amber fuel warning */ }
    else if (c.toRes <= 0 || c.toRes < 10 / 60) box.classList.add('st-red');
    else if (c.toRes < 0.5) box.classList.add('st-amber');
    else box.classList.add('st-green');
    $('fbBurned').textContent = Math.round(c.burned).toLocaleString() + ' lbs in ' + Math.round(c.mins) + 'm';
    $('fbCheckStamp').textContent = 'Checked ' + clockHM(f.checkTime);
    if (!airborne) {
      $('fbMsg').textContent = 'ON GROUND \u00b7 Planned endurance ' + (c.toRes <= 0 ? '0h 00m' : hm(c.toRes)) + ' to ' + reserveLabelText() + ' \u2014 live burn starts on TAKEOFF';
      $('fbMsg').classList.remove('warn');
    } else {
      $('fbMsg').textContent = c.toRes <= 0 ? 'AT OR BELOW RESERVE FUEL.' : (c.msg || '');
      $('fbMsg').classList.toggle('warn', c.toRes <= 0);
    }
    if (typeof renderCockpitHud === 'function') renderCockpitHud();
    if (typeof checkCockpitAlerts === 'function') checkCockpitAlerts();
    renderOpsPreviewSafe();
  }
  function renderOpsPreviewSafe() { if (typeof renderOpsPreview === 'function' && $('opsPreview')) renderOpsPreview(); }
  function setStartFuel(v) {
    var f = fuelState();
    f.start = v;
    // First SET starts the clock. Correcting Start Fuel later keeps the original clock; Refuel / Reset starts a new cycle.
    if (!f.startTime) f.startTime = effectiveFlightStartTime() || Date.now();
    saveFuel(f); renderFuel();
  }
  function setCurrentFuel(v) {
    var f = fuelState();
    if (!f.startTime || f.start === '') { toast('Set START FUEL first'); return; }
    f.current = v; f.checkTime = Date.now();
    saveFuel(f); renderFuel();
  }
  function setRtbMin(v) {
    var f = fuelState();
    f.rtbMin = v === '' ? '' : String(Math.max(0, Math.round(parseFloat(v)) || 0));
    saveFuel(f); renderFuel();
  }
  function useElapsedForRtb() {
    var start = effectiveFlightStartTime();
    if (!start) { toast('Tap START FLIGHT first'); return false; }
    var m = Math.max(1, Math.round(effectiveFlightElapsedMs() / 60000));
    setRtbMin(String(m));
    toast('RTB time = elapsed ' + m + ' min');
    return true;
  }

  // ======================= Air Attack / RTB: Bingo Fuel, On Station, Bug-Out (v16) =======================
  // USFS MATOC B.15(b)(14), p. 61 requires the 14 CFR 91 VFR 20-minute reserve. Matt plans to land with 30 minutes
  // as a safe margin, and never below the 400 lb company minimum fuel. Both are constants so they are easy to change.
  // v36: customizable fuel reserve check. Default 450 lb (UH-60 / Black Hawk). Per-aircraft/pilot setting in lbs.
  var RESERVE_LS = 'hlog.fuelReserve.v36';
  var DEFAULT_RESERVE_LBS = 450;
  function reserveLbs() {
    var v = load(RESERVE_LS, null);
    if (v && typeof v === 'object') v = v.lbs;
    var n = parseFloat(v);
    if (!isFinite(n) || n < 0 || n > 9999) return DEFAULT_RESERVE_LBS;
    return Math.round(n);
  }
  function setReserveLbs(v) {
    var n = parseFloat(v);
    if (!isFinite(n) || n < 0 || n > 9999) return false;
    save(RESERVE_LS, { lbs: Math.round(n), updatedAt: nowISO() });
    renderReserveSetting();
    renderFuel();
    return true;
  }
  function reserveLabelText() { return reserveLbs().toLocaleString() + ' lb reserve'; }
  var RESERVE_LBS = DEFAULT_RESERVE_LBS;
  var DEFAULT_COMPANY_MIN_FUEL_LBS = DEFAULT_RESERVE_LBS;
  var RESERVE_LABEL = '450 lb reserve';
  function renderReserveSetting() {
    var lbs = reserveLbs();
    if ($('fbReserveSetInput') && document.activeElement !== $('fbReserveSetInput')) $('fbReserveSetInput').value = String(lbs);
    Array.prototype.forEach.call(document.querySelectorAll('[data-reserve-preset]'), function (b) {
      b.classList.toggle('active', +b.dataset.reservePreset === lbs);
      b.setAttribute('aria-pressed', +b.dataset.reservePreset === lbs ? 'true' : 'false');
    });
    if ($('fbReserveSetNote')) $('fbReserveSetNote').textContent = 'Reserve check: ' + lbs.toLocaleString() + ' lb' + (lbs === DEFAULT_RESERVE_LBS ? ' (default)' : '');
    var t = $('fbReserveTitle'); if (t) t.textContent = 'Time to ' + lbs.toLocaleString() + ' lbs';
  }
  function initReserveSetting() {
    if (!$('fbReserveSetInput')) return;
    renderReserveSetting();
    $('fbReserveSetInput').addEventListener('change', function () {
      if (!setReserveLbs(this.value)) { toast('Enter reserve in lbs (0\u20139,999)'); renderReserveSetting(); }
      else toast('Fuel reserve check set to ' + reserveLbs().toLocaleString() + ' lb');
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-reserve-preset]'), function (b) {
      b.addEventListener('click', function () { setReserveLbs(b.dataset.reservePreset); toast('Fuel reserve check set to ' + reserveLbs().toLocaleString() + ' lb'); });
    });
  }
  function stationFmt(mins) {
    var m = Math.round(mins);
    if (m < 60) return m + 'm';
    return Math.floor(m / 60) + 'h ' + pad(m % 60) + 'm';
  }
  function local12(d) {
    var h = d.getHours(), ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12; if (h === 0) h = 12;
    return h + ':' + pad(d.getMinutes()) + ' ' + ap;
  }
  // Pure RTB math from a fuelCalc() result (exposed on window.HLog for checks).
  function rtbCalc(c, now) {
    // v36.7: on the ground, read the fuel clock at the frozen moment, not wall-clock now.
    if (!now && !fuelAirborne()) now = fuelClockNow(c.f);
    now = now || Date.now();
    var f = c.f;
    var out = { ready: false, rtbSet: f.rtbMin !== '' };
    if (!c.ok) return out;
    var rate = c.rate;
    out.rate = rate;
    out.companyFloor = c.companyFloor;
    out.timeReserveLbs = c.timeReserveLbs;
    out.effectiveReserveLbs = c.reserve;
    out.floorGoverns = c.floorGoverns;
    out.liveCurrentLbs = Math.max(0, c.cur - (Math.max(0, now - f.checkTime) / 3600000) * rate);
    // v33: with no RTB time set, Bug-Out = the live moment fuel reaches the 450 lb reserve.
    if (!out.rtbSet) {
      out.rtbMin = 0;
      out.rtbFuelLbs = 0;
      out.bingoFuelLbs = out.effectiveReserveLbs;
      out.timeOnStationMin = Math.max(0, ((out.liveCurrentLbs - out.bingoFuelLbs) / rate) * 60);
      out.bugOutTs = now + out.timeOnStationMin * 60000;
      out.reserveOnly = true;
      out.ready = true;
      return out;
    }
    out.rtbMin = Math.max(0, numOrNaN(f.rtbMin) || 0);
    out.rtbFuelLbs = Math.ceil((out.rtbMin / 60) * rate - 1e-9);
    out.bingoFuelLbs = out.effectiveReserveLbs + out.rtbFuelLbs;
    out.timeOnStationMin = Math.max(0, ((out.liveCurrentLbs - out.bingoFuelLbs) / rate) * 60);
    out.bugOutTs = now + out.timeOnStationMin * 60000;
    out.ready = true;
    return out;
  }
  function renderRtb(c) {
    if (!$('rtbStrip')) return;
    var r = rtbCalc(c);
    var ground = !fuelAirborne();
    var tag = $('fbReserveTag');
    var box = $('fbStationBox');
    box.classList.remove('st-green', 'st-amber', 'st-red');
    $('fbBingoBox').classList.remove('bingo-now');
    tag.textContent = reserveLabelText();
    if (!r.ready || r.reserveOnly) {
      $('fbBingo').textContent = '\u2014';
      $('fbBingoNote').textContent = c.ok && !r.rtbSet ? 'set RTB time' : 'lbs';
      $('fbStation').textContent = '\u2014';
      $('fbStationNote').textContent = 'time left';
      if (r.reserveOnly && ground) {
        $('fbBugOut').textContent = stationFmt(r.timeOnStationMin);
        $('fbBugOutNote').textContent = 'planned · to ' + reserveLbs().toLocaleString() + ' lbs';
      } else if (r.reserveOnly) {
        $('fbBugOut').textContent = clockHM(r.bugOutTs);
        $('fbBugOutNote').textContent = ground ? ('planned \u00b7 to ' + reserveLbs().toLocaleString() + ' lbs') : (r.timeOnStationMin <= 0 ? 'AT ' + reserveLbs().toLocaleString() + ' lbs' : 'LCL \u00b7 to ' + reserveLbs().toLocaleString() + ' lbs');
      } else {
      $('fbBugOut').textContent = '\u2014';
      $('fbBugOutNote').textContent = 'LCL';
      }
      return;
    }
    $('fbBingo').textContent = r.bingoFuelLbs.toLocaleString();
    $('fbBingoNote').textContent = 'lbs \u00b7 RTB ' + r.rtbFuelLbs.toLocaleString() + ' + rsv ' + r.effectiveReserveLbs.toLocaleString();
    var bingo = r.timeOnStationMin <= 0;
    if (bingo && !ground) {
      $('fbStation').innerHTML = 'BINGO<br>NOW';
      box.classList.add('st-red');
      $('fbBingoBox').classList.add('bingo-now');
      $('fbStationNote').textContent = 'turn for base';
    } else if (ground) {
      $('fbStation').textContent = stationFmt(r.timeOnStationMin);
      $('fbStationNote').textContent = 'planned';
    } else {
      $('fbStation').textContent = stationFmt(r.timeOnStationMin);
      if (r.timeOnStationMin <= 5) box.classList.add('st-red');
      else if (r.timeOnStationMin <= 20) box.classList.add('st-amber');
      else box.classList.add('st-green');
      $('fbStationNote').textContent = 'time left';
    }
    if (ground) {
      // v36.7: on the ground show planned time on station, not a clock time anchored to a frozen moment.
      $('fbBugOut').textContent = stationFmt(r.timeOnStationMin);
      $('fbBugOutNote').textContent = 'planned · live on TAKEOFF';
      return;
    }
    var d = new Date(r.bugOutTs);
    $('fbBugOut').textContent = clockHM(r.bugOutTs);
    $('fbBugOutNote').textContent = 'LCL \u00b7 ' + local12(d);
  }
  function refuelReset() {
    var f = fuelState();
    if ((f.start !== '' || f.startTime) && !confirm('Refuel / Reset: clear Start Fuel, Current Fuel and the clock for the next fuel cycle?')) return;
    saveFuel({ start: '', startTime: 0, current: '', checkTime: 0, rtbMin: f.rtbMin });
    if (typeof resetCockpitAlerts === 'function') resetCockpitAlerts(false);
    $('fbMsg').classList.remove('warn');
    renderFuel();
    if (typeof renderCockpitHud === 'function') renderCockpitHud();
    toast('Fuel check reset \u00b7 tap START FUEL');
  }
  function initFuel() {
    if (!$('fuelCheckCard')) return;
    // Carry over any values saved by the old timer/wheel calculator.
    if (!load(FUEL_LS.check, null)) {
      var p = load(FUEL_LS.prefs, null);
      if (p) saveFuel({ start: '', startTime: 0, current: '', checkTime: 0, rtbMin: '' });
    }
    $('fbRefuelBtn').addEventListener('click', refuelReset);
    if ($('fbRtbElapsedBtn')) $('fbRtbElapsedBtn').addEventListener('click', useElapsedForRtb);
    if ($('kpElapsedBtn')) $('kpElapsedBtn').addEventListener('click', function () { if (useElapsedForRtb()) closeKeypad(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { renderFuel(); renderFlightTimer(); } });
    renderFuel();
  }

  // ======================= Cockpit numeric keypad =======================
  var KP_FIELDS = {
    start: { label: 'START FUEL (LBS)', input: 'fbStart', decimal: false },
    current: { label: 'CURRENT FUEL (LBS)', input: 'fbEnd', decimal: false },
    rtb: { label: 'RTB / TIME TO FIRE (MIN)', input: 'fbRtbMin', decimal: false },
    hobbsStart: { label: 'START HOBBS', input: 'opsHobbsStart', decimal: true },
    hobbsEnd: { label: 'END HOBBS', input: 'opsHobbsEnd', decimal: true },
    alt: { label: 'ALTITUDE (FT)', input: 'fbAlt', decimal: false },
    takeoff: { label: 'TAKEOFF TIME (24H HHMM)', input: null, decimal: false, time24: true },
    fuelGal: { label: 'GALLONS TAKEN', input: null, decimal: true }
  };
  var kp = { field: null, buf: '', fresh: true };
  function kpRender() {
    var def = KP_FIELDS[kp.field];
    if (def && def.time24) {
      if (kp.buf === '') { $('kpValue').textContent = 'HH:MM'; return; }
      var d = kp.buf.replace(/\D/g, '').slice(0, 4);
      $('kpValue').textContent = d.length > 2 ? (d.slice(0, 2) + ':' + d.slice(2)) : d;
      return;
    }
    $('kpValue').textContent = kp.buf === '' ? '\u2014' : kp.buf;
  }
  function openKeypad(field) {
    var def = KP_FIELDS[field];
    if (!def || !$('cockpitPad')) return;
    kp.field = field; kp.fresh = true;
    var v = def.input ? $(def.input).value : '';
    if (field === 'start' || field === 'current' || field === 'rtb') {
      var fs = fuelState();
      v = field === 'start' ? fs.start : field === 'current' ? fs.current : fs.rtbMin;
    } else if (field === 'fuelGal') {
      v = fuelBug.gallons;
    } else if (field === 'takeoff') {
      var ft = flightTimerState();
      v = ft.startTime ? clockHM(ft.startTime).replace(':', '') : '';
    }
    var eb = $('kpElapsedBtn');
    if (eb) {
      eb.classList.toggle('hidden', field !== 'rtb');
      var fst = fuelState();
      $('kpElapsedVal').textContent = effectiveFlightStartTime() ? '(' + Math.max(1, Math.round(effectiveFlightElapsedMs() / 60000)) + ' MIN)' : '';
    }
    kp.buf = v === '' || v === undefined ? '' : String(v);
    $('kpLabel').textContent = def.label;
    $('kpSet').textContent = field === 'current' ? 'CHECK' : 'SET';
    kpRender();
    $('cockpitPad').classList.remove('hidden');
    document.body.classList.add('kpopen');
  }
  function closeKeypad() {
    $('cockpitPad').classList.add('hidden');
    document.body.classList.remove('kpopen');
    kp.field = null;
  }
  function kpKey(k) {
    var def = KP_FIELDS[kp.field];
    if (!def) return;
    if (k === 'back') { kp.buf = kp.fresh ? '' : kp.buf.slice(0, -1); kp.fresh = false; kpRender(); return; }
    if (kp.fresh) { kp.buf = ''; kp.fresh = false; }
    if (k === '.') {
      if (!def.decimal || kp.buf.indexOf('.') >= 0) return;
      kp.buf = (kp.buf === '' ? '0' : kp.buf) + '.';
    } else {
      if (def.time24) {
        if (kp.buf.length >= 4) return;
        kp.buf += k;
      } else {
        if (kp.buf.replace('.', '').length >= 7) return;
        if (kp.buf === '0') kp.buf = '';
        kp.buf += k;
      }
    }
    kpRender();
    if (navigator.vibrate) { try { navigator.vibrate(15); } catch (e) {} }
  }
  function kpCommit() {
    var field = kp.field, def = KP_FIELDS[field];
    if (!def) return;
    var v = kp.buf;
    if (v.charAt(v.length - 1) === '.') v = v.slice(0, -1);
    if (v !== '' && isNaN(parseFloat(v))) v = '';
    if (field === 'fuelGal') {
      fuelBug.gallons = v === '' ? '' : String(Math.round(parseFloat(v) * 10) / 10);
      closeKeypad();
      renderFuelBug();
      return;
    }
    if (field === 'takeoff') {
      if (!setManualTakeoffTime(kp.buf)) return;
      onTakeoffGps();
      closeKeypad();
      return;
    }
    if (field === 'start') {
      if (v === '') { toast('Enter Start Fuel'); return; }
      setStartFuel(String(Math.round(parseFloat(v))));
    } else if (field === 'current') {
      if (v === '') { toast('Enter Current Fuel'); return; }
      setCurrentFuel(String(Math.round(parseFloat(v))));
    } else if (field === 'rtb') {
      setRtbMin(v === '' ? '' : String(Math.round(parseFloat(v))));
    } else if (field === 'hobbsStart') {
      var hs = $('opsHobbsStart');
      hs.value = v === '' ? '' : hobbsStr(hobbsVal(v));
      hs.dispatchEvent(new Event('input')); hs.dispatchEvent(new Event('change'));
      // v30: entering Starting Hobbs confirms that checklist item (same as Ending Hobbs), so Pre-Flight reaches 8/8 and collapses.
      if (hs.value !== '' && typeof checkItem === 'function') checkItem('startHobbs');
    } else if (field === 'hobbsEnd') {
      var he = $('opsHobbsEnd');
      he.value = v === '' ? '' : hobbsStr(hobbsVal(v));
      he.dispatchEvent(new Event('input'));
      if (typeof onEndHobbsSet === 'function') onEndHobbsSet();
    } else if (field === 'alt') {
      var al = $('fbAlt');
      al.value = v === '' ? '' : String(Math.round(parseFloat(v)));
      al.dispatchEvent(new Event('input'));
    }
    closeKeypad();
    renderOpsTiles();
    renderFuel();
  }
  function renderOpsTiles() {
    if (!$('opsHobbsStartDisp')) return;
    var s = $('opsHobbsStart').value, e = $('opsHobbsEnd').value, a = $('fbAlt').value;
    $('opsHobbsStartDisp').textContent = s === '' ? '\u2014' : hobbsStr(hobbsVal(s));
    $('opsHobbsEndDisp').textContent = e === '' ? '\u2014' : hobbsStr(hobbsVal(e));
    if ($('fbAltDisp')) $('fbAltDisp').textContent = a === '' ? '\u2014' : Math.round(+a).toLocaleString();
  }
  function initKeypad() {
    if (!$('cockpitPad')) return;
    Array.prototype.forEach.call(document.querySelectorAll('[data-kp]'), function (b) {
      b.addEventListener('click', function (ev) { ev.preventDefault(); openKeypad(b.dataset.kp); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('#cockpitPad .kpkey'), function (b) {
      b.addEventListener('click', function () { kpKey(b.dataset.k); });
    });
    $('kpClear').addEventListener('click', function () { kp.buf = ''; kp.fresh = false; kpRender(); });
    $('kpCancel').addEventListener('click', closeKeypad);
    $('kpSet').addEventListener('click', kpCommit);
    $('cockpitPad').addEventListener('click', function (ev) { if (ev.target === $('cockpitPad')) closeKeypad(); });
    document.addEventListener('keydown', function (ev) {
      if (!kp.field) return;
      if (/^[0-9.]$/.test(ev.key)) kpKey(ev.key);
      else if (ev.key === 'Backspace') kpKey('back');
      else if (ev.key === 'Enter') kpCommit();
      else if (ev.key === 'Escape') closeKeypad();
    });
  }

  // One-time baseline update: ensure reconciled carry-over hours (Overwater 40.0,
  // Vertical Reference 6.4, External Load 150.0, SIC 153.0) and civilian fire 50%
  // Overwater hours (41 fire flights, ferries excluded -> 134.6 total Overwater)
  // are backfilled on devices that already had an older localStorage seed loaded.
  var CIV_FIRE_OW_50 = {"CIV-P2-R2":3.2,"CIV-P2-R3":2.2,"CIV-P2-R4":3.3,"CIV-P2-R5":3.0,"CIV-P2-R6":0.4,"CIV-P2-R7":3.1,"CIV-P2-R8":3.5,"CIV-P2-R9":1.0,"CIV-P2-R10":0.9,"CIV-P3-R1":2.1,"CIV-P3-R2":2.6,"CIV-P3-R3":1.1,"CIV-P3-R4":3.7,"CIV-P3-R5":3.5,"CIV-P3-R6":3.5,"CIV-P3-R7":1.1,"CIV-P3-R8":1.1,"CIV-P3-R9":3.0,"CIV-P3-R10":3.9,"CIV-P4-R3":2.0,"CIV-P4-R4":2.0,"CIV-P4-R5":1.1,"CIV-P4-R7":1.7,"CIV-P5-R8":1.1,"CIV-P5-R9":4.0,"CIV-P5-R10":1.0,"CIV-P5-R12":2.1,"CIV-P6-R3":1.2,"CIV-P6-R4":3.0,"CIV-P6-R5":3.2,"CIV-P6-R6":3.4,"CIV-P6-R7":2.2,"CIV-P6-R8":3.2,"CIV-P6-R9":2.1,"CIV-P6-R10":3.0,"CIV-P6-R11":4.0,"CIV-P6-R12":0.4,"CIV-P6-R13":2.8,"CIV-P7-R1":2.2,"CIV-P7-R2":1.1,"CIV-P7-R3":1.6};
  function migrateExternalLoadBaseline() {
    var changed = false;
    state.entries.forEach(function (e) {
      if (e.id === 'MIL-BASE-UH60') {
        if (!((e.overwaterHrs || 0) >= 40)) {
          e.overwaterHrs = 40; e.overwater = true; e.dirty = true; changed = true;
        }
        if (!((e.longLineHrs || 0) >= 6.4)) {
          e.longLineHrs = 6.4; e.longLine = true; e.dirty = true; changed = true;
        }
        if (!((e.externalLoadHrs || 0) >= 150)) {
          e.externalLoadHrs = 150; e.externalLoad = true; e.dirty = true; changed = true;
        }
      }
      if (e.id === 'MIL-BASE-FWD' && !((e.sic || 0) >= 153)) {
        e.sic = 153; e.dirty = true; changed = true;
      }
      if (Object.prototype.hasOwnProperty.call(CIV_FIRE_OW_50, e.id)) {
        var wantOw = CIV_FIRE_OW_50[e.id];
        if (!((e.overwaterHrs || 0) >= wantOw - 0.01)) {
          e.overwaterHrs = wantOw; e.overwater = true; e.fire = true; e.dirty = true; changed = true;
        }
      }
    });
    if (changed) persistEntries();
  }

  // ======================= Saved Fire Name & Dip Site dropdowns with rollover (v17) =======================
  // hlog.fireNames.v1 / hlog.dipSites.v1 = ['Phelan Fire', ...]; the last selection lives in the dip sortie state,
  // so it rolls over to the next flight and across reloads.
  var PICKS = {
    fire: { ls: 'hlog.fireNames.v1', sel: 'dipFire', addBtn: 'fireAddBtn', manageBtn: 'fireManageBtn', row: 'fireAddRow', input: 'fireNewInput', saveBtn: 'fireSaveBtn', cancelBtn: 'fireCancelBtn', list: 'fireManageList', noun: 'fire', addLabel: '+ Add New Fire\u2026', noneLabel: '\u2014 Select fire \u2014' },
    site: { ls: 'hlog.dipSites.v1', sel: 'dipSite', addBtn: 'siteAddBtn', manageBtn: 'siteManageBtn', row: 'siteAddRow', input: 'siteNewInput', saveBtn: 'siteSaveBtn', cancelBtn: 'siteCancelBtn', list: 'siteManageList', noun: 'dip site', addLabel: '+ Add New Dip Site\u2026', noneLabel: '\u2014 Select dip site \u2014' }
  };
  function pickList(kind) {
    var l = load(PICKS[kind].ls, []);
    if (!Array.isArray(l)) l = [];
    return l.map(function (x) { return String(x || '').trim(); }).filter(Boolean);
  }
  function pickFind(list, name) {
    var n = String(name || '').trim().toLowerCase();
    for (var i = 0; i < list.length; i++) if (list[i].toLowerCase() === n) return list[i];
    return null;
  }
  function pickAdd(kind, name) {
    name = String(name || '').trim();
    if (!name) return '';
    var l = pickList(kind);
    var hit = pickFind(l, name);
    if (hit) return hit;
    // v26: Fire Name only — typing "Phelan" saves as "Phelan Fire". An already-saved name
    // (e.g. "Dragon Bravo") is returned above unchanged, so selecting it never renames it.
    if (kind === 'fire') {
      name = name.replace(/\s+/g, ' ');
      if (!/\bfire$/i.test(name)) {
        var withFire = name + ' Fire';
        var hit2 = pickFind(l, withFire);
        if (hit2) return hit2;
        name = withFire;
      }
    }
    l.push(name); save(PICKS[kind].ls, l);
    return name;
  }
  function pickCurrent(kind) { var d = dipState(); return kind === 'fire' ? d.fire : d.site; }
  function pickSelect(kind, name) {
    name = String(name || '').trim();
    if (name) name = pickAdd(kind, name);
    var d = dipState();
    if (kind === 'fire') d.fire = name; else d.site = name;
    saveDip(d);
    renderPicks();
    renderOpsPreview(); renderOpsTiles();
    return name;
  }
  function renderPick(kind) {
    var P = PICKS[kind], sel = $(P.sel);
    if (!sel) return;
    var cur = pickCurrent(kind);
    if (cur) cur = pickAdd(kind, cur);
    var l = pickList(kind);
    var html = '<option value="">' + esc(l.length ? P.noneLabel : '\u2014 None saved \u2014') + '</option>';
    l.forEach(function (n) { html += '<option value="' + esc(n) + '">' + esc(n) + '</option>'; });
    html += '<option value="__add__">' + esc(P.addLabel) + '</option>';
    sel.innerHTML = html;
    sel.value = cur && pickFind(l, cur) ? pickFind(l, cur) : '';
    if (!$(P.list).classList.contains('hidden')) renderPickManage(kind);
  }
  function renderPicks() { renderPick('fire'); renderPick('site'); }
  function renderPickManage(kind) {
    var P = PICKS[kind], box = $(P.list), l = pickList(kind), cur = pickCurrent(kind);
    if (!l.length) { box.innerHTML = '<p class="muted small">No saved ' + (kind === 'fire' ? 'fires' : 'dip sites') + '.</p><button type="button" class="btn small" data-pickdone="' + kind + '">Done</button>'; return; }
    box.innerHTML = '<div class="picklisthint">Tap \u2715 to remove a saved ' + P.noun + ' (asks first).</div>' + l.map(function (n) {
      return '<div class="pickitem' + (n === cur ? ' cur' : '') + '"><button type="button" class="pickname" data-pickuse="' + kind + '" data-name="' + esc(n) + '">' + esc(n) + (n === cur ? ' \u2713' : '') + '</button><button type="button" class="pickdel" data-pickdel="' + kind + '" data-name="' + esc(n) + '" aria-label="Remove ' + esc(n) + '">\u2715</button></div>';
    }).join('') + '<button type="button" class="btn small pickdone" data-pickdone="' + kind + '">Done</button>';
  }
  function openPickAdd(kind, prefill) {
    var P = PICKS[kind];
    $(P.row).classList.remove('hidden');
    $(P.list).classList.add('hidden');
    $(P.input).value = prefill || '';
    renderPick(kind);
    try { $(P.input).focus(); } catch (e) {}
  }
  function closePickAdd(kind) { var P = PICKS[kind]; $(P.row).classList.add('hidden'); $(P.input).value = ''; renderPick(kind); }
  function savePickAdd(kind) {
    var P = PICKS[kind];
    var v = $(P.input).value.trim();
    if (!v) { toast('Type a ' + P.noun + ' name'); return; }
    var before = pickList(kind);
    pickSelect(kind, v);
    var existed = pickList(kind).length === before.length;
    closePickAdd(kind);
    toast((existed ? 'Selected ' : 'Saved ') + P.noun + ': ' + pickCurrent(kind));
  }
  function initPicks() {
    if (!$('dipFire') || $('dipFire').tagName !== 'SELECT') return;
    ['fire', 'site'].forEach(function (kind) {
      var P = PICKS[kind];
      $(P.sel).addEventListener('change', function () {
        if (this.value === '__add__') { openPickAdd(kind); return; }
        pickSelect(kind, this.value);
      });
      $(P.addBtn).addEventListener('click', function () {
        if ($(P.row).classList.contains('hidden')) openPickAdd(kind); else closePickAdd(kind);
      });
      $(P.cancelBtn).addEventListener('click', function () { closePickAdd(kind); });
      $(P.saveBtn).addEventListener('click', function () { savePickAdd(kind); });
      $(P.input).addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); savePickAdd(kind); } });
      $(P.manageBtn).addEventListener('click', function () {
        var box = $(P.list);
        var show = box.classList.contains('hidden');
        $(P.row).classList.add('hidden');
        box.classList.toggle('hidden', !show);
        if (show) renderPickManage(kind);
      });
      $(P.list).addEventListener('click', function (ev) {
        var b = ev.target.closest('button');
        if (!b) return;
        if (b.dataset.pickdone) { $(P.list).classList.add('hidden'); return; }
        if (b.dataset.pickuse) { pickSelect(kind, b.dataset.name); renderPickManage(kind); return; }
        if (b.dataset.pickdel) {
          var n = b.dataset.name;
          if (!confirm('Remove "' + n + '" from saved ' + (kind === 'fire' ? 'fires' : 'dip sites') + '?')) return;
          save(P.ls, pickList(kind).filter(function (x) { return x !== n; }));
          if (pickCurrent(kind) === n) { var d = dipState(); if (kind === 'fire') d.fire = ''; else d.site = ''; saveDip(d); }
          renderPick(kind); renderPickManage(kind); renderOpsPreview();
          toast('Removed ' + n);
        }
      });
    });
    renderPicks();
  }

  // ======================= Dips & Drops sortie counter (Flight Ops) =======================
  var DIP_LS = 'hlog.dipSortie.v1';
  function dipState() {
    var d = load(DIP_LS, null) || {};
    return { fire: d.fire || '', site: d.site || '', events: Array.isArray(d.events) ? d.events : [] };
  }
  function saveDip(d) { save(DIP_LS, d); }
  function dipSiteName(v) { v = String(v || '').trim(); return v || 'Unnamed dip site'; }
  function dipTally(d) {
    var order = [], counts = {};
    d.events.forEach(function (ev) {
      if (ev.type !== 'drop') return;
      var k = dipSiteName(ev.site);
      if (!(k in counts)) { counts[k] = 0; order.push(k); }
      counts[k]++;
    });
    return order.map(function (k) { return { site: k, n: counts[k] }; });
  }
  function dipCounts(d) {
    var drops = 0, hooks = 0;
    d.events.forEach(function (ev) { if (ev.type === 'drop') drops++; else if (ev.type === 'hook') hooks++; });
    return { drops: drops, hooks: hooks };
  }
  function dipSummary(d) {
    var c = dipCounts(d);
    var t = dipTally(d);
    var parts = [];
    if (d.fire) parts.push(d.fire);
    var s = 'Dips/Drops: ' + c.drops;
    if (t.length) s += ' (' + t.map(function (x) { return x.site + ' \u00d7 ' + x.n; }).join(', ') + ')';
    parts.push(s);
    if (c.hooks) parts.push('Hooks: ' + c.hooks);
    return parts.join(' | ');
  }
  function renderDip() {
    if (!$('dipCard')) return;
    var d = dipState();
    renderPicks();
    var c = dipCounts(d);
    if (typeof renderFireStrip === 'function') renderFireStrip();
    $('dipCount').textContent = String(c.drops);
    $('dipHookCount').textContent = String(c.hooks);
    var t = dipTally(d);
    $('dipTally').innerHTML = t.length ? t.map(function (x) {
      return '<div class="diprow"><span>' + esc(x.site) + '</span><strong>\u00d7 ' + x.n + '</strong></div>';
    }).join('') : '<p class="muted small">No dips yet this sortie.</p>';
    var log = d.events.slice().reverse().slice(0, 60).map(function (ev) {
      var tm = '';
      try { var dt = new Date(ev.t); tm = pad(dt.getHours()) + ':' + pad(dt.getMinutes()); } catch (e) {}
      return '<div>' + esc(tm) + ' \u00b7 ' + (ev.type === 'hook' ? 'Hook' : 'Dip &amp; Drop') + (ev.type === 'drop' ? ' \u00b7 ' + esc(dipSiteName(ev.site)) : '') + '</div>';
    }).join('');
    $('dipLog').innerHTML = log || '<div>No taps yet.</div>';
  }
  function initDip() {
    if (!$('dipCard')) return;
    initPicks();
    $('dipAddBtn').addEventListener('click', function () {
      var d = dipState();
      d.site = pickCurrent('site'); d.fire = pickCurrent('fire');
      d.events.push({ type: 'drop', site: d.site, t: Date.now() });
      saveDip(d); renderDip(); renderOpsPreview();
      if (navigator.vibrate) { try { navigator.vibrate(40); } catch (e) {} }
    });
    $('dipHookBtn').addEventListener('click', function () {
      var d = dipState();
      d.events.push({ type: 'hook', site: '', t: Date.now() });
      saveDip(d); renderDip(); renderOpsPreview();
    });
    $('dipUndoBtn').addEventListener('click', function () {
      var d = dipState();
      if (!d.events.length) { toast('Nothing to undo'); return; }
      var ev = d.events.pop();
      saveDip(d); renderDip(); renderOpsPreview();
      toast('Removed last ' + (ev.type === 'hook' ? 'hook' : 'dip & drop'));
    });
    $('dipGpsBtn').addEventListener('click', function () {
      var msg = $('dipGpsMsg');
      if (!navigator.geolocation) { msg.textContent = 'GPS is not available on this device. Type the dip site instead.'; return; }
      msg.textContent = 'Getting GPS position…';
      requestPilotGps(function (pos) {
        var lat = pos.coords.latitude.toFixed(5), lon = pos.coords.longitude.toFixed(5);
        var label = lat + ', ' + lon;
        try { if (window.GpsConvert) label = window.GpsConvert.formats(pos.coords.latitude, pos.coords.longitude).short; } catch (e) {}
        pickSelect('site', label);
        openPickAdd('site', label);
        msg.textContent = 'Dip site saved from GPS: ' + label + '. Edit the name and tap Save Dip Site to label it, or Cancel to keep the coordinates.';
      }, function (err) {
        msg.textContent = gpsErrorText(err, 'type the dip site instead').replace('tap Retry GPS or type', 'tap GPS again or type');
      });
    });
    $('dipResetBtn').addEventListener('click', function () {
      var d = dipState();
      if (d.events.length && !confirm('Reset this sortie\'s dips, drops and hooks? The fire name stays.')) return;
      d.events = [];
      saveDip(d); renderDip(); renderOpsPreview();
      toast('Sortie counter reset');
    });
    $('dipSendBtn').addEventListener('click', editOpsInLogFlight);
    renderDip();
  }


  // ======================= Per-tail Hobbs meter =======================
  // hlog.tailHobbs.v1 = { "N123AB": 1247.0 } — each tail's next Start Hobbs.
  function hobbsMap() { var m = load(LS.hobbs, {}); return m && typeof m === 'object' ? m : {}; }
  function savedHobbs(tail) {
    tail = cleanTail(tail);
    if (!tail) return '';
    var m = hobbsMap();
    return (tail in m) ? hobbsVal(m[tail]) : '';
  }
  function setSavedHobbs(tail, v) {
    tail = cleanTail(tail);
    if (!tail) return;
    var m = hobbsMap();
    v = hobbsVal(v);
    if (v === '') delete m[tail]; else m[tail] = v;
    save(LS.hobbs, m);
  }
  // After a flight is logged: that tail's next Start Hobbs = its Ending Hobbs.
  function rollTailHobbs(tail, v) {
    if (hobbsVal(v) === '') return;
    setSavedHobbs(tail, v);
    refreshHobbsDisplays();
  }
  function refreshHobbsDisplays() {
    if ($('opsHobbsStart') && document.activeElement !== $('opsHobbsStart')) loadOpsStartHobbs();
    if ($('fHobbsStart') && !state.editingId && document.activeElement !== $('fHobbsStart')) prefillFormHobbs();
    renderOpsPreview();
  }

  // ---- Log Flight tab Hobbs ----
  function prefillFormHobbs() {
    if (!$('fHobbsStart') || state.editingId) return;
    var s = savedHobbs(formTail());
    $('fHobbsStart').value = hobbsStr(s);
    updateFormHobbsNote();
    applyFormHobbsToTotal();
  }
  function formHobbsDelta() {
    var a = $('fHobbsStart').value, b = $('fHobbsEnd').value;
    if (a === '' || b === '') return null;
    return Math.round((parseFloat(b) - parseFloat(a)) * 10) / 10;
  }
  function updateFormHobbsNote() {
    var note = $('fHobbsNote');
    if (!note) return;
    var tail = formTail();
    var d = formHobbsDelta();
    note.classList.remove('warn');
    if (d !== null && d < 0) { note.textContent = 'End Hobbs is less than Start Hobbs.'; note.classList.add('warn'); return; }
    if (d !== null) { note.textContent = 'Hobbs ' + hobbsStr(hobbsVal($('fHobbsStart').value)) + ' → ' + hobbsStr(hobbsVal($('fHobbsEnd').value)) + ' = ' + fmt(d) + ' hrs flight time.'; return; }
    var s = savedHobbs(tail);
    note.textContent = (tail && s !== '' ? 'Start Hobbs for ' + tail + ' is its last Ending Hobbs (' + hobbsStr(s) + '). ' : 'First time with this tail: enter its baseline Start Hobbs. ') + 'Enter both to calculate flight time.';
  }
  function applyFormHobbsToTotal() {
    var d = formHobbsDelta();
    updateFormHobbsNote();
    if (d === null || d < 0) return;
    var prev = $('fTotal').value;
    $('fTotal').value = fmt(d);
    // Mirror the manual total-time behavior: PIC follows the total when it was blank or equal to the old total.
    if (!state.editingId && ($('fPic').value === '' || $('fPic').value === prev) && !$('fFixedWing').checked) $('fPic').value = fmt(d);
    updateFormMissionState();
    syncFormAutoOverwater();
  }

  // ======================= Flight Ops: aircraft, Hobbs, logging =======================
  var opsDraftPending = false;
  var formFlowIds = { dep: '', arr: '' };
  function opsState() {
    var o = load(LS.ops, null) || {};
    return { type: o.type || '', tail: cleanTail(o.tail || ''), startEdit: o.startEdit || '', end: o.end || '', bucket: !!o.bucket, tanked: !!o.tanked, alt: o.alt || '' };
  }
  function saveOps(o) { save(LS.ops, o); }
  function opsTail() {
    var v = $('opsTail').value;
    if (v === '__new' || v === '') return cleanTail($('opsNewTailInput').value);
    return cleanTail(v);
  }
  function opsType() { var v = $('opsType').value; return v === '__custom' ? '' : v; }
  function renderOpsAircraft(type, tail) {
    if (!$('opsTail')) return;
    var o = opsState();
    renderTypeSelect(type || $('opsType').value || o.type || 'S-70', 'opsType');
    $('opsCustomTypeRow').classList.toggle('hidden', $('opsType').value !== '__custom');
    var want = tail !== undefined ? tail : ($('opsTail').value && $('opsTail').value !== '__new' ? $('opsTail').value : (o.tail || state.lastTail || undefined));
    renderTailSelect(want, 'opsTail', 'opsNewTailRow');
    if (typeof updateOpsAcSummary === 'function') updateOpsAcSummary();
  }
  function loadOpsStartHobbs() {
    var o = opsState();
    var tail = opsTail();
    var saved = savedHobbs(tail);
    // A manual Start Hobbs edit sticks for this tail until a flight is logged.
    if (o.startEdit && o.startEdit.tail === tail && o.startEdit.value !== '') $('opsHobbsStart').value = o.startEdit.value;
    else $('opsHobbsStart').value = hobbsStr(saved);
    updateOpsHobbs();
  }
  function opsFlightTime() {
    var a = $('opsHobbsStart').value, b = $('opsHobbsEnd').value;
    if (a === '' || b === '') return null;
    return Math.round((parseFloat(b) - parseFloat(a)) * 10) / 10;
  }
  function opsEffectiveFlightTime() {
    var a = $('opsHobbsStart').value, b = $('opsHobbsEnd').value;
    if (a !== '' && b !== '') {
      var d = Math.round((parseFloat(b) - parseFloat(a)) * 10) / 10;
      return { hrs: d, source: 'hobbs', valid: d > 0, invalidNegative: d < 0, invalidZero: d === 0 };
    }
    var th = flightTimerHours();
    if (th !== null) return { hrs: th, source: 'timer', valid: true, invalidNegative: false, invalidZero: false };
    return { hrs: null, source: 'none', valid: false, invalidNegative: false, invalidZero: false };
  }
  function updateOpsAcSummary() {
    var val = $('opsAcSummaryVal');
    if (val) val.textContent = [opsType(), opsTail()].filter(Boolean).join(' \u00b7 ') || 'Select Aircraft';
    var d = opsFlightTime();
    var cp = $('opsFtPillCompact');
    if (cp) {
      cp.classList.toggle('hidden', !(d !== null && d >= 0));
      if (d !== null && d >= 0 && $('opsFlightTimeCompact')) $('opsFlightTimeCompact').textContent = fmt(d);
    }
  }
  function updateOpsHobbs() {
    renderOpsTiles();
    var d = opsFlightTime();
    var note = $('opsHobbsNote');
    var tail = opsTail();
    $('opsFlightTime').textContent = (d !== null && d >= 0) ? fmt(d) : '—';
    // Compact top-strip pill: only once both Start & End Hobbs are entered.
    var pill = $('opsFtPill');
    if (pill) {
      pill.classList.toggle('hidden', d === null);
      pill.classList.toggle('warn', d !== null && d < 0);
      if (d !== null && d < 0) $('opsFlightTime').textContent = 'End < Start';
    }
    var sub = $('opsEndHobbsSub');
    if (sub) sub.textContent = (d !== null && d >= 0) ? '= ' + fmt(d) + ' hrs' : 'tap to enter';
    note.classList.remove('warn');
    if (d !== null && d < 0) {
      note.textContent = 'End Hobbs is less than Start Hobbs. Check the readings.';
      note.classList.add('warn');
      note.classList.remove('hidden');
    } else {
      note.textContent = '';
      note.classList.add('hidden');
    }
    updateOpsAcSummary();
    if (typeof renderChecklist === 'function') renderChecklist();
    if ($('opsLogWarn')) $('opsLogWarn').classList.add('hidden');
    renderOpsPreview();
  }
  function opsTailChanged() {
    var o = opsState();
    var t = opsTail();
    if (t) { o.tail = t; rememberTail(t, true); renderTailSelect(t); }
    saveOps(o);
    loadOpsStartHobbs();
  }
  function currentBurnRate() {
    var c = fuelCalc();
    return c.ok ? Math.round(c.rate) : 0;
  }
  function opsMissionLabel() {
    var b = $('opsBucketChk').checked, t = $('opsTankedChk').checked;
    return [b ? 'Long Line/Bucket' : '', t ? 'Tanked' : ''].filter(Boolean).join(' + ');
  }
  function updateOpsMissionState() {
    var b = $('opsBucketChk').checked, t = $('opsTankedChk').checked;
    var d = opsFlightTime();
    var hrs = d !== null && d > 0 ? ' ' + fmt(d) + ' hrs' : '';
    var parts = [];
    if (b) parts.push('Long Line / Bucket' + hrs);
    if (t) parts.push('Tanked' + hrs);
    $('opsBucketChk').closest('.missioncheck').classList.toggle('on', b);
    $('opsTankedChk').closest('.missioncheck').classList.toggle('on', t);
  }
  // ======================= v31: automatic Mountain time (FAA 14 CFR Part 95 Subpart B + altitude >= 5,000 ft) =======================
  // Applies to newly logged flights only; saved / reconciled entries are never rewritten.
  var MTN_OV_LS = 'hlog.mountainOverride.v1';   // Flight Ops pilot override for this sortie: 'on' | 'off' | ''
  var MTN_GPS_LS = 'hlog.sortieGps.v1';         // last valid GPS Converter coordinate for this sortie
  var MTN_ALT_FT = 5000;
  var formMtnOv = '';
  var formMtnAuto = false;
  function mtnOpsOverride() { var v = load(MTN_OV_LS, ''); return v === 'on' || v === 'off' ? v : ''; }
  function mtnSortieGps() { var g = load(MTN_GPS_LS, null); return g && isFinite(g.lat) && isFinite(g.lon) ? g : null; }
  function mtnGpsZone() {
    var g = mtnSortieGps();
    if (!g || typeof isPart95Mountainous !== 'function') return null;
    var r = isPart95Mountainous(g.lat, g.lon);
    return r && r.inZone ? r : null;
  }
  function evaluateMountainTime(altFt, override) {
    var alt = int(altFt);
    var zone = mtnGpsZone();
    var auto = alt >= MTN_ALT_FT || !!zone;
    var on = override === 'on' ? true : override === 'off' ? false : auto;
    var reason = '';
    if (on) {
      if (override === 'on' && !auto) reason = 'manual';
      else if (alt >= MTN_ALT_FT) reason = 'alt';
      else if (zone) reason = 'gps';
      else reason = 'manual';
    } else if (override === 'off' && auto) reason = 'manual-off';
    return { on: on, auto: auto, reason: reason, alt: alt, zone: zone, override: override || '' };
  }
  function mtnLabel(ev) {
    if (!ev.on) return 'Mountain (14 CFR 95)';
    if (ev.reason === 'alt') return 'Mountain (' + ev.alt.toLocaleString() + ' ft)';
    if (ev.reason === 'gps') return 'Mountain (14 CFR 95)';
    return 'Mountain (manual)';
  }
  function mtnWhy(ev) {
    if (ev.on && ev.reason === 'alt') return 'Auto: altitude ' + ev.alt.toLocaleString() + ' ft is at or above 5,000 ft' + (ev.zone ? ' \u00b7 ' + ev.zone.zoneName : '');
    if (ev.on && ev.reason === 'gps') return 'Auto: GPS in ' + ev.zone.zoneName + ' Designated Mountainous Area';
    if (ev.on) return 'Set manually for this flight \u00b7 tap to turn off';
    if (ev.reason === 'manual-off') return 'Turned off manually for this flight \u00b7 tap to turn on';
    return 'Auto: altitude \u2265 5,000 ft or Part 95 GPS \u00b7 tap to change';
  }
  function mtnPreviewText(ev) {
    if (!ev.on) return '';
    if (ev.reason === 'alt') return 'Mountain (' + ev.alt.toLocaleString() + ' ft)';
    if (ev.reason === 'gps') return 'Mountain (14 CFR 95)';
    return 'Mountain';
  }
  function paintMtnPill(btnId, labelId, whyId, ev) {
    var b = $(btnId); if (!b) return;
    b.classList.toggle('on', ev.on);
    b.setAttribute('aria-pressed', ev.on ? 'true' : 'false');
    $(labelId).textContent = mtnLabel(ev);
    $(whyId).textContent = mtnWhy(ev);
  }
  function opsMountainEval() { return evaluateMountainTime($('fbAlt') ? $('fbAlt').value : '', mtnOpsOverride()); }
  function renderOpsMountain() { if ($('opsMountainBtn')) paintMtnPill('opsMountainBtn', 'opsMountainLabel', 'opsMountainWhy', opsMountainEval()); }
  function toggleOpsMountain() {
    var ev = opsMountainEval();
    save(MTN_OV_LS, ev.on ? 'off' : 'on');
    renderOpsMountain(); renderOpsPreview();
  }
  function formMountainEval() {
    if (state.editingId) return { on: $('fMountain').checked, auto: false, reason: $('fMountain').checked ? 'manual' : '', alt: int($('fAlt') ? $('fAlt').value : ''), zone: null, override: '' };
    return evaluateMountainTime($('fAlt') ? $('fAlt').value : '', formMtnOv);
  }
  // Auto-checks / unchecks the Log tab Mountain box for new flights, unless the pilot overrode it.
  function syncFormAutoMountain() {
    if (!$('fMountainBtn')) return;
    if (!state.editingId && !formMtnOv) {
      var ev = evaluateMountainTime($('fAlt').value, '');
      if (ev.on) {
        $('fMountain').checked = true;
        var tot = $('fTotal').value;
        if (!$('fMountainHrs').value || formMtnAuto) $('fMountainHrs').value = tot || '';
        formMtnAuto = true;
      } else if (formMtnAuto) {
        $('fMountain').checked = false;
        $('fMountainHrs').value = '';
        formMtnAuto = false;
      }
      refreshToggleUI();
    }
    paintMtnPill('fMountainBtn', 'fMountainLabel', 'fMountainWhy', formMountainEval());
  }
  // v33: Mountain Hrs shown directly beside Altitude on Log Flight / Edit Flight; mirrors the Mission toggle's Mountain Hrs.
  function mirrorMtnHrs(fromId, toId) {
    var a = $(fromId), b = $(toId);
    if (a && b && b.value !== a.value) b.value = a.value;
  }
  function onDirectMtnHrsInput() {
    var v = $('fMountainHrsDirect').value;
    $('fMountainHrs').value = v;
    if (num(v) > 0 && !$('fMountain').checked) { $('fMountain').checked = true; }
    if (!state.editingId && $('fMountain').checked) { formMtnOv = 'on'; formMtnAuto = false; }
    refreshToggleUI();
    paintMtnPill('fMountainBtn', 'fMountainLabel', 'fMountainWhy', formMountainEval());
  }
  function toggleFormMountain() {
    var on = !$('fMountain').checked;
    $('fMountain').checked = on;
    if (on) { if (!$('fMountainHrs').value) $('fMountainHrs').value = $('fTotal').value || ''; }
    else $('fMountainHrs').value = '';
    if (!state.editingId) formMtnOv = on ? 'on' : 'off';
    formMtnAuto = false;
    refreshToggleUI();
    paintMtnPill('fMountainBtn', 'fMountainLabel', 'fMountainWhy', formMountainEval());
  }
  function mtnRememberGps(lat, lon) {
    if (!isFinite(lat) || !isFinite(lon)) return;
    save(MTN_GPS_LS, { lat: lat, lon: lon, t: Date.now() });
    renderOpsMountain(); renderOpsPreview(); syncFormAutoMountain();
  }
  function clearMountainSortie() {
    save(MTN_OV_LS, ''); save(MTN_GPS_LS, null);
    formMtnOv = ''; formMtnAuto = false;
    renderOpsMountain();
  }
  function initMountain() {
    if ($('opsMountainBtn')) $('opsMountainBtn').addEventListener('click', toggleOpsMountain);
    if ($('fMountainBtn')) $('fMountainBtn').addEventListener('click', toggleFormMountain);
    if ($('fAlt')) $('fAlt').addEventListener('input', syncFormAutoMountain);
    if ($('fbAlt')) $('fbAlt').addEventListener('input', renderOpsMountain);
    $('fTotal').addEventListener('input', function () {
      if (formMtnAuto && $('fMountain').checked) $('fMountainHrs').value = this.value || '';
    });
    renderOpsMountain();
    syncFormAutoMountain();
  }

  function opsSummaryParts() {
    var d = dipState();
    var c = dipCounts(d);
    var eft = opsEffectiveFlightTime();
    var parts = [];
    var ac = [opsType(), opsTail()].filter(Boolean).join(' ');
    parts.push(ac || 'No aircraft selected');
    if (eft.source === 'hobbs' && !eft.invalidNegative) {
      parts.push(fmt(eft.hrs) + ' hrs \u00b7 Hobbs (' + hobbsStr(hobbsVal($('opsHobbsStart').value)) + ' \u2192 ' + hobbsStr(hobbsVal($('opsHobbsEnd').value)) + ')');
    } else if (eft.source === 'timer') {
      parts.push(fmt(eft.hrs) + ' hrs \u00b7 Timer');
    } else {
      parts.push('\u2014 hrs (Start Flight or enter Start & End Hobbs)');
    }
    var m = opsMissionLabel();
    if (m) parts.push(m);
    if (d.fire) parts.push(d.fire);
    parts.push(c.drops + ' Dips/Drops');
    if (c.hooks) parts.push(c.hooks + ' Hooks');
    var rate = currentBurnRate();
    var alt = int($('fbAlt').value);
    if (rate) parts.push(rate.toLocaleString() + ' lbs/hr');
    // v33: altitude runs quietly under the hood (Takeoff GPS MSL + 1,000 ft) and is shown/edited in Logbook Detail / Edit Flight only.
    var ow = opsAutoOverwater(eft.valid ? eft.hrs : 0, d, c);
    if (ow > 0) parts.push('Overwater ' + fmt(ow));
    var mt = mtnPreviewText(opsMountainEval());
    if (mt) parts.push(mt);
    if ($('opsFlowCard')) {
      var fr = flowRoute();
      if (fr) parts.push('Route ' + fr);
      parts.push(flowLandingsForLog() + (flowLandingsForLog() === 1 ? ' Landing' : ' Landings'));
      var ffs = flowState().fuelStops;
      if (ffs.length) parts.push('Fuel ' + fuelStopsGallons(ffs).toLocaleString() + ' gal');
    }
    if (typeof renderOpsMountain === 'function') renderOpsMountain();
    return parts;
  }
  function renderOpsPreview() {
    if (!$('opsPreview')) return;
    $('opsPreview').textContent = opsSummaryParts().join(' · ');
    updateOpsMissionState();
  }
  function opsRemarks() {
    var d = dipState();
    var c = dipCounts(d);
    var parts = [];
    if (d.fire) parts.push('Fire: ' + d.fire);
    if (c.drops > 0 || dipTally(d).length) {
      var t = dipTally(d);
      parts.push('Dips/Drops: ' + c.drops + (t.length ? ' (' + t.map(function (x) { return x.site + ' \u00d7 ' + x.n; }).join(', ') + ')' : ''));
    }
    if (c.hooks) parts.push('Hooks: ' + c.hooks);
    var m = opsMissionLabel();
    if (m) parts.push(m.replace('Long Line/Bucket', 'Long Line / Bucket'));
    var rate = currentBurnRate();
    if (rate) parts.push('Fuel burn: ' + rate.toLocaleString() + ' lbs/hr');
    var alt = int($('fbAlt').value);
    if (alt) parts.push('Altitude: ' + alt.toLocaleString() + ' ft');
    if ($('opsHobbsStart').value !== '' && $('opsHobbsEnd').value !== '') parts.push('Hobbs ' + hobbsStr(hobbsVal($('opsHobbsStart').value)) + ' \u2192 ' + hobbsStr(hobbsVal($('opsHobbsEnd').value)));
    else if (opsEffectiveFlightTime().source === 'timer') parts.push('Flight Timer ' + fmt(opsEffectiveFlightTime().hrs) + ' hrs');
    return parts.join(' | ');
  }
  function opsIsFireFlight(d, c) {
    return !!d.fire || c.drops > 0 || $('opsBucketChk').checked || $('opsTankedChk').checked;
  }
  function opsAutoOverwater(hrs, d, c) {
    if (!(hrs > 0) || !opsIsFireFlight(d, c)) return 0;
    return halfOverwater(hrs);
  }
  function buildOpsEntry() {
    var d = dipState();
    d.fire = pickCurrent('fire'); d.site = pickCurrent('site'); saveDip(d);
    var c = dipCounts(d);
    var eft = opsEffectiveFlightTime();
    var bucket = $('opsBucketChk').checked, tanked = $('opsTankedChk').checked;
    var hrs = eft.valid ? eft.hrs : 0;
    var e = normalizeEntry({
      id: uid(), date: todayISO(), aircraftType: opsType(), category: 'Rotorcraft', tail: opsTail(),
      route: d.fire || '', totalHrs: hrs, pic: hrs, sic: 0,
      longLine: bucket && hrs > 0, longLineHrs: bucket ? hrs : 0,
      tankedHrs: tanked ? hrs : 0, hooks: c.hooks, drops: c.drops,
      fire: !!d.fire || c.drops > 0 || bucket || tanked,
      overwaterHrs: opsAutoOverwater(hrs, d, c), overwater: opsAutoOverwater(hrs, d, c) > 0,
      startHobbs: hobbsVal($('opsHobbsStart').value), endHobbs: hobbsVal($('opsHobbsEnd').value),
      altitudeFt: int($('fbAlt').value), fuelBurnRate: currentBurnRate(),
      remarks: opsRemarks(), syncedAt: '', dirty: true
    });
    if (opsMountainEval().on) { e.mountain = true; e.mountainHrs = hrs; }
    applyMissionExternalLoad(e);
    applyFlowToEntry(e);
    if ((bucket || tanked) && hrs > 0) { e.externalLoad = true; if (!(e.externalLoadHrs > 0)) e.externalLoadHrs = hrs; }
    return e;
  }
  function opsProblems() {
    var errs = [];
    var eft = opsEffectiveFlightTime();
    if (!opsType()) errs.push('Choose an aircraft type.');
    if (eft.source === 'hobbs') {
      if (eft.invalidNegative) errs.push('End Hobbs is less than Start Hobbs.');
      else if (eft.invalidZero) errs.push('End Hobbs equals Start Hobbs, so flight time is 0.0.');
    } else if (eft.source === 'none') {
      errs.push('Start the Flight Timer or enter Start & End Hobbs to calculate flight time.');
    }
    return errs;
  }
  // Clears End Hobbs and the sortie counters; keeps Fire Name, Tail and Aircraft for the next sortie.
  function clearOpsSortieAfterLog(e) {
    var o = opsState();
    o.end = ''; o.bucket = false; o.tanked = false; o.startEdit = '';
    if (e && e.tail) o.tail = cleanTail(e.tail);
    if (e && e.aircraftType) o.type = e.aircraftType;
    saveOps(o);
    $('opsHobbsEnd').value = '';
    $('opsBucketChk').checked = false; $('opsTankedChk').checked = false;
    var d = dipState(); d.events = []; saveDip(d);
    loadOpsStartHobbs();
    renderDip();
    renderOpsPreview();
    if (typeof resetChecklist === 'function') resetChecklist();
    clearMountainSortie();
    clearFlowAfterLog();
    renderOpsPreview();
  }
  function logOpsFlight() {
    var warn = $('opsLogWarn');
    var errs = opsProblems();
    if (!opsTail()) errs.push('Choose or add a tail number.');
    if (errs.length) {
      if ((!opsType() || !opsTail()) && $('opsAcBody')) {
        $('opsAcBody').classList.remove('hidden');
        if ($('opsAcToggleBtn')) { $('opsAcToggleBtn').textContent = 'Done'; $('opsAcToggleBtn').setAttribute('aria-expanded', 'true'); }
      }
      warn.textContent = errs.join(' '); warn.classList.remove('hidden'); return;
    }
    warn.classList.add('hidden');
    var e = buildOpsEntry();
    state.entries.push(e);
    state.deleted = state.deleted.filter(function (id) { return id !== e.id; });
    sortEntries(); persistEntries();
    rememberTail(e.tail, true);
    var usedTimer = e.startHobbs === '' || e.endHobbs === '';
    clearOpsSortieAfterLog(e);
    resetFlightTimer(true);
    if (typeof resetCockpitAlerts === 'function') resetCockpitAlerts(true);
    if (e.endHobbs !== '') rollTailHobbs(e.tail, e.endHobbs);
    if (!state.editingId) { renderTailSelect(state.lastTail || undefined); prefillFormHobbs(); }
    updateSyncPill();
    renderHistory(); renderTotals(); renderLimits();
    var msg = 'Flight logged \u00b7 ' + fmt(e.totalHrs) + ' hrs ' + (usedTimer ? '(Timer) ' : '') + [e.aircraftType, e.tail].filter(Boolean).join(' ');
    if (e.endHobbs !== '') msg += ' \u00b7 next Start Hobbs ' + hobbsStr(savedHobbs(e.tail));
    msg += ' \u00b7 timer reset for next sortie';
    if (syncConfigured() && state.settings.autoSync && navigator.onLine) { msg += ' · syncing…'; syncPending(true); }
    else msg += syncConfigured() ? ' · pending sync' : ' · saved on this device';
    toast(msg, { label: 'View / Edit in Logbook', fn: function () { showView('history'); openModal(e.id); } });
  }
  function editOpsInLogFlight() {
    var d = dipState();
    d.fire = pickCurrent('fire'); d.site = pickCurrent('site'); saveDip(d);
    var c = dipCounts(d);
    if (state.editingId) resetForm();
    setLogMode('single');
    showView('log');
    var type = opsType();
    if (type) renderTypeSelect(type);
    $('fFixedWing').checked = false;
    var tail = opsTail();
    if (tail) { rememberTail(tail, false); renderTailSelect(tail); }
    $('fHobbsStart').value = $('opsHobbsStart').value;
    $('fHobbsEnd').value = $('opsHobbsEnd').value;
    var eft = opsEffectiveFlightTime();
    if (eft.valid) { $('fTotal').value = fmt(eft.hrs); $('fPic').value = fmt(eft.hrs); }
    if (!$('fRoute').value.trim() && d.fire) $('fRoute').value = d.fire;
    $('fBucketChk').checked = $('opsBucketChk').checked;
    $('fTankedChk').checked = $('opsTankedChk').checked;
    formExtManualOff = false;
    syncFormAutoExternalLoad();
    $('fDrops').value = c.drops || '';
    $('fHooks').value = c.hooks || '';
    if (c.drops > 0 || d.fire) $('fFire').checked = true;
    var rem = opsRemarks();
    if (rem) { var cur = $('fRemarks').value.trim(); $('fRemarks').value = cur ? cur + '\n' + rem : rem; }
    opsDraftPending = true;
    owManual = false; owAutoApplied = false;
    // v33: carry route ICAOs, landings and fuel stops into the Log Flight form.
    (function () {
      var fl = flowState();
      var r = flowRoute(fl);
      if (r) $('fRoute').value = r;
      $('fDayLdg').value = String(flowLandingsForLog());
      formFuelStops = fl.fuelStops.slice(); formFlowIds = { dep: flowDeparture(fl), arr: fl.arr }; renderFormFuel();
    })();
    // v31: carry Altitude and the Mountain decision (auto or pilot override) into the Log Flight form.
    $('fAlt').value = $('fbAlt').value || '';
    var mev = opsMountainEval();
    formMtnOv = mev.override;
    formMtnAuto = false;
    if (mev.on) { $('fMountain').checked = true; $('fMountainHrs').value = $('fTotal').value || ''; formMtnAuto = !mev.override; }
    else if (mev.override === 'off') { $('fMountain').checked = false; $('fMountainHrs').value = ''; }
    refreshToggleUI();
    updateFormMissionState();
    syncFormAutoOverwater();
    updateFormHobbsNote();
    syncFormAutoMountain();
    toast('Loaded into Log Flight · adjust route, XC or Mountain, then Save Flight');
  }
  function initOps() {
    if (!$('opsTail')) return;
    var o = opsState();
    renderOpsAircraft(o.type || 'S-70', o.tail || state.lastTail || undefined);
    $('opsHobbsEnd').value = o.end || '';
    $('opsBucketChk').checked = o.bucket; $('opsTankedChk').checked = o.tanked;
    if (o.alt && !$('fbAlt').value) $('fbAlt').value = o.alt;
    loadOpsStartHobbs();

    $('opsType').addEventListener('change', function () {
      $('opsCustomTypeRow').classList.toggle('hidden', this.value !== '__custom');
      if (this.value === '__custom') { $('opsCustomTypeInput').focus(); return; }
      var s = opsState(); s.type = this.value; saveOps(s);
      updateOpsAcSummary();
      renderOpsPreview();
    });
    $('opsAddCustomTypeBtn').addEventListener('click', function () {
      var t = $('opsCustomTypeInput').value.trim();
      if (!t) return;
      if (state.customTypes.indexOf(t) < 0 && BASE_TYPES.indexOf(t) < 0) { state.customTypes.push(t); save(LS.types, state.customTypes); }
      $('opsCustomTypeInput').value = '';
      $('opsCustomTypeRow').classList.add('hidden');
      renderTypeSelect(t, 'opsType'); renderTypeSelect();
      var s = opsState(); s.type = t; saveOps(s);
      renderOpsPreview();
    });
    $('opsTail').addEventListener('change', function () {
      $('opsNewTailRow').classList.toggle('hidden', this.value !== '__new');
      if (this.value === '__new') { $('opsNewTailInput').focus(); return; }
      opsTailChanged();
    });
    function addOpsTail() {
      var t = cleanTail($('opsNewTailInput').value);
      if (!t) { toast('Type a tail number first'); $('opsNewTailInput').focus(); return; }
      rememberTail(t, true);
      $('opsNewTailInput').value = '';
      renderOpsAircraft(undefined, t);
      renderTailSelect(t);
      opsTailChanged();
      toast('Tail ' + t + ' saved');
    }
    $('opsAddTailBtn').addEventListener('click', addOpsTail);
    $('opsNewTailInput').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); addOpsTail(); } });
    $('opsNewTailInput').addEventListener('input', function () { loadOpsStartHobbs(); });

    $('opsHobbsStart').addEventListener('input', function () {
      var s = opsState();
      s.startEdit = this.value === '' ? '' : { tail: opsTail(), value: this.value };
      saveOps(s);
      updateOpsHobbs();
    });
    $('opsHobbsStart').addEventListener('change', function () {
      // Manual baseline (e.g. someone else flew the ship) becomes this tail's saved Hobbs.
      if (this.value !== '' && opsTail()) setSavedHobbs(opsTail(), this.value);
      if (!state.editingId && cleanTail(formTail()) === opsTail()) prefillFormHobbs();
    });
    $('opsHobbsEnd').addEventListener('input', function () {
      var s = opsState(); s.end = this.value; saveOps(s);
      updateOpsHobbs();
    });
    function syncOpsMissionPills() {
      var b = !!($('opsBucketChk') && $('opsBucketChk').checked);
      var t = !!($('opsTankedChk') && $('opsTankedChk').checked);
      if ($('opsBucketChk')) $('opsBucketChk').closest('.missioncheck').classList.toggle('on', b);
      if ($('opsTankedChk')) $('opsTankedChk').closest('.missioncheck').classList.toggle('on', t);
      if ($('preSumBucket')) { $('preSumBucket').classList.toggle('on', b); $('preSumBucket').setAttribute('aria-pressed', b ? 'true' : 'false'); }
      if ($('preSumTanked')) { $('preSumTanked').classList.toggle('on', t); $('preSumTanked').setAttribute('aria-pressed', t ? 'true' : 'false'); }
    }
    if ($('preSumBucket')) $('preSumBucket').addEventListener('click', function () {
      $('opsBucketChk').checked = !$('opsBucketChk').checked;
      $('opsBucketChk').dispatchEvent(new Event('change'));
    });
    if ($('preSumTanked')) $('preSumTanked').addEventListener('click', function () {
      $('opsTankedChk').checked = !$('opsTankedChk').checked;
      $('opsTankedChk').dispatchEvent(new Event('change'));
    });
    if ($('opsAcToggleBtn')) $('opsAcToggleBtn').addEventListener('click', function () {
      var body = $('opsAcBody');
      if (!body) return;
      var open = body.classList.toggle('hidden') === false;
      this.textContent = open ? 'Done' : 'Change';
      this.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    ['opsBucketChk', 'opsTankedChk'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        var s = opsState(); s.bucket = $('opsBucketChk').checked; s.tanked = $('opsTankedChk').checked; saveOps(s);
        syncOpsMissionPills();
        renderOpsPreview();
      });
    });
    syncOpsMissionPills();
    $('fbAlt').addEventListener('input', function () { var s = opsState(); s.alt = this.value; saveOps(s); renderOpsPreview(); renderOpsTiles(); });
    ['fbStart', 'fbEnd'].forEach(function (id) { $(id).addEventListener('input', renderOpsPreview); });
    $('opsLogBtn').addEventListener('click', logOpsFlight);
    $('opsEditBtn').addEventListener('click', editOpsInLogFlight);
    $('toastAction').addEventListener('click', function () {
      var fn = toastActionFn;
      $('toast').classList.remove('show');
      if (fn) fn();
    });

    // Log Flight tab Hobbs
    $('fHobbsStart').addEventListener('input', applyFormHobbsToTotal);
    $('fHobbsEnd').addEventListener('input', applyFormHobbsToTotal);
    $('fHobbsStart').addEventListener('change', function () {
      if (!state.editingId && this.value !== '' && formTail()) setSavedHobbs(formTail(), this.value);
    });
    ['fBucketChk', 'fTankedChk'].forEach(function (id) { $(id).addEventListener('change', function () { updateFormMissionState(); syncFormAutoOverwater(); syncFormAutoExternalLoad(); }); });
    $('fExternalLoad').addEventListener('change', function () {
      formExtManualOff = !this.checked && ($('fBucketChk').checked || $('fTankedChk').checked);
    });
    $('fTotal').addEventListener('input', function () {
      if ($('fExternalLoad').checked && ($('fBucketChk').checked || $('fTankedChk').checked) && !formExtManualOff && (!$('fExternalLoadHrs').value || $('fExternalLoadHrs').dataset.auto === '1')) {
        $('fExternalLoadHrs').value = this.value; $('fExternalLoadHrs').dataset.auto = '1';
      }
    });
    $('fTotal').addEventListener('input', function () { updateFormMissionState(); syncFormAutoOverwater(); });
    renderOpsPreview();
  }


  // ======================= Flight Ops phase-flow checklist (v15) =======================
  // hlog.opsChecklist.v1 = { done: { logbook: { at: <epoch ms>, t: 'HH:MM' }, ... } }
  var CK_LS = 'hlog.opsChecklist.v1';
  var preChecklistExpanded = false;
  var CK_ITEMS = [
    { id: 'wxnotams', label: 'Weather / NOTAMs', phase: 'pre' },
    { id: 'logbook', label: 'Logbook', phase: 'pre' },
    { id: 'wb', label: 'Weight and Balance', phase: 'pre' },
    { id: 'loadcalc', label: 'Performance Planning / Interagency Load Calc (OAS-67)', phase: 'pre' },
    { id: 'preflight', label: 'Preflight', phase: 'pre' },
    { id: 'safety', label: 'Safety Brief', phase: 'pre' },
    { id: 'risk', label: 'Risk Assessment', phase: 'pre' },
    { id: 'startHobbs', label: 'Starting Hobbs', phase: 'pre', hobbs: 'opsHobbsStart' },
    { id: 'runup', label: 'Run-Up', phase: 'pre' },
    { id: 'following', label: 'Flight Following', phase: 'pre' },
    { id: 'freqs', label: 'Frequencies Verified / Loaded', phase: 'pre' },
    { id: 'shutdown', label: 'Shutdown', phase: 'post' },
    { id: 'postflight', label: 'Post-Flight', phase: 'post' },
    { id: 'endHobbs', label: 'Ending Hobbs', phase: 'post', hobbs: 'opsHobbsEnd' },
    { id: 'aclog', label: 'A/C Logbook Entry', phase: 'post' },
    { id: 'closeout', label: 'Flight Closeout', phase: 'post' }
  ];
  function ckItem(id) { for (var i = 0; i < CK_ITEMS.length; i++) if (CK_ITEMS[i].id === id) return CK_ITEMS[i]; return null; }
  function ckState() {
    var c = load(CK_LS, null) || {};
    var done = c.done && typeof c.done === 'object' ? c.done : {};
    var out = {};
    CK_ITEMS.forEach(function (it) { if (done[it.id]) out[it.id] = done[it.id]; });
    return { done: out };
  }
  function ckSave(c) { save(CK_LS, c); }
  function ckHHMM(d) { d = d || new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function ckDoneCount(c, phase) {
    return CK_ITEMS.filter(function (it) { return (!phase || it.phase === phase) && c.done[it.id]; }).length;
  }
  function checkItem(id) {
    var it = ckItem(id);
    if (!it || !$('preflightCard')) return;
    if (it.hobbs && $(it.hobbs).value === '') {
      // Nothing to confirm yet: open the cockpit keypad so the Hobbs can be entered.
      toast(it.id === 'startHobbs' ? 'Enter Starting Hobbs first' : 'Enter Ending Hobbs first');
      openKeypad(it.id === 'startHobbs' ? 'hobbsStart' : 'hobbsEnd');
      return;
    }
    if (it.id === 'endHobbs') {
      var d = opsFlightTime();
      if (d !== null && d < 0) { toast('End Hobbs is less than Start Hobbs'); return; }
    }
    var c = ckState();
    if (c.done[id]) return;
    var now = new Date();
    c.done[id] = { at: now.getTime(), t: ckHHMM(now) };
    if (it.hobbs) c.done[id].hobbs = hobbsStr(hobbsVal($(it.hobbs).value));
    ckSave(c);
    renderChecklist();
    if (navigator.vibrate) { try { navigator.vibrate(20); } catch (e) {} }
  }
  function uncheckItem(id) {
    var c = ckState();
    if (!c.done[id]) return;
    delete c.done[id];
    ckSave(c);
    renderChecklist();
    var row = document.querySelector('#view-fuel .ckrow[data-ck="' + id + '"]');
    if (row && row.scrollIntoView) { try { row.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {} }
  }
  function resetChecklist() {
    if (!$('preflightCard')) return;
    preChecklistExpanded = false;
    ckSave({ done: {} });
    renderChecklist();
  }
  // Ending Hobbs entered on the keypad: auto-check it once it is a valid reading.
  function onEndHobbsSet() {
    if ($('opsHobbsEnd').value === '') return;
    var d = opsFlightTime();
    if (d !== null && d < 0) return;
    var c = ckState();
    if (c.done.endHobbs) return;
    checkItem('endHobbs');
  }
  function renderChecklist() {
    if (!$('preflightCard')) return;
    var c = ckState();
    CK_ITEMS.forEach(function (it) {
      var row = document.querySelector('#view-fuel .ckrow[data-ck="' + it.id + '"]');
      if (row) row.classList.toggle('hidden', !!c.done[it.id]);
    });
    var pre = ckDoneCount(c, 'pre'), post = ckDoneCount(c, 'post'), all = pre + post;
    // v27: auto-collapse Pre-Flight into a compact 1-line summary bar at 7/7 (keeping inline Bucket/Tanked & 1-tap Edit).
    var preCollapsed = pre === 10 && !preChecklistExpanded;
    $('preflightCard').classList.remove('hidden');
    $('preflightCard').classList.toggle('collapsed', preCollapsed);
    if ($('preFullHead')) $('preFullHead').classList.toggle('hidden', preCollapsed);
    if ($('preList')) $('preList').classList.toggle('hidden', preCollapsed);
    if ($('preMissionChecks')) $('preMissionChecks').classList.toggle('hidden', preCollapsed);
    if ($('preSummaryBar')) $('preSummaryBar').classList.toggle('hidden', !preCollapsed);
    $('postflightCard').classList.toggle('hidden', post === 5);
    $('preCount').textContent = pre + ' / 10';
    $('postCount').textContent = post + ' / 5';
    $('ckSummary').innerHTML = 'Completed Checklist (' + all + ' / 15) <span class="ckcaret">&#9662;</span>';
    // Keep stored Hobbs snapshot current if he edits a Hobbs after confirming it.
    var changed = false;
    CK_ITEMS.forEach(function (it) {
      if (it.hobbs && c.done[it.id]) {
        var v = $(it.hobbs).value === '' ? '' : hobbsStr(hobbsVal($(it.hobbs).value));
        if (c.done[it.id].hobbs !== v) { c.done[it.id].hobbs = v; changed = true; }
      }
    });
    if (changed) ckSave(c);
    var html = '';
    [['pre', 'Pre-Flight'], ['post', 'Post-Flight &amp; Closeout']].forEach(function (ph) {
      var items = CK_ITEMS.filter(function (it) { return it.phase === ph[0] && c.done[it.id]; });
      html += '<div class="ckgroup">' + ph[1] + '</div>';
      if (!items.length) { html += '<p class="cknone">Nothing checked yet.</p>'; return; }
      items.forEach(function (it) {
        var rec = c.done[it.id];
        html += '<div class="ckdonerow" data-ckdone="' + it.id + '">' +
          '<button type="button" class="ckdonebox" data-uncheck="' + it.id + '" aria-label="Uncheck ' + esc(it.label) + '">&#10003;</button>' +
          '<span class="ckdonelabel">' + esc(it.label) +
          (it.hobbs ? ' <strong class="ckhobbsval">' + (rec.hobbs ? esc(rec.hobbs) : '&mdash;') + '</strong>' : '') + '</span>' +
          (it.hobbs ? '<button type="button" class="btn ckedit" data-kp="' + (it.id === 'startHobbs' ? 'hobbsStart' : 'hobbsEnd') + '">Edit</button>' : '') +
          '<span class="cktime">' + esc(rec.t || '') + '</span>' +
          '</div>';
      });
    });
    $('ckDoneList').innerHTML = html;
  }
  function initChecklist() {
    if (!$('preflightCard')) return;
    Array.prototype.forEach.call(document.querySelectorAll('#view-fuel .ckrow[data-ck]'), function (row) {
      if (row.classList.contains('ckhobbs') || row.classList.contains('ckfreq') || row.classList.contains('ckloadcalc')) return;
      row.addEventListener('click', function () { checkItem(row.dataset.ck); });
      row.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); checkItem(row.dataset.ck); } });
    });
    Array.prototype.forEach.call(document.querySelectorAll('#view-fuel .ckrow.ckloadcalc .ckbox'), function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        // v37.2: completes only when PIC and HMGB have both signed (manager signature required before first flight).
        if (window.FireBugLoadCalc && typeof window.FireBugLoadCalc.dualSignedToday === 'function' && !window.FireBugLoadCalc.dualSignedToday()) {
          toast('Load Calc needs both PIC and HMGB signatures before it can be checked off');
          return;
        }
        checkItem('loadcalc');
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('#view-fuel .ckcheck[data-ckbtn]'), function (b) {
      b.addEventListener('click', function (ev) { ev.preventDefault(); checkItem(b.dataset.ckbtn); });
    });
    $('ckDoneList').addEventListener('click', function (ev) {
      var u = ev.target.closest('[data-uncheck]');
      if (u) { uncheckItem(u.dataset.uncheck); return; }
      var ed = ev.target.closest('[data-kp]');
      if (ed) { ev.preventDefault(); openKeypad(ed.dataset.kp); }
    });
    if ($('preEditBtn')) $('preEditBtn').addEventListener('click', function () {
      preChecklistExpanded = true;
      renderChecklist();
      var dr = $('ckDrawer');
      if (dr) dr.open = true;
    });
    Array.prototype.forEach.call(document.querySelectorAll('#view-fuel .ckrow.ckfreq'), function (row) {
      row.addEventListener('click', function (ev) {
        if (ev.target.closest && ev.target.closest('button')) return;
        checkItem(row.dataset.ck);
      });
    });
    $('ckResetBtn').addEventListener('click', function () {
      if (ckDoneCount(ckState()) && !confirm('Reset the flight checklist? Hobbs, fuel and dip counts stay as they are.')) return;
      preChecklistExpanded = false;
      resetChecklist();
    });
    renderChecklist();
  }

  // ---------------- theme ----------------
  function applyTheme(theme) {
    document.body.classList.toggle('dark', theme !== 'light');
    $('themeBtn').textContent = theme === 'light' ? '☾' : '☀';
    var meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#1e293b' : '#0f172a');
  }

  // ---------------- init ----------------
  function bind() {
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) { b.addEventListener('click', function () { showView(b.dataset.view); }); });
    $('themeBtn').addEventListener('click', function () {
      var next = document.body.classList.contains('dark') ? 'light' : 'dark';
      applyTheme(next); save(LS.theme, next);
    });

    $('flightForm').addEventListener('submit', onSave);
    Array.prototype.forEach.call(document.querySelectorAll('#logModeSwitch .modebtn'), function (b) {
      b.addEventListener('click', function () { setLogMode(b.dataset.logmode); });
    });
    $('spDayTotal').addEventListener('input', updateSplitRemain);
    $('spRows').addEventListener('input', onSplitInput);
    $('spRows').addEventListener('change', onSplitInput);
    $('spRows').addEventListener('click', onSplitClick);
    $('spAddBtn').addEventListener('click', function () { splitRows.push(newSplitRow('Fire')); renderSplitRows(); });
    $('spSaveBtn').addEventListener('click', saveSplit);
    initFuel();
    initFlightTimer();
    initCockpitHud();
    initMountain();
    initDip();
    initOps();
    initKeypad();
    initGps();
    initChecklist();
    initCockpitTab();
    $('cancelEditBtn').addEventListener('click', function () { resetForm(); showView('history'); });
    $('fType').addEventListener('change', function () {
      $('customTypeRow').classList.toggle('hidden', this.value !== '__custom');
      if (this.value === '__custom') $('customTypeInput').focus();
    });
    $('addCustomTypeBtn').addEventListener('click', function () {
      var t = $('customTypeInput').value.trim();
      if (!t) return;
      if (state.customTypes.indexOf(t) < 0 && BASE_TYPES.indexOf(t) < 0) { state.customTypes.push(t); save(LS.types, state.customTypes); }
      $('customTypeInput').value = '';
      $('customTypeRow').classList.add('hidden');
      renderTypeSelect(t);
    });
    $('fTail').addEventListener('change', function () {
      var v = this.value;
      $('newTailRow').classList.toggle('hidden', v !== '__new');
      if (v === '__new') { $('newTailInput').focus(); }
      else if (v) { state.lastTail = cleanTail(v); save(LS.lastTail, state.lastTail); }
      if (!state.editingId) prefillFormHobbs(); else updateFormHobbsNote();
    });
    $('addTailBtn').addEventListener('click', addTailFromInput);
    $('newTailInput').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); addTailFromInput(); }
    });
    function refreshQuickBtns() {
      var tot = num($('fTotal').value);
      var pic = num($('fPic').value);
      var sic = num($('fSic').value);
      var xc = num($('fXc').value);
      var hasTot = $('fTotal').value !== '' && tot > 0;
      var picOn = hasTot && Math.abs(pic - tot) < 0.05 && sic < 0.05;
      var sicOn = hasTot && Math.abs(sic - tot) < 0.05 && pic < 0.05;
      var xcOn = hasTot && Math.abs(xc - tot) < 0.05;
      Array.prototype.forEach.call(document.querySelectorAll('[data-quick]'), function (b) {
        var q = b.dataset.quick;
        var on = (q === 'pic' && picOn) || (q === 'sic' && sicOn) || (q === 'xc' && xcOn);
        b.classList.toggle('active', on);
        var base = q === 'pic' ? 'All PIC' : q === 'sic' ? 'All SIC' : 'All XC';
        b.textContent = on ? ('\u2713 ' + base) : base;
      });
      var sum = $('fQuickSum');
      if (sum) {
        var parts = [];
        if (pic > 0) parts.push('PIC ' + fmt(pic));
        if (sic > 0) parts.push('SIC ' + fmt(sic));
        if (xc > 0) parts.push('XC ' + fmt(xc));
        sum.textContent = parts.length ? ('Set: ' + parts.join(' \u00b7 ') + ' hrs') : '';
        sum.classList.toggle('hidden', !parts.length);
      }
    }
    window.refreshQuickBtns = refreshQuickBtns;
    window.addEventListener('popstate', function (ev) {
      var v = (ev.state && ev.state.view) || (location.hash ? location.hash.slice(1) : '');
      if (v && $('view-' + v)) showView(v, { fromPop: true });
      else showView(IS_DEMO ? 'fuel' : 'log', { fromPop: true });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-quick]'), function (b) {
      b.addEventListener('click', function () {
        var total = $('fTotal').value;
        if (total === '' || num(total) <= 0) { toast('Enter Total Flight Time first'); $('fTotal').focus(); return; }
        var q = b.dataset.quick;
        if (q === 'pic') { $('fPic').value = total; $('fSic').value = ''; toast('PIC set to ' + fmt(num(total)) + ' hrs'); }
        if (q === 'sic') { $('fSic').value = total; $('fPic').value = ''; toast('SIC set to ' + fmt(num(total)) + ' hrs'); }
        if (q === 'xc') {
          if (Math.abs(num($('fXc').value) - num(total)) < 0.05) { $('fXc').value = ''; toast('XC cleared'); }
          else { $('fXc').value = total; toast('XC set to ' + fmt(num(total)) + ' hrs'); }
        }
        refreshQuickBtns();
      });
    });
    ['fTotal', 'fPic', 'fSic', 'fXc'].forEach(function (id) {
      if ($(id)) $(id).addEventListener('input', refreshQuickBtns);
    });
    refreshQuickBtns();
    Object.keys(FLAG_FIELDS).forEach(function (flag) {
      var f = FLAG_FIELDS[flag];
      $(f.cb).addEventListener('change', function () {
        if (this.checked) { if (!$(f.hrs).value) $(f.hrs).value = $('fTotal').value || ''; }
        else { $(f.hrs).value = ''; if (flag === 'longLine') $('fLineLength').value = ''; }
        refreshToggleUI();
      });
    });
    ['fHoist', 'fFire', 'fAlaska'].forEach(function (id) { $(id).addEventListener('change', function () { refreshToggleUI(); syncFormAutoOverwater(); }); });
    $('fOverwater').addEventListener('change', function () { owManual = true; owAutoApplied = false; });
    $('fMountain').addEventListener('change', function () {
      if (!state.editingId) formMtnOv = this.checked ? 'on' : 'off';
      formMtnAuto = false;
      paintMtnPill('fMountainBtn', 'fMountainLabel', 'fMountainWhy', formMountainEval());
    });
    $('fMountainHrs').addEventListener('input', function () { if (!state.editingId && $('fMountain').checked) { formMtnOv = 'on'; formMtnAuto = false; } });
    if ($('fMountainHrsDirect')) {
      $('fMountainHrsDirect').addEventListener('input', onDirectMtnHrsInput);
      $('fMountainHrs').addEventListener('input', function () { mirrorMtnHrs('fMountainHrs', 'fMountainHrsDirect'); });
      $('fTotal').addEventListener('input', function () { setTimeout(function () { mirrorMtnHrs('fMountainHrs', 'fMountainHrsDirect'); }, 0); });
    }
    $('fOverwaterHrs').addEventListener('input', function () { owManual = true; owAutoApplied = false; });
    // If total time changes and a mission hours field still equals the old total, keep them matched.
    var lastTotal = '';
    $('fTotal').addEventListener('focus', function () { lastTotal = this.value; });
    $('fTotal').addEventListener('input', function () {
      var v = this.value;
      Object.keys(FLAG_FIELDS).forEach(function (flag) {
        var f = FLAG_FIELDS[flag];
        if ($(f.cb).checked && ($(f.hrs).value === '' || $(f.hrs).value === lastTotal)) $(f.hrs).value = v;
      });
      lastTotal = v;
    });

    $('searchBox').addEventListener('input', function () { state.search = this.value; renderHistory(); });
    $('filterPills').addEventListener('click', function (ev) {
      var b = ev.target.closest('.pill'); if (!b) return;
      state.filter = b.dataset.filter; renderHistory();
    });
    $('entryList').addEventListener('click', function (ev) {
      var card = ev.target.closest('.entry'); if (card) openModal(card.dataset.id);
    });
    $('closeModalBtn').addEventListener('click', closeModal);
    $('entryModal').addEventListener('click', function (ev) { if (ev.target.closest && ev.target.closest('#fdCloseX')) closeModal(); }); // v30 top-right ✕
    $('entryModal').addEventListener('click', function (ev) { if (ev.target === this) closeModal(); });
    $('editEntryBtn').addEventListener('click', function () {
      var e = state.entries.find(function (x) { return x.id === state.modalId; });
      closeModal(); if (e) loadEntryIntoForm(e);
    });
    $('deleteEntryBtn').addEventListener('click', function () { if (state.modalId) deleteEntry(state.modalId); });
    $('cancelDeleteBtn').addEventListener('click', resetDeleteArm);

    $('printBtn').addEventListener('click', function () { buildPrint(); window.print(); });

    if ($('saveSettingsBtn')) $('saveSettingsBtn').addEventListener('click', function () { connectNotice = null; readSettingsForm(); persistSettings(); renderBackup(); toast('Settings saved on this device'); });
    if ($('showTokenBtn')) $('showTokenBtn').addEventListener('click', function () {
      var i = $('sToken'); if (!i) return; var show = i.type === 'password'; i.type = show ? 'text' : 'password'; this.textContent = show ? 'Hide' : 'Show';
    });
    if ($('genTokenBtn')) $('genTokenBtn').addEventListener('click', function () {
      var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
      var a = new Uint8Array(20); crypto.getRandomValues(a);
      var s = ''; for (var i = 0; i < a.length; i++) s += chars[a[i] % chars.length];
      if ($('sToken')) { $('sToken').value = s; $('sToken').type = 'text'; } if ($('showTokenBtn')) $('showTokenBtn').textContent = 'Hide';
      toast('Passphrase generated');
    });
    if ($('sAutoSync')) $('sAutoSync').addEventListener('change', function () { readSettingsForm(); persistSettings(); });
    if ($('testConnBtn')) $('testConnBtn').addEventListener('click', function () { connectNotice = null; testConnection(); });
    if ($('syncNowBtn')) $('syncNowBtn').addEventListener('click', function () { connectNotice = null; syncPending(false); });
    if ($('pullBtn')) $('pullBtn').addEventListener('click', function () { connectNotice = null; pullFromSheet(); });
    if ($('copyScriptBtn')) $('copyScriptBtn').addEventListener('click', copyScript);
    $('exportCsvBtn').addEventListener('click', exportCsv);
    $('exportJsonBtn').addEventListener('click', exportJson);
    $('importFile').addEventListener('change', onImportFile);
    if ($('loadSeedBtn')) $('loadSeedBtn').addEventListener('click', function () { loadReconciledLogbook(); });
    if ($('seedBannerBtn')) $('seedBannerBtn').addEventListener('click', function () { loadReconciledLogbook(); });
    $('wipeBtn').addEventListener('click', function () {
      if (!state.entries.length) { toast('No local flights to erase'); return; }
      if (!confirm('Erase ALL ' + state.entries.length + ' flights stored on this device? Export a backup first. Your Google Sheet is not changed.')) return;
      if (!confirm('Are you sure? This cannot be undone on this device.')) return;
      state.entries = []; state.deleted = []; persistEntries(); updateSyncPill(); renderBackup(); toast('Local flights erased');
    });

    window.addEventListener('online', function () { updateSyncPill(); if (syncConfigured() && state.settings.autoSync) syncPending(true); });
    window.addEventListener('offline', updateSyncPill);
    window.addEventListener('beforeprint', function () { if (state.view !== 'totals') showView('totals'); buildPrint(); });
  }

  var connectNotice = null; // v32 { msg, cls } shown in the Backup status box after a 1-tap connect link
  // ======================= 1-tap Google Sheets connect link (#connect=...) — v32 =======================
  // A one-time link like ./#connect=<base64url JSON {scriptUrl, token, sheetUrl, autoSync}> configures
  // Auto-Sync without typing. The hash is wiped from the URL bar/history immediately so the token never lingers.
  function decodeBase64UrlUtf8(str) {
    var b64 = String(str || '').replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
    try { b64 = decodeURIComponent(b64); } catch (e) {}
    b64 = b64.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    var pct = ''; for (var j = 0; j < bytes.length; j++) pct += '%' + ('0' + bytes[j].toString(16)).slice(-2);
    return decodeURIComponent(pct);
  }
  function clearConnectHash() {
    try { history.replaceState(null, '', location.pathname + location.search); }
    catch (e) { try { location.hash = ''; } catch (_) {} }
  }
  function connectToast(msg, ms) {
    toast(msg);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { $('toast').classList.remove('show'); }, ms || 6000);
  }
  function connectPing() {
    var autoOn = state.settings.autoSync !== false;
    var savedNote = 'Settings saved on this device' + (autoOn ? ' with Auto-Sync ON' : '') + '.';
    if (!navigator.onLine) {
      connectNotice = { msg: 'Google Sheets settings saved \u2713 \u2014 you appear to be offline, so the connection was not tested yet.\n' + savedNote + ' Tap Test Connection once you have signal.', cls: 'err' };
      syncStatus('Google Sheets settings saved \u2713 \u2014 you appear to be offline, so the connection was not tested yet.\n' + savedNote + ' Tap Test Connection once you have signal.', 'err');
      connectToast('Google Sheets settings saved \u2014 offline, will connect when online');
      return;
    }
    syncStatus('Connecting to Google Sheets\u2026');
    fetch(scriptUrlWith({ action: 'ping', token: state.settings.token }), { method: 'GET', redirect: 'follow' })
      .then(parseJsonResponse)
      .then(function (r) {
        if (r && r.ok) {
          connectNotice = { msg: 'Connected \u2713 Google Sheets' + (autoOn ? ' \u2014 Auto-Sync ON' : ' \u2014 Auto-Sync OFF') + '. "Logbook" tab has ' + r.count + ' entries.', cls: 'ok' };
          renderBackup();
          syncStatus('Connected \u2713 Google Sheets' + (autoOn ? ' \u2014 Auto-Sync ON' : ' \u2014 Auto-Sync OFF') + '. "Logbook" tab has ' + r.count + ' entries.', 'ok');
          connectToast('Connected to Google Sheets \u2014 Auto-Sync ' + (autoOn ? 'ON' : 'OFF'));
          updateSyncPill();
          if (autoOn && (pendingEntries().length || state.deleted.length)) syncPending(true);
        } else {
          connectNotice = { msg: 'Google Sheets settings saved, but the connection test failed: ' + ((r && r.error) || 'unknown error') + '\n' + savedNote, cls: 'err' };
          syncStatus('Google Sheets settings saved, but the connection test failed: ' + ((r && r.error) || 'unknown error') + '\n' + savedNote, 'err');
          connectToast('Settings saved \u2014 Google Sheets connection test failed');
        }
      })
      .catch(function (err) {
        connectNotice = { msg: 'Google Sheets settings saved, but Google could not be reached (' + err.message + ').\n' + savedNote + ' Tap Test Connection when you have signal.', cls: 'err' };
        syncStatus('Google Sheets settings saved, but Google could not be reached (' + err.message + ').\n' + savedNote + ' Tap Test Connection when you have signal.', 'err');
        connectToast('Settings saved \u2014 could not reach Google Sheets right now');
      });
  }
  // Returns true if the URL carried a #connect= payload (handled or rejected).
  function handleConnectHash() {
    var h = location.hash || '';
    if (h.indexOf('#connect=') !== 0) return false;
    var raw = h.slice('#connect='.length);
    clearConnectHash(); // wipe immediately, before anything else
    if (IS_DEMO) { toast(DEMO_SYNC_MSG); return true; }
    var payload = null;
    try { payload = JSON.parse(decodeBase64UrlUtf8(raw)); } catch (e) { payload = null; }
    var scriptUrl = payload && typeof payload.scriptUrl === 'string' ? payload.scriptUrl.trim() : '';
    var token = payload && (typeof payload.token === 'string' || typeof payload.token === 'number') ? String(payload.token).trim() : '';
    showView('backup');
    if (!payload || typeof payload !== 'object' || scriptUrl.indexOf('https://script.google.com/macros/s/') !== 0 || !token) {
      connectNotice = { msg: 'This connect link is invalid or incomplete, so nothing was changed.\nAsk for a fresh 1-tap connect link.', cls: 'err' };
      renderBackup();
      syncStatus('This connect link is invalid or incomplete, so nothing was changed.\nAsk for a fresh 1-tap connect link.', 'err');
      connectToast('Connect link invalid \u2014 settings not changed');
      return true;
    }
    state.settings.scriptUrl = scriptUrl;
    state.settings.token = token;
    if (typeof payload.sheetUrl === 'string' && payload.sheetUrl.trim()) state.settings.sheetUrl = payload.sheetUrl.trim();
    state.settings.autoSync = payload.autoSync === undefined || payload.autoSync === null ? true : !(payload.autoSync === false || payload.autoSync === 'false' || payload.autoSync === 0);
    persistSettings();
    renderBackup();
    updateSyncPill();
    connectPing();
    return true;
  }

  function init() {
    state.entries = (load(LS.entries, []) || []).map(normalizeEntry);
    state.deleted = load(LS.deleted, []) || [];
    var s = load(LS.settings, null);
    if (s) Object.keys(s).forEach(function (k) { state.settings[k] = s[k]; });
    state.customTypes = load(LS.types, []) || [];
    state.tails = (load(LS.tails, []) || []).map(cleanTail).filter(Boolean);
    state.lastTail = cleanTail(load(LS.lastTail, '') || '');
    collectTailsFromEntries();
    if (!state.lastTail && state.entries.length) state.lastTail = cleanTail(state.entries[state.entries.length - 1].tail);
    applyTheme(load(LS.theme, 'dark'));
    sortEntries();
    bind();
    resetForm();
    updateSyncPill();
    if (navigator.storage && navigator.storage.persist) { navigator.storage.persist().catch(function () {}); }
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      window.addEventListener('load', function () { navigator.serviceWorker.register('./sw.js').catch(function () {}); });
    }
    if (syncConfigured() && state.settings.autoSync && navigator.onLine && (pendingEntries().length || state.deleted.length)) syncPending(true);
    var rollingDay = todayISO();
    setInterval(function () {
      var now = todayISO();
      if (now !== rollingDay) { rollingDay = now; if (state.view === 'totals') renderTotals(); if (state.view === 'limits') renderLimits(); if (state.view === 'duty') renderDuty(); }
    }, 60000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && state.view === 'totals') renderTotals();
    });
    migrateExternalLoadBaseline();
    autoLoadSeedIfEmpty().then(function () { migrateExternalLoadBaseline(); if (state.view === 'totals') renderTotals(); });
    if (IS_DEMO) initDemo();
    handleConnectHash();
    initFlow();
    initDuty();
    initReserveSetting();
    if (window.FBHmgb && window.FBHmgb.init) window.FBHmgb.init();
    initSolar();
  }
  // If the app is already open (e.g. Home Screen PWA) and the 1-tap link only changes the hash, handle it too.
  window.addEventListener('hashchange', function () { if ((location.hash || '').indexOf('#connect=') === 0) handleConnectHash(); });

  // ======================= Demo Mode UI & flight-time fast-forward (v24) =======================
  var DEMO_FIRES = ['Phelan Fire', 'Dragon Bravo', 'Little Giant Fire'];
  var DEMO_SITES = ['Lake Powell Dip', 'Pine Creek Pond', 'North Reservoir'];
  function demoClearKeys() {
    var kill = [];
    for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(DEMO_PREFIX) === 0) kill.push(k); }
    kill.forEach(function (k) { localStorage.removeItem(k); });
  }
  function demoSetElapsed(minutes) {
    var m = parseFloat(String(minutes).replace(',', '.'));
    if (!isFinite(m) || m < 0 || m > 24 * 60) { toast('Enter elapsed minutes (0\u20131440)'); return; }
    var f = fuelState();
    var now = Date.now();
    var prevStart = effectiveFlightStartTime();
    if (f.start === '') f.start = '2000';
    var newStart = now - Math.round(m * 60000);
    var deltaMs = prevStart ? (newStart - prevStart) : 0;
    if (f.checkTime && f.current !== '') {
      var prevInterval = Math.max(0, f.checkTime - f.startTime);
      if (prevInterval >= 60000 && (m * 60000) >= prevInterval) {
        // Keep measured burn interval constant so burn rate stays locked while live Bug-Out countdown advances!
        f.checkTime = newStart + prevInterval;
      } else {
        f.checkTime = now;
      }
    }
    f.startTime = newStart;
    f.frozenAt = 0;
    saveFlightTimer({ running: true, startTime: newStart, endTime: null });
    saveFuel(f);
    if (deltaMs && typeof shiftCockpitAlarmBy === 'function') shiftCockpitAlarmBy(deltaMs);
    renderFuel();
    renderFlightTimer();
    if (typeof renderCockpitHud === 'function') renderCockpitHud();
    if (typeof checkCockpitAlerts === 'function') checkCockpitAlerts();
    renderOpsPreviewSafe();
    renderDemoStatus();
    toast('Demo elapsed set to ' + (Math.round(m * 10) / 10) + ' min');
  }
  function renderDemoStatus() {
    var el = $('demoElapsedStatus');
    if (!el) return;
    var f = fuelState();
    if (!f.startTime) { el.textContent = 'Simulated elapsed since Start Fuel: not started \u2014 tap a time (Start Fuel seeds to 2,000 lbs)'; return; }
    var mins = elapsedMs(f) / 60000;
    el.textContent = 'Simulated elapsed since Start Fuel: ' + Math.round(mins) + ' min';
  }
  function initDemo() {
    document.body.classList.add('demomode');
    if ($('demoBanner')) $('demoBanner').classList.remove('hidden');
    if ($('demoTimerCard')) $('demoTimerCard').classList.remove('hidden');
    if ($('backupDemoCard')) $('backupDemoCard').classList.add('hidden');
    if (!pickList('fire').length) save(PICKS.fire.ls, DEMO_FIRES.slice());
    if (!pickList('site').length) save(PICKS.site.ls, DEMO_SITES.slice());
    renderPicks();
    showView('fuel');
    var card = $('demoTimerCard');
    if (card) {
      card.addEventListener('click', function (ev) {
        var b = ev.target.closest ? ev.target.closest('[data-demo-min],[data-demo-add]') : null;
        if (!b) return;
        if (b.hasAttribute('data-demo-min')) demoSetElapsed(b.getAttribute('data-demo-min'));
        else {
          var eff = effectiveFlightStartTime();
          var cur = eff ? Math.round(effectiveFlightElapsedMs() / 60000) : 0;
          demoSetElapsed(cur + (+b.getAttribute('data-demo-add') || 0));
        }
      });
    }
    if ($('demoApplyBtn')) $('demoApplyBtn').addEventListener('click', function () {
      var v = $('demoMinInput').value;
      if (v === '') { toast('Enter minutes first'); return; }
      demoSetElapsed(v);
    });
    if ($('demoMinInput')) $('demoMinInput').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); $('demoApplyBtn').click(); } });
    if ($('demoResetBtn')) $('demoResetBtn').addEventListener('click', function () {
      demoClearKeys();
      location.replace('./?demo=1');
    });
    renderDemoStatus();
    setInterval(renderDemoStatus, 1000);
  }

  // ======================= GPS Coordinate Converter (v17, 100% offline) =======================
  var GPS_RECENT_LS = 'hlog.gpsRecent.v1';
  var gps = { mode: 'auto', defLat: 'N', defLon: 'W', kbd: false, active: 'gpsLat', source: 'split', sel: {}, result: null, interps: [], pick: 0, rowLat: {}, rowLon: {} };
  function gpsRecent() { var r = load(GPS_RECENT_LS, []); return Array.isArray(r) ? r : []; }
  function gpsRemember(lat, lon, input) {
    var r = gpsRecent().filter(function (x) { return Math.abs(x.lat - lat) > 1e-7 || Math.abs(x.lon - lon) > 1e-7; });
    r.unshift({ lat: lat, lon: lon, input: String(input || '').slice(0, 60), t: Date.now() });
    save(GPS_RECENT_LS, r.slice(0, 5));
    renderGpsRecent();
  }
  function renderGpsRecent() {
    var box = $('gpsRecent'); if (!box) return;
    var r = gpsRecent();
    if (!r.length) { box.innerHTML = '<p class="muted small">No recent coordinates yet.</p>'; return; }
    box.innerHTML = r.map(function (x, i) {
      var f = window.GpsConvert.formats(x.lat, x.lon);
      var tm = ''; try { var d = new Date(x.t); tm = pad(d.getHours()) + ':' + pad(d.getMinutes()); } catch (e) {}
      return '<button type="button" class="gpsrecentitem" data-recent="' + i + '"><span class="gr1">' + esc(f.short) + '</span><span class="gr2">' + esc(f.ffDD) + (x.input ? ' &middot; typed: ' + esc(x.input) : '') + ' &middot; ' + esc(tm) + '</span></button>';
    }).join('');
  }
  function gpsSetStatus(msg, bad) { var s = $('gpsStatus'); s.textContent = msg; s.classList.toggle('bad', !!bad); }
  function gpsShow(lat, lon, meta) {
    var f = window.GpsConvert.formats(lat, lon);
    gps.result = { lat: lat, lon: lon, f: f };
    $('gpsGarminLat').textContent = f.garminLat2;
    $('gpsGarminLon').textContent = f.garminLon2;
    $('gpsGarmin3Lat').textContent = f.garminLat3;
    $('gpsGarmin3Lon').textContent = f.garminLon3;
    $('gpsFfDDMLat').textContent = f.ffDDMLat;
    $('gpsFfDDMLon').textContent = f.ffDDMLon;
    $('gpsFfDDLat').textContent = f.ffDDLat;
    $('gpsFfDDLon').textContent = f.ffDDLon;
    $('gpsGarmin2').textContent = f.garmin2;
    $('gpsGarmin3').textContent = f.garmin3;
    $('gpsFfDD').textContent = f.ffDD;
    $('gpsFfDDM').textContent = f.ffDDM;
    $('gpsFfDMS').textContent = f.ffDMS;
    $('gpsDms').textContent = f.dms;
    $('gpsDd').textContent = f.dd;
    $('gpsUtm').textContent = f.utm;
    $('gpsMgrs').textContent = f.mgrs;
    $('gpsResults').classList.remove('hidden');
    if (typeof mtnRememberGps === 'function') mtnRememberGps(lat, lon);
    return f;
  }
  function gpsHide() { gps.result = null; $('gpsResults').classList.add('hidden'); }
  function renderGpsChips() {
    var box = $('gpsChips'); if (!box) return;
    var list = gps.interps || [];
    if (list.length < 2) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    box.innerHTML = '<div class="gpschipslbl">Read as &middot; tap to switch</div><div class="gpschiprow">' + list.map(function (it, i) {
      return '<button type="button" class="gpschip' + (i === gps.pick ? ' on' : '') + '" data-interp="' + i + '">' + esc(it.label) + '</button>';
    }).join('') + '</div>';
    box.classList.remove('hidden');
  }
  function gpsStructuredString() {
    var v = function (id) { return ($(id).value || '').trim(); };
    if (gps.mode === 'dms') {
      if (!v('dmsLatD') && !v('dmsLonD')) return '';
      return v('dmsLatD') + ' ' + (v('dmsLatM') || '0') + ' ' + (v('dmsLatS') || '0') + ' ' + $('dmsLatH').textContent + ' / ' + v('dmsLonD') + ' ' + (v('dmsLonM') || '0') + ' ' + (v('dmsLonS') || '0') + ' ' + $('dmsLonH').textContent;
    }
    if (gps.mode === 'ddm') {
      if (!v('ddmLatD') && !v('ddmLonD')) return '';
      return v('ddmLatD') + ' ' + (v('ddmLatM') || '0') + ' ' + $('ddmLatH').textContent + ' / ' + v('ddmLonD') + ' ' + (v('ddmLonM') || '0') + ' ' + $('ddmLonH').textContent;
    }
    if (gps.mode === 'dd') {
      if (!v('ddLat') && !v('ddLon')) return '';
      return v('ddLat') + ' ' + $('ddLatH').textContent + ' / ' + v('ddLon') + ' ' + $('ddLonH').textContent;
    }
    if (gps.mode === 'grid') return v('gpsGridInput');
    // v29: Auto mode has separate Latitude / Longitude fields plus the freeform paste box.
    var free = ($('gpsInput').value || '').trim();
    var la = v('gpsLat'), lo = v('gpsLon');
    if (gps.source === 'free' && free) return free;
    if (la || lo) return (la + ' ' + lo).trim();
    return free;
  }
  var gpsLastInput = '';
  function gpsConvertNow(remember) {
    if (!window.GpsConvert) return;
    var str = gpsStructuredString();
    gps.interps = []; gps.pick = 0;
    if (!str) { gpsHide(); renderGpsChips(); gpsSetStatus('Enter a coordinate in any format.', false); return; }
    var mode = gps.mode === 'grid' ? 'utmmgrs' : gps.mode; // v29: parser expects the UTM/MGRS mode name
    var r = window.GpsConvert.parse(str, { mode: mode, defLat: gps.defLat, defLon: gps.defLon });
    if (!r.ok) { gpsHide(); renderGpsChips(); gpsSetStatus(r.error, true); return; }
    if (r.interps && r.interps.length > 1) {
      gps.interps = r.interps;
      for (var i = 0; i < r.interps.length; i++) if (r.interps[i].kind === r.chosen) gps.pick = i;
    }
    gpsShow(r.lat, r.lon);
    renderGpsChips();
    var msg = 'Read as ' + r.format + '.';
    if (r.precisionM && r.precisionM > 1) msg += ' MGRS precision ' + r.precisionM + ' m (center of square).';
    if (r.assumed && r.assumed.length) msg += ' Assumed ' + r.assumed.join(' & ') + '.';
    if (gps.interps.length > 1) msg += ' Other readings are one tap away above.';
    gpsSetStatus(msg, false);
    gpsLastInput = str;
    if (remember) gpsRemember(r.lat, r.lon, str);
  }
  function gpsPickInterp(i) {
    var it = gps.interps[i]; if (!it) return;
    gps.pick = i;
    gpsShow(it.lat, it.lon);
    renderGpsChips();
    var names = { DD: 'Decimal Degrees', DDM: 'Degrees Decimal Minutes', DMS: 'Degrees Minutes Seconds' };
    gpsSetStatus('Read as ' + names[it.kind] + ' (your choice).', false);
    gpsRemember(it.lat, it.lon, gpsLastInput);
  }
  function gpsApplyDefaultsToRows() {
    ['dms', 'ddm', 'dd'].forEach(function (m) {
      if ($(m + 'LatH') && !gps.rowLat[m]) $(m + 'LatH').textContent = gps.defLat;
      if ($(m + 'LonH') && !gps.rowLon[m]) $(m + 'LonH').textContent = gps.defLon;
    });
    Array.prototype.forEach.call(document.querySelectorAll('.hembtn[data-hem]'), function (b) {
      var on = b.dataset.hem === 'lat' ? b.dataset.val === gps.defLat : b.dataset.val === gps.defLon;
      b.classList.toggle('on', on);
    });
    $('gpsHemAssume').textContent = gps.defLat + ' & ' + gps.defLon;
  }
  function gpsSetMode(m) {
    gps.mode = m;
    Array.prototype.forEach.call(document.querySelectorAll('#gpsModes .gpsmode'), function (b) { b.classList.toggle('active', b.dataset.mode === m); });
    $('gpsPaneAuto').classList.toggle('hidden', m !== 'auto');
    $('gpsPaneDms').classList.toggle('hidden', m !== 'dms');
    $('gpsPaneDdm').classList.toggle('hidden', m !== 'ddm');
    $('gpsPaneDd').classList.toggle('hidden', m !== 'dd');
    $('gpsPaneGrid').classList.toggle('hidden', m !== 'grid');
    gps.active = gpsModeFields()[0];
    gpsConvertNow(false);
    gpsRenderActive();
  }
  var GPS_FIELD_IDS = ['gpsLat', 'gpsLon', 'gpsInput', 'gpsGridInput', 'dmsLatD', 'dmsLatM', 'dmsLatS', 'dmsLonD', 'dmsLonM', 'dmsLonS', 'ddmLatD', 'ddmLatM', 'ddmLonD', 'ddmLonM', 'ddLat', 'ddLon'];
  var GPS_FIELD_NAMES = {
    gpsLat: 'LATITUDE', gpsLon: 'LONGITUDE', gpsInput: 'PASTE / FREEFORM BOX', gpsGridInput: 'UTM / MGRS',
    dmsLatD: 'LAT DEG', dmsLatM: 'LAT MIN', dmsLatS: 'LAT SEC', dmsLonD: 'LON DEG', dmsLonM: 'LON MIN', dmsLonS: 'LON SEC',
    ddmLatD: 'LAT DEG', ddmLatM: 'LAT DECIMAL MIN', ddmLonD: 'LON DEG', ddmLonM: 'LON DECIMAL MIN', ddLat: 'LATITUDE (DD)', ddLon: 'LONGITUDE (DD)'
  };
  var GPS_MODE_FIELDS = {
    auto: ['gpsLat', 'gpsLon', 'gpsInput'],
    dms: ['dmsLatD', 'dmsLatM', 'dmsLatS', 'dmsLonD', 'dmsLonM', 'dmsLonS'],
    ddm: ['ddmLatD', 'ddmLatM', 'ddmLonD', 'ddmLonM'],
    dd: ['ddLat', 'ddLon'],
    grid: ['gpsGridInput']
  };
  function gpsModeFields() { return GPS_MODE_FIELDS[gps.mode] || GPS_MODE_FIELDS.auto; }
  function gpsActiveEl() {
    if (gpsModeFields().indexOf(gps.active) < 0) gps.active = gpsModeFields()[0];
    return $(gps.active);
  }
  function gpsSel(el) {
    var len = el.value.length;
    var st = null, en = null;
    try { st = el.selectionStart; en = el.selectionEnd; } catch (e) {}
    if (st == null || en == null || document.activeElement !== el) {
      var saved = gps.sel[el.id];
      if (saved) { st = Math.min(saved[0], len); en = Math.min(saved[1], len); } else { st = en = len; }
    }
    return [st, en];
  }
  function gpsRememberSel(el) {
    try { if (el.selectionStart != null) gps.sel[el.id] = [el.selectionStart, el.selectionEnd]; } catch (e) {}
  }
  function gpsSetSel(el, pos) {
    gps.sel[el.id] = [pos, pos];
    if (document.activeElement === el || gps.kbd) { try { el.setSelectionRange(pos, pos); } catch (e) {} }
  }
  function gpsRenderActive() {
    var el = gpsActiveEl();
    Array.prototype.forEach.call(document.querySelectorAll('#view-gps input, #view-gps textarea'), function (x) {
      x.classList.toggle('gps-active', x === el);
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-gpsfield]'), function (w) {
      w.classList.toggle('gpsfield-active', w.dataset.gpsfield === el.id);
    });
    if ($('gpsActiveName')) $('gpsActiveName').textContent = GPS_FIELD_NAMES[el.id] || 'FIELD';
    var nb = $('gpsNextBtn');
    if (nb) {
      var fields = gpsModeFields();
      var i = fields.indexOf(el.id);
      if (gps.mode === 'auto') {
        nb.classList.remove('hidden');
        nb.innerHTML = el.id === 'gpsLat' ? 'Lat &rarr; Lon &#9654;' : (el.id === 'gpsLon' ? '&#9664; Lon &rarr; Lat' : 'Go to Latitude');
      } else if (fields.length > 1) {
        nb.classList.remove('hidden');
        nb.innerHTML = i < fields.length - 1 ? 'Next Field &#9654;' : '&#9664; First Field';
      } else nb.classList.add('hidden');
    }
    var sk = $('gpsSpaceKey');
    if (sk) sk.textContent = (gps.mode === 'auto' && el.id === 'gpsLat') ? 'SPACE = LON' : 'SPACE';
  }
  function gpsSetActive(id, focus) {
    if (GPS_FIELD_IDS.indexOf(id) < 0) return;
    gps.active = id;
    var el = $(id);
    if (focus !== false && el && document.activeElement !== el) {
      try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (_) {} }
      var saved = gps.sel[id];
      var pos = saved ? Math.min(saved[0], el.value.length) : el.value.length;
      try { el.setSelectionRange(saved ? Math.min(saved[0], el.value.length) : pos, saved ? Math.min(saved[1], el.value.length) : pos); } catch (e) {}
    }
    gpsRenderActive();
  }
  function gpsNextField() {
    var fields = gpsModeFields();
    var el = gpsActiveEl();
    var i = fields.indexOf(el.id);
    var next;
    if (gps.mode === 'auto') next = el.id === 'gpsLat' ? 'gpsLon' : 'gpsLat';
    else next = i < fields.length - 1 ? fields[i + 1] : fields[0];
    gps.sel[next] = [$(next).value.length, $(next).value.length];
    gpsSetActive(next, true);
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }
  }
  function gpsFieldEdited(el) {
    if (gps.mode !== 'auto') return;
    if (el.id === 'gpsLat' || el.id === 'gpsLon') {
      gps.source = 'split';
      if ($('gpsInput').value) $('gpsInput').value = '';
    } else if (el.id === 'gpsInput') {
      gps.source = 'free';
      if ($('gpsInput').value) { $('gpsLat').value = ''; $('gpsLon').value = ''; }
    }
  }
  function gpsClear() {
    ['gpsInput', 'gpsLat', 'gpsLon', 'gpsGridInput', 'gpsDipLabel', 'dmsLatD', 'dmsLatM', 'dmsLatS', 'dmsLonD', 'dmsLonM', 'dmsLonS', 'ddmLatD', 'ddmLatM', 'ddmLonD', 'ddmLonM', 'ddLat', 'ddLon'].forEach(function (id) { if ($(id)) $(id).value = ''; });
    gps.sel = {};
    gps.source = 'split';
    $('gpsSaveMsg').textContent = '';
    gps.interps = []; gpsHide(); renderGpsChips();
    // Clearing the converter drops this sortie's GPS coordinate from the Mountain check.
    save(MTN_GPS_LS, null); renderOpsMountain(); renderOpsPreview(); syncFormAutoMountain();
    gpsSetStatus('Enter a coordinate in any format.', false);
    gpsSetActive(gpsModeFields()[0], true);
  }
  function gpsClearField() {
    var el = gpsActiveEl();
    el.value = '';
    gps.sel[el.id] = [0, 0];
    gpsFieldEdited(el);
    gpsConvertNow(false);
    gpsSetActive(el.id, true);
    gpsSetSel(el, 0);
    if (navigator.vibrate) { try { navigator.vibrate(20); } catch (e) {} }
  }
  function gpsInsert(text) {
    var el = gpsActiveEl();
    var sel = gpsSel(el);
    el.value = el.value.slice(0, sel[0]) + text + el.value.slice(sel[1]);
    var pos = sel[0] + text.length;
    gpsFieldEdited(el);
    gpsSetActive(el.id, true);
    gpsSetSel(el, pos);
    gpsConvertNow(false);
    gpsScheduleRemember();
    gpsRenderActive();
  }
  function gpsBackspace() {
    var el = gpsActiveEl();
    var sel = gpsSel(el);
    if (sel[0] !== sel[1]) {
      el.value = el.value.slice(0, sel[0]) + el.value.slice(sel[1]);
      gpsSetSel(el, sel[0]);
    } else if (sel[0] > 0) {
      // Delete exactly one character before the cursor (surrogate-safe).
      var before = el.value.slice(0, sel[0]);
      var cut = before.length - 1;
      if (cut > 0 && /[\uDC00-\uDFFF]/.test(before.charAt(cut)) ) cut--;
      el.value = before.slice(0, cut) + el.value.slice(sel[0]);
      gpsSetSel(el, cut);
    } else {
      return; // Cursor at the very start: nothing to delete (never jumps into the other field).
    }
    gpsFieldEdited(el);
    gpsConvertNow(false);
    gpsScheduleRemember();
  }
  function gpsKey(k) {
    var el = gpsActiveEl();
    if (k === 'back') gpsBackspace();
    else if (k === 'space') {
      if (gps.mode === 'auto' && el.id === 'gpsLat') gpsNextField();
      else if (gps.mode !== 'auto' && gps.mode !== 'grid' && el.id !== 'gpsInput') gpsNextField();
      else { var v = el.value, sel = gpsSel(el); if (!(sel[0] === sel[1] && sel[0] > 0 && /\s/.test(v.charAt(sel[0] - 1)))) gpsInsert(' '); }
    }
    else if (k === 'dot') gpsInsert('.');
    else gpsInsert(k);
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }
  }
  // v18: with the Copy buttons gone, keypad entries are added to Recent Coordinates once typing pauses.
  var gpsRememberTimer = null;
  function gpsScheduleRemember() {
    clearTimeout(gpsRememberTimer);
    gpsRememberTimer = setTimeout(function () { if (gps.result && gpsLastInput) gpsRemember(gps.result.lat, gps.result.lon, gpsLastInput); }, 2500);
  }
  function gpsApplyInputMode() {
    // v29: fields are never readonly, so native Backspace/Delete, selection and paste always work.
    // inputmode="none" keeps the phone keyboard from covering the big cockpit keypad until asked for.
    GPS_FIELD_IDS.forEach(function (id) {
      var el = $(id); if (!el) return;
      el.removeAttribute('readonly');
      if (gps.kbd) el.removeAttribute('inputmode');
      else el.setAttribute('inputmode', 'none');
    });
  }
  function gpsSetKeyboard(on) {
    gps.kbd = on;
    gpsApplyInputMode();
    $('gpsKbdBtn').textContent = on ? '\u2328 Hide phone keyboard (use big digits keypad)' : '\u2328 Use phone keyboard (letters, symbols) \u2014 keypad stays';
    var el = gpsActiveEl();
    if (el) { try { el.blur(); } catch (e) {} gpsSetActive(el.id, true); }
  }
  // Press-and-hold repeat for Backspace; fires once on tap.
  function gpsBindPress(btn, fn, repeat) {
    if (!btn) return;
    var holdT = null, repT = null, down = false, pid = null, sx = 0, sy = 0;
    function stop() { clearTimeout(holdT); clearInterval(repT); holdT = repT = null; down = false; pid = null; }
    btn.addEventListener('pointerdown', function (ev) {
      if (ev.button != null && ev.button !== 0) return;
      ev.preventDefault(); // keep the caret/selection in the active field
      stop();
      down = true; pid = ev.pointerId; sx = ev.clientX; sy = ev.clientY;
      fn(); // act immediately on touch-down (no 300 ms click delay, no missed taps if the layout shifts)
      if (repeat) {
        holdT = setTimeout(function tick() {
          if (!down) return;
          fn();
          repT = setTimeout(tick, 85);
        }, 420);
      }
    });
    // Do NOT stop on pointerleave: touch pointers fire leave right after down on some devices.
    btn.addEventListener('pointermove', function (ev) {
      if (!down || ev.pointerId !== pid) return;
      if (Math.abs(ev.clientX - sx) > 40 || Math.abs(ev.clientY - sy) > 40) stop(); // finger slid away = cancel repeat
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { btn.addEventListener(n, stop); });
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    btn.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    // Keyboard / assistive activation only (detail 0). Real taps/clicks already acted on pointerdown.
    btn.addEventListener('click', function (ev) { if (ev.detail === 0) fn(); });
  }
  function openGpsConverter() { cockpitJump('gps'); }
  function initGps() {
    if (!$('view-gps')) return;
    if ($('gpsConvertBtn')) $('gpsConvertBtn').addEventListener('click', openGpsConverter);
    $('gpsBackBtn').addEventListener('click', function () { showView('fuel'); });
    $('gpsBackBtn2').addEventListener('click', function () { showView('fuel'); });
    Array.prototype.forEach.call(document.querySelectorAll('#gpsModes .gpsmode'), function (b) { b.addEventListener('click', function () { gpsSetMode(b.dataset.mode); }); });
    Array.prototype.forEach.call(document.querySelectorAll('.hembtn[data-hem]'), function (b) {
      b.addEventListener('click', function () {
        if (b.dataset.hem === 'lat') gps.defLat = b.dataset.val; else gps.defLon = b.dataset.val;
        gps.rowLat = {}; gps.rowLon = {};
        gpsApplyDefaultsToRows();
        gpsConvertNow(false);
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('.hembtn.rowhem'), function (b) {
      b.addEventListener('click', function () {
        var lat = b.dataset.row === 'lat';
        b.textContent = lat ? (b.textContent === 'N' ? 'S' : 'N') : (b.textContent === 'W' ? 'E' : 'W');
        var m = b.id.slice(0, 3);
        if (lat) gps.rowLat[m] = true; else gps.rowLon[m] = true;
        gpsConvertNow(false);
      });
    });
    GPS_FIELD_IDS.forEach(function (id) {
      var el = $(id); if (!el) return;
      el.addEventListener('input', function () { gps.active = id; gpsRememberSel(el); gpsFieldEdited(el); gpsConvertNow(false); gpsScheduleRemember(); gpsRenderActive(); });
      el.addEventListener('focus', function () { gps.active = id; gpsRenderActive(); });
      ['keyup', 'click', 'select', 'pointerup'].forEach(function (n) { el.addEventListener(n, function () { gpsRememberSel(el); }); });
      el.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          if (gpsModeFields().length > 1) gpsNextField();
          gpsConvertNow(true);
        }
      });
      el.addEventListener('paste', function (ev) {
        // Pasting a full coordinate (lat + lon, or UTM/MGRS) into a Lat or Lon box routes it to the freeform box.
        if (gps.mode !== 'auto' || (id !== 'gpsLat' && id !== 'gpsLon')) return;
        var t = '';
        try { t = (ev.clipboardData || window.clipboardData).getData('text') || ''; } catch (e) {}
        t = t.trim();
        if (!t) return;
        var groups = t.split(/[\s\/,;|]+/).filter(Boolean);
        if (groups.length >= 2 || /[A-Za-z]{2,}/.test(t.replace(/[NSEW]/gi, ''))) {
          ev.preventDefault();
          $('gpsInput').value = t;
          gps.source = 'free';
          $('gpsLat').value = ''; $('gpsLon').value = '';
          gps.active = 'gpsInput';
          gps.sel.gpsInput = [t.length, t.length];
          gpsConvertNow(true);
          gpsRenderActive();
        }
      });
    });
    // Tapping a field wrapper/label activates that field.
    Array.prototype.forEach.call(document.querySelectorAll('#view-gps .gpsfield, #view-gps .gpsgrid label, #view-gps .gpsfreefield'), function (w) {
      w.addEventListener('pointerdown', function () {
        var inp = w.querySelector('input, textarea');
        if (inp && GPS_FIELD_IDS.indexOf(inp.id) >= 0) { gps.active = inp.id; setTimeout(gpsRenderActive, 0); }
      });
    });
    $('gpsInput').addEventListener('change', function () { gpsConvertNow(true); });
    Array.prototype.forEach.call(document.querySelectorAll('#gpsPad .gpskey'), function (b) {
      gpsBindPress(b, function () { gpsKey(b.dataset.gk); }, false);
    });
    gpsBindPress($('gpsBackspaceBtn'), gpsBackspace, true);
    $('gpsClearFieldBtn').addEventListener('click', gpsClearField);
    $('gpsClearAllBtn').addEventListener('click', gpsClear);
    gpsBindPress($('gpsNextBtn'), gpsNextField, false);
    $('gpsKbdBtn').addEventListener('click', function () { gpsSetKeyboard(!gps.kbd); });
    $('gpsChips').addEventListener('click', function (ev) {
      var b = ev.target.closest('button[data-interp]'); if (!b) return;
      gpsPickInterp(+b.dataset.interp);
    });
    $('gpsClearBtn').addEventListener('click', gpsClear);
    $('gpsClearBtn2').addEventListener('click', gpsClear);
    $('gpsMyBtn').addEventListener('click', function () {
      if (!navigator.geolocation) { gpsSetStatus('GPS is not available on this device.', true); return; }
      gpsSetStatus('Getting GPS position…', false);
      requestPilotGps(function (pos) {
        var lat = pos.coords.latitude, lon = pos.coords.longitude;
        if (gps.mode !== 'auto') gpsSetMode('auto');
        $('gpsInput').value = lat.toFixed(6) + ', ' + lon.toFixed(6);
        $('gpsLat').value = ''; $('gpsLon').value = ''; gps.source = 'free';
        gpsConvertNow(true); gpsRenderActive();
        gpsSetStatus('Current GPS position' + (pos.coords.accuracy ? ' (±' + Math.round(pos.coords.accuracy) + ' m)' : '') + '.', false);
      }, function (err) {
        gpsSetStatus(gpsErrorText(err, 'enter the coordinates manually').replace('tap Retry GPS or enter', 'tap My Current GPS again or enter'), true);
      });
    });
    $('gpsSaveDipBtn').addEventListener('click', function () {
      if (!gps.result) { toast('Convert a coordinate first'); return; }
      var label = $('gpsDipLabel').value.trim();
      var name = label ? label + ' (' + gps.result.f.short + ')' : gps.result.f.short;
      pickSelect('site', name);
      gpsRemember(gps.result.lat, gps.result.lon, gpsLastInput);
      $('gpsSaveMsg').textContent = 'Saved dip site: ' + pickCurrent('site') + ' \u2014 selected on Flight Ops.';
      toast('Saved as dip site: ' + pickCurrent('site'));
    });
    $('gpsRecent').addEventListener('click', function (ev) {
      var b = ev.target.closest('button[data-recent]'); if (!b) return;
      var x = gpsRecent()[+b.dataset.recent]; if (!x) return;
      if (gps.mode !== 'auto') gpsSetMode('auto');
      $('gpsInput').value = x.lat.toFixed(6) + ', ' + x.lon.toFixed(6);
      $('gpsLat').value = ''; $('gpsLon').value = ''; gps.source = 'free'; gps.active = 'gpsInput';
      gpsConvertNow(false); gpsRenderActive();
      window.scrollTo(0, 0);
    });
    gpsApplyDefaultsToRows();
    gpsSetKeyboard(false);
    gpsRenderActive();
    renderGpsRecent();
  }


  // ======================= Sticky Cockpit HUD & Dismissible Alerts (v27) =======================
  var ALERT_STATE_LS = 'hlog.alertState.v1';
  var ALARM_LS = 'hlog.cockpitAlarm.v1';
  var ALERT_MUTE_LS = 'hlog.alertMute.v1';
  var alertQueue = [];
  var activeAlert = null;
  var selectedAlarmLabel = 'Ops Normal';
  var audioCtx = null;

  function alertState() {
    var a = load(ALERT_STATE_LS, null) || {};
    return { bug10: !!a.bug10, bug5: !!a.bug5, bug0: !!a.bug0 };
  }
  function saveAlertState(a) { save(ALERT_STATE_LS, { bug10: !!a.bug10, bug5: !!a.bug5, bug0: !!a.bug0 }); }
  function cockpitAlarmState() {
    var a = load(ALARM_LS, null);
    if (!a || !a.fireAt) return null;
    return { label: String(a.label || 'Cockpit Timer'), mins: +a.mins || 0, setAt: +a.setAt || 0, fireAt: +a.fireAt || 0, fired: !!a.fired };
  }
  function saveCockpitAlarm(a) { save(ALARM_LS, a || null); }
  function isAlertMuted() { return !!load(ALERT_MUTE_LS, false); }
  function setAlertMuted(v) { save(ALERT_MUTE_LS, !!v); }

  function unlockCockpitAudio() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(function () {});
    } catch (_) {}
  }
  function resetCockpitAlerts(clearAlarm) {
    saveAlertState({ bug10: false, bug5: false, bug0: false });
    if (clearAlarm) saveCockpitAlarm(null);
    if (typeof renderCockpitHud === 'function') renderCockpitHud();
  }
  function shiftCockpitAlarmBy(deltaMs) {
    var al = cockpitAlarmState();
    if (!al || al.fired) return;
    al.fireAt += deltaMs;
    saveCockpitAlarm(al);
  }
  // v33: Fire / TFR name strip under the sticky HUD.
  function renderFireStrip(hudShown) {
    var fs = $('fireStrip');
    if (!fs) return;
    if (hudShown === undefined) hudShown = !$('cockpitHud').classList.contains('hidden');
    fs.classList.toggle('hidden', !hudShown);
    if (!hudShown) return;
    syncHudTopOffset();
    var hud = $('cockpitHud');
    document.documentElement.style.setProperty('--hud-h', Math.round(hud.getBoundingClientRect().height) + 'px');
    var fire = '';
    try { fire = String(pickCurrent('fire') || '').trim(); } catch (e) {}
    fs.classList.toggle('slim', !fire);
    fs.classList.toggle('set', !!fire);
    $('fireStripName').textContent = fire || 'No fire selected';
  }
  function syncHudTopOffset() {
    if (typeof syncSolarOffsets === 'function' && $('eectBanner')) { syncSolarOffsets(); return; }
    var hdr = document.querySelector('header.top');
    if (hdr) document.documentElement.style.setProperty('--hud-top', Math.round(hdr.getBoundingClientRect().height) + 'px');
  }
  function playCockpitTone(urgent) {
    if (isAlertMuted()) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(function () {});
      var now = audioCtx.currentTime;
      var notes = urgent ? [[880, 0, 0.16], [1174, 0.2, 0.16], [880, 0.4, 0.22]] : [[660, 0, 0.15], [880, 0.18, 0.2]];
      notes.forEach(function (n) {
        var osc = audioCtx.createOscillator();
        var gain = audioCtx.createGain();
        osc.type = urgent ? 'square' : 'sine';
        osc.frequency.setValueAtTime(n[0], now + n[1]);
        gain.gain.setValueAtTime(0.001, now + n[1]);
        gain.gain.exponentialRampToValueAtTime(0.18, now + n[1] + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + n[1] + n[2]);
        osc.connect(gain); gain.connect(audioCtx.destination);
        osc.start(now + n[1]); osc.stop(now + n[1] + n[2] + 0.02);
      });
    } catch (_) {}
  }
  function bugOutSummaryText() {
    var c = fuelCalc();
    var r = rtbCalc(c);
    if (!r.ready) return 'Not set';
    if (r.timeOnStationMin <= 0) return 'RTB NOW \u2014 BINGO (' + clockHM(r.bugOutTs) + ' LCL)';
    return clockHM(r.bugOutTs) + ' LCL (' + stationFmt(r.timeOnStationMin) + ' left)';
  }
  function updateActiveAlertModalClock() {
    if (!activeAlert || !$('cockpitAlertModal') || $('cockpitAlertModal').classList.contains('hidden')) return;
    $('caNow').textContent = clockHM(Date.now()) + ' LCL';
    var ms = effectiveFlightElapsedMs();
    $('caElapsed').textContent = flightDoneText(ms) + ' \u00b7 ' + flightHrsText(ms);
    $('caBugOut').textContent = bugOutSummaryText();
  }
  function showAlertModal(item) {
    activeAlert = item;
    var modal = $('cockpitAlertModal');
    if (!modal) return;
    $('caBadge').textContent = item.badge || 'COCKPIT ALERT';
    $('caTitle').textContent = item.title || 'COCKPIT ALERT';
    $('caReason').textContent = item.reason || '';
    $('caCard').classList.toggle('urgent', !!item.urgent);
    modal.classList.remove('hidden');
    updateActiveAlertModalClock();
    playCockpitTone(!!item.urgent);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(item.urgent ? [300, 120, 300, 120, 450] : [220, 120, 220]); } catch (_) {}
    }
  }
  function triggerCockpitAlert(item) {
    if (activeAlert) {
      alertQueue.push(item);
      return;
    }
    showAlertModal(item);
  }
  function acknowledgeCockpitAlert() {
    activeAlert = null;
    if (alertQueue.length) {
      showAlertModal(alertQueue.shift());
      return;
    }
    if ($('cockpitAlertModal')) $('cockpitAlertModal').classList.add('hidden');
  }
  function checkCockpitAlerts() {
    var c = fuelCalc();
    var r = rtbCalc(c);
    var st = alertState();
    if (r.ready && fuelAirborne()) {
      var minsLeft = r.timeOnStationMin;
      if (minsLeft > 11 && (st.bug10 || st.bug5 || st.bug0)) {
        st = { bug10: false, bug5: false, bug0: false };
        saveAlertState(st);
      }
      if (minsLeft <= 0 && !st.bug0) {
        st.bug0 = true; st.bug5 = true; st.bug10 = true; saveAlertState(st);
        triggerCockpitAlert({
          badge: 'BINGO FUEL / RTB',
          title: 'BUG OUT NOW \u2014 RTB',
          reason: r.reserveOnly ? 'Fuel is at the ' + reserveLabelText() + '. Land now.' : 'Zero time on station remaining. Turn for base now to land with the ' + reserveLabelText() + '.',
          urgent: true
        });
      } else if (minsLeft <= 5 && !st.bug5) {
        st.bug5 = true; st.bug10 = true; saveAlertState(st);
        triggerCockpitAlert({
          badge: '5 MIN WARNING',
          title: '5 MIN TO BUG OUT',
          reason: r.reserveOnly ? '5 minutes or less until fuel reaches the ' + reserveLabelText() + '.' : '5 minutes or less remaining on station before Bingo Fuel (' + r.bingoFuelLbs.toLocaleString() + ' lbs).',
          urgent: true
        });
      } else if (minsLeft <= 10 && !st.bug10) {
        st.bug10 = true; saveAlertState(st);
        triggerCockpitAlert({
          badge: '10 MIN WARNING',
          title: '10 MIN TO BUG OUT',
          reason: r.reserveOnly ? '10 minutes until fuel reaches the ' + reserveLabelText() + '.' : '10 minutes remaining on station before Bingo Fuel (' + r.bingoFuelLbs.toLocaleString() + ' lbs).',
          urgent: false
        });
      }
    }
    var al = cockpitAlarmState();
    if (al && !al.fired && Date.now() >= al.fireAt) {
      al.fired = true;
      saveCockpitAlarm(al);
      renderCockpitHud();
      triggerCockpitAlert({
        badge: 'COCKPIT TIMER',
        title: (al.label ? al.label.toUpperCase() + ' \u2014 ALARM' : 'COCKPIT TIMER ALARM'),
        reason: al.mins + '-minute cockpit timer elapsed.',
        urgent: false
      });
    }
  }
  function renderCockpitHud() {
    var hud = $('cockpitHud');
    if (!hud) return;
    var t = flightTimerState();
    var al = cockpitAlarmState();
    var alarmActive = !!(al && !al.fired);
    var airborne = fuelAirborne();
    var show = (airborne || alarmActive) && (state.view === 'fuel' || state.view === 'cockpit' || state.view === 'gps');
    hud.classList.toggle('hidden', !show);
    renderFireStrip(show);
    renderMatocLimit();
    if (!show) return;
    syncHudTopOffset();

    // Flight Timer readout
    var timerBlk = hud.querySelector('.hudtimer');
    if (t.startTime && t.running) {
      $('hudTimerVal').textContent = flightTallyText(Math.max(0, Date.now() - t.startTime));
      if (timerBlk) { timerBlk.classList.remove('idle'); timerBlk.title = 'Takeoff ' + clockHM(t.startTime) + ' LCL'; }
    } else if (t.startTime && t.endTime) {
      $('hudTimerVal').textContent = 'DONE ' + flightDoneText(Math.max(0, t.endTime - t.startTime));
      if (timerBlk) timerBlk.classList.remove('idle');
    } else {
      $('hudTimerVal').textContent = 'READY';
      if (timerBlk) timerBlk.classList.add('idle');
    }

    // Bug-Out readout & color state
    var c = fuelCalc();
    var r = rtbCalc(c);
    hud.classList.remove('hud-green', 'hud-amber', 'hud-red');
    var cd = $('hudBugOutCd');
    if (!r.ready) {
      $('hudBugOutVal').textContent = '\u2014';
      cd.textContent = '';
      cd.classList.add('hidden');
    } else {
      $('hudBugOutVal').textContent = fuelAirborne() ? (clockHM(r.bugOutTs) + ' LCL') : ('Planned ' + stationFmt(r.timeOnStationMin));
      cd.classList.remove('hidden');
      var trigEl = $('hudTriggerBadge');
      var disBtn = $('hudRtbDismissBtn');
      if (trigEl) trigEl.classList.add('hidden');
      if (disBtn) disBtn.classList.add('hidden');
      if (!fuelAirborne()) {
        cd.textContent = 'ON GROUND \u00b7 planned ' + stationFmt(r.timeOnStationMin) + (r.reserveOnly ? ' to ' + reserveLbs().toLocaleString() + ' lbs' : '');
      } else if (r.timeOnStationMin <= 0) {
        cd.textContent = 'RTB NOW!';
        hud.classList.add('hud-red');
        if (trigEl) { trigEl.textContent = 'FUEL RESERVE'; trigEl.classList.remove('hidden'); }
        if (disBtn) disBtn.classList.remove('hidden');
      } else {
        cd.textContent = stationFmt(r.timeOnStationMin) + (r.reserveOnly ? ' to ' + reserveLbs().toLocaleString() + ' lbs' : ' left');
        if (r.timeOnStationMin <= 10) hud.classList.add('hud-amber');
        else hud.classList.add('hud-green');
      }
    }

    // Custom Alarm button badge
    var ab = $('hudAlarmBtn');
    if (ab && alarmActive) {
      var remMs = Math.max(0, al.fireAt - Date.now());
      var remMin = Math.ceil(remMs / 60000);
      ab.textContent = '\u23f0 ' + (remMs < 60000 ? Math.ceil(remMs / 1000) + 's' : remMin + 'm');
      ab.classList.add('armed');
    } else if (ab) {
      ab.textContent = '+ Alarm';
      ab.classList.remove('armed');
    }

    // Mute toggle
    var mb = $('hudMuteBtn');
    var muted = isAlertMuted();
    if (mb) {
    mb.innerHTML = muted ? '&#128263;' : '&#128266;';
    mb.classList.toggle('muted', muted);
    mb.setAttribute('aria-pressed', muted ? 'true' : 'false');
    }
  }
  function setCockpitAlarm(mins, label) {
    unlockCockpitAudio();
    var m = parseFloat(String(mins));
    if (!isFinite(m) || m <= 0 || m > 360) { toast('Enter alarm minutes (1\u2013360)'); return false; }
    var now = Date.now();
    var fireAt = now + Math.round(m * 60000);
    saveCockpitAlarm({ label: label || selectedAlarmLabel || 'Cockpit Timer', mins: m, setAt: now, fireAt: fireAt, fired: false });
    startFuelTicker();
    renderCockpitHud();
    renderAlarmPickerState();
    toast((label || selectedAlarmLabel) + ' alarm set for ' + m + 'm (' + clockHM(fireAt) + ' LCL)');
    return true;
  }
  function renderAlarmPickerState() {
    var al = cockpitAlarmState();
    var box = $('alarmActiveBox');
    if (!box) return;
    if (al && !al.fired) {
      var rem = Math.max(1, Math.ceil((al.fireAt - Date.now()) / 60000));
      $('alarmActiveTxt').textContent = al.label + ' \u00b7 ' + rem + 'm left (' + clockHM(al.fireAt) + ' LCL)';
      box.classList.remove('hidden');
    } else {
      box.classList.add('hidden');
    }
  }
  function openAlarmPicker() {
    unlockCockpitAudio();
    renderAlarmPickerState();
    if ($('alarmPickerModal')) $('alarmPickerModal').classList.remove('hidden');
  }
  function closeAlarmPicker() {
    if ($('alarmPickerModal')) $('alarmPickerModal').classList.add('hidden');
  }
  function initCockpitHud() {
    if (!$('cockpitHud')) return;
    // Unlock iOS/iPadOS Safari AudioContext on first user gesture so cockpit chimes play reliably.
    ['pointerdown', 'touchstart', 'click'].forEach(function (evName) {
      document.addEventListener(evName, unlockCockpitAudio, { once: true, passive: true });
    });
    window.addEventListener('resize', syncHudTopOffset);
    window.addEventListener('orientationchange', function () { setTimeout(syncHudTopOffset, 120); });
    window.addEventListener('popstate', function () {
      if ($('alarmPickerModal') && !$('alarmPickerModal').classList.contains('hidden')) closeAlarmPicker();
      if ($('cockpitPad') && !$('cockpitPad').classList.contains('hidden')) closeKeypad();
    });
    if ($('hudAlarmBtn')) $('hudAlarmBtn').addEventListener('click', openAlarmPicker);
    if ($('hudMuteBtn')) $('hudMuteBtn').addEventListener('click', function () {
      unlockCockpitAudio();
      var next = !isAlertMuted();
      setAlertMuted(next);
      renderCockpitHud();
      toast(next ? 'Alert sound muted' : 'Alert sound on');
    });
    if ($('alarmPickerClose')) $('alarmPickerClose').addEventListener('click', closeAlarmPicker);
    if ($('alarmPickerModal')) $('alarmPickerModal').addEventListener('click', function (ev) { if (ev.target === this) closeAlarmPicker(); });
    if ($('alarmCancelBtn')) $('alarmCancelBtn').addEventListener('click', function () {
      saveCockpitAlarm(null);
      renderAlarmPickerState();
      renderCockpitHud();
      toast('Cockpit alarm cancelled');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.alarmpreset'), function (b) {
      b.addEventListener('click', function () {
        if (setCockpitAlarm(b.dataset.alarmMin, selectedAlarmLabel)) closeAlarmPicker();
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('#alarmLabelChips .pill'), function (p) {
      p.addEventListener('click', function () {
        selectedAlarmLabel = p.dataset.alarmLbl || 'Cockpit Timer';
        Array.prototype.forEach.call(document.querySelectorAll('#alarmLabelChips .pill'), function (x) { x.classList.toggle('active', x === p); });
      });
    });
    if ($('alarmCustomSetBtn')) $('alarmCustomSetBtn').addEventListener('click', function () {
      var v = $('alarmCustomMin').value;
      if (setCockpitAlarm(v, selectedAlarmLabel)) { $('alarmCustomMin').value = ''; closeAlarmPicker(); }
    });
    if ($('caAckBtn')) $('caAckBtn').addEventListener('click', acknowledgeCockpitAlert);
    syncHudTopOffset();
    renderCockpitHud();
  }


  // ======================= v33: GPS on Takeoff/LANDED, auto MSL+1,000 ft altitude, ICAO airports, Landings, FUEL? =======================
  var FLOW_LS = 'hlog.sortieFlow.v33';        // current sortie: dep, arr, landings, fuelStops, altitude, GPS status
  var LAST_LANDED_LS = 'hlog.lastLandedIcao.v1';
  var RECENT_ICAO_LS = 'hlog.recentIcao.v1';
  var LAST_FIX_LS = 'hlog.lastGpsFix.v33';
  var AGL_ADD_FT = 1000;
  var GPS_DENIED_HINT = 'GPS blocked \u2014 iPhone Settings \u2192 Privacy & Security \u2192 Location Services \u2192 Safari Websites \u2192 While Using';
  var flowFormDraft = null;   // { dep, arr, fuelStops, landings } carried into the Log Flight form
  var fuelBug = { open: false, source: '', gallons: '', icao: '' };
  var icaoPick = { target: '', stage: '', dep: '', arr: '', gps: null, onDone: null };

  function flowState() {
    var f = load(FLOW_LS, null) || {};
    return {
      dep: normIcao(f.dep), arr: normIcao(f.arr), depManual: !!f.depManual,
      landings: Math.max(0, int(f.landings)), landed: !!f.landed,
      fuelStops: normFuelStops(f.fuelStops),
      altFt: f.altFt ? int(f.altFt) : 0, mslFt: (f.mslFt === 0 || f.mslFt) ? int(f.mslFt) : null,
      altSrc: f.altSrc || '', altIcao: normIcao(f.altIcao),
      gps: f.gps && isFinite(f.gps.lat) && isFinite(f.gps.lon) ? f.gps : null,
      gpsStatus: f.gpsStatus || '', gpsFailCode: int(f.gpsFailCode) || 0, tookOff: !!f.tookOff,
      depRef: String(f.depRef || ''), arrRef: String(f.arrRef || ''), arrLz: !!f.arrLz,
      // v34: hot refuel / shutdown tracking
      pendingLanding: !!f.pendingLanding, shutdown: !!f.shutdown, hotCycles: Math.max(0, int(f.hotCycles)),
      touch: normIcao(f.touch), touchRef: String(f.touchRef || ''), touchLz: !!f.touchLz, touchSet: !!f.touchSet
    };
  }
  function saveFlow(f) { save(FLOW_LS, f); }
  function lastLandedIcao() { return normIcao(load(LAST_LANDED_LS, '') || ''); }
  function recentIcaos() { var r = load(RECENT_ICAO_LS, []) || []; return Array.isArray(r) ? r.map(normIcao).filter(Boolean) : []; }
  function rememberIcao(code) {
    code = normIcao(code); if (!code) return;
    var r = recentIcaos().filter(function (x) { return x !== code; });
    r.unshift(code);
    save(RECENT_ICAO_LS, r.slice(0, 8));
  }

  // ---------- offline airport database ----------
  var AP_LIST = null, AP_MAP = null;
  function apList() {
    if (AP_LIST) return AP_LIST;
    AP_LIST = (window.ICAO_AIRPORTS || []).map(function (r) {
      var src = r[6] === 'L' ? 'LID' : (r[6] === 'H' ? 'HB' : 'ICAO');
      return { icao: r[0], name: r[1] || '', city: r[2] || '', lat: +r[3], lon: +r[4], elevFt: (r[5] === null || r[5] === undefined || r[5] === '') ? null : +r[5], src: src };
    });
    AP_MAP = {};
    AP_LIST.forEach(function (a) { AP_MAP[a.icao] = a; });
    return AP_LIST;
  }
  function airportByIcao(code) { apList(); return AP_MAP[normIcao(code)] || null; }
  function haversineNm(lat1, lon1, lat2, lon2) {
    var R = 3440.065, rad = Math.PI / 180;
    var dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  function findNearestAirports(lat, lon, limit) {
    lat = +lat; lon = +lon;
    if (!isFinite(lat) || !isFinite(lon)) return [];
    var list = apList(), out = [];
    var cosLat = Math.cos(lat * Math.PI / 180);
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      // cheap planar pre-filter (~120 NM box) keeps the sort small; fall back to all if nothing is close
      var dy = (a.lat - lat) * 60, dx = (a.lon - lon) * 60 * cosLat;
      out.push({ a: a, d2: dx * dx + dy * dy });
    }
    out.sort(function (x, y) { return x.d2 - y.d2; });
    return out.slice(0, Math.max(limit || 5, 1) * 3).map(function (x) {
      return { airport: x.a, nm: haversineNm(lat, lon, x.a.lat, x.a.lon) };
    }).sort(function (x, y) { return x.nm - y.nm; }).slice(0, limit || 5);
  }

  // ---------- GPS (v36.3): two-stage lookup, only ever started from a direct tap ----------
  // Stage 1: high accuracy (real GPS chip), 8 s, accept a fix up to 30 s old.
  // Stage 2 (only if stage 1 fails with code 2 POSITION_UNAVAILABLE or code 3 TIMEOUT):
  //          normal accuracy (Wi-Fi / network / cached fix), 15 s, accept a fix up to 10 min old.
  // An error is only reported after BOTH stages fail (or permission is denied).
  var GPS_STAGE1 = { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }; // v37.5: shared live-GPS options for every GPS button
  var GPS_STAGE2 = { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 };
  var GPS_DENIED_HINT = 'GPS blocked by browser/OS \u2014 check Location Services for Safari/Chrome, or tap FROM/TO to pick manually';
  var GPS_UNSUPPORTED_HINT = 'GPS is not available on this device \u2014 tap FROM/TO to pick manually';
  function gpsErrCode(err) {
    if (!navigator.geolocation) return 0;
    var c = err && err.code;
    return (c === 1 || c === 2 || c === 3) ? c : 2;
  }
  function gpsErrorText(err, manual) {
    manual = manual || 'tap FROM/TO to pick manually';
    var c = gpsErrCode(err);
    if (c === 0) return 'GPS is not available on this device \u2014 ' + manual + '.';
    if (c === 1) return 'GPS blocked by browser/OS \u2014 check Location Services for Safari/Chrome, or ' + manual + '.';
    if (c === 3) return 'GPS timed out \u2014 tap Retry GPS or ' + (manual === 'tap FROM/TO to pick manually' ? 'pick manually' : manual.replace(/^tap /, '')) + '.';
    return 'No GPS signal indoors \u2014 ' + manual + '.';
  }
  // Permission state without prompting: 'granted' | 'denied' | 'prompt' | 'unknown' (Safari may lack it).
  function gpsPermissionState(cb) {
    var done = false;
    function fin(st) { if (!done) { done = true; cb(st); } }
    try {
      if (!navigator.permissions || typeof navigator.permissions.query !== 'function') { fin('unknown'); return; }
      var q = navigator.permissions.query({ name: 'geolocation' });
      if (!q || typeof q.then !== 'function') { fin('unknown'); return; }
      q.then(function (st) { fin(st && st.state ? st.state : 'unknown'); }, function () { fin('unknown'); });
      setTimeout(function () { fin('unknown'); }, 1500);
    } catch (e) { fin('unknown'); }
  }
  function requestPilotGps(onOk, onFail, fresh) {
    if (!navigator.geolocation) { onFail({ code: 2, unsupported: true }); return; }
    var finished = false;
    function ok(pos) { if (finished) return; finished = true; onOk(pos); }
    function fail(err) { if (finished) return; finished = true; onFail(err || { code: 2 }); }
    function stage2(firstErr) {
      // v37.2 iOS Safari/PWA watchPosition warmup fallback when getCurrentPosition stalls/times out
      var wid = null;
      var wTimer = null;
      function stopWatch() {
        if (wid !== null) { try { navigator.geolocation.clearWatch(wid); } catch (e) {} wid = null; }
        if (wTimer) { clearTimeout(wTimer); wTimer = null; }
      }
      try {
        wid = navigator.geolocation.watchPosition(function (pos) {
          stopWatch();
          ok(pos);
        }, function (err2) {
          stopWatch();
          fail(err2 && err2.code ? err2 : firstErr);
        }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
        wTimer = setTimeout(function () {
          stopWatch();
          fail(firstErr || { code: 3 });
        }, 10500);
      } catch (e) {
        stopWatch();
        fail(firstErr || { code: 2 });
      }
    }
    function stage1() {
      try {
        navigator.geolocation.getCurrentPosition(ok, function (err) {
          if (err && err.code === 1) { fail(err); return; }   // denied: retrying cannot help
          stage2(err);
        }, GPS_STAGE1);
      } catch (e) { stage2({ code: 2 }); }
    }
    // v37.5: prefer a live warmed-up fix (from the shared watch started after the first successful fix)
    var live = window.FBLiveGps;
    if (live && live.pos && (Date.now() - live.t) <= 60000 && !fresh) { ok(live.pos); return; }
    if (live && live.pos && (Date.now() - live.t) <= 15000 && fresh) { ok(live.pos); return; }
    var okOuter = ok;
    ok = function (pos) {
      try { window.FBLiveGps = { pos: pos, t: Date.now() }; fbStartLiveGpsWatch(); } catch (e) {}
      okOuter(pos);
    };
    // Start synchronously inside the tap so the browser still counts it as a user gesture
    // (an async permissions lookup first could lose the gesture and suppress the prompt).
    stage1();
  }
  var fbLiveWatchId = null;
  function fbStartLiveGpsWatch() {
    if (fbLiveWatchId !== null || !navigator.geolocation) return;
    try {
      fbLiveWatchId = navigator.geolocation.watchPosition(function (pos) {
        window.FBLiveGps = { pos: pos, t: Date.now() };
      }, function () {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
    } catch (e) { fbLiveWatchId = null; }
  }
  function gpsFailStatus(err) { var c = gpsErrCode(err); return c === 1 ? 'denied' : (c === 3 ? 'timeout' : 'unavailable'); }
  function setGpsFail(f, err) { f.gpsStatus = gpsFailStatus(err); f.gpsFailCode = gpsErrCode(err); }
  function showGpsBanner(status, code) {
    var b = $('gpsBanner'); if (!b) return;
    if (status === 'denied' || status === 'unavailable' || status === 'timeout') {
      var c = status === 'denied' ? 1 : (code === 0 && !navigator.geolocation ? 0 : (code || (status === 'timeout' ? 3 : 2)));
      $('gpsBannerTxt').textContent = gpsErrorText(c === 0 ? { code: 2, unsupported: true } : { code: c }) +
        (c === 0 ? '' : ' Using the selected airport\u2019s position and elevation for now.');
      if (c === 0) $('gpsBannerTxt').textContent = GPS_UNSUPPORTED_HINT + '. Using the selected airport\u2019s position and elevation for now.';
      b.classList.remove('hidden');
    } else b.classList.add('hidden');
  }
  // On load: never keep a stale GPS error banner from an earlier session on screen, and never
  // start a GPS lookup without a tap. If permission is known to be granted (or unknown), clear it.
  function clearStaleGpsErrorOnLoad() {
    var f = flowState();
    if (f.gpsStatus !== 'denied' && f.gpsStatus !== 'unavailable' && f.gpsStatus !== 'timeout') return;
    gpsPermissionState(function (st) {
      var f2 = flowState();
      if (f2.gpsStatus !== 'denied' && f2.gpsStatus !== 'unavailable' && f2.gpsStatus !== 'timeout') return;
      if (st === 'denied') { f2.gpsStatus = 'denied'; f2.gpsFailCode = 1; }
      else { f2.gpsStatus = ''; f2.gpsFailCode = 0; }
      saveFlow(f2);
      renderFlow();
    });
  }

  // Departure default: last landed airport (rollover) unless the pilot picked one or started a New Hitch.
  function flowDeparture(f) {
    f = f || flowState();
    if (f.dep) return f.dep;
    if (f.depManual) return '';
    return lastLandedIcao();
  }
  function applyAltitude(f, pos, fallbackIcao) {
    var alt = pos && pos.coords && pos.coords.altitude;
    if (alt !== null && alt !== undefined && isFinite(alt)) {
      f.mslFt = Math.round(alt * 3.280839895);
      f.altFt = Math.round(f.mslFt + AGL_ADD_FT);
      f.altSrc = 'gps'; f.altIcao = '';
    } else {
      var ap = airportByIcao(fallbackIcao);
      if (ap && ap.elevFt !== null && isFinite(ap.elevFt)) {
        f.mslFt = Math.round(ap.elevFt);
        f.altFt = Math.round(ap.elevFt + AGL_ADD_FT);
        f.altSrc = 'airport'; f.altIcao = ap.icao;
      }
    }
    if (f.altFt && $('fbAlt')) {
      $('fbAlt').value = String(f.altFt);
      var s = opsState(); s.alt = String(f.altFt); saveOps(s);
    }
  }
  function syncFlowAltitudeToHidden() {
    var f = flowState();
    if ($('fbAlt') && f.altFt && $('fbAlt').value !== String(f.altFt)) $('fbAlt').value = String(f.altFt);
  }

  // TAKEOFF (also manual Takeoff Time entry): grab GPS, auto altitude = MSL + 1,000 ft, nearest ICAO, Mountain check.
  function onTakeoffGps() {
    var f = flowState();
    f.tookOff = true;
    // Lock this flight's departure now, so LANDED updating "last landed" can't change where it took off from.
    if (!f.dep && !f.depManual && lastLandedIcao()) f.dep = lastLandedIcao();
    saveFlow(f);
    renderFlow();
    requestPilotGps(function (pos) {
      var f = flowState();
      var lat = pos.coords.latitude, lon = pos.coords.longitude;
      f.gps = { lat: lat, lon: lon, t: Date.now() }; f.gpsStatus = 'ok';
      save(LAST_FIX_LS, f.gps);
      var fix = classifyFix(lat, lon);
      var near = fix && fix.near;
      var dep = flowDeparture(f);
      if (!dep && fix && !f.depManual) {
        dep = fix.code; f.depRef = fix.off ? fix.ref : '';
        if (!fix.off) rememberIcao(dep);
      }
      if (dep && !f.dep) f.dep = dep;
      applyAltitude(f, pos, (near && near.airport.icao) || dep);
      saveFlow(f);
      mtnRememberGps(lat, lon);
      renderFlow(); renderOpsPreview();
      if (f.altFt) toast('Takeoff GPS \u00b7 ' + (dep ? dep + ' \u00b7 ' : '') + 'Mountain check updated');
    }, function (err) {
      var f = flowState();
      setGpsFail(f, err);
      var dep = flowDeparture(f);
      if (dep && !f.dep) f.dep = dep;
      var ap = airportByIcao(dep);
      if (ap) { f.gps = null; mtnRememberGps(ap.lat, ap.lon); }
      applyAltitude(f, null, dep);
      saveFlow(f);
      renderFlow(); renderOpsPreview();
    });
  }

  function recordLanding(count) {
    var f = flowState();
    if (!f.dep && !f.depManual && lastLandedIcao()) f.dep = lastLandedIcao();
    f.landings = count !== undefined ? count : (f.landings + 1);
    f.landed = true;
    saveFlow(f);
  }
  function onLandedTap() {
    var f0 = flowState();
    // v34: a second LANDED tap while the FUEL? decision is still open is the same landing — don't double count.
    if (f0.pendingLanding && fuelBug.open && fuelBug.mode === 'landed') {
      renderFuelBug();
      var el0 = $('fuelBug'); if (el0 && el0.scrollIntoView) { try { el0.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {} }
      return;
    }
    if (f0.shutdown) { toast('Flight already shut down · use + Fuel to add a fuel stop'); return; }
    recordLanding();
    var f1 = flowState();
    f1.pendingLanding = true; f1.touchSet = false; f1.touch = ''; f1.touchRef = ''; f1.touchLz = false;
    saveFlow(f1);
    openFuelBug('landed');
    renderFlow();
    requestPilotGps(function (pos) {
      var f = flowState();
      var lat = pos.coords.latitude, lon = pos.coords.longitude;
      f.gps = { lat: lat, lon: lon, t: Date.now() }; f.gpsStatus = 'ok';
      save(LAST_FIX_LS, f.gps);
      var fix = classifyFix(lat, lon);
      if (fix) {
        // v34: remember where this touch-down was; final arrival is only locked at Shutdown.
        f.touch = fix.code; f.touchRef = fix.off ? fix.ref : ''; f.touchLz = fix.off; f.touchSet = true;
        // v34: provisional arrival only after the flight is shut down through an older path; otherwise locked at Shutdown.
        if (f.shutdown || (!flightIsActive() && flightIsStopped())) { f.arr = fix.code; f.arrRef = fix.off ? fix.ref : ''; f.arrLz = fix.off; }
        if (!fix.off) rememberIcao(fix.code);
        if (fuelBug.open && !fuelBug.icaoManual) fuelBug.icao = fix.code;
        if (fuelBug.open && fix.off && !fuelBug.source) fuelBug.source = 'Company';
        if (f.shutdown) { save(LAST_LANDED_LS, fix.code); }
      }
      saveFlow(f);
      renderFlow(); renderFuelBug(); renderOpsPreview();
      if (fix) toast('Landed · ' + (fix.off ? fix.ref : fix.code) + ' · landing ' + f.landings + (f.shutdown ? '' : ' · Hot Refuel or Shutdown?'));
    }, function (err) {
      var f = flowState();
      setGpsFail(f, err);
      // No GPS: never force an airport. Offer the last known place for this sortie (editable in the picker).
      if (fuelBug.open && !fuelBug.icaoManual && !fuelBug.icao) fuelBug.icao = f.arr || '';
      saveFlow(f);
      renderFlow(); renderFuelBug(); renderOpsPreview();
    }, true);
  }

  // ---------- FUEL? bug ----------
  function openFuelBug(mode) {
    var f = flowState();
    if ($('fuelBug').parentNode !== $('opsFlowCard')) $('opsFlowCard').insertBefore($('fuelBug'), $('fuelStopList'));
    var bugPlace = f.arr || (f.landed ? '' : flowDeparture(f)) || '';
    if (mode === 'landed' || mode === 'post') bugPlace = f.touchSet ? f.touch : (f.arr || '');
    if (mode !== 'landed' && mode !== 'post') mode = f.shutdown ? 'add' : (flightIsActive() && f.tookOff ? 'add' : 'add');
    fuelBug = { open: true, source: isLz(bugPlace) ? 'Company' : '', gallons: '', icao: bugPlace, icaoManual: false, mode: mode };
    renderFuelBug();
    var el = $('fuelBug');
    if (el && el.scrollIntoView) { try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {} }
  }
  function closeFuelBug() { fuelBug.open = false; renderFuelBug(); }
  function renderFuelBug() {
    var el = $('fuelBug'); if (!el) return;
    el.classList.toggle('hidden', !fuelBug.open);
    if (!fuelBug.open) return;
    Array.prototype.forEach.call(el.querySelectorAll('.fuelsrc'), function (b) {
      var on = b.dataset.src === fuelBug.source;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $('fuelGalDisp').textContent = fuelBug.gallons === '' ? '\u2014' : fuelBug.gallons;
    paintIcaoBtn('fuelAptCode', 'fuelAptName', fuelBug.icao, 'Tap to pick');
    var f = flowState();
    var mode = fuelBug.mode || 'add';
    var decide = mode === 'landed', post = mode === 'post';
    $('fuelBugDecide').classList.toggle('hidden', !decide);
    $('fuelBugPost').classList.toggle('hidden', !post);
    $('fuelBugEditActions').classList.toggle('hidden', decide || post);
    el.classList.toggle('postshutdown', post);
    $('fuelBugTitle').textContent = post ? 'SHUTDOWN \u00b7 FUEL?' : 'FUEL?';
    if (decide) {
      $('fuelBugApt').textContent = 'Landing ' + Math.max(1, f.landings) + ' \u00b7 rotors turning?';
      $('fuelBugHint').textContent = 'Enter fuel taken (optional), then choose: keep flying, or shut down and end the flight.';
    } else if (post) {
      $('fuelBugApt').textContent = 'Flight ended \u00b7 ' + Math.max(1, f.landings) + ' landing' + (Math.max(1, f.landings) === 1 ? '' : 's');
      $('fuelBugHint').textContent = 'Shutdown \u2014 flight ended. Log any fuel taken after shutdown, or finish.';
    } else {
      $('fuelBugApt').textContent = f.landed ? 'Landing ' + Math.max(1, f.landings) + ' \u00b7 fuel up?' : 'Add a fuel stop';
      $('fuelBugHint').textContent = '';
    }
  }
  function logFuelStop() {
    var gal = num(fuelBug.gallons);
    if (!(gal > 0)) { toast('Enter gallons taken'); openKeypad('fuelGal'); return; }
    if (!fuelBug.source) { toast('Tap Company or Airport'); return; }
    var stop = { gallons: Math.round(gal * 10) / 10, source: fuelBug.source, icao: normIcao(fuelBug.icao), time: clockHM(Date.now()) };
    if (!fuelBug.formEdit && fuelBug.opsIndex !== undefined && fuelBug.opsIndex >= 0) {
      var fo = flowState();
      var prevO = fo.fuelStops[fuelBug.opsIndex] || {};
      stop.time = prevO.time || stop.time;
      if (prevO.hotRefuel) stop.hotRefuel = true;
      fo.fuelStops[fuelBug.opsIndex] = stop;
      saveFlow(fo);
      fuelBug.opsIndex = undefined;
      closeFuelBug(); renderFlow(); renderOpsPreview();
      toast('Fuel stop updated · ' + fuelStopText(stop));
      return;
    }
    if (fuelBug.formEdit) {
      var list = formFuelStops.slice();
      if (fuelBug.formIndex >= 0) { if ((formFuelStops[fuelBug.formIndex] || {}).hotRefuel) stop.hotRefuel = true; list[fuelBug.formIndex] = stop; } else list.push(stop);
      formFuelStops = normFuelStops(list);
      fuelBug.formEdit = false;
      closeFuelBug(); renderFormFuel();
      toast('Fuel stop saved \u00b7 ' + fuelStopText(stop));
      return;
    }
    var f = flowState();
    f.fuelStops.push(stop);
    if (stop.icao && !f.arr) f.arr = stop.icao;
    saveFlow(f);
    if (stop.icao) rememberIcao(stop.icao);
    closeFuelBug(); renderFlow(); renderOpsPreview();
    toast('Fuel logged \u00b7 ' + fuelStopText(stop) + ' \u00b7 total ' + fuelStopsGallons(f.fuelStops).toLocaleString() + ' gal');
  }
  var formFuelStops = [];
  function fuelListHtml(list, scope) {
    if (!list.length) return '<p class="muted small">No fuel stops logged.</p>';
    var total = fuelStopsGallons(list);
    return list.map(function (s, i) {
      return '<div class="fuelstoprow"><span class="fuelstopmain">' + esc(fuelStopText(s)) + '</span>' + (s.time ? '<span class="fuelstoptime">' + esc(s.time) + '</span>' : '') +
        '<button type="button" class="btn small" data-fueledit="' + scope + ':' + i + '">Edit</button>' +
        '<button type="button" class="btn small danger" data-fueldel="' + scope + ':' + i + '">&#10005;</button></div>';
    }).join('') + (list.length > 1 ? '<div class="fuelstoptotal">Total fuel: ' + total.toLocaleString() + ' gal</div>' : '');
  }
  function renderFormFuel() { if ($('fFuelList')) $('fFuelList').innerHTML = fuelListHtml(formFuelStops, 'form'); }

  // ---------- rendering ----------
  function paintIcaoBtn(codeId, nameId, code, empty, ref) {
    var ap = airportByIcao(code);
    $(codeId).textContent = code ? placeLabel(code) : '\u2014';
    $(codeId).classList.toggle('lzcode', isLz(code));
    $(nameId).textContent = ap ? (ap.city || ap.name) : (isLz(code) ? (ref || 'remote LZ / helibase') : (code ? '' : empty));
  }
  function flowRoute(f) {
    f = f || flowState();
    var dep = flowDeparture(f), arr = f.arr;
    // v34: arrival is locked at Shutdown; if the flight is logged without Shutdown, use the last touch-down place.
    if (!arr && f.landed && f.touchSet && f.touch) arr = f.touch;
    return buildRouteString(dep, arr, opsRouteFireName(), f.landed);
  }
  // v33: historical route "From → To" / "From → Fire → To".
  function opsRouteFireName() {
    var d = dipState();
    var c = dipCounts(d);
    var fire = '';
    try { fire = String(pickCurrent('fire') || d.fire || '').trim(); } catch (x) { fire = String(d.fire || '').trim(); }
    return (fire && opsIsFireFlight(d, c)) ? fire : '';
  }
  function buildRouteString(dep, arr, fire, landed) {
    dep = placeLabel(normIcao(dep)); arr = placeLabel(normIcao(arr));
    if (!arr && dep && landed) arr = dep; // landed without a detected airport: assume back at base
    if (fire) {
      if (dep && !arr) arr = dep; // fire sorties are typically out-and-back to the same base
      if (dep && arr) return dep + ' → ' + fire + ' → ' + arr;
      if (arr) return fire + ' → ' + arr;
      return fire;
    }
    if (dep && arr) return dep + ' → ' + arr;
    return dep || arr || '';
  }
  function renderFlow() {
    if (!$('opsFlowCard')) return;
    syncFlowAltitudeToHidden();
    var f = flowState();
    var dep = flowDeparture(f);
    paintIcaoBtn('opsFromCode', 'opsFromName', dep, 'Tap to pick', f.depRef);
    paintIcaoBtn('opsToCode', 'opsToName', f.arr, f.shutdown ? 'Set on Shutdown' : 'Set on Shutdown', f.arrRef);
    var ll = lastLandedIcao();
    $('opsFromBtn').classList.toggle('rollover', !!dep && dep === ll && !f.depManual);
    var g = $('opsGpsChip');
    if (f.gpsStatus === 'ok' && f.gps) {
      var near = findNearestAirports(f.gps.lat, f.gps.lon, 1)[0];
      g.textContent = 'GPS fix' + (near ? ' \u00b7 nearest ' + placeLabel(near.airport.icao) + ' (' + srcBadgeText(near.airport) + ')' : '');
      g.className = 'gpschip ok';
    } else if (f.gpsStatus === 'denied' || f.gpsStatus === 'unavailable' || f.gpsStatus === 'timeout') {
      g.textContent = f.gpsStatus === 'denied' ? 'GPS blocked' : (f.gpsStatus === 'timeout' ? 'GPS timed out' : 'No GPS fix');
      g.className = 'gpschip bad';
    } else { g.textContent = ''; g.className = 'gpschip'; }
    showGpsBanner(f.gpsStatus, f.gpsFailCode);
    $('ldgCount').textContent = String(f.landings);
    $('landedBtn').classList.toggle('done', f.landed);
    renderShutdownControls();
    renderMatocLimit();
    var list = $('fuelStopList');
    list.innerHTML = f.fuelStops.length ? fuelListHtml(f.fuelStops, 'ops') : '';
    renderFuelBug();
  }

  // ---------- searchable ICAO picker ----------
  function openIcaoPicker(target, opts) {
    opts = opts || {};
    icaoPick.target = target;
    icaoPick.onDone = opts.onDone || null;
    icaoPick.stage = target === 'route' ? 'dep' : '';
    icaoPick.dep = ''; icaoPick.arr = '';
    var fix = load(LAST_FIX_LS, null);
    icaoPick.gps = fix && isFinite(fix.lat) && isFinite(fix.lon) ? fix : null;
    var f = flowState();
    if (f.gps) icaoPick.gps = f.gps;
    var titles = { dep: 'Departure Airport (From)', arr: 'Destination Airport (To)', fuel: 'Refuel Airport', route: 'Route \u00b7 pick Departure (From)' };
    $('icaoModalTitle').textContent = titles[target] || 'Pick Airport';
    $('icaoSearch').value = '';
    $('icaoHint').classList.add('hidden');
    icaoPick._scrollY = window.scrollY || 0;
    if (!icaoPick.gps) {
      icaoPick.gps = load(LAST_FIX_LS, null) || { lat: 45.1222, lon: -113.882 };
    }
    $('icaoModal').classList.remove('hidden');
    renderIcaoList();
  }
  function closeIcaoPicker() {
    $('icaoModal').classList.add('hidden');
    if (typeof icaoPick._scrollY === 'number') {
      var y = icaoPick._scrollY;
      setTimeout(function () { window.scrollTo(0, y); }, 10);
    }
  }
  function srcBadgeText(a) { return !a ? 'ICAO' : (a.src === 'LID' ? 'FAA LID' : (a.src === 'HB' ? 'USFS Helibase' : 'ICAO')); }
  function srcBadgeHtml(a) {
    var t = srcBadgeText(a);
    var cls = t === 'FAA LID' ? 'lid' : (t === 'USFS Helibase' ? 'hb' : 'icao');
    return '<span class="srcbadge ' + cls + '">' + t + '</span>';
  }
  function icaoRowHtml(a, tag, nm) {
    var hb = a.src === 'HB';
    return '<button type="button" class="icaorow' + (hb ? ' hbrow' : '') + '" role="option" data-icao="' + esc(a.icao) + '">' +
      '<strong class="icaorowcode' + (hb ? ' lzcode hbcode' : '') + '">' + esc(hb ? a.name : a.icao) + '</strong>' +
      '<span class="icaorowtxt"><span class="icaorowname">' + esc(a.name) + '</span><span class="icaorowcity">' + esc(a.city) + (a.elevFt !== null ? ' \u00b7 ' + Math.round(a.elevFt).toLocaleString() + ' ft' : '') + '</span></span>' +
      '<span class="icaorowmeta">' + (nm !== undefined ? '<span class="icaorownm">' + (nm < 10 ? nm.toFixed(1) : Math.round(nm)) + ' NM</span>' : '') +
      srcBadgeHtml(a) +
      (tag ? '<span class="icaorowtag">' + esc(tag) + '</span>' : '') + '</span></button>';
  }
  function renderIcaoList() {
    var q = $('icaoSearch').value.trim().toUpperCase();
    var list = apList();
    var html = '';
    if (q) {
      var starts = [], contains = [];
      for (var i = 0; i < list.length; i++) {
        var a = list[i];
        if (a.icao.indexOf(q) === 0 || (a.src === 'HB' && a.name.toUpperCase().indexOf(q) === 0)) starts.push(a);
        else if (a.name.toUpperCase().indexOf(q) >= 0 || a.city.toUpperCase().indexOf(q) >= 0) contains.push(a);
      }
      var res = starts.concat(contains).slice(0, 40);
      html = res.length ? res.map(function (a) { return icaoRowHtml(a); }).join('') : '<p class="muted small">No airport matches \u201c' + esc(q) + '\u201d.</p>';
    } else {
      var seen = {};
      var add = function (code, tag, nm) {
        var a = airportByIcao(code);
        if (!a || seen[a.icao]) return;
        seen[a.icao] = true;
        html += icaoRowHtml(a, tag, nm);
      };
      var ll = lastLandedIcao();
      if (ll && !isLz(ll)) add(ll, 'Last landed');
      else if (ll) html += '<button type="button" class="icaorow" role="option" data-icao="' + esc(ll) + '"><strong class="icaorowcode lzcode">' + esc(placeLabel(ll)) + '</strong><span class="icaorowtxt"><span class="icaorowname">Last landed off-airport</span></span><span class="icaorowmeta"><span class="icaorowtag">Last landed</span></span></button>';
      html += '<button type="button" class="icaorow lzrow" role="option" data-icao="LZ"><strong class="icaorowcode lzcode">Off-Airport LZ</strong>' +
        '<span class="icaorowtxt"><span class="icaorowname">Remote LZ / helibase (not at an airport)</span>' +
        '<span class="icaolzin"><input type="text" class="lzname" placeholder="Optional name, e.g. Helibase" maxlength="40" aria-label="Custom LZ or helibase name"></span></span>' +
        '<span class="icaorowmeta"><span class="icaorowtag">LZ</span></span></button>';
      if (icaoPick.gps) {
        findNearestAirports(icaoPick.gps.lat, icaoPick.gps.lon, 4).forEach(function (n, i) { add(n.airport.icao, i === 0 ? 'Nearest (GPS)' : '', n.nm); });
      }
      recentIcaos().forEach(function (c) { add(c, 'Recent'); });
      if (!html) html = '<p class="muted small">Type an ICAO code, airport name or city. Last landed airport shows here first once you tap LANDED.</p>';
    }
    $('icaoList').innerHTML = html;
  }
  function chooseIcao(code) {
    code = normIcao(code);
    var t = icaoPick.target;
    if (code) rememberIcao(code);
    if (t === 'route') {
      if (icaoPick.stage === 'dep') {
        icaoPick.dep = code;
        icaoPick.stage = 'arr';
        $('icaoModalTitle').textContent = 'Route \u00b7 pick Destination (To) \u2014 or Close for local';
        $('icaoSearch').value = '';
        renderIcaoList();
        return;
      }
      icaoPick.arr = code;
      applyRouteToForm(icaoPick.dep, icaoPick.arr);
      closeIcaoPicker();
      return;
    }
    if (t === 'fuel') {
      fuelBug.icao = code; fuelBug.icaoManual = true;
      renderFuelBug();
    } else if (t === 'formFuel') {
      if (icaoPick.onDone) icaoPick.onDone(code);
    } else {
      var f = flowState();
      if (t === 'dep') { f.dep = code; f.depManual = true; }
      else if (t === 'arr') { f.arr = code; }
      saveFlow(f);
      renderFlow(); renderOpsPreview();
    }
    closeIcaoPicker();
  }
  function applyRouteToForm(dep, arr) {
    dep = normIcao(dep); arr = normIcao(arr);
    var fire = ($('fFire') && $('fFire').checked) ? (remarksField($('fRemarks').value, 'Fire') || '') : '';
    if (!fire && opsDraftPending) fire = opsRouteFireName();
    var r = buildRouteString(dep, arr, fire, false);
    if (r) $('fRoute').value = r;
  }
  function newHitch() {
    save(LAST_LANDED_LS, '');
    var f = flowState();
    f.dep = ''; f.depManual = false; f.arr = '';
    saveFlow(f);
    renderFlow(); renderOpsPreview();
    if (!$('icaoModal').classList.contains('hidden')) renderIcaoList();
    toast('New hitch \u00b7 last-landed airport cleared \u00b7 next TAKEOFF GPS picks your airport');
  }

  // ---------- carry into logged entries ----------
  function flowLandingsForLog() { return Math.max(1, flowState().landings); }
  function applyFlowToEntry(e) {
    var f = flowState();
    e.dayLdg = flowLandingsForLog();
    var r = flowRoute(f);
    if (r) e.route = r;
    e.depIcao = flowDeparture(f); e.arrIcao = f.arr || (f.landed && f.touchSet ? f.touch : '');
    e.fuelStops = f.fuelStops.slice();
    if (f.altFt && !e.altitudeFt) e.altitudeFt = f.altFt;
    return e;
  }
  function clearFlowAfterLog() {
    var f = flowState();
    // Rollover: where this flight landed becomes the next departure.
    var landedAt = f.arr || (f.landed ? flowDeparture(f) : '');
    if (landedAt) { save(LAST_LANDED_LS, landedAt); rememberIcao(landedAt); }
    else if (f.dep && !lastLandedIcao()) { /* keep as is */ }
    saveFlow({});
    fuelBug.open = false;
    if ($('fbAlt')) $('fbAlt').value = '';
    var s = opsState(); s.alt = ''; saveOps(s);
    renderFlow(); renderOpsTiles();
  }


  // ======================= v34: Hot Refuel (rotors turning) vs Shutdown (end flight) =======================
  var JET_A_LBS_PER_GAL = 6.7;
  var MATOC_CONT_LIMIT_MS = 4 * 3600000;       // USFS MATOC: shut down after 4 hours flight (Hobbs) time...
  var MATOC_CONT_WARN_MS = 3.5 * 3600000;      // ...yellow heads-up at 3:30 (v35)
  var MATOC_CONT_RED_MS = 3.75 * 3600000;      // ...red alarm at 3:45, stays red through and past 4:00 (v35)
  var MATOC_FUEL_CYCLES = 2;                   // ...or 2 fuel cycles, whichever occurs first.
  function flightIsActive() { var t = flightTimerState(); return !!t.startTime && !!t.running; }
  function flightIsStopped() { var t = flightTimerState(); return !!t.startTime && !t.running && !!t.endTime; }
  function hotCycleCount(f) {
    f = f || flowState();
    var n = (f.fuelStops || []).filter(function (x) { return x.hotRefuel; }).length;
    return Math.max(n, f.hotCycles || 0);
  }
  function hmClock(ms) {
    var m = Math.floor(Math.max(0, ms) / 60000);
    return Math.floor(m / 60) + ':' + pad(m % 60);
  }
  function matocStatus() {
    var f = flowState();
    var t = flightTimerState();
    var active = !!t.startTime && !f.shutdown && !(t.endTime && !t.running);
    var ms = t.startTime ? effectiveFlightElapsedMs() : 0;
    var cycles = hotCycleCount(f);
    var level = '';
    if (ms >= MATOC_CONT_RED_MS || cycles >= MATOC_FUEL_CYCLES) level = 'red';
    else if (ms >= MATOC_CONT_WARN_MS) level = 'amber';
    var cyc = cycles >= MATOC_FUEL_CYCLES ? 'Fuel cycle ' + cycles + '/' + MATOC_FUEL_CYCLES + ' — Shutdown req' : 'Fuel cycle ' + cycles + '/' + MATOC_FUEL_CYCLES;
    var txt = 'MATOC continuous ' + hmClock(ms) + ' / 4:00 · ' + cyc;
    if (level === 'red') {
      var why = (cycles >= MATOC_FUEL_CYCLES && ms < MATOC_CONT_RED_MS) ? 'MATOC: 2 fuel cycles — shutdown required'
        : (ms >= MATOC_CONT_LIMIT_MS ? 'MATOC: 4:00 continuous — shutdown required' : 'MATOC: 3:45 continuous — shut down by 4:00');
      txt = why + ' · ' + hmClock(ms) + ' / 4:00 · Fuel cycle ' + cycles + '/' + MATOC_FUEL_CYCLES;
    }
    else if (level === 'amber') txt = 'MATOC continuous ' + hmClock(ms) + ' / 4:00 — approaching 4 hr limit · ' + cyc;
    return { show: active && (!!f.tookOff || cycles > 0 || !!t.startTime), level: level, text: txt, cycles: cycles, ms: ms };
  }
  function renderMatocLimit() {
    var st = matocStatus();
    var pill = $('matocPill');
    if (pill) {
      pill.classList.toggle('hidden', !st.show);
      pill.classList.toggle('amber', st.level === 'amber');
      pill.classList.toggle('red', st.level === 'red');
      pill.textContent = st.text;
    }
    var hp = $('hudMatoc');
    if (hp) {
      var hudShown = $('cockpitHud') && !$('cockpitHud').classList.contains('hidden');
      hp.classList.toggle('hidden', !st.show || !hudShown);
      hp.classList.toggle('amber', st.level === 'amber');
      hp.classList.toggle('red', st.level === 'red');
      hp.textContent = st.text;
    }
  }
  function renderShutdownControls() {
    var b = $('shutdownBtn'); if (!b) return;
    var f = flowState();
    var show = (flightIsActive() || f.tookOff) && !f.shutdown;
    if (flightIsStopped() && !f.shutdown && f.tookOff) show = true; // timer ended via older path: still allow Shutdown to finish
    b.classList.toggle('hidden', !show && !f.shutdown);
    b.classList.toggle('done', !!f.shutdown);
    b.disabled = !!f.shutdown;
    var sub = b.querySelector('.shutdownsub');
    if (sub) sub.textContent = f.shutdown ? 'Flight ended · log flight below' : 'End Sortie · engines off';
    var row = b.parentNode; if (row) row.classList.toggle('withshutdown', show || !!f.shutdown);
  }

  // Read the FUEL? card. Returns { stop } or { error } ; blank gallons = no fuel.
  function readFuelBugStop(hot) {
    var gal = num(fuelBug.gallons);
    if (!(gal > 0)) return { stop: null };
    var src = fuelBug.source || (isLz(fuelBug.icao) ? 'Company' : '');
    if (!src) return { error: 'Tap Company or Airport' };
    var stop = { gallons: Math.round(gal * 10) / 10, source: src, icao: normIcao(fuelBug.icao), time: clockHM(Date.now()) };
    if (hot) stop.hotRefuel = true;
    return { stop: stop };
  }
  // Hot refuel: add the fuel taken to the live fuel estimate so Bug-Out / Time to 450 lbs update.
  // Start Fuel is raised by the same amount so the measured burn rate is unchanged.
  function applyHotRefuelToFuelCheck(gallons) {
    var add = Math.round(gallons * JET_A_LBS_PER_GAL);
    var c = fuelCalc();
    var f = fuelState();
    var haveCheck = !!f.checkTime && !isNaN(c.cur) && !isNaN(c.start);
    // Burn rate unknown yet (e.g. under a minute since Start Fuel): still add the fuel; live burn resumes once a rate is known.
    if (!haveCheck || c.cur > c.start) return { add: add, updated: false };
    var live = Math.max(0, c.cur - (c.ok ? (Math.max(0, fuelClockNow(f) - f.checkTime) / 3600000) * c.rate : 0));
    var next = Math.round(live + add);
    f.start = String(Math.round(c.start + add));
    f.current = String(next);
    f.checkTime = Date.now();
    saveFuel(f);
    renderFuel();
    if (typeof renderCockpitHud === 'function') renderCockpitHud();
    return { add: add, updated: true, fuel: next };
  }
  function verifyCurrentFuel() {
    if (state.view !== 'cockpit') showView('cockpit');
    try { $('fuelCheckCard').scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
    openKeypad('current');
  }
  function scrollToLogFlight() {
    var b = $('opsLogBtn');
    if (b && b.scrollIntoView) { try { b.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {} }
  }
  // Lock the final arrival at shutdown and roll it over as the next departure.
  function lockFinalArrival(f, place) {
    place = normIcao(place);
    if (place) {
      var sameTouch = f.touchSet && place === f.touch;
      f.arr = place;
      f.arrRef = sameTouch ? f.touchRef : (isLz(place) ? f.arrRef : '');
      f.arrLz = isLz(place);
    }
    if (f.arr) { save(LAST_LANDED_LS, f.arr); if (!isLz(f.arr)) rememberIcao(f.arr); }
  }
  function stopTimerForShutdown() {
    var t = flightTimerState();
    if (t.startTime && t.running) {
      t.running = false; t.endTime = Date.now();
      saveFlightTimer(t);
    }
    freezeFuelClock((t.endTime && !t.running) ? t.endTime : Date.now());
    renderFlightTimer();
    if (typeof renderCockpitHud === 'function') renderCockpitHud();
    renderOpsPreviewSafe();
  }

  function onHotRefuelKeepFlying() {
    var r = readFuelBugStop(true);
    if (r.error) { toast(r.error); return; }
    var f = flowState();
    var msg = 'Hot refuel · rotors turning · flight timer still running · landing ' + f.landings;
    if (r.stop) {
      f.fuelStops.push(r.stop);
      f.hotCycles = (f.hotCycles || 0) + 1;
      msg = 'Hot refuel logged · ' + fuelStopText(r.stop) + ' · timer still running · landing ' + f.landings;
    }
    // Intermediate landing: not the final arrival. Keep departure locked at the Takeoff airport.
    f.pendingLanding = false;
    saveFlow(f);
    fuelBug.open = false;
    var fuelRes = r.stop ? applyHotRefuelToFuelCheck(r.stop.gallons) : null;
    renderFlow(); renderOpsPreview();
    if (fuelRes && fuelRes.updated) {
      toast(msg + ' · fuel ≈ ' + fuelRes.fuel.toLocaleString() + ' lbs (+' + fuelRes.add.toLocaleString() + ')', { label: 'Verify Current Fuel', fn: verifyCurrentFuel });
    } else if (fuelRes) {
      toast(msg + ' · +' + fuelRes.add.toLocaleString() + ' lbs — enter Current Fuel to update Bug-Out', { label: 'Enter Current Fuel', fn: verifyCurrentFuel });
    } else toast(msg);
    renderMatocLimit();
  }

  // Shutdown chosen on the LANDED FUEL? card (post = false) or post-shutdown FUEL? finished (post = true).
  function finishShutdownFromCard(post) {
    var r = readFuelBugStop(false);
    if (r.error && !(post && false)) { toast(r.error); return; }
    var f = flowState();
    if (r.stop) f.fuelStops.push(r.stop);
    if (!f.shutdown) {
      f.shutdown = true;
      f.landed = true;
      if (f.landings < 1) f.landings = 1;
      var place = fuelBug.icaoManual ? fuelBug.icao : (f.touchSet ? f.touch : (fuelBug.icao || f.arr));
      lockFinalArrival(f, place);
      stopTimerForShutdown();
    } else if (fuelBug.icaoManual && fuelBug.icao) {
      lockFinalArrival(f, fuelBug.icao);
    }
    f.pendingLanding = false;
    saveFlow(f);
    fuelBug.open = false;
    renderFlow(); renderOpsPreview();
    var t = flightTimerState();
    var dur = t.startTime && t.endTime ? ' · ' + flightDoneText(t.endTime - t.startTime) : '';
    toast('Shutdown · flight ended' + dur + (r.stop ? ' · ' + fuelStopText(r.stop) : '') + ' · ' + Math.max(1, f.landings) + ' landing' + (Math.max(1, f.landings) === 1 ? '' : 's') + ' · Log Flight below');
    setTimeout(scrollToLogFlight, 150);
  }

  // SHUTDOWN tapped directly in Flight Ops.
  function onShutdownTap() {
    var f = flowState();
    if (f.shutdown) { scrollToLogFlight(); return; }
    // LANDED decision card still open: this is the same landing — finish it as a shutdown using the card entries.
    if (f.pendingLanding && fuelBug.open && fuelBug.mode === 'landed') { finishShutdownFromCard(false); return; }
    // Final landing not yet counted with LANDED: count it now. If LANDED was already tapped for this
    // touch-down (decision still pending), it is the same landing — don't count it twice.
    if (!f.pendingLanding) f.landings = f.landings + 1;
    f.pendingLanding = false;
    f.landed = true;
    f.shutdown = true;
    f.touchSet = false; f.touch = ''; f.touchRef = ''; f.touchLz = false;
    if (!f.dep && !f.depManual && lastLandedIcao()) f.dep = lastLandedIcao();
    saveFlow(f);
    stopTimerForShutdown();
    openFuelBug('post');
    renderFlow();
    requestPilotGps(function (pos) {
      var f = flowState();
      var lat = pos.coords.latitude, lon = pos.coords.longitude;
      f.gps = { lat: lat, lon: lon, t: Date.now() }; f.gpsStatus = 'ok';
      save(LAST_FIX_LS, f.gps);
      var fix = classifyFix(lat, lon);
      if (fix) {
        f.touch = fix.code; f.touchRef = fix.off ? fix.ref : ''; f.touchLz = fix.off; f.touchSet = true;
        if (!(fuelBug.open && fuelBug.icaoManual)) lockFinalArrival(f, fix.code);
        if (fuelBug.open && !fuelBug.icaoManual) fuelBug.icao = fix.code;
        if (fuelBug.open && fix.off && !fuelBug.source) fuelBug.source = 'Company';
      }
      saveFlow(f);
      renderFlow(); renderFuelBug(); renderOpsPreview();
      if (fix) toast('Shutdown · ' + (fix.off ? fix.ref : fix.code) + ' · flight ended');
    }, function (err) {
      var f = flowState();
      setGpsFail(f, err);
      // No GPS: keep last known arrival (editable); never crash.
      if (f.arr) save(LAST_LANDED_LS, f.arr);
      if (fuelBug.open && !fuelBug.icaoManual && !fuelBug.icao) fuelBug.icao = f.arr || '';
      saveFlow(f);
      renderFlow(); renderFuelBug(); renderOpsPreview();
    }, true);
  }

  function initFlow() {
    if (!$('opsFlowCard')) return;
    // TAKEOFF: GPS request starts inside this tap.
    $('ftStartBtn').addEventListener('click', onTakeoffGps);
    $('landedBtn').addEventListener('click', onLandedTap);
    $('shutdownBtn').addEventListener('click', onShutdownTap);
    $('hotRefuelBtn').addEventListener('click', onHotRefuelKeepFlying);
    $('shutdownEndBtn').addEventListener('click', function () { finishShutdownFromCard(false); });
    $('logFuelFinishBtn').addEventListener('click', function () { finishShutdownFromCard(true); });
    $('noFuelFinishBtn').addEventListener('click', function () { fuelBug.gallons = ''; finishShutdownFromCard(true); });
    $('ldgPlus').addEventListener('click', function () { var f = flowState(); f.landings += 1; saveFlow(f); renderFlow(); renderOpsPreview(); });
    $('ldgMinus').addEventListener('click', function () { var f = flowState(); f.landings = Math.max(0, f.landings - 1); saveFlow(f); renderFlow(); renderOpsPreview(); });
    $('addFuelBtn').addEventListener('click', openFuelBug);
    $('skipFuelBtn').addEventListener('click', closeFuelBug);
    $('logFuelBtn').addEventListener('click', logFuelStop);
    Array.prototype.forEach.call(document.querySelectorAll('#fuelSrcRow .fuelsrc'), function (b) {
      b.addEventListener('click', function () { fuelBug.source = b.dataset.src; renderFuelBug(); });
    });
    $('fuelGalTile').addEventListener('click', function () { openKeypad('fuelGal'); });
    $('gpsRetryBtn').addEventListener('click', function () {
      var f = flowState();
      $('gpsBannerTxt').textContent = 'Getting GPS position\u2026';
      requestPilotGps(function (pos) {
        var f = flowState();
        var lat = pos.coords.latitude, lon = pos.coords.longitude;
        f.gps = { lat: lat, lon: lon, t: Date.now() }; f.gpsStatus = 'ok';
        save(LAST_FIX_LS, f.gps);
        var fix = classifyFix(lat, lon);
        var near = fix && fix.near;
        if (!flowDeparture(f) && fix && !f.depManual) { f.dep = fix.code; f.depRef = fix.off ? fix.ref : ''; }
        if (f.tookOff) applyAltitude(f, pos, (near && near.airport.icao) || flowDeparture(f));
        saveFlow(f);
        if (f.tookOff) mtnRememberGps(lat, lon);
        renderFlow(); renderOpsPreview();
        toast('GPS fix acquired');
      }, function (err) {
        var f = flowState(); setGpsFail(f, err); saveFlow(f); renderFlow();
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-icao-target]'), function (b) {
      b.addEventListener('click', function () { openIcaoPicker(b.dataset.icaoTarget); });
    });
    if ($('newHitchBtn')) $('newHitchBtn').addEventListener('click', newHitch);
    $('icaoNewHitchBtn').addEventListener('click', newHitch);
    $('icaoCloseBtn').addEventListener('click', function () {
      if (icaoPick.target === 'route' && icaoPick.stage === 'arr' && icaoPick.dep) applyRouteToForm(icaoPick.dep, '');
      closeIcaoPicker();
    });
    $('icaoModal').addEventListener('click', function (ev) { if (ev.target === $('icaoModal')) $('icaoCloseBtn').click(); });
    $('icaoSearch').addEventListener('input', renderIcaoList);
    $('icaoList').addEventListener('click', function (ev) {
      if (ev.target.closest('input.lzname')) return;
      var b = ev.target.closest('[data-icao]');
      if (b) {
        var code = b.dataset.icao;
        if (code === 'LZ') { var inp = b.querySelector('input.lzname'); var nm = inp ? inp.value.trim() : ''; if (nm) code = 'LZ:' + nm; }
        chooseIcao(code);
      }
    });
    $('icaoClearBtn').addEventListener('click', function () {
      var t = icaoPick.target;
      if (t === 'fuel') { fuelBug.icao = ''; fuelBug.icaoManual = true; renderFuelBug(); }
      else if (t === 'route') { /* leave route text alone */ }
      else {
        var f = flowState();
        if (t === 'dep') { f.dep = ''; f.depManual = true; }
        if (t === 'arr') f.arr = '';
        saveFlow(f); renderFlow(); renderOpsPreview();
      }
      closeIcaoPicker();
    });
    $('icaoGpsBtn').addEventListener('click', function () {
      $('icaoHint').textContent = 'Getting GPS position\u2026'; $('icaoHint').classList.remove('hidden');
      requestPilotGps(function (pos) {
        icaoPick.gps = { lat: pos.coords.latitude, lon: pos.coords.longitude, t: Date.now() };
        save(LAST_FIX_LS, icaoPick.gps);
        $('icaoHint').classList.add('hidden');
        $('icaoSearch').value = '';
        renderIcaoList();
      }, function (err) {
        $('icaoHint').textContent = gpsErrorText(err, 'search by ICAO, name or city');
      });
    });
    $('fuelStopList').addEventListener('click', onFuelListClick);
    $('fFuelList').addEventListener('click', onFuelListClick);
    $('fAddFuelBtn').addEventListener('click', function () {
      fuelBug = { open: true, source: '', gallons: '', icao: '', formEdit: true, formIndex: -1 };
      renderFuelBug();
      var el = $('fuelBug');
      // Show the FUEL? editor on the Log form by moving it next to the form fuel list.
      $('fFuelList').parentNode.insertBefore(el, $('fAddFuelBtn'));
    });
    if ($('fRoutePickBtn')) $('fRoutePickBtn').addEventListener('click', function () { openIcaoPicker('route'); });
    // Manual takeoff time entry is also a TAKEOFF tap (keypad SET) \u2014 capture GPS there too.
    renderFlow();
    clearStaleGpsErrorOnLoad();
  }
  function onFuelListClick(ev) {
    var ed = ev.target.closest('[data-fueledit]'), del = ev.target.closest('[data-fueldel]');
    if (!ed && !del) return;
    var parts = (ed || del).getAttribute(ed ? 'data-fueledit' : 'data-fueldel').split(':');
    var scope = parts[0], i = +parts[1];
    if (scope === 'ops') {
      var f = flowState();
      if (del) { f.fuelStops.splice(i, 1); saveFlow(f); renderFlow(); renderOpsPreview(); return; }
      var s = f.fuelStops[i]; if (!s) return;
      fuelBug = { open: true, source: s.source, gallons: String(s.gallons), icao: s.icao, icaoManual: true, opsIndex: i };
      renderFuelBug();
    } else {
      if (del) { formFuelStops.splice(i, 1); renderFormFuel(); return; }
      var s2 = formFuelStops[i]; if (!s2) return;
      fuelBug = { open: true, source: s2.source, gallons: String(s2.gallons), icao: s2.icao, icaoManual: true, formEdit: true, formIndex: i };
      $('fFuelList').parentNode.insertBefore($('fuelBug'), $('fAddFuelBtn'));
      renderFuelBug();
    }
  }

  // Exposed for testing only.
  // ======================= v35: Weather step (NOAA NWS primary, Aviation Weather Center METAR/TAF) =======================
  var WX_LS = 'hlog.weather.v35';
  var wxBusy = false;
  var wxStatus = '';
  function wxStore() {
    var w = load(WX_LS, null);
    if (!w || typeof w !== 'object') w = {};
    w.manual = w.manual || {};
    return w;
  }
  function saveWx(w) { save(WX_LS, w); }
  // Location for weather: manual station/coords > last GPS fix > departure airport > last landed.
  function wxLocation() {
    var w = wxStore();
    if (w.manual.lat !== undefined && w.manual.lat !== '' && isFinite(+w.manual.lat) && isFinite(+w.manual.lon)) {
      return { lat: +w.manual.lat, lon: +w.manual.lon, label: w.manual.place || 'Manual coordinates', station: w.manual.station || '' };
    }
    if (w.manual.station) {
      var sa = airportByIcao(w.manual.station);
      if (sa) return { lat: sa.lat, lon: sa.lon, label: sa.icao + ' ' + sa.name, station: /^[A-Z]{4}$/.test(sa.icao) ? sa.icao : '' , place: sa };
    }
    var fix = null;
    try { var f = flowState(); if (f && f.gps && isFinite(f.gps.lat)) fix = f.gps; } catch (x) {}
    if (!fix) { var lf = load(LAST_FIX_LS, null); if (lf && isFinite(lf.lat)) fix = lf; }
    if (fix) {
      var near = findNearestAirports(fix.lat, fix.lon, 6).filter(function (n) { return n.airport.src === 'ICAO'; })[0];
      var here = classifyFix(fix.lat, fix.lon);
      return { lat: fix.lat, lon: fix.lon, label: here && !here.off ? placeLabel(here.code) + ' (GPS)' : 'GPS position', station: near ? near.airport.icao : '' };
    }
    var dep = '';
    try { dep = flowDeparture(); } catch (x) {}
    if (!dep) dep = lastLandedIcao();
    var ap = dep ? airportByIcao(dep) : null;
    if (ap) {
      var st = ap.src === 'ICAO' ? ap.icao : '';
      if (!st) { var n2 = findNearestAirports(ap.lat, ap.lon, 6).filter(function (n) { return n.airport.src === 'ICAO'; })[0]; st = n2 ? n2.airport.icao : ''; }
      return { lat: ap.lat, lon: ap.lon, label: placeLabel(ap.icao) + ' ' + (ap.name || ''), station: st };
    }
    return null;
  }
  function wxFetchJson(url, ms) {
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms || 10000);
    return fetch(url, { signal: ctrl ? ctrl.signal : undefined, cache: 'no-store' }).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }, function (e) { clearTimeout(timer); throw e; });
  }
  function wxFetchText(url, ms) {
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms || 10000);
    return fetch(url, { signal: ctrl ? ctrl.signal : undefined, cache: 'no-store' }).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }, function (e) { clearTimeout(timer); throw e; });
  }
  function cToF(c) { return c * 9 / 5 + 32; }
  function fToC(f) { return (f - 32) * 5 / 9; }
  function mphToKt(m) { return m * 0.868976; }
  function parseWindMph(s) {
    var nums = String(s || '').match(/\d+/g);
    if (!nums) return null;
    return Math.max.apply(null, nums.map(Number));
  }
  // Density altitude: PA = elev + (29.92 - altimeter inHg) * 1000; DA = PA + 120 * (OAT - ISA at PA).
  function densityAltitude(elevFt, altimInHg, tempC) {
    elevFt = parseFloat(elevFt); altimInHg = parseFloat(altimInHg); tempC = parseFloat(tempC);
    if (!isFinite(elevFt) || !isFinite(altimInHg) || !isFinite(tempC) || altimInHg <= 0) return null;
    var pa = elevFt + (29.92 - altimInHg) * 1000;
    var isa = 15 - 2 * (pa / 1000);
    var da = pa + 120 * (tempC - isa);
    return { pa: Math.round(pa), da: Math.round(da), isa: Math.round(isa * 10) / 10 };
  }
  function refreshWeather(manualTap) {
    var loc = wxLocation();
    var w = wxStore();
    if (!loc) { wxStatus = 'No location yet — enter a station (e.g. KCYS) or coordinates below.'; renderDuty(); return; }
    if (!navigator.onLine) { wxStatus = 'Offline — showing last saved weather' + (w.fetchedAt ? ' from ' + localStamp(w.fetchedAt) : '') + '. Manual entry works.'; renderDuty(); return; }
    if (wxBusy) return;
    wxBusy = true; wxStatus = 'Fetching NOAA weather…'; renderDuty();
    var lat = Math.round(loc.lat * 10000) / 10000, lon = Math.round(loc.lon * 10000) / 10000;
    var result = { lat: lat, lon: lon, label: loc.label, station: loc.station || '' };
    var errs = [];
    var nws = wxFetchJson('https://api.weather.gov/points/' + lat + ',' + lon).then(function (p) {
      var hourly = p && p.properties && p.properties.forecastHourly;
      if (!hourly) throw new Error('no hourly');
      return wxFetchJson(hourly);
    }).then(function (h) {
      var per = h && h.properties && h.properties.periods && h.properties.periods[0];
      if (!per) throw new Error('no period');
      var tempC = per.temperatureUnit === 'C' ? per.temperature : fToC(per.temperature);
      var windMph = parseWindMph(per.windSpeed);
      result.nws = {
        tempF: per.temperatureUnit === 'C' ? Math.round(cToF(per.temperature)) : per.temperature,
        tempC: Math.round(tempC * 10) / 10,
        windDir: per.windDirection || '',
        windKt: windMph === null ? null : Math.round(mphToKt(windMph)),
        windText: per.windSpeed || '',
        short: per.shortForecast || '',
        rh: per.relativeHumidity && per.relativeHumidity.value,
        startTime: per.startTime || ''
      };
    }).catch(function (e) { errs.push('NWS forecast unavailable'); });
    var alerts = wxFetchJson('https://api.weather.gov/alerts/active?point=' + lat + ',' + lon).then(function (a) {
      result.alerts = ((a && a.features) || []).map(function (f) {
        var p = f.properties || {};
        return { event: p.event || '', headline: p.headline || '', severity: p.severity || '', expires: p.ends || p.expires || '' };
      });
    }).catch(function (e) { errs.push('NWS alerts unavailable'); });
    var station = loc.station;
    var awc = Promise.resolve();
    if (station) {
      var kmhToKt = function (v) { return v === null || v === undefined ? null : Math.round(v * 0.539957); };
      // Fallback when Aviation Weather Center blocks browser (CORS) access: NOAA api.weather.gov station observations (CORS-friendly).
      var noaaObs = function () {
        return wxFetchJson('https://api.weather.gov/stations/' + encodeURIComponent(station) + '/observations?limit=8').then(function (d) {
          var feats = (d && d.features) || [];
          if (!feats.length) throw new Error('no obs');
          var p = feats[0].properties || {};
          var raw = '';
          feats.forEach(function (f) { if (!raw && f.properties && f.properties.rawMessage) raw = f.properties.rawMessage; });
          var alt = null;
          var am = raw.match(/\sA(\d{4})\b/);
          if (am) alt = parseInt(am[1], 10) / 100;
          else if (p.seaLevelPressure && p.seaLevelPressure.value) alt = null;
          var clouds = (p.cloudLayers || []).map(function (c) { return { cover: c.amount, base: c.base && c.base.value !== null ? Math.round(c.base.value * 3.280839895) : null }; });
          var visSm = p.visibility && p.visibility.value !== null ? Math.round(p.visibility.value / 1609.344) : null;
          result.metar = {
            raw: raw ? 'METAR ' + raw.replace(/^METAR\s+/, '') : (station + ' ' + (p.textDescription || '')),
            temp: p.temperature ? p.temperature.value : null,
            dewp: p.dewpoint ? p.dewpoint.value : null,
            wdir: p.windDirection ? p.windDirection.value : null,
            wspd: p.windSpeed ? kmhToKt(p.windSpeed.value) : null,
            wgst: p.windGust ? kmhToKt(p.windGust.value) : null,
            visib: visSm === null ? '' : visSm,
            altimInHg: alt,
            elevFt: p.elevation && p.elevation.value !== null ? Math.round(p.elevation.value * 3.280839895) : null,
            fltCat: '', reportTime: p.timestamp || '', clouds: clouds, source: 'NOAA NWS station observation'
          };
        });
      };
      // NOAA api.weather.gov station observations (CORS-friendly). Aviation Weather Center sends no CORS header,
      // so a browser fetch there would fail and log a console error; it is only tried if NOAA has no observation.
      var metarP = noaaObs().catch(function () {
        return wxFetchJson('https://aviationweather.gov/api/data/metar?ids=' + encodeURIComponent(station) + '&format=json').then(function (m) {
          var o = Array.isArray(m) ? m[0] : null;
          if (!o) throw new Error('no metar');
          result.metar = {
            raw: o.rawOb || '', temp: o.temp, dewp: o.dewp, wdir: o.wdir, wspd: o.wspd, wgst: o.wgst,
            visib: o.visib, altimHpa: o.altim, altimInHg: o.altim ? Math.round(o.altim * 0.0295299830714 * 100) / 100 : null,
            elevFt: o.elev !== undefined && o.elev !== null ? Math.round(o.elev * 3.280839895) : null,
            fltCat: o.fltCat || '', reportTime: o.reportTime || '', clouds: o.clouds || [], source: 'Aviation Weather Center'
          };
        });
      }).catch(function () { errs.push('METAR unavailable'); });
      // TAF: Aviation Weather Center (and NOAA tgftp text) do not allow browser CORS reads, so try AWC quietly and
      // otherwise keep the cached / manually entered TAF.
      // TAF: Aviation Weather Center sends no CORS header, so browsers cannot read its TAF. Keep the cached or manually pasted TAF.
      var tafP = Promise.resolve().then(function () { if (!result.taf) if (!wxStore().taf && !(wxStore().manual || {}).taf) errs.push('TAF: paste manually'); });
      awc = Promise.all([metarP, tafP]);
    }
    Promise.all([nws, alerts, awc]).then(function () {
      wxBusy = false;
      var w2 = wxStore();
      var got = result.nws || result.metar || result.taf || result.alerts;
      if (got) {
        result.fetchedAt = Date.now();
        result.manual = w2.manual || {};
        if (!result.alerts) result.alerts = w2.alerts || [];
        saveWx(result);
        wxStatus = errs.length ? 'Updated from NOAA · ' + errs.join(', ') : 'Updated from NOAA';
      } else {
        wxStatus = 'Could not reach NOAA' + (w2.fetchedAt ? ' — showing saved weather from ' + localStamp(w2.fetchedAt) : '') + '. Manual entry works.';
      }
      if (state.view === 'duty') renderDuty();
    });
  }
  function wxFireAlert(a) { return /red flag|fire weather|wind advisory|high wind|extreme wind/i.test(a.event || ''); }
  function wxCeiling(clouds) {
    var c = (clouds || []).filter(function (x) { return /BKN|OVC|VV/.test(x.cover || ''); })[0];
    return c ? c.cover + ' ' + (c.base !== null && c.base !== undefined ? Number(c.base).toLocaleString() + ' ft' : '') : ((clouds || []).length ? 'No ceiling' : 'CLR');
  }

  // v36.2: auto weather brief when a 3- or 4-character airport / helibase identifier is entered.
  var briefTimer = null;
  var briefSeq = 0;
  function briefPaDa(elevFt, altimInHg, tempC) {
    elevFt = parseFloat(elevFt); altimInHg = parseFloat(altimInHg); tempC = parseFloat(tempC);
    if (!isFinite(elevFt) || !isFinite(altimInHg) || !isFinite(tempC) || altimInHg <= 0) return null;
    var pa = Math.round(elevFt + (29.92 - altimInHg) * 1000);
    var da = Math.round(pa + 120 * (tempC - (15 - (2 * elevFt / 1000))));
    return { pa: pa, da: da };
  }
  function briefAirport(id) {
    id = String(id || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{3,4}$/.test(id)) return null;
    apList();
    var a = AP_MAP[id] || null;
    if (!a && id.length === 3) a = AP_MAP['K' + id] || null;
    if (!a && id.length === 4 && id.charAt(0) === 'K') a = AP_MAP[id.slice(1)] || null;
    return a || null;
  }
  function briefMetarId(id, ap) {
    id = String(id || '').trim().toUpperCase();
    if (ap && ap.src === 'ICAO' && /^[A-Z0-9]{4}$/.test(ap.icao)) return ap.icao;
    if (id.length === 3) return 'K' + id;
    return id;
  }
  function parseMetarTempC(raw) {
    var m = String(raw || '').match(/\s(M?\d{2})\/(M?\d{2})?\s/);
    if (!m) return null;
    var t = m[1].charAt(0) === 'M' ? -parseInt(m[1].slice(1), 10) : parseInt(m[1], 10);
    return isFinite(t) ? t : null;
  }
  function parseMetarAltim(raw) {
    var m = String(raw || '').match(/\sA(\d{4})\b/);
    return m ? parseInt(m[1], 10) / 100 : null;
  }
  function briefWindText(metar) {
    if (!metar) return '';
    if (metar.wspd === null || metar.wspd === undefined || metar.wspd === '') return '';
    var dir = metar.wdir === 'VRB' || metar.wdir === 0 ? (metar.wdir === 0 ? 'VRB' : 'VRB') : metar.wdir;
    return String(dir) + '/' + String(metar.wspd) + (metar.wgst ? 'G' + String(metar.wgst) : '') + ' kt';
  }
  function briefSummaryHtml() {
    var w = wxStore();
    var b = w.brief || {};
    var m = w.manual || {};
    var id = (m.station || b.id || '').toUpperCase();
    var elev = m.elev !== undefined && m.elev !== '' ? m.elev : (b.elevFt !== null && b.elevFt !== undefined ? b.elevFt : '');
    var altim = m.altim !== undefined && m.altim !== '' ? m.altim : '';
    var tempC = m.tempC !== undefined && m.tempC !== '' ? m.tempC : '';
    var da = briefPaDa(elev, altim, tempC);
    var metar = w.metar || null;
    var station = b.metarId || id;
    var html = '<div class="wxbrief" id="wxBriefAuto">';
    html += '<div class="wxbriefgrid">' +
      '<div><span>Field Elevation</span><b id="wxBriefElev">' + (elev === '' ? '—' : esc(elev) + ' ft MSL') + '</b></div>' +
      '<div><span>Pressure Altitude</span><b id="wxBriefPa">' + (da ? da.pa.toLocaleString() + ' ft' : '—') + '</b></div>' +
      '<div><span>Density Altitude</span><b id="wxBriefDa">' + (da ? da.da.toLocaleString() + ' ft' : '—') + '</b></div>' +
      '</div>';
    if (b.wind) html += '<div class="wxline" id="wxBriefWind">Wind / Gusts: <b>' + esc(b.wind) + '</b></div>';
    if (metar && metar.raw && b.online) html += '<div class="wxraw" id="wxBriefRaw">' + esc(metar.raw) + '</div>';
    if (b.status) html += '<div class="muted small" id="wxBriefStatus">' + esc(b.status) + '</div>';
    if (id) {
      html += '<div class="wxlinks">' +
        '<a class="btn" id="wxBriefFf" href="foreflightmobile://maps/search?q=' + encodeURIComponent(station || id) + '">Open in ForeFlight</a>' +
        '<a class="btn" id="wxBriefAwc" target="_blank" rel="noopener" href="https://aviationweather.gov/data/metar/?ids=' + encodeURIComponent(station || id) + '">NOAA AWC</a>' +
        '</div>';
    }
    html += '</div>';
    return html;
  }
  function refreshBriefDom() {
    var box = $('wxBriefAuto');
    if (!box) return;
    var wrap = document.createElement('div');
    wrap.innerHTML = briefSummaryHtml();
    if (wrap.firstChild) box.replaceWith(wrap.firstChild);
    var w = wxStore();
    var m = w.manual || {};
    if ($('wxElev') && document.activeElement !== $('wxElev') && m.elev !== undefined) $('wxElev').value = m.elev;
    if ($('wxAltim') && document.activeElement !== $('wxAltim') && m.altim !== undefined) $('wxAltim').value = m.altim;
    if ($('wxTemp') && document.activeElement !== $('wxTemp') && m.tempC !== undefined) $('wxTemp').value = m.tempC;
    if ($('wxWind') && document.activeElement !== $('wxWind') && m.wind) $('wxWind').value = m.wind;
    var elev = $('wxElev') ? $('wxElev').value : m.elev;
    var altim = $('wxAltim') ? $('wxAltim').value : m.altim;
    var tempC = $('wxTemp') ? $('wxTemp').value : m.tempC;
    var da = briefPaDa(elev, altim, tempC);
    if ($('wxDa')) $('wxDa').innerHTML = da ? 'Pressure Altitude <b>' + da.pa.toLocaleString() + ' ft</b> · Density Altitude <b id="wxDaVal">' + da.da.toLocaleString() + ' ft</b>' : 'Enter Field Elev, Altimeter and Temp to compute Density Altitude';
  }
  function applyBriefObservation(station, metar, source) {
    var w = wxStore();
    w.manual = w.manual || {};
    w.brief = w.brief || {};
    w.metar = metar;
    w.station = station;
    w.brief.online = true;
    w.brief.metarId = station;
    var wind = briefWindText(metar);
    w.brief.wind = wind;
    if (wind) w.manual.wind = wind;
    if (metar.altimInHg) w.manual.altim = String(metar.altimInHg);
    if (metar.temp !== null && metar.temp !== undefined && metar.temp !== '') w.manual.tempC = String(metar.temp);
    w.brief.status = 'Live NOAA METAR from ' + source + '.' + ((w.manual.tempC === undefined || w.manual.tempC === '') ? ' No temperature in this observation — enter OAT to compute Density Altitude.' : '');
    w.fetchedAt = Date.now();
    saveWx(w);
    refreshBriefDom();
  }
  function runBriefLookup() {
    var el = $('wxStation');
    if (!el) return;
    var id = String(el.value || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{3,4}$/.test(id)) return;
    var ap = briefAirport(id);
    var w = wxStore();
    w.manual = w.manual || {};
    w.brief = w.brief || {};
    w.manual.station = id;
    w.brief.id = id;
    var station = briefMetarId(id, ap);
    w.brief.metarId = station;
    if (ap && ap.elevFt !== null && ap.elevFt !== undefined) {
      w.manual.elev = String(ap.elevFt);
      w.brief.elevFt = ap.elevFt;
      w.brief.name = ap.icao + ' ' + (ap.name || '');
      w.brief.status = 'Field elevation ' + ap.elevFt + ' ft from offline database (' + w.brief.name + ').';
    } else {
      w.brief.elevFt = null;
      w.brief.status = 'Identifier not in the offline airport / helibase database. Enter Field Elevation manually.';
    }
    saveWx(w);
    refreshBriefDom();
    if (!navigator.onLine) {
      w = wxStore();
      w.brief.online = false;
      w.brief.status += ' Offline — enter Altimeter and OAT to compute PA & DA.';
      saveWx(w);
      refreshBriefDom();
      return;
    }
    var seq = ++briefSeq;
    var kmhToKt = function (v) { return v === null || v === undefined ? null : Math.round(v * 0.539957); };
    wxFetchJson('https://api.weather.gov/stations/' + encodeURIComponent(station) + '/observations?limit=8').then(function (d) {
      if (seq !== briefSeq) return null;
      var feats = (d && d.features) || [];
      if (!feats.length) throw new Error('no obs');
      var p = feats[0].properties || {};
      var raw = '';
      feats.forEach(function (f) { if (!raw && f.properties && f.properties.rawMessage) raw = f.properties.rawMessage; });
      var temp = p.temperature && p.temperature.value !== null && p.temperature.value !== undefined ? p.temperature.value : parseMetarTempC(raw);
      var metar = {
        raw: raw ? 'METAR ' + raw.replace(/^METAR\s+/, '') : station,
        temp: temp,
        wdir: p.windDirection ? p.windDirection.value : null,
        wspd: p.windSpeed ? kmhToKt(p.windSpeed.value) : null,
        wgst: p.windGust ? kmhToKt(p.windGust.value) : null,
        altimInHg: parseMetarAltim(raw),
        source: 'NOAA NWS station observation'
      };
      applyBriefObservation(station, metar, 'NOAA');
      if (metar.temp === null || metar.temp === undefined) {
        var ap2 = briefAirport(id);
        if (!ap2) return null;
        var lat = Math.round(ap2.lat * 10000) / 10000, lon = Math.round(ap2.lon * 10000) / 10000;
        return wxFetchJson('https://api.weather.gov/points/' + lat + ',' + lon).then(function (pt) {
          var hourly = pt && pt.properties && pt.properties.forecastHourly;
          if (!hourly) throw new Error('no hourly');
          return wxFetchJson(hourly);
        }).then(function (h) {
          if (seq !== briefSeq) return;
          var per = h && h.properties && h.properties.periods && h.properties.periods[0];
          if (!per) return;
          var tempC = per.temperatureUnit === 'C' ? per.temperature : fToC(per.temperature);
          var w2 = wxStore();
          if (w2.manual.tempC === undefined || w2.manual.tempC === '') {
            w2.manual.tempC = String(Math.round(tempC * 10) / 10);
            w2.brief.status = 'Live NOAA METAR from NOAA. OAT filled from NOAA NWS hourly forecast.';
            saveWx(w2);
            refreshBriefDom();
          }
        });
      }
      return null;
    }).catch(function () {
      if (seq !== briefSeq) return;
      var w3 = wxStore();
      w3.brief = w3.brief || {};
      w3.brief.online = false;
      w3.brief.status = (w3.brief.status || '') + ' Live METAR unavailable (offline or blocked). Field elevation stays filled — enter Altimeter and OAT to compute PA & DA.';
      saveWx(w3);
      refreshBriefDom();
    });
  }
  function scheduleBriefLookup() {
    clearTimeout(briefTimer);
    briefTimer = setTimeout(runBriefLookup, 400);
  }

  function weatherCardHtml(act) {
    var w = wxStore();
    var loc = wxLocation();
    var m = w.manual || {};
    var metar = w.metar || null, nws = w.nws || null;
    var elev = m.elev !== undefined && m.elev !== '' ? m.elev : (metar && metar.elevFt !== null ? metar.elevFt : (loc && loc.place && loc.place.elevFt !== null ? loc.place.elevFt : ''));
    if (elev === '' && loc) { var la = airportByIcao(loc.station); if (la && la.elevFt !== null) elev = la.elevFt; }
    var altim = m.altim !== undefined && m.altim !== '' ? m.altim : (metar && metar.altimInHg ? metar.altimInHg : '');
    var tempC = m.tempC !== undefined && m.tempC !== '' ? m.tempC : (metar && metar.temp !== undefined && metar.temp !== null ? metar.temp : (nws ? nws.tempC : ''));
    var da = briefPaDa(elev, altim, tempC);
    var alerts = (w.alerts || []).slice().sort(function (a, b) { return (wxFireAlert(b) ? 1 : 0) - (wxFireAlert(a) ? 1 : 0); });
    var lat = loc ? (Math.round(loc.lat * 10000) / 10000) : '', lon = loc ? (Math.round(loc.lon * 10000) / 10000) : '';
    var ffq = (loc && loc.station) ? loc.station : (loc ? lat + ',' + lon : '');
    var html = '<div class="card dutycard" id="dutyWeatherCard"><h3 class="cardtitle">Weather · NOAA</h3>';
    html += '<label class="field"><span>Airport / Helibase identifier (ICAO / FAA LID)</span><input type="text" id="wxStation" data-wxm="station" maxlength="4" autocapitalize="characters" autocomplete="off" value="' + esc(m.station || '') + '" placeholder="e.g. KSMN or SMN"></label>';
    html += briefSummaryHtml();
    if (alerts.length) {
      html += '<div class="wxalerts" id="wxAlerts">' + alerts.map(function (a) {
        return '<div class="wxalert' + (wxFireAlert(a) ? ' fire' : '') + '"><b>' + esc(a.event) + '</b>' + (a.headline ? '<span>' + esc(a.headline) + '</span>' : '') + '</div>';
      }).join('') + '</div>';
    } else if (w.fetchedAt) {
      html += '<div class="wxalerts" id="wxAlerts"><div class="wxalert none">No active NWS alerts for this location</div></div>';
    }
    html += '<div class="wxloc" id="wxLoc">Location: <b>' + esc(loc ? loc.label : 'none') + '</b>' + (loc && loc.station ? ' · METAR/TAF station ' + esc(loc.station) : '') + '</div>';
    html += '<button type="button" class="btn primary dutybig" id="wxRefreshBtn">' + (wxBusy ? 'FETCHING NOAA WEATHER…' : 'GET NOAA WEATHER NOW') + '</button>';
    html += '<div class="wxupdated" id="wxUpdated">' + (w.fetchedAt ? 'Last updated ' + esc(localStamp(w.fetchedAt)) + (navigator.onLine ? '' : ' · offline, saved copy') : 'No saved weather yet') + (wxStatus ? ' · ' + esc(wxStatus) : '') + '</div>';
    if (nws) {
      html += '<div class="wxblock" id="wxNws"><div class="wxsrc">NOAA NWS HOURLY</div><div class="wxline"><b>' + esc(nws.tempF) + '°F</b> (' + esc(nws.tempC) + '°C) · Wind ' + esc(nws.windDir) + ' ' + (nws.windKt !== null ? esc(nws.windKt) + ' kt' : esc(nws.windText)) + (nws.rh !== null && nws.rh !== undefined ? ' · RH ' + esc(Math.round(nws.rh)) + '%' : '') + '</div><div class="wxline">' + esc(nws.short) + '</div></div>';
    }
    if (metar) {
      html += '<div class="wxblock" id="wxMetar"><div class="wxsrc">METAR ' + esc(w.station || '') + (metar.fltCat ? ' · ' + esc(metar.fltCat) : '') + '</div><div class="wxraw">' + esc(metar.raw) + '</div>' +
        '<div class="wxline">Wind ' + esc(metar.wdir === 'VRB' ? 'VRB' : metar.wdir) + '° ' + esc(metar.wspd) + ' kt' + (metar.wgst ? ' G' + esc(metar.wgst) : '') + ' · Vis ' + esc(metar.visib) + ' · ' + esc(wxCeiling(metar.clouds)) + ' · Altimeter ' + esc(metar.altimInHg || '—') + '</div></div>';
    }
    var tafText = (m.taf && m.taf.trim()) ? m.taf : (w.taf && w.taf.raw ? w.taf.raw : '');
    if (tafText) html += '<div class="wxblock" id="wxTaf"><div class="wxsrc">TAF ' + esc(w.station || '') + (m.taf && m.taf.trim() ? ' · manual' : '') + '</div><div class="wxraw">' + esc(tafText) + '</div></div>';
    else html += '<div class="wxblock" id="wxTaf"><div class="wxsrc">TAF ' + esc((loc && loc.station) || '') + '</div><div class="wxline">No TAF saved — paste it below if you have it (Aviation Weather Center blocks in-browser TAF downloads).</div></div>';
    html += '<div class="wxlinks">' +
      (loc ? '<a class="btn" id="wxNoaaLink" target="_blank" rel="noopener" href="https://forecast.weather.gov/MapClick.php?lat=' + lat + '&lon=' + lon + '">NOAA Forecast / Spot Weather</a>' : '') +
      (loc ? '<a class="btn" id="wxFfLink" href="foreflightmobile://maps/search?q=' + encodeURIComponent(ffq) + '">Open in ForeFlight</a>' : '') + '</div>';
    html += '<h3 class="cardtitle" style="margin-top:12px">Density Altitude &amp; Fire Weather</h3>' +
      '<div class="wxgrid">' +
      '<label class="field"><span>Field Elev (ft)</span><input type="number" inputmode="decimal" id="wxElev" data-wxm="elev" value="' + esc(elev) + '"></label>' +
      '<label class="field"><span>Altimeter (inHg)</span><input type="number" inputmode="decimal" step="0.01" id="wxAltim" data-wxm="altim" value="' + esc(altim) + '"></label>' +
      '<label class="field"><span>Temp (°C)</span><input type="number" inputmode="decimal" id="wxTemp" data-wxm="tempC" value="' + esc(tempC) + '"></label>' +
      '</div>' +
      '<div class="wxda" id="wxDa">' + (da ? 'Pressure Altitude <b>' + da.pa.toLocaleString() + ' ft</b> · Density Altitude <b id="wxDaVal">' + da.da.toLocaleString() + ' ft</b>' : 'Enter Field Elev, Altimeter and Temp to compute Density Altitude') + '</div>' +
      '<div class="wxgrid">' +
      '<label class="field"><span>Winds / Gusts</span><input type="text" id="wxWind" data-wxm="wind" maxlength="40" value="' + esc(m.wind || '') + '" placeholder="e.g. 310/15G28"></label>' +
      '<label class="field"><span>Visibility / Ceiling</span><input type="text" id="wxVis" data-wxm="vis" maxlength="40" value="' + esc(m.vis || '') + '" placeholder="e.g. 10 SM / BKN 080"></label>' +
      '</div>' +
      '<label class="field"><span>TAF (manual paste)</span><textarea id="wxTafManual" data-wxm="taf" rows="2" maxlength="1200" placeholder="Paste TAF">' + esc(m.taf || '') + '</textarea></label>' +
      '<label class="field"><span>Spot / Fire Weather notes</span><textarea id="wxSpot" data-wxm="spot" rows="2" maxlength="400" placeholder="Spot forecast, smoke, winds aloft">' + esc(m.spot || '') + '</textarea></label>' +
      '<label class="field"><span>Coords override (lat, lon)</span><input type="text" id="wxCoords" maxlength="30" value="' + esc(m.lat !== undefined && m.lat !== '' ? m.lat + ', ' + m.lon : '') + '" placeholder="e.g. 41.15, -104.81"></label>';
    var done = !!(act.wx && act.wx.checked);
    html += '<button type="button" class="dutytoggle wxcheck' + (done ? ' on' : '') + '" id="wxCheckBtn" aria-pressed="' + done + '">' + (done ? '✓ ' : '') + 'Weather Brief Checked</button>';
    html += '<button type="button" class="btn primary dutybig" data-dutynext="pre">WEATHER DONE → PRE-FLIGHT / W&amp;B</button></div>';
    return html;
  }
  function saveWxManualFromDom() {
    if (!$('wxElev')) return;
    var w = wxStore();
    var m = w.manual || {};
    ['elev', 'altim', 'tempC', 'wind', 'vis', 'spot', 'taf'].forEach(function (k) {
      var el = document.querySelector('[data-wxm="' + k + '"]');
      if (el) m[k] = el.value.trim();
    });
    var st = $('wxStation');
    if (st) m.station = normIcao(st.value) || '';
    var co = $('wxCoords');
    if (co) {
      var mm = co.value.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/);
      if (mm) { m.lat = mm[1]; m.lon = mm[2]; } else if (!co.value.trim()) { m.lat = ''; m.lon = ''; }
    }
    w.manual = m;
    saveWx(w);
  }

  // ======================= v35: Day in the Life — Duty Day workflow + USFS MATOC B.24 tracker =======================
  var DUTY_LS = 'hlog.dutyDays.v35';
  var DUTY_STAGES = [
    ['brief', 'Briefing'],
    ['wx', 'Weather'],
    ['pre', 'Pre-Flight'],
    ['flight', 'Flight Ops'],
    ['post', 'Post-Flight'],
    ['end', 'End Duty']
  ];
  var BRIEF_ITEMS = [
    ['wx', 'WX / TFR / NOTAMs'],
    ['comms', 'Comms / Freqs'],
    ['lz', 'LZ / Hazards'],
    ['crew', 'Crew Brief']
  ];
  var PRE_ITEMS = [
    ['logbook', 'Logbook'],
    ['wb', 'Weight & Balance'],
    ['insp', 'Pre-Flight Inspection'],
    ['bucket', 'Bucket / Tanked Config']
  ];
  var POST_ITEMS = [
    ['check', 'Post-Flight Check'],
    ['log', 'Logbook Review'],
    ['fuel', 'Fuel / Snags / Notes']
  ];
  var dutyRoleView = '';
  // v36.1: daily duty status — saved on each duty day record.
  var DUTY_STATUSES = [
    ['prepo', 'PRE-PO', 'Company pre-position'],
    ['standby', 'FIRE STANDBY', 'On contract, not on an active fire'],
    ['active', 'ON CONTRACT', 'On contract, assigned to an active fire']
  ];
  var DUTY_STATUS_KEYS = { prepo: 1, standby: 1, active: 1 };
  var dutyStatusPick = '';
  function dutyStatusLabel(k) {
    for (var i = 0; i < DUTY_STATUSES.length; i++) if (DUTY_STATUSES[i][0] === k) return DUTY_STATUSES[i][1];
    return '';
  }
  function dutyStatusHtml(selected) {
    return '<div class="dutystatus" id="dutyStatusPick" role="group" aria-label="Duty Status">' +
      '<div class="dutystatuslbl">Duty Status</div>' +
      DUTY_STATUSES.map(function (x) {
        var on = selected === x[0];
        return '<button type="button" class="dutystatusbtn' + (on ? ' active' : '') + '" data-dutystatus="' + x[0] + '" aria-pressed="' + (on ? 'true' : 'false') + '" title="' + esc(x[2]) + '">' +
          '<b>' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></button>';
      }).join('') + '</div>';
  }
  var dutyCustomOpen = false;
  var dutyTimer = null;

  function dutyStore() {
    var s = load(DUTY_LS, null);
    if (!s || typeof s !== 'object') s = {};
    if (!Array.isArray(s.days)) s.days = [];
    if (!Array.isArray(s.offDays)) s.offDays = [];
    s.days = s.days.filter(function (d) { return d && d.id && isFinite(+d.start); }).map(function (d) {
      d.start = +d.start;
      d.end = (d.end === null || d.end === undefined || d.end === '') ? null : +d.end;
      d.role = d.role === 'SIC' ? 'SIC' : 'PIC';
      d.stage = d.stage || (d.end ? 'end' : 'brief');
      d.brief = d.brief || {};
      d.wx = d.wx || {};
      d.pre = d.pre || {};
      d.post = d.post || {};
      d.aircraft = d.aircraft || '';
      d.hitch = d.hitch || '';
      d.notes = d.notes || '';
      d.postNotes = d.postNotes || '';
      d.snags = d.snags || '';
      d.dutyStatus = DUTY_STATUS_KEYS[d.dutyStatus] ? d.dutyStatus : '';
      return d;
    });
    s.offDays = s.offDays.filter(function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(String(x)); });
    return s;
  }
  function saveDutyStore(s) { save(DUTY_LS, s); }
  function activeDuty(s) {
    s = s || dutyStore();
    var open = s.days.filter(function (d) { return !d.end; });
    open.sort(function (a, b) { return b.start - a.start; });
    return open[0] || null;
  }
  function dutyById(s, id) { return s.days.filter(function (d) { return d.id === id; })[0] || null; }
  function localDateISO(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function localHM(ms) {
    var d = new Date(ms);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function localStamp(ms) {
    var d = new Date(ms);
    return shortDate(localDateISO(ms)) + ' ' + localHM(ms);
  }
  function hrsBetween(a, b) { return Math.round(((b - a) / 3600000) * 10) / 10; }
  function fmtHrs(h) { return (Math.round((h || 0) * 10) / 10).toFixed(1); }

  function flightHrsOn(iso, role) {
    var sum = 0;
    state.entries.forEach(function (e) {
      if (e.date !== iso || isFW(e)) return;
      var pic = e.pic || 0, sic = e.sic || 0, tot = e.totalHrs || 0;
      if (role === 'SIC') sum += sic > 0 ? sic : (pic > 0 ? 0 : tot);
      else sum += pic > 0 ? pic : (sic > 0 ? 0 : tot);
    });
    return Math.round(sum * 10) / 10;
  }
  function dutyOverlapsDate(d, iso, now) {
    var p = iso.split('-');
    var dayStart = new Date(+p[0], +p[1] - 1, +p[2]).getTime();
    var dayEnd = new Date(+p[0], +p[1] - 1, +p[2] + 1).getTime();
    var end = d.end || now;
    return d.start < dayEnd && end > dayStart;
  }
  function previousDutyEnd(s, beforeStart, excludeId) {
    var prev = null;
    s.days.forEach(function (d) {
      if (!d.end || d.id === excludeId) return;
      if (d.end <= beforeStart && (prev === null || d.end > prev)) prev = d.end;
    });
    return prev;
  }

  // MATOC B.24 status for one role. status: green | amber | red
  function matocB24(role, now) {
    role = role === 'SIC' ? 'SIC' : 'PIC';
    now = now || Date.now();
    var s = dutyStore();
    var today = localDateISO(now);
    var todayHrs = flightHrsOn(today, role);
    var six = 0, sixDays = [];
    for (var i = 0; i < 6; i++) {
      var iso = shiftISO(today, -i);
      var h = flightHrsOn(iso, role);
      sixDays.push({ date: iso, hrs: h });
      six += h;
    }
    six = Math.round(six * 10) / 10;

    var act = activeDuty(s);
    var dutyHrs = null, dutyRef = null;
    if (act) { dutyHrs = hrsBetween(act.start, now); dutyRef = act; }
    else {
      var ended = s.days.filter(function (d) { return d.end; }).sort(function (a, b) { return b.end - a.end; });
      if (ended[0] && localDateISO(ended[0].start) === today) { dutyRef = ended[0]; dutyHrs = hrsBetween(ended[0].start, ended[0].end); }
    }

    // Rest: before the active duty, or since the last ended duty.
    var rest = { hours: null, status: 'green', label: 'No duty days logged yet', earliest: null, short: false };
    if (act) {
      var prevEnd = previousDutyEnd(s, act.start, act.id);
      if (prevEnd === null) { rest.label = 'No previous duty day on record'; }
      else {
        rest.hours = hrsBetween(prevEnd, act.start);
        rest.short = rest.hours < 10;
        rest.label = fmtHrs(rest.hours) + ' hr rest before this duty' + (rest.short ? ' — LESS THAN 10.0 HR' : '');
      }
    } else {
      var lastEnd = null;
      s.days.forEach(function (d) { if (d.end && (lastEnd === null || d.end > lastEnd)) lastEnd = d.end; });
      if (lastEnd !== null) {
        rest.hours = Math.max(0, hrsBetween(lastEnd, now));
        rest.earliest = lastEnd + 10 * 3600000;
        if (now < rest.earliest) rest.label = 'Resting ' + fmtHrs(rest.hours) + ' hr · earliest next legal duty ' + localStamp(rest.earliest);
        else rest.label = 'Rest complete (' + fmtHrs(rest.hours) + ' hr since last duty) · legal to start';
      }
    }
    // Any rest violation in duty days that started in the last 14 days.
    var restViolations = [];
    s.days.forEach(function (d) {
      if (d.start < now - 14 * 86400000) return;
      var pe = previousDutyEnd(s, d.start, d.id);
      if (pe !== null) {
        var rh = hrsBetween(pe, d.start);
        if (rh < 10) restViolations.push({ id: d.id, hours: rh, start: d.start });
      }
    });
    if (restViolations.length) rest.short = true;
    rest.status = rest.short ? 'red' : 'green';

    // Days off: explicit Off marks, or (once duty tracking exists) a day with no duty and no flight.
    var tracking = s.days.length > 0 || s.offDays.length > 0;
    var offCount = 0, unknown = 0, dayRows = [];
    for (var j = 0; j < 14; j++) {
      var di = shiftISO(today, -j);
      var onDuty = s.days.some(function (d) { return dutyOverlapsDate(d, di, now); });
      var flew = flightHrsOn(di, role) > 0 || flightHrsOn(di, role === 'SIC' ? 'PIC' : 'SIC') > 0;
      var markedOff = s.offDays.indexOf(di) >= 0;
      var kind;
      if (onDuty || flew) kind = 'duty';
      else if (markedOff) kind = 'off';
      else if (tracking) kind = 'off';
      else kind = 'unknown';
      if (kind === 'off') offCount++;
      if (kind === 'unknown') unknown++;
      dayRows.push({ date: di, kind: kind });
    }

    function band(value, warnAt, limitAt, overIsEqual) {
      if (value === null) return 'green';
      if (overIsEqual ? value >= limitAt : value > limitAt) return 'red';
      if (value >= warnAt) return 'amber';
      return 'green';
    }
    var rules = [
      { key: 'daily', label: 'Flight time today', value: todayHrs, limit: 8, unit: 'hrs', status: band(todayHrs, 7, 8, false),
        detail: todayHrs > 8 ? fmtHrs(todayHrs - 8) + ' hrs over the 8.0 hr daily limit' : fmtHrs(8 - todayHrs) + ' hrs remaining today' },
      { key: 'six', label: 'Rolling 6 days (36 in 6)', value: six, limit: 36, unit: 'hrs', status: band(six, 32, 36, true),
        detail: six >= 36 ? '36.0 reached: next calendar day must be off duty for rest' : fmtHrs(36 - six) + ' hrs before the 36.0 hr trigger' },
      { key: 'duty', label: 'Duty day (14.0 hr max)', value: dutyHrs, limit: 14, unit: 'hrs', status: dutyHrs === null ? 'green' : band(dutyHrs, 12, 14, false),
        detail: dutyHrs === null ? 'No duty day started today' : (dutyHrs > 14 ? fmtHrs(dutyHrs - 14) + ' hrs over the 14.0 hr duty limit' : fmtHrs(14 - dutyHrs) + ' hrs of duty remaining' + (act ? ' · on duty since ' + localHM(act.start) : '')) },
      { key: 'rest', label: 'Rest (10.0 hr min)', value: rest.hours, limit: 10, unit: 'hrs', status: rest.status, detail: rest.label },
      { key: 'off', label: 'Days off in 14 (2 required)', value: offCount, limit: 2, unit: 'days', status: offCount >= 2 ? 'green' : (tracking && unknown === 0 ? (offCount === 1 ? 'amber' : 'red') : 'amber'),
        detail: offCount >= 2 ? offCount + ' days off in the last 14 days' : (tracking ? 'Only ' + offCount + ' day' + (offCount === 1 ? '' : 's') + ' off in the last 14 — 2 full days off required' : 'No duty days logged yet — mark days off to track the 2-in-14 rule') }
    ];
    var worst = 'green';
    rules.forEach(function (r) { if (r.status === 'red') worst = 'red'; else if (r.status === 'amber' && worst !== 'red') worst = 'amber'; });
    return { role: role, today: today, rules: rules, worst: worst, sixDays: sixDays, dayRows: dayRows, active: act, rest: rest, restViolations: restViolations, offCount: offCount };
  }

  function dutyReadout(d, now) {
    now = now || Date.now();
    var s = dutyStore();
    var end = d.end || now;
    var dur = hrsBetween(d.start, end);
    var earliest = end + 10 * 3600000;
    var M = matocB24(d.role, end);
    var prevEnd = previousDutyEnd(s, d.start, d.id);
    var restBefore = prevEnd === null ? null : hrsBetween(prevEnd, d.start);
    var lines = [];
    lines.push('FIRE BUG — USFS MATOC B.24 DUTY DAY READOUT');
    lines.push('Role: ' + d.role + (d.aircraft ? ' · Aircraft: ' + d.aircraft : '') + (d.hitch ? ' · Hitch: ' + d.hitch : ''));
    if (d.dutyStatus) lines.push('Duty status: ' + dutyStatusLabel(d.dutyStatus));
    lines.push('Duty start: ' + localStamp(d.start));
    lines.push('Duty end: ' + (d.end ? localStamp(d.end) : 'still on duty'));
    lines.push('Duty duration: ' + fmtHrs(dur) + ' hr (max 14.0)' + (dur > 14 ? ' — EXCEEDED' : ''));
    lines.push('Required rest: 10.0 hr');
    lines.push('Earliest next legal duty start: ' + localStamp(earliest));
    if (restBefore !== null) lines.push('Rest before this duty: ' + fmtHrs(restBefore) + ' hr' + (restBefore < 10 ? ' — LESS THAN 10.0 HR' : ''));
    M.rules.forEach(function (r) {
      var tag = r.status === 'red' ? 'LIMIT' : (r.status === 'amber' ? 'WARNING' : 'OK');
      var val = r.value === null ? '—' : (r.key === 'off' ? String(r.value) : fmtHrs(r.value));
      lines.push(r.label + ': ' + val + (r.key === 'off' ? ' / 2' : ' / ' + fmtHrs(r.limit)) + ' — ' + tag + ' · ' + r.detail);
    });
    var briefDone = BRIEF_ITEMS.filter(function (b) { return d.brief[b[0]]; }).map(function (b) { return b[1]; });
    lines.push('Briefing: ' + (briefDone.length ? briefDone.join(', ') : 'none checked') + (d.brief.gar ? ' · GAR/Risk ' + d.brief.gar : ''));
    if (d.notes) lines.push('Briefing notes: ' + d.notes);
    lines.push('Weather Brief: ' + (d.wx && d.wx.checked ? 'checked' : 'not checked'));
    if (d.snags) lines.push('Snags: ' + d.snags);
    if (d.postNotes) lines.push('Post-flight notes: ' + d.postNotes);
    lines.push('Overall: ' + (M.worst === 'red' ? 'LIMIT EXCEEDED' : (M.worst === 'amber' ? 'WARNING — APPROACHING LIMIT' : 'COMPLIANT')));
    return lines.join('\n');
  }

  function statusWord(st) { return st === 'red' ? 'LIMIT' : (st === 'amber' ? 'WARNING' : 'OK'); }
  function matocCardsHtml(M, prefix) {
    return M.rules.map(function (r) {
      var val = r.value === null ? '—' : (r.key === 'off' ? String(r.value) : fmtHrs(r.value));
      var lim = r.key === 'off' ? '2' : fmtHrs(r.limit);
      var pct = r.key === 'off' ? Math.min(100, (offSafe(r.value) / 2) * 100) : (r.value === null ? 0 : Math.max(0, Math.min(100, (r.value / r.limit) * 100)));
      if (r.key === 'rest' && r.value !== null) pct = Math.max(0, Math.min(100, (r.value / 10) * 100));
      return '<div class="card limcard dutyb24 ' + r.status + '" data-rule="' + r.key + '"><div class="limtop"><span class="limlabel">' + esc(r.label) + '</span><span class="limstat ' + r.status + '">' + statusWord(r.status) + '</span></div>' +
        '<div class="limbig"><span id="' + prefix + r.key + '">' + esc(val) + '</span> <small>/ ' + lim + ' ' + r.unit + '</small></div>' +
        '<div class="limbar"><div class="limfill ' + r.status + '" style="width:' + pct.toFixed(1) + '%"></div></div>' +
        '<div class="limsub">' + esc(r.detail) + '</div></div>';
    }).join('');
  }
  function offSafe(v) { return v || 0; }

  function roleToggleHtml(role, attr) {
    return '<div class="dutysegt" role="group" aria-label="Crew role">' +
      '<button type="button" class="dutyseg' + (role === 'PIC' ? ' active' : '') + '" ' + attr + '="PIC">PIC</button>' +
      '<button type="button" class="dutyseg' + (role === 'SIC' ? ' active' : '') + '" ' + attr + '="SIC">SIC</button></div>';
  }

  function renderDuty() {
    var root = $('dutyRoot');
    if (!root) return;
    var s = dutyStore();
    var act = activeDuty(s);
    var role = dutyRoleView || (act ? act.role : (s.days.length ? s.days[s.days.length - 1].role : 'PIC'));
    if (!dutyStatusPick && DUTY_STATUS_KEYS[s.pendingDutyStatus]) dutyStatusPick = s.pendingDutyStatus;
    dutyRoleView = role;
    var keepAircraft = $('dutyAircraft') ? $('dutyAircraft').value : '';
    var keepHitch = $('dutyHitch') ? $('dutyHitch').value : '';
    var html = '';
    html += '<div class="dutyrolebar">' + roleToggleHtml(role, 'data-dutyrole') + '<span class="dutyver">v37.5</span></div>';

    if (!act) {
      html += '<div class="card dutycard" id="dutyStartCard"><h3 class="cardtitle">Start Duty Day</h3>' +
        '<p class="muted small">Role for this duty day: <b>' + role + '</b>. Pick PIC or SIC above.</p>' +
        '<label class="field"><span>Aircraft / Tail</span><input type="text" id="dutyAircraft" maxlength="24" placeholder="e.g. N123BH" autocomplete="off"></label>' +
        '<label class="field"><span>Incident / Base / Hitch</span><input type="text" id="dutyHitch" maxlength="40" placeholder="e.g. Salmon Helibase / KSMN" autocomplete="off"></label>' +
        dutyStatusHtml(dutyStatusPick) +
        '<button type="button" class="btn primary dutybig" id="dutyStartNowBtn">START DUTY DAY — NOW</button>' +
        '<button type="button" class="btn dutybig" id="dutyCustomToggleBtn">Custom start time</button>' +
        '<div class="dutycustom' + (dutyCustomOpen ? '' : ' hidden') + '" id="dutyCustomBox">' +
        '<label class="field"><span>Duty start</span><input type="datetime-local" id="dutyCustomStart"></label>' +
        '<button type="button" class="btn primary dutybig" id="dutyStartCustomBtn">START AT CUSTOM TIME</button></div>' +
        '<button type="button" class="btn dutybig dutyoffbtn" id="dutyMarkOffBtn">MARK TODAY OFF DUTY</button>' +
        '</div>';
    } else {
      var elapsed = hrsBetween(act.start, Date.now());
      var stageIdx = 0;
      DUTY_STAGES.forEach(function (st, i) { if (st[0] === act.stage) stageIdx = i; });
      html += '<div class="card dutycard dutyactive" id="dutyActiveCard">' +
        '<div class="limtop"><span class="limlabel">ON DUTY · ' + esc(act.role) + '</span><span class="dutyclock" id="dutyElapsed">' + fmtHrs(elapsed) + ' hr</span></div>' +
        '<div class="dutymeta">Started ' + esc(localStamp(act.start)) + (act.aircraft ? ' · ' + esc(act.aircraft) : '') + (act.hitch ? ' · ' + esc(act.hitch) : '') + '</div>' +
        dutyStatusHtml(act.dutyStatus || '') +
        '<div class="dutysteps">' + DUTY_STAGES.map(function (st, i) {
          return '<button type="button" class="dutystep' + (st[0] === act.stage ? ' active' : '') + (i < stageIdx ? ' done' : '') + '" data-dutystage="' + st[0] + '">' + (i + 1) + '<span>' + st[1] + '</span></button>';
        }).join('') + '</div></div>';

      if (act.stage === 'brief') {
        html += '<div class="card dutycard" id="dutyBriefCard"><h3 class="cardtitle">Base / USFS Briefing &amp; Risk Assessment</h3><div class="dutytoggles">' +
          BRIEF_ITEMS.map(function (b) {
            return '<button type="button" class="dutytoggle' + (act.brief[b[0]] ? ' on' : '') + '" data-brief="' + b[0] + '" aria-pressed="' + (!!act.brief[b[0]]) + '">' + (act.brief[b[0]] ? '✓ ' : '') + esc(b[1]) + '</button>';
          }).join('') + '</div>' +
          '<div class="dutygars" role="group" aria-label="GAR risk level"><span class="dutygalbl">GAR / Risk</span>' +
          ['Low', 'Med', 'High'].map(function (g) {
            return '<button type="button" class="dutygar gar' + g.toLowerCase() + (act.brief.gar === g ? ' on' : '') + '" data-gar="' + g + '">' + g + '</button>';
          }).join('') + '</div>' +
          '<label class="field"><span>Quick notes</span><textarea id="dutyBriefNotes" rows="2" maxlength="400" placeholder="Briefing notes">' + esc(act.notes) + '</textarea></label>' +
          '<button type="button" class="btn primary dutybig" data-dutynext="wx">BRIEFING DONE → WEATHER</button></div>';
      } else if (act.stage === 'wx') {
        html += weatherCardHtml(act);
      } else if (act.stage === 'pre') {
        html += '<div class="card dutycard" id="dutyPreCard"><h3 class="cardtitle">Pre-Flight</h3><div class="dutytoggles">' +
          PRE_ITEMS.map(function (b) {
            return '<button type="button" class="dutytoggle' + (act.pre[b[0]] ? ' on' : '') + '" data-pre="' + b[0] + '" aria-pressed="' + (!!act.pre[b[0]]) + '">' + (act.pre[b[0]] ? '✓ ' : '') + esc(b[1]) + '</button>';
          }).join('') + '</div>' +
          '<div class="dutylinks"><button type="button" class="btn" data-dutygo="history">Open Logbook</button>' +
          '<button type="button" class="btn" data-dutygo="fuel">Open Flight Ops Checks</button></div>' +
          '<button type="button" class="btn primary dutybig" data-dutynext="flight">PRE-FLIGHT DONE → FLIGHT OPS</button></div>';
      } else if (act.stage === 'flight') {
        html += '<div class="card dutycard" id="dutyFlightCard"><h3 class="cardtitle">Flight Ops</h3>' +
          '<button type="button" class="btn primary dutybig" data-dutygo="fuel">Go to Flight Ops</button>' +
          '<button type="button" class="btn dutybig" data-dutynext="post">Next: Post-Flight</button></div>';
      } else if (act.stage === 'post') {
        html += '<div class="card dutycard" id="dutyPostCard"><h3 class="cardtitle">Post-Flight</h3><div class="dutytoggles">' +
          POST_ITEMS.map(function (b) {
            return '<button type="button" class="dutytoggle' + (act.post[b[0]] ? ' on' : '') + '" data-post="' + b[0] + '" aria-pressed="' + (!!act.post[b[0]]) + '">' + (act.post[b[0]] ? '✓ ' : '') + esc(b[1]) + '</button>';
          }).join('') + '</div>' +
          '<label class="field"><span>Snags</span><input type="text" id="dutySnags" maxlength="200" value="' + esc(act.snags) + '" placeholder="Snags / maintenance"></label>' +
          '<label class="field"><span>Fuel / notes</span><textarea id="dutyPostNotes" rows="2" maxlength="400" placeholder="Fuel, notes">' + esc(act.postNotes) + '</textarea></label>' +
          '<button type="button" class="btn" data-dutygo="history">Review Logbook</button>' +
          '<button type="button" class="btn primary dutybig dutyendbtn" id="dutyEndNowBtn">END DUTY DAY</button></div>';
      } else {
        html += '<div class="card dutycard" id="dutyEndCard"><h3 class="cardtitle">End Duty Day</h3>' +
          '<p class="muted small">Ends duty now and calculates the 10.0 hr rest and the manager readout.</p>' +
          '<button type="button" class="btn primary dutybig dutyendbtn" id="dutyEndNowBtn">END DUTY DAY — NOW</button>' +
          '<label class="field"><span>Or custom end time</span><input type="datetime-local" id="dutyCustomEnd"></label>' +
          '<button type="button" class="btn dutybig" id="dutyEndCustomBtn">END AT CUSTOM TIME</button></div>';
      }
    }

    var M = matocB24(role);
    html += '<div class="card dutycard"><div class="limtop"><h3 class="cardtitle" style="margin:0">USFS MATOC B.24 · ' + role + '</h3><span class="limstat ' + M.worst + '" id="dutyOverall">' + (M.worst === 'red' ? 'LIMIT EXCEEDED' : (M.worst === 'amber' ? 'APPROACHING LIMIT' : 'HOURS & DUTY OK')) + '</span></div></div>';
    html += '<div id="dutyMatocCards">' + matocCardsHtml(M, 'dutyRule_') + '</div>';

    var done = s.days.filter(function (d) { return d.end; }).sort(function (a, b) { return b.end - a.end; });
    if (done.length) {
      var last = done[0];
      var lastHrs = hrsBetween(last.start, last.end);
      var restEnd = last.end + 10 * 3600000;
      html += '<div class="card dutycard" id="dutyReadoutCard"><h3 class="cardtitle">Manager Readout &middot; Last Duty Day</h3>' +
        '<div class="mgrcard-grid">' +
          '<div><span>Role</span><strong>' + esc(last.role) + '</strong></div>' +
          '<div><span>Aircraft / Base</span><strong>' + esc(last.aircraft || '\u2014') + (last.hitch ? ' · ' + esc(last.hitch) : '') + '</strong></div>' +
          '<div><span>Duty Window</span><strong>' + esc(localStamp(last.start)) + ' &rarr; ' + esc(localHM(last.end)) + '</strong></div>' +
          '<div><span>Duty Length</span><strong>' + fmtHrs(lastHrs) + ' hr</strong></div>' +
          '<div><span>10-Hr Rest Ends</span><strong>' + esc(localStamp(restEnd)) + '</strong></div>' +
          '<div><span>MATOC Status</span><strong>' + (M.worst === 'red' ? 'LIMIT EXCEEDED' : (M.worst === 'amber' ? 'APPROACHING LIMIT' : 'HOURS & DUTY OK')) + '</strong></div>' +
        '</div>' +
        '<pre class="dutyreadout hidden" id="dutyReadoutText">' + esc(dutyReadout(last)) + '</pre>' +
        '<button type="button" class="btn primary dutybig" id="dutyCopyBtn">Copy / Send to Manager</button>' +
        '<div class="dutycopystatus muted small" id="dutyCopyStatus"></div></div>';
      html += '<div class="card dutycard"><h3 class="cardtitle">Duty Day History</h3><div class="dutyhist">' +
        done.slice(0, 14).map(function (d) {
          return '<div class="dutyhistrow"><b>' + esc(d.role) + '</b> ' + esc(localStamp(d.start)) + ' → ' + esc(localHM(d.end)) + ' · ' + fmtHrs(hrsBetween(d.start, d.end)) + ' hr' +
            (d.aircraft ? ' · ' + esc(d.aircraft) : '') +
            (d.dutyStatus ? ' · <span class="dutyhiststatus">' + esc(dutyStatusLabel(d.dutyStatus)) + '</span>' : '') + '</div>';
        }).join('') + '</div></div>';
    }
    html += '<div class="card dutycard"><h3 class="cardtitle">Last 14 Days</h3><div class="dutydays">' +
      M.dayRows.slice().reverse().map(function (r) {
        return '<span class="dutyday ' + r.kind + '" title="' + esc(r.date) + '">' + esc(shortDate(r.date).split(' ')[1]) + '<small>' + (r.kind === 'off' ? 'OFF' : (r.kind === 'duty' ? 'DUTY' : '?')) + '</small></span>';
      }).join('') + '</div>' +
      '<p class="muted small">OFF = marked off, or no duty day and no flight once duty tracking is in use. DUTY = duty day or logged flight.</p></div>';
    root.innerHTML = html;
    if ($('dutyAircraft') && keepAircraft) $('dutyAircraft').value = keepAircraft;
    if ($('dutyHitch') && keepHitch) $('dutyHitch').value = keepHitch;
    var cai = $('dutyCustomStart');
    if (cai && !cai.value) {
      var n = new Date();
      cai.value = n.getFullYear() + '-' + pad(n.getMonth() + 1) + '-' + pad(n.getDate()) + 'T' + pad(n.getHours()) + ':' + pad(n.getMinutes());
    }
    var pb = $('dutyPromptBanner');
    if (pb) {
      if (act && (Date.now() - act.start >= 12 * 3600000 || new Date(act.start).toDateString() !== new Date().toDateString())) {
        pb.innerHTML = '<span>Active duty day is over 12 hrs or from yesterday. Did you end your duty day?</span><button type="button" class="btn small primary" id="dutyPromptEndBtn">End Duty Day</button>';
        pb.classList.remove('hidden');
      } else {
        pb.classList.add('hidden');
      }
    }
    if (window.FireBugCrew && typeof window.FireBugCrew.renderDutyCrewSection === 'function') {
      window.FireBugCrew.renderDutyCrewSection();
    }
  }

  function startDutyDay(startMs, role) {
    var s = dutyStore();
    if (activeDuty(s)) { toast('A duty day is already open'); return null; }
    if (!isFinite(startMs)) { toast('Enter a valid start time'); return null; }
    if (startMs > Date.now() + 60000) { toast('Start time cannot be in the future'); return null; }
    var d = {
      id: 'DD-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(16).slice(2, 6).toUpperCase(),
      role: role === 'SIC' ? 'SIC' : 'PIC',
      start: startMs,
      end: null,
      stage: 'brief',
      aircraft: ($('dutyAircraft') && $('dutyAircraft').value.trim()) || '',
      hitch: ($('dutyHitch') && $('dutyHitch').value.trim()) || '',
      dutyStatus: DUTY_STATUS_KEYS[dutyStatusPick] ? dutyStatusPick : '',
      brief: {}, pre: {}, post: {}, notes: '', snags: '', postNotes: '',
      updatedAt: nowISO()
    };
    s.days.push(d);
    var iso = localDateISO(startMs);
    s.offDays = s.offDays.filter(function (x) { return x !== iso; });
    saveDutyStore(s);
    dutyRoleView = d.role;
    dutyCustomOpen = false;
    renderDuty();
    toast('Duty day started · ' + d.role + ' · ' + localHM(startMs));
    return d;
  }
  function endDutyDay(endMs) {
    var s = dutyStore();
    var act = activeDuty(s);
    if (!act) { toast('No duty day is open'); return null; }
    if (!isFinite(endMs)) { toast('Enter a valid end time'); return null; }
    if (endMs < act.start) { toast('End time is before duty start'); return null; }
    act.end = endMs;
    act.stage = 'end';
    act.updatedAt = nowISO();
    saveDutyStore(s);
    renderDuty();
    toast('Duty day ended · ' + fmtHrs(hrsBetween(act.start, endMs)) + ' hr');
    return act;
  }
  function parseLocalInput(v) {
    if (!v) return NaN;
    var m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    if (!m) return NaN;
    return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime();
  }
  function copyDutyReadout() {
    var s = dutyStore();
    var done = s.days.filter(function (d) { return d.end; }).sort(function (a, b) { return b.end - a.end; });
    if (!done.length) return;
    var text = dutyReadout(done[0]);
    var ok = function () { if ($('dutyCopyStatus')) $('dutyCopyStatus').textContent = 'Copied. Paste it to the Aviation Manager / Chief Pilot.'; toast('Readout copied'); };
    var fallback = function () {
      var ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); ok(); } catch (e) { if ($('dutyCopyStatus')) $('dutyCopyStatus').textContent = 'Copy failed — select the readout text and copy it.'; }
      document.body.removeChild(ta);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, fallback);
    else fallback();
  }
  function saveDutyNotesFromDom() {
    var s = dutyStore();
    var act = activeDuty(s);
    if (!act) return;
    var changed = false;
    if ($('dutyBriefNotes') && act.notes !== $('dutyBriefNotes').value) { act.notes = $('dutyBriefNotes').value; changed = true; }
    if ($('dutySnags') && act.snags !== $('dutySnags').value) { act.snags = $('dutySnags').value; changed = true; }
    if ($('dutyPostNotes') && act.postNotes !== $('dutyPostNotes').value) { act.postNotes = $('dutyPostNotes').value; changed = true; }
    if (changed) { act.updatedAt = nowISO(); saveDutyStore(s); }
  }
  function initDuty() {
    var root = $('dutyRoot');
    if (!root) return;
    root.addEventListener('click', function (ev) {
      var t = ev.target.closest ? ev.target.closest('button') : null;
      if (!t) return;
      saveDutyNotesFromDom();
      var s, act;
      if (t.dataset.dutyrole) { dutyRoleView = t.dataset.dutyrole; renderDuty(); return; }
      if (t.dataset.dutystatus) {
        var pick = DUTY_STATUS_KEYS[t.dataset.dutystatus] ? t.dataset.dutystatus : '';
        s = dutyStore(); act = activeDuty(s);
        if (act) {
          act.dutyStatus = act.dutyStatus === pick ? '' : pick;
          act.updatedAt = nowISO();
          saveDutyStore(s);
        } else {
          dutyStatusPick = dutyStatusPick === pick ? '' : pick;
          s.pendingDutyStatus = dutyStatusPick;
          saveDutyStore(s);
        }
        renderDuty();
        return;
      }
      if (t.id === 'dutyStartNowBtn') { startDutyDay(Date.now(), dutyRoleView || 'PIC'); return; }
      if (t.id === 'dutyCustomToggleBtn') { dutyCustomOpen = !dutyCustomOpen; renderDuty(); return; }
      if (t.id === 'dutyStartCustomBtn') { startDutyDay(parseLocalInput($('dutyCustomStart').value), dutyRoleView || 'PIC'); return; }
      if (t.id === 'dutyMarkOffBtn') {
        s = dutyStore();
        var today = todayISO();
        if (s.offDays.indexOf(today) < 0) s.offDays.push(today);
        saveDutyStore(s); renderDuty(); toast('Today marked off duty');
        return;
      }
      if (t.dataset.dutystage || t.dataset.dutynext) {
        s = dutyStore(); act = activeDuty(s);
        if (!act) return;
        act.stage = t.dataset.dutystage || t.dataset.dutynext;
        act.updatedAt = nowISO();
        saveDutyStore(s); renderDuty();
        return;
      }
      if (t.dataset.brief || t.dataset.pre || t.dataset.post) {
        s = dutyStore(); act = activeDuty(s);
        if (!act) return;
        var bag = t.dataset.brief ? act.brief : (t.dataset.pre ? act.pre : act.post);
        var key = t.dataset.brief || t.dataset.pre || t.dataset.post;
        bag[key] = !bag[key];
        saveDutyStore(s); renderDuty();
        return;
      }
      if (t.dataset.gar) {
        s = dutyStore(); act = activeDuty(s);
        if (!act) return;
        act.brief.gar = act.brief.gar === t.dataset.gar ? '' : t.dataset.gar;
        saveDutyStore(s); renderDuty();
        return;
      }
      if (t.dataset.dutygo) { showView(t.dataset.dutygo); return; }
      if (t.id === 'dutyEndNowBtn') { endDutyDay(Date.now()); return; }
      if (t.id === 'dutyEndCustomBtn') { endDutyDay(parseLocalInput($('dutyCustomEnd').value)); return; }
      if (t.id === 'dutyCopyBtn') { copyDutyReadout(); return; }
      if (t.id === 'wxRefreshBtn') { saveWxManualFromDom(); refreshWeather(true); return; }
      if (t.id === 'wxCheckBtn') {
        s = dutyStore(); act = activeDuty(s);
        if (!act) return;
        act.wx = act.wx || {};
        act.wx.checked = !act.wx.checked;
        act.updatedAt = nowISO();
        saveDutyStore(s); renderDuty();
        return;
      }
    });
    root.addEventListener('input', function (ev) {
      var t = ev.target;
      if (!t || !t.closest || !t.closest('#dutyWeatherCard')) return;
      if (t.id === 'wxStation') { scheduleBriefLookup(); return; }
      if (t.id === 'wxElev' || t.id === 'wxAltim' || t.id === 'wxTemp') {
        saveWxManualFromDom();
        refreshBriefDom();
      }
    });
    root.addEventListener('change', function (ev) {
      saveDutyNotesFromDom();
      if (ev.target && ev.target.id === 'wxStation') { runBriefLookup(); return; }
      if (ev.target && ev.target.closest && ev.target.closest('#dutyWeatherCard')) { saveWxManualFromDom(); renderDuty(); }
    });
    if (!dutyTimer) dutyTimer = setInterval(function () {
      if (state.view !== 'duty') return;
      var act = activeDuty();
      if (act && $('dutyElapsed')) $('dutyElapsed').textContent = fmtHrs(hrsBetween(act.start, Date.now())) + ' hr';
    }, 30000);
  }

  function mergeDutyBackup(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return 0;
    var incoming = data.dutyDays;
    if (!incoming) return 0;
    var s = dutyStore();
    var days = Array.isArray(incoming) ? incoming : (incoming.days || []);
    var n = 0;
    days.forEach(function (d) {
      if (!d || !d.id) return;
      var idx = -1;
      s.days.forEach(function (x, i) { if (x.id === d.id) idx = i; });
      if (idx >= 0) {
        if ((d.updatedAt || '') >= (s.days[idx].updatedAt || '')) s.days[idx] = d;
      } else s.days.push(d);
      n++;
    });
    var offs = Array.isArray(incoming) ? (data.offDays || []) : (incoming.offDays || []);
    offs.forEach(function (x) { if (s.offDays.indexOf(x) < 0) s.offDays.push(x); });
    saveDutyStore(s);
    if (data.weather && typeof data.weather === 'object') {
      var cur = wxStore();
      if (!cur.fetchedAt || (data.weather.fetchedAt || 0) >= cur.fetchedAt) { data.weather.manual = data.weather.manual || cur.manual || {}; saveWx(data.weather); }
    }
    return n;
  }

  // v36.6: re-render the Cockpit Frequency Card after Supabase public helibase hydration (pilot's customized rows stay untouched).
  document.addEventListener('firebug:cloudhydrated', function () { try { renderFreqCard(); } catch (e) {} });

  window.HLog = { reserveLbs: reserveLbs, setReserveLbs: setReserveLbs, showView: showView, todayISO: todayISO, savedHobbs: savedHobbs, hobbsMap: hobbsMap, usfsLimits: usfsLimits, timerElapsedMs: timerElapsedMs, fuelCalc: fuelCalc, fuelState: fuelState, rtbCalc: rtbCalc, gpsParse: function (s, o) { return window.GpsConvert.parse(s, o); }, state: state, csvToEntries: csvToEntries, computeTotals: computeTotals, entryToCsvRow: entryToCsvRow, CSV_HEADERS: CSV_HEADERS, loadReconciledLogbook: loadReconciledLogbook, matocB24: matocB24, densityAltitude: densityAltitude, wxLocation: wxLocation, wxStore: wxStore, dutyReadout: dutyReadout, dutyStore: dutyStore, startDutyDay: startDutyDay, endDutyDay: endDutyDay, airportByIcao: airportByIcao, findNearestAirports: findNearestAirports, classifyFix: classifyFix, apList: apList, srcBadgeText: srcBadgeText };


  // ======================= v36.4: Cockpit tab + editable Frequency Card =======================
  var FREQ_LS = 'hlog.cockpitFreqs.v1';
  var freqEditing = false;
  function cockpitJump(anchor, edit) {
    showView('cockpit');
    if (anchor === 'freqs') { if (edit) freqEditing = true; renderFreqCard(); }
    var el = document.querySelector('#view-cockpit [data-cockpit-anchor="' + anchor + '"]');
    if (el && el.scrollIntoView) setTimeout(function () { try { el.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { el.scrollIntoView(); } }, 30);
  }
  function incidentComms() {
    try { if (window.FBHmgb && window.FBHmgb.activeComms) return window.FBHmgb.activeComms(); } catch (e) {}
    return null;
  }
  function freqScopeKey(inc) { return inc ? (inc.baseId + '|' + inc.fireId) : 'local'; }
  function freqClone(rows) { return JSON.parse(JSON.stringify(rows || [])); }
  function freqRows() {
    var inc = incidentComms();
    var saved = load(FREQ_LS, null);
    if (saved && saved.customized && Array.isArray(saved.rows) && saved.scope === freqScopeKey(inc)) {
      return { rows: saved.rows, custom: true, inc: inc };
    }
    return { rows: inc ? freqClone(inc.rows) : [], custom: false, inc: inc };
  }
  function freqSaveRows(rows) {
    var inc = incidentComms();
    save(FREQ_LS, { scope: freqScopeKey(inc), customized: true, rows: rows, updatedAt: Date.now() });
    try { if (window.FBHmgb && window.FBHmgb.savePilotComms) window.FBHmgb.savePilotComms(rows); } catch (e) {}
  }
  function freqIsAm(r) { return r.band === 'VHF-AM'; }
  function freqIsRpt(r) { return r.band === 'TDFM Repeater' || (r.tx && r.rx && String(r.tx) !== String(r.rx)); }
  function freqFmt(v) { var n = parseFloat(v); return isFinite(n) && String(v).trim() !== '' ? n.toFixed(3) : (v ? String(v) : '\u2014'); }
  function freqHasValue(r) { return !!(r && (String(r.rx || '').trim() || String(r.tx || '').trim())); }
  function radioCtl(r, i) { try { return window.FBRadioPreset ? window.FBRadioPreset.control(r, i, 'cockpit') : ''; } catch (e) { return ''; } }
  window.FBFreqRows = function () { try { return freqRows().rows; } catch (e) { return []; } };
  function renderFreqCard() {
    if (!$('freqList')) return;
    var st = freqRows();
    var rows = st.rows;
    var inc = st.inc;
    $('freqScope').textContent = inc && inc.fireName ? ((inc.baseName || inc.baseId) + ' \u00b7 ' + inc.fireName) : 'Today\u2019s frequencies';
    $('freqSrc').textContent = st.custom ? 'PILOT UPDATED' : (inc ? 'FROM INCIDENT COMMS' : '');
    $('freqEditBtn').textContent = freqEditing ? 'Done' : 'Edit Freqs';
    $('freqEditBtn').setAttribute('aria-pressed', freqEditing ? 'true' : 'false');
    $('freqReloadBtn').classList.toggle('hidden', !(st.custom && inc));
    var h = '';
    if (!rows.length) h = '<p class="muted small freqempty">No freqs set \u2014 tap + Add Freq to enter today\u2019s frequencies.</p>';
    rows.forEach(function (r, i) {
      if (!freqEditing) {
        var bits = [];
        if (freqIsRpt(r) && r.tx) bits.push('<span><b>Repeater TX</b> ' + esc(freqFmt(r.tx)) + '</span>');
        if (!freqIsAm(r)) {
          if (r.rxTone && r.rxTone !== 'CSQ') bits.push('<span><b>RX Tone</b> ' + esc(r.rxTone) + '</span>');
          if (r.txTone) bits.push('<span><b>TX Tone</b> ' + esc(r.txTone) + '</span>');
        }
        if (r.tac) bits.push('<span><b>Tactical</b> ' + esc(freqFmt(r.tac)) + '</span>');
        if (r.band) bits.push('<span class="freqband">' + esc(r.band) + '</span>');
        h += '<div class="freqrow" data-freq-i="' + i + '"><div class="freqmain">' + radioCtl(r, i) + '<span class="freqname">' + esc(r.label || '\u2014') + '</span><span class="freqval">' + esc(freqFmt(r.rx)) + '</span></div>' +
          (bits.length ? '<div class="freqextra">' + bits.join('') + '</div>' : '') + '</div>';
      } else {
        h += '<div class="freqrow editing" data-freq-i="' + i + '"><div class="freqedit freqedit-radio">' + radioCtl(r, i) +
          '<label class="freqf freqf-name"><span>Label</span><input type="text" data-freq-k="label" value="' + esc(r.label || '') + '" placeholder="e.g. Air-to-Air Rotary" autocapitalize="characters"></label>' +
          '<label class="freqf"><span>Frequency (RX)</span><input type="text" inputmode="decimal" data-freq-k="rx" value="' + esc(r.rx || '') + '" placeholder="123.025"></label>' +
          '<label class="freqf"><span>Repeater TX</span><input type="text" inputmode="decimal" data-freq-k="tx" value="' + esc(r.tx && String(r.tx) !== String(r.rx) ? r.tx : '') + '" placeholder="\u2014"></label>' +
          '<label class="freqf"><span>TX Tone</span><input type="text" data-freq-k="txTone" value="' + esc(r.txTone || '') + '" placeholder="\u2014" autocapitalize="characters"></label>' +
          '<label class="freqf"><span>RX Tone</span><input type="text" data-freq-k="rxTone" value="' + esc(r.rxTone || '') + '" placeholder="\u2014" autocapitalize="characters"></label>' +
          '<label class="freqf"><span>Tactical / Slot</span><input type="text" inputmode="decimal" data-freq-k="tac" value="' + esc(r.tac || '') + '" placeholder="\u2014"></label>' +
          '<label class="freqf"><span>Band</span><select data-freq-k="band">' + ['VHF-AM', 'TDFM FM', 'TDFM Repeater'].map(function (b) { return '<option' + ((r.band || 'TDFM FM') === b ? ' selected' : '') + '>' + b + '</option>'; }).join('') + '</select></label>' +
          '<button type="button" class="btn small freqdel" data-freq-del="' + i + '">Delete</button>' +
          '</div></div>';
      }
    });
    $('freqList').innerHTML = h;
    renderPreFreqPreview();
  }
  function renderPreFreqPreview() {
    var box = $('preFreqPreview');
    if (!box) return;
    var rows = freqRows().rows.filter(freqHasValue);
    if (!rows.length) { box.innerHTML = '<span class="prefreqnone">No freqs set \u2014 tap to update</span>'; return; }
    box.innerHTML = rows.slice(0, 6).map(function (r) { return '<span class="prefreqchip"><b>' + esc(r.label || 'Freq') + '</b> ' + esc(freqFmt(r.rx)) + '</span>'; }).join('') +
      (rows.length > 6 ? '<span class="prefreqchip">+' + (rows.length - 6) + ' more</span>' : '');
  }
  function renderCockpitStrip() {
    var el = $('cockpitFlightStrip');
    if (!el) return;
    var t = flightTimerState();
    var running = !!t.startTime && !!t.running;
    var txt;
    if (running) txt = '<span class="csdot"></span> IN FLIGHT \u00b7 ' + flightTallyText(Math.max(0, Date.now() - t.startTime)) + ' \u00b7 Takeoff ' + clockHM(t.startTime);
    else if (t.startTime && t.endTime) txt = 'FLIGHT COMPLETE \u00b7 ' + flightDoneText(Math.max(0, t.endTime - t.startTime));
    else txt = 'ON GROUND \u00b7 not airborne';
    el.innerHTML = '<span class="cstxt' + (running ? ' live' : '') + '">' + txt + '</span><button type="button" class="btn small" data-cockpit-flightops="1">' + (running ? 'LAND / SHUTDOWN' : 'TAKEOFF') + ' on Flight Ops &#8250;</button>';
  }
  function initCockpitTab() {
    if (!$('view-cockpit')) return;
    document.addEventListener('click', function (ev) {
      var j = ev.target.closest && ev.target.closest('[data-cockpit-jump]');
      if (j) {
        ev.preventDefault();
        if (j.id === 'preFreqReviewBtn') ev.stopPropagation();
        cockpitJump(j.dataset.cockpitJump, j.id === 'preFreqReviewBtn');
        return;
      }
      var fo = ev.target.closest && ev.target.closest('[data-cockpit-flightops]');
      if (fo) { showView('fuel'); return; }
    });
    var prev = $('preFreqPreview');
    if (prev) prev.addEventListener('click', function (ev) { ev.stopPropagation(); cockpitJump('freqs', true); });
    $('freqEditBtn').addEventListener('click', function () { freqEditing = !freqEditing; renderFreqCard(); });
    $('freqAddBtn').addEventListener('click', function () {
      var rows = freqClone(freqRows().rows);
      rows.push({ id: 'ch' + Date.now().toString(36), label: '', band: 'TDFM FM', rx: '', tx: '', rxTone: '', txTone: '', bw: 'N', mode: 'Analog', tac: '' });
      freqSaveRows(rows);
      freqEditing = true;
      renderFreqCard();
      var inputs = $('freqList').querySelectorAll('.freqrow.editing input[data-freq-k="label"]');
      if (inputs.length) { try { inputs[inputs.length - 1].focus(); } catch (e) {} }
    });
    $('freqReloadBtn').addEventListener('click', function () {
      if (!confirm('Reload frequencies from Helibase / Incident Comms? Your manual cockpit edits for this fire will be replaced.')) return;
      save(FREQ_LS, null);
      renderFreqCard();
      toast('Frequencies reloaded from Incident Comms');
    });
    $('freqList').addEventListener('input', function (ev) {
      var inp = ev.target;
      if (!inp.dataset || !inp.dataset.freqK) return;
      var row = inp.closest('[data-freq-i]');
      if (!row) return;
      var rows = freqClone(freqRows().rows);
      var r = rows[+row.dataset.freqI];
      if (!r) return;
      var prevRx = r.rx;
      r[inp.dataset.freqK] = inp.value;
      // Simplex channels keep TX in step with RX; split repeaters keep their own TX.
      if (inp.dataset.freqK === 'rx' && r.band !== 'TDFM Repeater' && (!r.tx || String(r.tx) === String(prevRx))) r.tx = inp.value;
      freqSaveRows(rows);
      renderPreFreqPreview();
      var inc = incidentComms();
      $('freqSrc').textContent = 'PILOT UPDATED';
      $('freqReloadBtn').classList.toggle('hidden', !inc);
    });
    $('freqList').addEventListener('change', function (ev) {
      if (ev.target && ev.target.tagName === 'SELECT') $('freqList').dispatchEvent(new Event('input', { bubbles: false }));
    });
    // select change: handle directly
    $('freqList').addEventListener('change', function (ev) {
      var inp = ev.target;
      if (!inp.dataset || inp.dataset.freqK !== 'band') return;
      var row = inp.closest('[data-freq-i]');
      var rows = freqClone(freqRows().rows);
      if (rows[+row.dataset.freqI]) { rows[+row.dataset.freqI].band = inp.value; freqSaveRows(rows); }
    });
    $('freqList').addEventListener('click', function (ev) {
      var d = ev.target.closest && ev.target.closest('[data-freq-del]');
      if (!d) return;
      var rows = freqClone(freqRows().rows);
      rows.splice(+d.dataset.freqDel, 1);
      freqSaveRows(rows);
      renderFreqCard();
    });
    renderFreqCard();
  }


  // ======================= v36.5: MATOC daylight / EECT cutoff tracker + warning banner =======================
  // Day VFR ops end at EECT (End of Evening Civil Twilight, sun 6 deg below horizon); night runs EECT -> BMCT.
  var EECT_BUF_LS = 'hlog.rtbBufferMin.v365';
  var EECT_DISMISS_LS = 'hlog.eectDismiss.v365';
  var solarTestNow = null;       // test hook override (ms)
  var solarTestLoc = null;       // test hook location override
  var solarTimer = null;

  function solarNow() { return solarTestNow !== null ? solarTestNow : Date.now(); }
  function rtbBufferMin() { var v = int(load(EECT_BUF_LS, 30)); return (v >= 5 && v <= 90) ? v : 30; }
  function setRtbBufferMin(v) { v = int(v); if (isFinite(v) && v >= 0 && v <= 90) save(EECT_BUF_LS, Math.round(v / 5) * 5); renderSolar(); } // v37.5: accept any 5-min step 0–90 from the slider

  function solarGpsFix() {
    var fix = null;
    try { var f = flowState(); if (f && f.gps && isFinite(f.gps.lat) && isFinite(f.gps.lon)) fix = f.gps; } catch (x) {}
    if (!fix) { var lf = load(LAST_FIX_LS, null); if (lf && isFinite(lf.lat) && isFinite(lf.lon)) fix = lf; }
    if (!fix) return null;
    // "Live" fix: taken within the last 12 hours (older fixes fall through to the departure / helibase).
    if (fix.t && Math.abs(Date.now() - +fix.t) > 12 * 3600000) return null;
    return fix;
  }
  function solarActiveHelibase() {
    try {
      var s = (window.FBHmgb && window.FBHmgb.store) ? window.FBHmgb.store() : load('hlog.hmgb.v36', null);
      var b = s && s.bases && s.bases[s.activeBaseId];
      if (b && isFinite(+b.lat) && isFinite(+b.lon) && b.lat !== null && b.lon !== null && !(+b.lat === 0 && +b.lon === 0)) {
        return { lat: +b.lat, lon: +b.lon, id: b.code || b.id || s.activeBaseId };
      }
    } catch (x) {}
    return null;
  }
  // 1) live GPS fix, 2) active FROM departure / weather-brief station, 3) active helibase (Salmon KSMN fallback).
  function solarLocation() {
    if (solarTestLoc) return solarTestLoc;
    var fix = solarGpsFix();
    if (fix) {
      var here = null;
      try { here = classifyFix(fix.lat, fix.lon); } catch (x) {}
      var tag = here && !here.off && here.code ? here.code + ' ' : '';
      return { lat: +fix.lat, lon: +fix.lon, id: 'GPS', label: 'GPS ' + tag + '(+' + (+fix.lat).toFixed(2) + ', ' + (+fix.lon).toFixed(2) + ')', src: 'gps' };
    }
    var dep = '';
    try { dep = flowDeparture(); } catch (x) {}
    var ap = dep ? airportByIcao(dep) : null;
    if (ap) return { lat: ap.lat, lon: ap.lon, id: ap.icao, label: ap.icao + ' departure', src: 'dep' };
    var st = '';
    try { st = (wxStore().manual || {}).station || ''; } catch (x) {}
    var wa = st ? airportByIcao(st) : null;
    if (wa) return { lat: wa.lat, lon: wa.lon, id: wa.icao, label: wa.icao + ' wx brief', src: 'wx' };
    var hb = solarActiveHelibase();
    if (hb) return { lat: hb.lat, lon: hb.lon, id: hb.id, label: hb.id + ' helibase', src: 'base' };
    return { lat: 45.1222, lon: -113.882, id: 'KSMN', label: 'KSMN helibase', src: 'base' };
  }

  function fmtRem(min) {
    min = Math.max(0, Math.ceil(min));
    if (min >= 60) return Math.floor(min / 60) + 'H ' + pad(min % 60) + 'M';
    return min + 'M';
  }
  function solarDay(ms, loc) {
    return window.FireBugSolar.solarTimes(new Date(ms), loc.lat, loc.lon);
  }
  // Full daylight status at time "now". Uses the solar events around "now" (yesterday / today / tomorrow),
  // so it stays correct when EECT falls after local midnight (e.g. high-latitude summer, or a device in another time zone).
  function solarStatus(now) {
    now = now === undefined ? solarNow() : now;
    var loc = solarLocation();
    var buf = rtbBufferMin();
    var t = solarDay(now, loc);
    var st = { now: now, loc: loc, today: t, buf: buf, tier: 'none', eectMs: t.eectMs, bmctMs: t.bmctMs, nightEectMs: null, polar: t.polar };
    if (t.eectMs) st.rtbMs = t.eectMs - buf * 60000;
    var days = [solarDay(now - 86400000, loc), t, solarDay(now + 86400000, loc)];
    var evs = [];
    days.forEach(function (d) {
      if (d.bmctMs !== null) evs.push({ k: 'bmct', ms: d.bmctMs, date: d.date });
      if (d.eectMs !== null) evs.push({ k: 'eect', ms: d.eectMs, date: d.date });
    });
    evs.sort(function (a, b) { return a.ms - b.ms; });
    var prev = null, next = null;
    evs.forEach(function (e) { if (e.ms <= now) prev = e; else if (!next) next = e; });
    if (!evs.length) {
      st.tier = t.polar === 'night' ? 'night' : 'none';
      return st;
    }
    if (prev && prev.k === 'eect') {
      // Night: after an EECT and before the next BMCT.
      st.tier = 'night';
      st.nightEectMs = prev.ms;
      st.nightKey = prev.date;
    } else {
      var eect = next && next.k === 'eect' ? next : null;
      if (!eect) { st.tier = 'none'; return st; } // midnight sun
      st.eectMs = eect.ms;
      st.eectDate = eect.date;
      st.minsToEect = (eect.ms - now) / 60000;
      st.rtbMs = eect.ms - buf * 60000;
      if (st.minsToEect <= 20) st.tier = 'red';
      else if (st.minsToEect <= 60 || now >= st.rtbMs) st.tier = 'amber';
    }
    return st;
  }
  function solarDismissState() { var d = load(EECT_DISMISS_LS, null); return d && typeof d === 'object' ? d : {}; }
  function solarBannerText(st) {
    var F = window.FireBugSolar.fmtLocal;
    if (st.tier === 'amber') return 'CAUTION \u00b7 APPROACHING EECT \u2014 RTB BY ' + F(st.rtbMs) + ' \u00b7 LAND BY ' + F(st.eectMs) + ' (EECT IN ' + Math.max(0, Math.ceil(st.minsToEect)) + ' MIN)';
    if (st.tier === 'red') return 'WARNING \u00b7 DAY OPS CUTOFF \u2014 LAND BY ' + F(st.eectMs) + ' (EECT IN ' + Math.max(0, Math.ceil(st.minsToEect)) + ' MIN)';
    if (st.tier === 'night') return 'NIGHT' + (st.nightEectMs ? ' (PAST EECT ' + F(st.nightEectMs) + ')' : ' (POLAR NIGHT)') + ' \u2014 DAY VFR OPS CLOSED';
    return '';
  }
  function solarNightOpsOpen() {
    try { if (flightTimerState().running) return true; } catch (x) {}
    try { if (activeDuty()) return true; } catch (x) {}
    return false;
  }
  function renderSolar() {
    if (!window.FireBugSolar) return;
    var st = solarStatus();
    var F = window.FireBugSolar.fmtLocal;
    var t = st.today;
    var grid = $('eectGrid');
    if (grid) {
      grid.innerHTML =
        '<div class="eectcell"><span class="el">BMCT</span><span class="ev" id="eectBmct">' + t.bmct + '</span></div>' +
        '<div class="eectcell"><span class="el">SUNRISE</span><span class="ev" id="eectSunrise">' + t.sunrise + '</span></div>' +
        '<div class="eectcell"><span class="el">SUNSET</span><span class="ev" id="eectSunset">' + t.sunset + '</span></div>' +
        '<div class="eectcell landby"><span class="el">LAND BY (EECT)</span><span class="ev" id="eectLandBy">' + t.eect + '</span></div>' +
        '<div class="eectcell rtbby"><span class="el">RTB BY</span><span class="ev" id="eectRtbBy">' + (t.eectMs ? F(st.rtbMs) : '\u2014') + '</span></div>';
    }
    if ($('eectSrc')) $('eectSrc').textContent = st.loc.label + (t.tz ? ' \u00b7 ' + t.tz : '') + (t.polar === 'day' ? ' \u00b7 24-HR DAYLIGHT' : '');
    Array.prototype.forEach.call(document.querySelectorAll('[data-rtb-buf]'), function (b) {
      b.setAttribute('aria-pressed', int(b.dataset.rtbBuf) === st.buf ? 'true' : 'false');
    });
    var pill = $('cockpitEectPill');
    if (pill) {
      var pt;
      if (t.eectMs === null) pt = t.polar === 'night' ? 'POLAR NIGHT' : 'EECT \u2014 24H DAYLIGHT';
      else if (st.tier === 'night') pt = st.now < t.bmctMs ? 'BMCT ' + t.bmct + ' \u00b7 NIGHT' : 'EECT ' + t.eect + ' \u00b7 PAST EECT';
      else pt = 'EECT ' + t.eect + ' \u00b7 ' + fmtRem(st.minsToEect) + ' REM';
      pill.textContent = pt;
      pill.dataset.tier = st.tier === 'none' ? '' : st.tier;
      pill.title = 'Daylight cutoff at ' + st.loc.label;
    }
    var banner = $('eectBanner');
    if (banner) {
      var show = st.tier !== 'none';
      var dis = solarDismissState();
      if (show && st.tier === 'night') {
        // Night banner: when a flight or duty day is open, unless dismissed for this night.
        if (dis.night && dis.night === (st.nightKey || t.date)) show = false;
      } else if (show) {
        if (dis.tier === st.tier && dis.date === t.date) show = false;
      }
      banner.classList.toggle('hidden', !show);
      banner.dataset.tier = show ? st.tier : '';
      if ($('eectBannerTxt')) $('eectBannerTxt').textContent = show ? solarBannerText(st) : '';
    }
    syncSolarOffsets();
  }
  function syncSolarOffsets() {
    var hdr = document.querySelector('header.top');
    var banner = $('eectBanner');
    if (!hdr) return;
    var bh = banner && !banner.classList.contains('hidden') ? Math.round(banner.getBoundingClientRect().height) : 0;
    if (banner) banner.style.top = Math.round(hdr.getBoundingClientRect().height) + 'px';
    document.documentElement.style.setProperty('--hud-top', (Math.round(hdr.getBoundingClientRect().height) + bh) + 'px');
  }
  function initSolar() {
    var pills = $('eectBufPills');
    if (pills) pills.addEventListener('click', function (e) {
      var b = e.target.closest('[data-rtb-buf]');
      if (b) setRtbBufferMin(b.dataset.rtbBuf);
    });
    if ($('eectDismissBtn')) $('eectDismissBtn').addEventListener('click', function () {
      var st = solarStatus();
      var d = solarDismissState();
      if (st.tier === 'night') d.night = st.nightKey || st.today.date;
      else if (st.tier === 'amber' || st.tier === 'red') { d.tier = st.tier; d.date = st.today.date; }
      save(EECT_DISMISS_LS, d);
      renderSolar();
    });
    window.addEventListener('resize', syncSolarOffsets);
    if (!solarTimer) solarTimer = setInterval(renderSolar, 15000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) renderSolar(); });
    renderSolar();
    window.__firebugSolarTest = {
      solarTimes: function (date, lat, lon) { return window.FireBugSolar.solarTimes(date, lat, lon); },
      status: function () { return solarStatus(); },
      location: solarLocation,
      setNow: function (v) { solarTestNow = v === null || v === undefined ? null : (typeof v === 'number' ? v : new Date(v).getTime()); renderSolar(); return solarStatus(); },
      // Minutes before today's EECT (negative = after EECT).
      setMinutesBeforeEect: function (m) {
        solarTestNow = null;
        var st = solarStatus(Date.now());
        if (st.today.eectMs === null) return st;
        solarTestNow = st.today.eectMs - (+m) * 60000;
        renderSolar();
        return solarStatus();
      },
      setLocation: function (lat, lon, id) { solarTestLoc = lat === null ? null : { lat: +lat, lon: +lon, id: id || 'TEST', label: (id || 'TEST') + ' test', src: 'test' }; renderSolar(); return solarLocation(); },
      clearDismiss: function () { save(EECT_DISMISS_LS, {}); renderSolar(); },
      buffer: rtbBufferMin
    };
  }


  // ======================= v37.2 Enhancements Wiring =======================
  function initV37() {
    window.HLog = window.HLog || {};
    window.HLog.showView = showView;
    window.HLog.checkChecklistItem = checkItem;
    window.HLog.renderChecklist = renderChecklist;
    window.HLog.getOneShotGps = function (onOk, onErr) {
      if (typeof requestPilotGps === 'function') requestPilotGps(onOk, onErr, true);
      else if (navigator.geolocation) navigator.geolocation.getCurrentPosition(onOk, onErr, { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 });
    };
    window.HLog.renderSolar = function () { if (typeof renderSolar === 'function') renderSolar(); };

    var rtbDis = $('hudRtbDismissBtn');
    if (rtbDis) {
      rtbDis.addEventListener('click', function () {
        var hud = $('cockpitHud');
        if (hud) hud.classList.remove('hud-red');
        rtbDis.classList.add('hidden');
        if ($('hudTriggerBadge')) $('hudTriggerBadge').classList.add('hidden');
        toast('RTB alert acknowledged');
      });
    }

    var fleetSel = $('fFleetSelect');
    if (fleetSel && window.FireBugCrew && window.FireBugCrew.COMPANY_FLEET) {
      window.FireBugCrew.COMPANY_FLEET.forEach(function (ac, idx) {
        var opt = document.createElement('option');
        opt.value = String(idx);
        opt.textContent = ac.tail + ' · ' + ac.variant + ' (' + ac.company + ')';
        fleetSel.appendChild(opt);
      });
      fleetSel.addEventListener('change', function () {
        var i = parseInt(this.value, 10);
        if (!isFinite(i)) return;
        var ac = window.FireBugCrew.COMPANY_FLEET[i];
        if (!ac) return;
        if ($('fTail')) {
          var exists = Array.prototype.some.call($('fTail').options, function (o) { return o.value === ac.tail; });
          if (!exists) { var o = document.createElement('option'); o.value = ac.tail; o.textContent = ac.tail; $('fTail').appendChild(o); }
          $('fTail').value = ac.tail;
        }
        if ($('fType')) {
          var tExists = Array.prototype.some.call($('fType').options, function (o) { return o.value === ac.variant; });
          if (!tExists) { var ot = document.createElement('option'); ot.value = ac.variant; ot.textContent = ac.variant; $('fType').appendChild(ot); }
          $('fType').value = ac.variant;
        }
        if ($('fHobbsStart')) $('fHobbsStart').value = String(ac.lastHobbs);
        if ($('fbReserveSetInput')) $('fbReserveSetInput').value = String(ac.reserveLbs);
        toast('Loaded ' + ac.tail + ' (' + ac.variant + ') · Hobbs ' + ac.lastHobbs);
      });
    }

    var fTot = $('fTotal');
    if (fTot) {
      fTot.addEventListener('input', function () {
        var v = parseFloat(this.value);
        if (!isFinite(v) || v <= 0) return;
        var role = (window.FireBugCrew && window.FireBugCrew.activeRole) ? window.FireBugCrew.activeRole() : (dutyRoleView || 'PIC');
        if (role === 'SIC') {
          if ($('fSic') && !$('fSic').value) $('fSic').value = v.toFixed(1);
        } else {
          if ($('fPic') && !$('fPic').value) $('fPic').value = v.toFixed(1);
        }
      });
    }

    var preBar = $('preSummaryBar');
    if (preBar) {
      preBar.addEventListener('click', function () {
        preChecklistExpanded = true;
        renderChecklist();
      });
    }

    function fmtDdm(deg, posHem, negHem) {
      var h = deg >= 0 ? posHem : negHem;
      var a = Math.abs(deg);
      var d = Math.floor(a);
      var m = (a - d) * 60;
      return h + d + '\u00b0 ' + m.toFixed(2) + "'";
    }
    function fmtDms(deg, posHem, negHem) {
      var h = deg >= 0 ? posHem : negHem;
      var a = Math.abs(deg);
      var d = Math.floor(a);
      var mf = (a - d) * 60;
      var m = Math.floor(mf);
      var s = ((mf - m) * 60).toFixed(1);
      return h + d + '\u00b0 ' + m + "' " + s + '"';
    }
    function stampPosition(kind) {
      var out = $('smashPposOut');
      if (out) { out.innerHTML = 'Acquiring 1-shot GPS fix\u2026'; out.classList.remove('hidden'); }
      var done = function (lat, lon, simulated) {
        var garmin = fmtDdm(lat, 'N', 'S') + ' ' + fmtDdm(lon, 'E', 'W');
        var ffCoord = lat.toFixed(4) + '/' + lon.toFixed(4);
        var ffUrl = 'foreflightmobile://maps/search?q=' + encodeURIComponent(ffCoord);
        var dms = fmtDms(lat, 'N', 'S') + ' ' + fmtDms(lon, 'E', 'W');
        var ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        if (out) {
          out.innerHTML = '<div class="smash-res">' +
            '<div><strong>' + esc(kind) + '</strong> <span class="muted small">' + esc(ts) + (simulated ? ' (Base Fallback)' : ' (GPS)') + '</span></div>' +
            '<div class="smash-coord"><span>Garmin DDM:</span> <code>' + esc(garmin) + '</code></div>' +
            '<div class="smash-coord"><span>ForeFlight:</span> <a class="fflink" href="' + esc(ffUrl) + '">' + esc(ffCoord) + '</a> ' +
            '<button type="button" class="btn small smash-copy" data-copy="' + esc(ffCoord) + '">Copy</button></div>' +
            '<div class="muted small">DMS: ' + esc(dms) + '</div>' +
          '</div>';
          out.classList.remove('hidden');
        }
        var q = load('hlog.cockpit.sync.v37', []);
        q.unshift({ kind: kind, lat: lat, lon: lon, garmin: garmin, ff: ffCoord, ts: new Date().toISOString() });
        save('hlog.cockpit.sync.v37', q.slice(0, 50));
      };
      window.HLog.getOneShotGps(function (pos) {
        done(pos.coords.latitude, pos.coords.longitude, false);
      }, function (err) {
        // v37.5: never substitute Salmon / KSMN or a stale base position for a GPS button tap.
        if (out) {
          var c = err && err.code;
          out.innerHTML = '<div class="smash-res smash-gpsfail"><strong>' + esc(kind) + '</strong> \u00b7 ' +
            (c === 1 ? 'GPS permission denied. Allow Location for Fire Bug in iPhone Settings \u2192 Privacy &amp; Security \u2192 Location Services, then tap again.'
                     : 'No GPS fix yet. Move to open sky / check Location Services, then tap again.') + '</div>';
          out.classList.remove('hidden');
        }
        toast(kind + ': GPS fix failed \u2014 no position saved');
      });
    }
    if ($('smashPposBtn')) $('smashPposBtn').addEventListener('click', function () { stampPosition('PRESENT POSITION (P-POS)'); });
    if ($('smashDipBtn')) $('smashDipBtn').addEventListener('click', function () {
      if ($('dipPlus')) $('dipPlus').click();
      stampPosition('+1 DIP SITE');
    });
    if ($('smashDropBtn')) $('smashDropBtn').addEventListener('click', function () {
      if ($('dropPlus')) $('dropPlus').click();
      stampPosition('+1 DROP SITE');
    });

    document.addEventListener('click', function (ev) {
      var btn = ev.target.closest ? ev.target.closest('[data-rep-period]') : null;
      if (btn) {
        var per = btn.dataset.repPeriod;
        var entries = state.entries || [];
        var cutoff = null;
        if (per !== 'career') {
          var d = new Date(); d.setDate(d.getDate() - parseInt(per, 10));
          cutoff = d.toISOString().slice(0, 10);
        }
        var filtered = cutoff ? entries.filter(function (e) { return e.date >= cutoff; }) : entries;
        var tot = 0, pic = 0, sic = 0, xc = 0, mtn = 0, ext = 0, byType = {};
        filtered.forEach(function (e) {
          var t = +e.total || 0;
          tot += t; pic += +e.pic || 0; sic += +e.sic || 0; xc += +e.xc || 0;
          mtn += +e.mountainHrs || 0; ext += +e.externalLoadHrs || 0;
          var tp = e.type || 'Helicopter';
          byType[tp] = (byType[tp] || 0) + t;
        });
        var label = per === 'career' ? 'CAREER TOTALS' : ('LAST ' + per + ' DAYS');
        var lines = [
          'FIRE BUG FLIGHT EXPERIENCE REPORT — ' + label,
          'Generated: ' + new Date().toLocaleDateString(),
          'Entries: ' + filtered.length,
          'Total Flight Time: ' + tot.toFixed(1) + ' hr',
          'PIC: ' + pic.toFixed(1) + ' hr | SIC: ' + sic.toFixed(1) + ' hr | XC: ' + xc.toFixed(1) + ' hr',
          'Mountain: ' + mtn.toFixed(1) + ' hr | External Load: ' + ext.toFixed(1) + ' hr',
          'By Aircraft Type:'
        ];
        Object.keys(byType).sort().forEach(function (k) { lines.push('  - ' + k + ': ' + byType[k].toFixed(1) + ' hr'); });
        var out = $('totReportOut');
        if (out) { out.textContent = lines.join('\n'); out.classList.remove('hidden'); }
        if ($('totReportCopyBtn')) $('totReportCopyBtn').classList.remove('hidden');
        return;
      }
      if (ev.target && ev.target.id === 'totReportCopyBtn') {
        var o = $('totReportOut');
        if (o && navigator.clipboard) navigator.clipboard.writeText(o.textContent).catch(function () {});
        toast('Experience report copied');
        return;
      }
      if (ev.target && ev.target.classList && ev.target.classList.contains('smash-copy')) {
        var c = ev.target.dataset.copy || '';
        if (c && navigator.clipboard) navigator.clipboard.writeText(c).catch(function () {});
        toast('Copied ' + c);
        return;
      }
      if (ev.target && ev.target.id === 'dutyPromptEndBtn') {
        endDutyDay(Date.now());
        return;
      }
      var expBtn = ev.target.closest ? ev.target.closest('[data-exprange]') : null;
      if (expBtn) {
        var r = expBtn.dataset.exprange;
        var today = new Date().toISOString().slice(0, 10);
        var from = '';
        if (r === 'all') from = '';
        else if (r === 'hitch') {
          var dH = new Date(); dH.setDate(dH.getDate() - 14); from = dH.toISOString().slice(0, 10);
        } else {
          var dN = new Date(); dN.setDate(dN.getDate() - parseInt(r, 10)); from = dN.toISOString().slice(0, 10);
        }
        if ($('expFromDate')) $('expFromDate').value = from;
        if ($('expToDate')) $('expToDate').value = today;
        updateExportPreview();
        return;
      }
      if (ev.target && ev.target.id === 'expPrintPreviewBtn') {
        window.print();
        return;
      }
    });

    function updateExportPreview() {
      var box = $('expPreviewBox');
      if (!box) return;
      var from = ($('expFromDate') && $('expFromDate').value) || '';
      var to = ($('expToDate') && $('expToDate').value) || '';
      var list = (state.entries || []).filter(function (e) {
        if (from && e.date < from) return false;
        if (to && e.date > to) return false;
        return true;
      });
      var tot = 0, pic = 0, sic = 0;
      list.forEach(function (e) { tot += +e.total || 0; pic += +e.pic || 0; sic += +e.sic || 0; });
      box.innerHTML = '<strong>Preview:</strong> ' + list.length + ' flights &middot; <b>' + tot.toFixed(1) + ' hr</b> total (PIC ' + pic.toFixed(1) + ' / SIC ' + sic.toFixed(1) + ')' +
        (from || to ? ' <span class="muted small">(' + esc(from || 'Start') + ' &rarr; ' + esc(to || 'Today') + ')</span>' : ' <span class="muted small">(All Time)</span>');
    }
    if ($('expFromDate')) $('expFromDate').addEventListener('change', updateExportPreview);
    if ($('expToDate')) $('expToDate').addEventListener('change', updateExportPreview);
    updateExportPreview();
  }

  function initAll() { init(); initV37(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll); else initAll();
})();
