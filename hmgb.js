/* Fire Bug v36 — HMGB tab: Crew & QR, Base Map & Linked Narrative, Fires & Comms (TDFM), MATOC Pre-Use & Billing.
 * Offline-first: all state in localStorage (demo.-prefixed in ?demo=1). No external runtime dependencies.
 * Structured as one JSON document per device so a Supabase sync queue can plug in later (updatedAt stamps). */
(function () {
  'use strict';
  var IS_DEMO = new URLSearchParams(location.search).get('demo') === '1';
  function lsKey(k) { return IS_DEMO ? 'demo.' + k : k; }
  function load(k, fb) { try { var v = localStorage.getItem(lsKey(k)); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } }
  function save(k, v) { try { localStorage.setItem(lsKey(k), JSON.stringify(v)); return true; } catch (e) { toast('Storage full — could not save'); return false; } }
  var LS = 'hlog.hmgb.v36';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function attr(s) { return esc(s); }
  function toast(m) { var t = $('toast'), tm = $('toastMsg'); if (!t || !tm) return; tm.textContent = m; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 2800); }
  function uid(p) { return (p || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7); }
  function nowISO() { return new Date().toISOString(); }
  function stamp(iso) { try { var d = iso ? new Date(iso) : new Date(); return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function todayISO() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function money(n) { return '$' + (Math.round(n * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/plain' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 800);
  }
  function copyText(t, okMsg) {
    function fallback() { var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} document.body.removeChild(ta); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).catch(fallback); else fallback();
    toast(okMsg || 'Copied');
  }
  function csvCell(v) { var s = v === null || v === undefined ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }

  // ---------------- roles ----------------
  var ROLES = ['PIC', 'SIC', 'HMGB', 'HEBM', 'ATGS', 'Mechanic', 'Fueler', 'Base Crew', 'Operator'];
  var MANAGER_ROLES = ['HEBM', 'HMGB', 'ATGS'];
  var CREW_SLOTS = [['pic', 'PIC'], ['sic', 'SIC'], ['mech1', 'Mechanic 1'], ['mech2', 'Mechanic 2'], ['fueler', 'Fueler']];
  function isManager(role) { return MANAGER_ROLES.indexOf(role) >= 0; }

  // ---------------- seed: Salmon Helibase KSMN showcase ----------------
  var KSMN = { id: 'KSMN', code: 'KSMN', name: 'Salmon Helibase, ID (KSMN)', kind: 'ICAO', lat: 45.1222, lon: -113.882, elevFt: 4043, demo: true };
  function person(name, cell, email) { return { name: name || '', cell: cell || '', email: email || '' }; }
  var BANDS = ['VHF-AM', 'TDFM FM', 'TDFM Repeater'];
  function commsRow(label, rx, tx, rxT, txT, bw, mode, band) { return { id: uid('ch'), label: label, band: band || 'TDFM FM', rx: rx || '', tx: tx || '', rxTone: rxT || '', txTone: txT || '', bw: bw || 'N', mode: mode || 'Analog', tac: '' }; }
  function amRow(label, freq) { return commsRow(label, freq, freq, '', '', '', 'AM', 'VHF-AM'); }
  function demoComms(variant) {
    // Example frequencies for the KSMN showcase only — always verify against the current IAP / Air Attack.
    var rows = [
      amRow('CTAF', '122.8000'),
      amRow('AWOS', '135.3250'),
      amRow('Air-to-Air Rotary', variant ? '123.4250' : '123.0250'),
      amRow('TFR Air-to-Air', variant ? '126.2750' : '118.6750'),
      commsRow('Command Repeater', variant ? '170.4750' : '169.8750', variant ? '166.3750' : '164.1250', 'CSQ', variant ? '131.8' : '127.3', 'N', 'Analog', 'TDFM Repeater'),
      commsRow('Air-to-Ground Pri', variant ? '168.0500' : '166.6750', variant ? '168.0500' : '166.6750', 'CSQ', variant ? '110.9' : '136.5', 'N', 'Analog', 'TDFM FM'),
      commsRow('Air-to-Ground Sec', '168.2000', '168.2000', 'CSQ', '156.7', 'N', 'Analog', 'TDFM FM'),
      commsRow('Deck', '163.1000', '163.1000', 'CSQ', 'CSQ', 'N', 'Analog', 'TDFM FM'),
      commsRow('Flight Following', variant ? '168.6500' : '169.1500', variant ? '168.6500' : '169.1500', 'CSQ', '103.5', 'N', 'Analog', 'TDFM FM'),
      (function(){ var g = commsRow('Ground Contact', '122.9000', '122.9000', '', '', '', 'AM', 'VHF-AM'); g.tac = '168.0500'; return g; })()
    ];
    return { rows: rows, updatedBy: '', updatedAt: '' };
  }
  function pin(type, name, lat, lon, notes) { return { id: uid('pin'), type: type, name: name, lat: lat, lon: lon, notes: notes || '', photo: '' }; }
  function demoFires() {
    return [
      { id: 'fire-moose', name: 'Moose Creek Fire', demo: true,
        pins: [pin('dip', 'Moose Creek Dip', 45.3012, -114.4521, 'River dip, watch for snags on east bank'), pin('drop', 'DP 10 — Moose Ridge', 45.2780, -114.4010, ''), pin('checkpoint', 'CP 4', 45.2400, -114.3300, ''), pin('hold', 'Hold — Salmon River Bend', 45.2100, -114.2500, ''), pin('hazard', 'Wires across Moose Creek', 45.2950, -114.4400, 'Power lines 60 ft AGL')],
        messages: [{ id: uid('msg'), author: 'ATGS', role: 'ATGS', text: 'Moose Creek: dip at Moose Creek Dip only. Hold west of CP 4 until cleared.', ts: nowISO() }], photos: [],
        comms: demoComms(false), scratch: {} },
      { id: 'fire-panther', name: 'Panther Creek Fire', demo: true,
        pins: [pin('dip', 'Panther Creek Pond', 45.0500, -114.2300, 'Pond dip, confined — Type 2/3 only'), pin('drop', 'DP 3 — Panther Helispot', 45.0200, -114.1900, ''), pin('checkpoint', 'CP 1', 45.0800, -114.1200, ''), pin('hold', 'Hold — Cobalt', 45.0900, -114.2400, '')],
        messages: [{ id: uid('msg'), author: 'HMGB', role: 'HMGB', text: 'Panther Creek: bucket work only today. Check in on Air-to-Ground Pri.', ts: nowISO() }], photos: [],
        comms: demoComms(true), scratch: {} }
    ];
  }
  function item(kind, label, x, y, extra) {
    var o = { id: uid('it'), kind: kind, label: label, x: x, y: y, w: kind === 'pad' ? 17 : 15, h: kind === 'pad' ? 15 : 9, pad: '', typeModel: '', tail: '', company: '', notes: '', lat: null, lon: null };
    if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
    return o;
  }
  function demoLayout() {
    return {
      demo: true, bg: '',
      items: [
        item('hazard', 'Wire Hazard', 66, 2, { w: 30, h: 6, notes: 'Power lines north of approach end RWY 17' }),
        item('hazard', 'Approach / Departure Path', 24, 14, { w: 17, h: 17, notes: 'RWY 17/35 — coordinate with Unicom 122.8' }),
        item('pad', 'Pad 1', 3, 40, { w: 18, h: 13, pad: '1', typeModel: 'Type 1 · UH-60A', tail: 'N911BH', company: 'Fire Bug Heli', lat: 45.1231, lon: -113.8841 }),
        item('pad', 'Pad 2', 22.5, 40, { w: 18, h: 13, pad: '2', typeModel: 'Type 2 · Bell 205', tail: 'N205BH', company: 'Example Helitack Air', lat: 45.1231, lon: -113.8832 }),
        item('pad', 'Pad 3', 42, 40, { w: 18, h: 13, pad: '3', typeModel: 'Type 3 · AS350 B3', tail: 'N350EX', company: 'Example Rotor LLC', lat: 45.1231, lon: -113.8823 }),
        item('pad', 'Pad 4', 61.5, 40, { w: 18, h: 13, pad: '4', typeModel: 'Type 1 · S-70', tail: 'N760EX', company: 'Example Heavy Lift', lat: 45.1231, lon: -113.8814 }),
        item('fuel', 'Fuel Pit', 81, 40, { w: 17, h: 13, notes: 'Hot refuel lane — follow tender hand signals' }),
        item('hazard', 'Rotor-Wash Zone', 3, 54, { w: 95, h: 4.5 }),
        item('brief', 'Briefing Tent', 3, 60, { w: 22, h: 8 }),
        item('deck', 'Deck / Box Ops', 27, 60, { w: 22, h: 8, notes: 'Deck coordinator — radio Deck freq' }),
        item('hq', 'Helibase HQ / Manager Tent', 51, 60, { w: 24, h: 8 }),
        item('latrine', 'Latrines', 77, 60, { w: 20, h: 8 }),
        item('amenity', 'Nearest Gym', 3, 72, { w: 22, h: 8, notes: 'Salmon, ID — confirm hours locally' }),
        item('amenity', 'Food / Delivery', 27, 72, { w: 22, h: 8, notes: 'Downtown Salmon restaurants' }),
        item('amenity', 'Hotels / Lodging', 51, 72, { w: 22, h: 8, notes: 'Salmon lodging — book early in fire season' }),
        item('amenity', 'Groceries', 75, 72, { w: 22, h: 8, notes: 'Grocery & laundry in Salmon' })
      ],
      narrative: 'Welcome to [[Salmon Helibase]] (KSMN, Lemhi County Airport). Check in at the [[Briefing Tent]] for the morning briefing and scan the Fire Bug briefing QR. Deck operations are run from [[Deck / Box Ops]]; the managers are in [[Helibase HQ / Manager Tent]].\n\n\n\nAssigned pads: [[Pad 1]] (Type 1 · UH-60A), [[Pad 2]] (Type 2 · Bell 205), [[Pad 3]] (Type 3 · AS350 B3) and [[Pad 4]]. Fuel is at the [[Fuel Pit]]. [[Latrines]] are behind the HQ tent.\n\n\n\nHazards: [[Wire Hazard]] north of the approach end, the [[Approach / Departure Path]] along RWY 17/35, and the [[Rotor-Wash Zone]] in front of the pads.\n\n\n\nCrew amenities in town: [[Nearest Gym]], [[Food / Delivery]], [[Hotels / Lodging]], [[Groceries]].'
    };
  }
  function blankLayout() { return { demo: false, bg: '', items: [], narrative: 'Base brief for this helibase. Link any box or pin by typing its name in double brackets, e.g. [[Fuel Pit]].' }; }
  function newBaseRecord(b) {
    return {
      id: b.id, code: b.code || b.id, name: b.name, kind: b.kind || 'Custom LZ', lat: b.lat === undefined ? null : b.lat, lon: b.lon === undefined ? null : b.lon, demo: !!b.demo,
      company: b.company || '',
      managers: { hebm: person(), hmgb: person(), extras: [] },
      ship: { tail: '', company: b.company || '', pad: '' },
      crew: { pic: person(), sic: person(), mech1: person(), mech2: person(), fueler: person() },
      memberKey: 'M' + Math.random().toString(36).slice(2, 8).toUpperCase(), managerKey: 'G' + Math.random().toString(36).slice(2, 8).toUpperCase(),
      layoutLog: [],
      layout: b.demo ? demoLayout() : blankLayout(),
      fires: b.demo ? demoFires() : [],
      activeFireId: b.demo ? 'fire-moose' : ''
    };
  }
  function seedStore() {
    var s = { v: 36, sub: 'map', role: 'PIC', myName: '', privacy: true, baseWidePreview: false, activeBaseId: 'KSMN', bases: {}, joined: [], preuse: {}, billing: {}, updatedAt: nowISO() };
    s.bases.KSMN = newBaseRecord(KSMN);
    s.bases.KSMN.company = 'Fire Bug Heli';
    s.bases.KSMN.ship = { tail: 'N911BH', company: 'Fire Bug Heli', pad: 'Pad 1' };
    s.access = { KSMN: 'manager' }; // showcase base on your own device is editable; joined bases need their QR keys
    return s;
  }
  var S = null;
  function store() {
    if (S) return S;
    S = load(LS, null);
    if (!S || typeof S !== 'object' || !S.bases) S = seedStore();
    if (!S.bases.KSMN) S.bases.KSMN = seedStore().bases.KSMN;
    if (!S.preuse) S.preuse = {};
    if (!S.billing) S.billing = {};
    if (!Array.isArray(S.joined)) S.joined = [];
    if (S.privacy === undefined) S.privacy = true;
    if (!S.access) S.access = { KSMN: 'manager' };
    if (!Array.isArray(S.audit)) S.audit = [];
    if (S.consent === undefined) S.consent = true;
    Object.keys(S.bases).forEach(function (id) {
      var b = S.bases[id];
      if (!b.memberKey) b.memberKey = 'M' + Math.random().toString(36).slice(2, 8).toUpperCase();
      if (!b.managerKey) b.managerKey = 'G' + Math.random().toString(36).slice(2, 8).toUpperCase();
      if (!b.layoutLog) b.layoutLog = [];
      (b.fires || []).forEach(function (f) { (f.comms && f.comms.rows || []).forEach(function (r) { if (!r.band) r.band = 'TDFM FM'; }); });
    });
    return S;
  }
  function persist() { var s = store(); s.updatedAt = nowISO(); save(LS, s); }
  function base() { var s = store(); return s.bases[s.activeBaseId] || s.bases.KSMN; }
  // ---------------- security: QR-gated editing + operational handles ----------------
  // view   = anyone can view non-personal base / incident info (national read-only view)
  // member = scanned the base Briefing QR access key -> may add dip sites / pins / photos / messages
  // manager= has the manager-level key (HEBM / HMGB / ATGS) -> may edit layout, hazards, official comms
  function accessLevel(b) { var s = store(); b = b || base(); return (s.access && s.access[b.id]) || 'view'; }
  function canMemberEdit() { var a = accessLevel(); return a === 'member' || a === 'manager'; }
  function canLayoutEdit() { return accessLevel() === 'manager'; }
  function canCommsEdit() { return accessLevel() === 'manager' && isManager(store().role); }
  function grantAccess(id, level) {
    var s = store(); if (!s.access) s.access = {};
    if (s.access[id] === 'manager' && level === 'member') return;
    s.access[id] = level;
  }
  function opHandle() {
    var s = store(), b = base();
    if (s.role === 'ATGS') return 'Air Attack';
    if (s.role === 'HEBM') return (b.code && b.code !== 'LZ' ? b.code : b.name.replace(/ \(Off-Airport LZ\)$/, '')) + ' HEBM';
    var tail = b.ship && b.ship.tail;
    return (tail ? tail + ' \u00b7 ' : '') + s.role;
  }
  function audit(action, detail) {
    var s = store(); if (!Array.isArray(s.audit)) s.audit = [];
    s.audit.push({ at: nowISO(), baseId: base().id, handle: opHandle(), role: s.role, action: action, detail: detail || '', privateName: s.myName || '' });
    if (s.audit.length > 500) s.audit = s.audit.slice(-500);
  }
  function lockNote(kind) {
    var a = accessLevel();
    if (kind === 'manager' && a !== 'manager') return '<div class="hlock locked" id="hmgbLayoutLock" data-access="' + a + '">\ud83d\udd12 Read-only view \u2014 layout, pads, hazards &amp; official frequencies can be edited only with this base\u2019s Manager Access QR (HEBM / HMGB / ATGS).</div>';
    if (kind === 'member' && a === 'view') return '<div class="hlock locked" id="hmgbMemberLock" data-access="' + a + '">\ud83d\udd12 Read-only view \u2014 scan this base\u2019s Briefing QR to add dip sites, pins, photos &amp; messages.</div>';
    return '<div class="hlock unlocked" data-access="' + a + '">\ud83d\udd13 Edit access: ' + (a === 'manager' ? 'Manager key' : 'Base member key') + ' \u00b7 posting as <b>' + esc(opHandle()) + '</b></div>';
  }
  function fire() { var b = base(); var f = null; b.fires.forEach(function (x) { if (x.id === b.activeFireId) f = x; }); if (!f && b.fires.length) { f = b.fires[0]; b.activeFireId = f.id; } return f; }

  // ---------------- QR payloads ----------------
  var QR_PREFIX_BASE = 'FBHB1|';
  var QR_PREFIX_CREW = 'FBCR1|';
  var QR_PREFIX_MGR = 'FBHM1|';
  function baseQrPayload() {
    var b = base();
    return QR_PREFIX_BASE + JSON.stringify({ t: 'base', id: b.id, code: b.code, name: b.name, kind: b.kind, lat: b.lat, lon: b.lon, fires: b.fires.map(function (f) { return f.name; }), ak: b.memberKey });
  }
  function managerQrPayload() {
    var b = base();
    return QR_PREFIX_MGR + JSON.stringify({ t: 'mgr', id: b.id, name: b.name, mk: b.managerKey });
  }
  function crewQrPayload() {
    var b = base();
    return QR_PREFIX_CREW + JSON.stringify({ t: 'crew', base: b.id, tail: b.ship.tail, company: b.ship.company || b.company, pad: b.ship.pad, crew: b.crew });
  }
  function parseQrPayload(text) {
    text = String(text || '').trim();
    var kind = null, body = text;
    if (text.indexOf(QR_PREFIX_BASE) === 0) { kind = 'base'; body = text.slice(QR_PREFIX_BASE.length); }
    else if (text.indexOf(QR_PREFIX_CREW) === 0) { kind = 'crew'; body = text.slice(QR_PREFIX_CREW.length); }
    else if (text.indexOf(QR_PREFIX_MGR) === 0) { kind = 'mgr'; body = text.slice(QR_PREFIX_MGR.length); }
    var obj;
    try { obj = JSON.parse(body); } catch (e) { return { ok: false, error: 'Not a Fire Bug QR payload' }; }
    if (!obj || typeof obj !== 'object') return { ok: false, error: 'Not a Fire Bug QR payload' };
    if (!kind) kind = obj.t === 'crew' ? 'crew' : (obj.t === 'base' ? 'base' : (obj.t === 'mgr' ? 'mgr' : null));
    if (kind === 'mgr' && obj.id && obj.mk) return { ok: true, kind: 'mgr', data: obj };
    if (kind === 'base' && obj.id) return { ok: true, kind: 'base', data: obj };
    if (kind === 'crew' && obj.crew) return { ok: true, kind: 'crew', data: obj };
    return { ok: false, error: 'Unrecognized Fire Bug QR payload' };
  }

  // ---------------- airport / helibase search ----------------
  function searchPlaces(q) {
    q = String(q || '').trim().toUpperCase();
    if (!q || !window.HLog || !window.HLog.apList) return [];
    var list = window.HLog.apList(), starts = [], contains = [];
    for (var i = 0; i < list.length && starts.length < 12; i++) {
      var a = list[i];
      var code = String(a.icao || '').toUpperCase(), nm = String(a.name || '').toUpperCase(), city = String(a.city || '').toUpperCase();
      if (code === q || code.replace(/^LZ:/, '') === q) starts.unshift(a);
      else if (code.indexOf(q) === 0) starts.push(a);
      else if (contains.length < 12 && (nm.indexOf(q) >= 0 || city.indexOf(q) >= 0)) contains.push(a);
    }
    return starts.concat(contains).slice(0, 12);
  }
  function badge(a) { return window.HLog && window.HLog.srcBadgeText ? window.HLog.srcBadgeText(a) : 'ICAO'; }

  // ---------------- rendering helpers ----------------
  var ui = { selectedItem: null, baseSearch: '', importOpen: false, importText: '', pendingJoin: null, narrEdit: false, addKind: 'pad', pinType: 'dip', preuseSec: 'aircraft', mapZoom: false, exportText: '' };
  var SUBS = [['map', 'Base Map'], ['fires', 'Fires & Comms'], ['crew', 'Crew & Timeline'], ['intel', 'Local Intel'], ['matoc', 'QR & MATOC']];

  function contactLinks(p) {
    var h = '';
    if (p.cell) h += '<a class="hbtn" href="tel:' + attr(p.cell.replace(/[^\d+]/g, '')) + '">Call</a><a class="hbtn" href="sms:' + attr(p.cell.replace(/[^\d+]/g, '')) + '">Text</a>';
    if (p.email) h += '<a class="hbtn" href="mailto:' + attr(p.email) + '">Email</a>';
    return h ? '<div class="hcontactbtns">' + h + '</div>' : '<div class="muted small">No cell / email yet</div>';
  }
  function personFields(path, p, label) {
    var gate = '';
    var roleVal = (p && p.roleLabel) ? p.roleLabel : label;
    return '<div class="hperson" data-person="' + attr(path) + '"><div class="hpersonlbl">' +
      '<input type="text" class="hroleedit" data-path="' + attr(path) + '.roleLabel" value="' + attr(roleVal) + '" aria-label="Contact role" list="hRolePresets">' +
      '<datalist id="hRolePresets"><option value="PIC"><option value="SIC"><option value="Crew Chief"><option value="Mechanic 1"><option value="Mechanic 2"><option value="Fueler"><option value="HMGB"><option value="HEBM"><option value="ATGS"><option value="Base Ops"></datalist>' +
      '</div>' +
      '<div class="hgrid3">' +
      '<label class="hfield"><span>Name</span><input type="text"' + gate + ' data-path="' + attr(path) + '.name" value="' + attr(p.name) + '" autocomplete="name"></label>' +
      '<label class="hfield"><span>Cell</span><input type="tel"' + gate + ' data-path="' + attr(path) + '.cell" value="' + attr(p.cell) + '" inputmode="tel"></label>' +
      '<label class="hfield"><span>Email</span><input type="email"' + gate + ' data-path="' + attr(path) + '.email" value="' + attr(p.email) + '" inputmode="email" autocapitalize="off"></label>' +
      '</div>' + contactLinks(p) + '</div>';
  }
  function getPath(path) {
    var parts = path.split('.'), o = { S: store(), B: base(), F: fire() };
    var cur = o[parts[0]];
    for (var i = 1; i < parts.length && cur; i++) cur = cur[parts[i]];
    return cur;
  }
  function setPath(path, val) {
    var parts = path.split('.'), o = { S: store(), B: base(), F: fire() };
    var cur = o[parts[0]];
    for (var i = 1; i < parts.length - 1 && cur; i++) cur = cur[parts[i]];
    if (cur) cur[parts[parts.length - 1]] = val;
  }

  function render() {
    var root = $('hmgbRoot');
    if (!root) return;
    var s = store(), b = base();
    try {
      var prof = load('hlog.sb.profile.v1', {});
      if (!s.myName && prof.handle) s.myName = prof.handle;
      if (window.FireBugCrew && typeof window.FireBugCrew.activeRole === 'function') {
        s.role = window.FireBugCrew.activeRole();
      }
    } catch (e) {}
    var presenceCls = s.purgedAt ? 'cleared' : (b && b.code ? 'live' : 'off');
    var presenceTxt = s.purgedAt ? 'RELEASED · PERSONAL INFO ERASED' : (b && b.code ? ('LIVE ON INCIDENT · ' + b.code) : 'NOT LIVE ON INCIDENT');
    var html = '<div class="hsubpills hsubpills-bold" role="tablist" aria-label="Base sections">';
    SUBS.forEach(function (x) { html += '<button type="button" class="hsubpill' + (s.sub === x[0] ? ' active' : '') + '" data-hsub="' + x[0] + '" role="tab" aria-selected="' + (s.sub === x[0]) + '">' + x[1] + '</button>'; });
    html += '</div>';
    html += '<div class="hbasebar"><span class="hbasebarname">' + esc(b.name) + '</span>' +
      '<span class="hpresence ' + presenceCls + '" id="hmgbPresencePill">' + esc(presenceTxt) + '</span>' +
      '<span class="hrolebadge">You: ' + esc(s.role) + '</span></div>';
    if (s.sub === 'map') html += '<div id="baseMapSlot"></div>';
    else if (s.sub === 'intel') html += '<div id="baseIntelSlot"></div>';
    else if (s.sub === 'fires') html += renderFires();
    else if (s.sub === 'matoc') html += renderMatoc();
    else html += '<div id="baseTimelineSlot"></div>' + renderCrew();
    root.innerHTML = html;
    if (s.sub === 'map' && window.FireBugBaseMap) {
      window.FireBugBaseMap.renderMap($('baseMapSlot'), { id: b.code || b.id || 'KSMN', name: b.name, lat: b.lat || 45.1239, lon: b.lon || -113.8814 });
    }
    if (s.sub === 'intel' && window.FireBugBaseMap) {
      window.FireBugBaseMap.renderLocalIntel($('baseIntelSlot'), b.code || b.id || 'KSMN');
    }
    if (s.sub === 'crew' && window.FireBugCrew) {
      window.FireBugCrew.renderHmgbTimeline($('baseTimelineSlot'));
    }
  }

  // ---------------- Sub-view 1: Crew & QR ----------------
  function renderCrew() {
    var s = store(), b = base();
    var h = '';
    // role + company + base
    h += '<div class="card hcard"><h3 class="cardtitle">Base &amp; Company</h3>';
    h += '<div class="hgrid2"><label class="hfield"><span>Your Role</span><select data-path="S.role" data-rerender="1">' + ROLES.map(function (r) { return '<option' + (s.role === r ? ' selected' : '') + '>' + r + '</option>'; }).join('') + '</select></label>';
    h += '<label class="hfield"><span>Your Name</span><input type="text" data-path="S.myName" value="' + attr(s.myName) + '"></label></div>';
    h += '<label class="hfield"><span>Operator / Company</span><input type="text" data-path="B.company" value="' + attr(b.company) + '" placeholder="e.g. Fire Bug Heli"></label>';
    h += '<div class="hfield"><span>Assigned Base</span><div class="hbasenow" id="hmgbBaseNow">' + esc(b.name) + ' <span class="muted small">· ' + esc(b.kind) + (b.lat !== null && b.lat !== undefined ? ' · ' + (+b.lat).toFixed(4) + ', ' + (+b.lon).toFixed(4) : '') + '</span></div></div>';
    h += '<div class="hbtnrow"><button type="button" class="btn primary" data-act="loadKsmn" id="hmgbLoadKsmn">Load Salmon Helibase, ID (KSMN) Demo</button></div>';
    h += '<label class="hfield"><span>Find any airport (ICAO / FAA LID), interagency helibase, or type a name</span><input type="search" id="hmgbBaseSearch" value="' + attr(ui.baseSearch) + '" placeholder="e.g. KSMN, S52, Bozeman Helibase" autocomplete="off"></label>';
    h += '<div id="hmgbBaseResults" class="hresults">' + baseResultsHtml() + '</div>';
    h += '<div class="hbtnrow"><button type="button" class="btn" data-act="customLz" id="hmgbCustomLz">+ Custom Off-Airport LZ / Helibase</button></div>';
    var ids = Object.keys(s.bases);
    if (ids.length > 1) {
      h += '<div class="hfield"><span>Your bases</span><div class="hchips">' + ids.map(function (id) { return '<button type="button" class="hchip' + (id === s.activeBaseId ? ' active' : '') + '" data-act="switchBase" data-id="' + attr(id) + '">' + esc(s.bases[id].name) + '</button>'; }).join('') + '</div></div>';
    }
    h += '</div>';

    // managers
    h += '<div class="card hcard"><h3 class="cardtitle">Contacts &amp; Roles</h3>';
    h += personFields('B.managers.hebm', b.managers.hebm, 'Helibase Manager (HEBM)');
    h += personFields('B.managers.hmgb', b.managers.hmgb, 'Ship Helicopter Manager (HMGB)');
    b.managers.extras.forEach(function (x, i) {
      h += '<div class="hextra">' + personFields('B.managers.extras.' + i, x, (x.slot || 'Trainee / Additional Manager') + ' ' + (i + 1)) +
        '<label class="hfield"><span>Slot title</span><input type="text" data-path="B.managers.extras.' + i + '.slot" value="' + attr(x.slot || '') + '" placeholder="Trainee HMGB / Additional Manager"></label>' +
        '<button type="button" class="btn small" data-act="rmExtra" data-i="' + i + '">Remove</button></div>';
    });
    h += '<div class="hbtnrow"><button type="button" class="btn" data-act="addExtra" id="hmgbAddExtra">+ Add Trainee / Additional Manager</button></div></div>';

    // ship crew roster
    h += '<div class="card hcard" id="hmgbPrivacyCard"><h3 class="cardtitle">Privacy Notice</h3>' +
      '<p class="small">Your name, cell phone and email are shared only with your assigned HMGB, HEBM and your Operator/Company. They are never sold, never posted publicly, and never shown base-wide. Base-wide and national views show only operational info (Tail #, Company, Pad, Role). Public posts and edits show an operational handle (e.g. <b>' + esc(opHandle()) + '</b>, <b>Air Attack</b>, <b>Salmon HEBM</b>) instead of your real name; a private audit trail on this device links each change to the account/device that made it. Personal contact info is deleted from the incident when you are released.</p>' +
      '<p class="muted small">Privacy consent acknowledged during initial profile setup.</p>' +
      '<div class="hbtnrow"><button type="button" class="btn" data-act="releasePurge" id="hmgbReleasePurge">Released from Incident \u2014 Delete Personal Info</button></div>' +
      (s.purgedAt ? '<div class="muted small" id="hmgbPurgedNote">Personal info deleted ' + esc(stamp(s.purgedAt)) + '</div>' : '') + '</div>';
    h += '<div class="card hcard"><h3 class="cardtitle">Ship Crew Roster</h3>';
    h += '<div class="hgrid3"><label class="hfield"><span>Tail #</span><input type="text" data-path="B.ship.tail" value="' + attr(b.ship.tail) + '" autocapitalize="characters"></label>' +
      '<label class="hfield"><span>Company</span><input type="text" data-path="B.ship.company" value="' + attr(b.ship.company) + '"></label>' +
      '<label class="hfield"><span>Pad</span><input type="text" data-path="B.ship.pad" value="' + attr(b.ship.pad) + '" placeholder="Pad 1"></label></div>';
    h += '<label class="htoggle"><input type="checkbox" id="hmgbPrivacy" data-act="privacy"' + (s.privacy ? ' checked' : '') + '><span>Private to Assigned HMGB / HEBM / Company</span></label>';
    h += '<p class="muted small" id="hmgbPrivacyNote">' + (s.privacy ? 'ON — personal cell numbers and emails are visible only to the assigned HMGB, HEBM and Operator/Company. Base-wide view shows only Tail #, Company, Pad and Role.' : 'OFF — crew contacts visible to everyone on this base.') + '</p>';
    // Ship crew members and assigned managers see contacts; ATGS / Base Crew see base-wide view when privacy is ON.
    var showPrivate = !s.privacy || ((s.role !== 'ATGS' && s.role !== 'Base Crew') && !s.baseWidePreview);
    h += '<label class="htoggle"><input type="checkbox" id="hmgbBaseWide"' + (s.baseWidePreview ? ' checked' : '') + '><span>Preview base-wide view</span></label>';
    if (showPrivate) {
      CREW_SLOTS.forEach(function (c) { h += personFields('B.crew.' + c[0], b.crew[c[0]] || person(), c[1]); });
      h += '<div class="hprivstate" id="hmgbCrewPrivacyState" data-private="shown">Crew contacts visible (assigned crew / managers)</div>';
    } else {
      h += '<div class="tablewrap"><table class="data hroster" id="hmgbBaseWideRoster"><thead><tr><th>Role</th><th>Tail #</th><th>Company</th><th>Pad</th></tr></thead><tbody>' +
        CREW_SLOTS.map(function (c) { return '<tr><td>' + c[1] + '</td><td>' + esc(b.ship.tail || '—') + '</td><td>' + esc(b.ship.company || b.company || '—') + '</td><td>' + esc(b.ship.pad || '—') + '</td></tr>'; }).join('') +
        '</tbody></table></div><div class="hprivstate" id="hmgbCrewPrivacyState" data-private="hidden">Base-wide view — personal cell / email hidden</div>';
    }
    h += '</div>';

    // QR codes
    h += '<div class="card hcard"><h3 class="cardtitle">Helibase Briefing QR Code</h3>' +
      '<p class="muted small">Put this in the daily IAP / morning briefing. Anyone who scans it confirms their role and joins this base — live pad map, hazards, HQ/latrines and boards.</p>' +
      '<div class="qrwrap" id="hmgbBaseQr" data-payload="' + attr(baseQrPayload()) + '">' + (window.FBQR ? window.FBQR.svg(baseQrPayload(), { label: 'Helibase Briefing QR' }) : '') + '</div>' +
      '<div class="hbtnrow"><button type="button" class="btn" data-act="copyBaseQr">Copy Payload</button></div></div>';
    h += '<div class="card hcard"><h3 class="cardtitle">Ship Crew QR Handshake (PIC ↔ HMGB)</h3>' +
      '<p class="muted small">PIC and HMGB swap this at arrival check-in. Importing it auto-fills Tail #, Company, Pad and the PIC / SIC / Mechanic 1 / Mechanic 2 / Fueler roster on the pre-use &amp; MATOC record.</p>' +
      '<div class="qrwrap" id="hmgbCrewQr" data-payload="' + attr(crewQrPayload()) + '">' + (window.FBQR ? window.FBQR.svg(crewQrPayload(), { label: 'Ship Crew QR' }) : '') + '</div>' +
      '<div class="hbtnrow"><button type="button" class="btn" data-act="copyCrewQr">Copy Payload</button></div></div>';
    h += '<div class="card hcard" id="hmgbAccessCard"><h3 class="cardtitle">Edit Access &amp; Manager Access QR</h3>' +
      '<p class="muted small">Anyone can view base and incident info (read-only). Scanning the Briefing QR grants member edit for dip sites, pins, photos and messages. Layout, pads, hazards and official frequencies need the separate Manager Access QR, shared only with HEBM / HMGB / ATGS.</p>' +
      '<div class="hlock ' + (accessLevel() === 'view' ? 'locked' : 'unlocked') + '" id="hmgbAccessState" data-access="' + accessLevel() + '">Your access on this base: <b>' + esc(accessLevel()) + '</b></div>' +
      (accessLevel() === 'manager' ? '<div class="qrwrap" id="hmgbMgrQr" data-payload="' + attr(managerQrPayload()) + '">' + (window.FBQR ? window.FBQR.svg(managerQrPayload(), { label: 'Manager Access QR' }) : '') + '</div><div class="hbtnrow"><button type="button" class="btn" data-act="copyMgrQr">Copy Manager Key Payload</button></div>' : '<p class="muted small">The Manager Access QR is shown only to someone who already holds manager access on this base.</p>') +
      '</div>';
    h += '<div class="card hcard"><h3 class="cardtitle">Import / Paste QR Payload</h3>' +
      '<p class="muted small">No camera? Paste the QR payload text (or scan with your phone camera and paste the result).</p>' +
      '<textarea id="hmgbImportText" data-no-upper="1" autocapitalize="off" spellcheck="false" rows="3" placeholder="FBHB1|{...} or FBCR1|{...}">' + esc(ui.importText) + '</textarea>' +
      '<div class="hbtnrow"><button type="button" class="btn primary" data-act="importQr" id="hmgbImportBtn">Import QR Payload</button></div>' +
      '<div id="hmgbImportResult" class="himportresult">' + importResultHtml() + '</div></div>';
    return h;
  }
  function baseResultsHtml() {
    var res = searchPlaces(ui.baseSearch);
    if (!ui.baseSearch) return '';
    if (!res.length) return '<div class="muted small">No match — use “Custom Off-Airport LZ / Helibase”.</div>';
    return res.map(function (a) {
      return '<button type="button" class="hresult" data-act="pickBase" data-code="' + attr(a.icao) + '"><span class="hresultcode">' + esc(String(a.icao).replace(/^LZ:/, '')) + '</span><span class="hresultname">' + esc(a.name) + '<small>' + esc(a.city || '') + '</small></span><span class="hbadge">' + esc(badge(a)) + '</span></button>';
    }).join('');
  }
  function importResultHtml() {
    var p = ui.pendingJoin;
    if (!p) return ui.importMsg ? '<div class="' + (ui.importErr ? 'herr' : 'hok') + '">' + esc(ui.importMsg) + '</div>' : '';
    if (p.kind === 'base') {
      return '<div class="hjoin" id="hmgbJoinBox"><strong>Join ' + esc(p.data.name || p.data.id) + '?</strong><div class="muted small">Active fires: ' + esc((p.data.fires || []).join(', ') || 'none listed') + '</div>' +
        '<label class="hfield"><span>Confirm your role</span><select id="hmgbJoinRole">' + ROLES.map(function (r) { return '<option' + (store().role === r ? ' selected' : '') + '>' + r + '</option>'; }).join('') + '</select></label>' +
        '<div class="hbtnrow"><button type="button" class="btn primary" data-act="confirmJoin" id="hmgbConfirmJoin">Confirm &amp; Join Base</button><button type="button" class="btn" data-act="cancelJoin">Cancel</button></div></div>';
    }
    return '';
  }

  function assignBase(rec, created) {
    var s = store();
    if (!s.bases[rec.id]) { s.bases[rec.id] = rec; if (created) grantAccess(rec.id, 'manager'); }
    s.activeBaseId = rec.id;
    ui.selectedItem = null;
    persist(); render();
  }

  function importQr(text) {
    var p = parseQrPayload(text);
    ui.importText = text;
    ui.pendingJoin = null;
    if (!p.ok) { ui.importMsg = p.error; ui.importErr = true; render(); return p; }
    if (p.kind === 'base') { ui.pendingJoin = p; ui.importMsg = ''; render(); return p; }
    if (p.kind === 'mgr') {
      var mb = store().bases[p.data.id];
      if (!mb) { ui.importMsg = 'Manager key is for a base you have not joined yet \u2014 scan the Briefing QR first.'; ui.importErr = true; render(); return p; }
      if (mb.managerKey !== p.data.mk) { ui.importMsg = 'Manager key does not match this base.'; ui.importErr = true; render(); return p; }
      grantAccess(mb.id, 'manager'); store().activeBaseId = mb.id; audit('manager-key-accepted', mb.id);
      persist(); ui.importMsg = 'Manager access granted for ' + mb.name + ' \u2014 layout, hazards and official comms unlocked (HEBM / HMGB / ATGS roles).'; ui.importErr = false; render(); return p;
    }
    // crew handshake
    // v37.0: consent collected once in initial profile setup
    var b = base(), d = p.data;
    if (d.tail) b.ship.tail = d.tail;
    if (d.company) { b.ship.company = d.company; if (!b.company) b.company = d.company; }
    if (d.pad) b.ship.pad = d.pad;
    CREW_SLOTS.forEach(function (c) { if (d.crew && d.crew[c[0]]) b.crew[c[0]] = { name: d.crew[c[0]].name || '', cell: d.crew[c[0]].cell || '', email: d.crew[c[0]].email || '' }; });
    b.crewImportedAt = nowISO();
    persist();
    ui.importMsg = 'Ship crew imported — ' + (d.tail || 'ship') + ' roster filled on the HMGB pre-use / MATOC record.'; ui.importErr = false;
    render();
    return p;
  }
  function confirmJoin(role) {
    var p = ui.pendingJoin; if (!p) return;
    var s = store(), d = p.data;
    s.role = role || s.role;
    var existedBefore = !!s.bases[d.id];
    if (!s.bases[d.id]) {
      var rec = newBaseRecord({ id: d.id, code: d.code || d.id, name: d.name || d.id, kind: d.kind || 'Helibase', lat: d.lat, lon: d.lon, demo: d.id === 'KSMN' });
      (d.fires || []).forEach(function (n) { if (!rec.fires.some(function (f) { return f.name === n; })) rec.fires.push({ id: uid('fire'), name: n, pins: [], messages: [], photos: [], comms: { rows: defaultCommsRows(), updatedBy: '', updatedAt: '' }, scratch: {} }); });
      if (!rec.activeFireId && rec.fires.length) rec.activeFireId = rec.fires[0].id;
      s.bases[d.id] = rec;
    } else {
      var bb = s.bases[d.id];
      (d.fires || []).forEach(function (n) { if (!bb.fires.some(function (f) { return f.name === n; })) bb.fires.push({ id: uid('fire'), name: n, pins: [], messages: [], photos: [], comms: { rows: defaultCommsRows(), updatedBy: '', updatedAt: '' }, scratch: {} }); });
    }
    s.activeBaseId = d.id;
    s.joined.push({ baseId: d.id, role: s.role, at: nowISO() });
    var jb = s.bases[d.id];
    if (d.ak && (!existedBefore || d.ak === jb.memberKey)) { jb.memberKey = d.ak; grantAccess(d.id, 'member'); }
    else if (!d.ak) { /* legacy payload without key: view only */ }
    audit('joined-base', d.id);
    ui.pendingJoin = null;
    ui.importMsg = 'Joined ' + (d.name || d.id) + ' as ' + s.role + '.'; ui.importErr = false;
    persist(); render();
  }
  function defaultCommsRows() {
    return [amRow('CTAF', ''), amRow('AWOS', ''), amRow('Air-to-Air Rotary', ''), amRow('TFR Air-to-Air', ''),
      commsRow('Command Repeater', '', '', '', '', 'N', 'Analog', 'TDFM Repeater'),
      commsRow('Air-to-Ground Pri'), commsRow('Air-to-Ground Sec'), commsRow('Deck'), commsRow('Flight Following'), commsRow('Ground Contact')];
  }

  // ---------------- Sub-view 2: Base Map & Linked Narrative ----------------
  var KIND_LABEL = { pad: 'Landing Pad', brief: 'Briefing Location', deck: 'Helibase Deck / Box Ops', hq: 'Helibase HQ / Manager Tent', fuel: 'Fuel Pit', latrine: 'Latrines', hazard: 'Operational Hazard', amenity: 'Crew Amenity' };
  function schematicSvg() {
    return '<svg class="hschematic" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs><pattern id="hgrid" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="#1f3b2a" stroke-width="1"/></pattern></defs>' +
      '<rect width="1000" height="1000" fill="#2f4a33"/>' +
      '<rect width="1000" height="1000" fill="url(#hgrid)"/>' +
      '<ellipse cx="500" cy="420" rx="540" ry="380" fill="#3b5a3a" opacity=".5"/>' +
      '<path d="M0 930 C 200 900, 380 960, 560 915 S 860 900, 1000 925 L1000 1000 L0 1000Z" fill="#2b5d7a"/>' +
      '<text x="24" y="985" fill="#dbeafe" font-size="22">Salmon River</text>' +
      '<rect x="420" y="15" width="170" height="350" fill="#4b4f55" stroke="#d1d5db" stroke-width="3"/>' +
      '<line x1="505" y1="40" x2="505" y2="340" stroke="#f8fafc" stroke-width="5" stroke-dasharray="26 18"/>' +
      '<text x="505" y="62" fill="#fff" font-size="30" font-weight="700" text-anchor="middle">17</text>' +
      '<text x="505" y="350" fill="#fff" font-size="30" font-weight="700" text-anchor="middle">35</text>' +
      '<rect x="480" y="365" width="50" height="30" fill="#4b4f55"/>' +
      '<rect x="15" y="385" width="970" height="205" rx="10" fill="#5b6068" stroke="#f59e0b" stroke-width="3" stroke-dasharray="14 8"/>' +
      '<text x="975" y="335" fill="#fde68a" font-size="24" font-weight="700" text-anchor="end">KSMN LEMHI COUNTY AIRPORT</text>' +
      '<text x="975" y="362" fill="#fde68a" font-size="22" font-weight="700" text-anchor="end">SALMON HELIBASE</text>' +
      '<rect x="15" y="592" width="970" height="230" rx="10" fill="#46513f" stroke="#94a3b8" stroke-width="2"/>' +
      '<text x="30" y="860" fill="#e2e8f0" font-size="22" font-weight="700">CREW AMENITIES · SALMON, ID (NEAREST IN TOWN)</text>' +
      '<rect x="15" y="830" width="970" height="60" rx="10" fill="#2c4258" opacity=".55"/>' +
      '</svg>';
  }
  function findItem(id) { var b = base(), f = null; b.layout.items.forEach(function (x) { if (x.id === id) f = x; }); return f; }
  function findItemByLabel(label) {
    var b = base(), L = String(label || '').trim().toLowerCase(), f = null;
    if (L === 'salmon helibase') return { id: '__base', label: 'Salmon Helibase' };
    b.layout.items.forEach(function (x) { if (!f && String(x.label).trim().toLowerCase() === L) f = x; });
    if (!f) b.layout.items.forEach(function (x) { if (!f && x.kind === 'pad' && ('pad ' + x.pad).toLowerCase() === L) f = x; });
    return f;
  }
  function itemCoords(it) {
    var b = base();
    if (it && it.lat !== null && it.lat !== undefined && it.lat !== '' && it.lon !== null && it.lon !== undefined && it.lon !== '') return { lat: +it.lat, lon: +it.lon };
    if (b.lat !== null && b.lat !== undefined) return { lat: +b.lat, lon: +b.lon };
    return null;
  }
  function renderMap() {
    var b = base(), L = b.layout;
    var h = '';
    if (L.demo) h += '<div class="hdemonote" id="hmgbDemoLayoutNote">Demo / Example Layout — KSMN Salmon Helibase · fully editable</div>';
    h += '<div class="card hcard hmapcard"><div class="hmaphead"><h3 class="cardtitle">Aerial Helibase Map</h3><span class="muted small">' + esc(b.name) + '</span></div>';
    h += '<div class="hmap' + (ui.mapZoom && ui.selectedItem ? ' zoomed' : '') + '" id="hmgbMap">';
    if (L.bg) h += '<img class="hmapbg" src="' + attr(L.bg) + '" alt="Uploaded overhead photo">'; else h += schematicSvg();
    L.items.forEach(function (it) {
      var sel = ui.selectedItem === it.id;
      h += '<div class="hitem hk-' + it.kind + (sel ? ' selected' : '') + '" data-item="' + attr(it.id) + '" style="left:' + it.x + '%;top:' + it.y + '%;width:' + it.w + '%;height:' + it.h + '%" role="button" tabindex="0" aria-label="' + attr(it.label) + '">';
      if (it.kind === 'pad') h += '<div class="hitempad">PAD ' + esc(it.pad || '') + '</div><div class="hitemmodel">' + esc(it.typeModel || '') + '</div><div class="hitemtail">' + esc(it.tail || '') + '</div><div class="hitemco">' + esc(it.company || '') + '</div>';
      else h += '<div class="hitemlbl">' + esc(it.label) + '</div>';
      h += '</div>';
    });
    h += '</div>';
    h += '<div class="hlegend">' + Object.keys(KIND_LABEL).map(function (k) { return '<span class="hleg hk-' + k + '">' + esc(KIND_LABEL[k]) + '</span>'; }).join('') + '</div>';
    h += lockNote('manager');
    var layLock = !canLayoutEdit();
    h += '<div class="hbtnrow' + (layLock ? ' hdisabled' : '') + '"><label class="btn hupload">Upload Overhead / IAP Photo<input type="file" accept="image/*" id="hmgbBgUpload" hidden></label>' +
      (L.bg ? '<button type="button" class="btn" data-act="clearBg">Use Schematic</button>' : '') +
      (b.demo ? '<button type="button" class="btn" data-act="resetLayout" id="hmgbResetLayout">Reset KSMN Demo Layout</button>' : '') + '</div>';
    h += '<div class="haddrow' + (layLock ? ' hdisabled' : '') + '"><select id="hmgbAddKind" aria-label="New box type">' + Object.keys(KIND_LABEL).map(function (k) { return '<option value="' + k + '"' + (ui.addKind === k ? ' selected' : '') + '>' + esc(KIND_LABEL[k]) + '</option>'; }).join('') + '</select><button type="button" class="btn" data-act="addItem" id="hmgbAddItem">+ Add Box / Pin</button></div>';
    h += '<p class="muted small">Tap a box to select &amp; edit it. Drag a box to reposition it.</p>';
    h += '<div id="hmgbItemEditor">' + itemEditorHtml() + '</div>';
    h += '</div>';

    // narrative
    h += '<div class="card hcard" id="hmgbNarrativeCard"><div class="hmaphead"><h3 class="cardtitle">Base Brief Narrative</h3>' + (canLayoutEdit() ? '<button type="button" class="btn small" data-act="toggleNarr" id="hmgbNarrEditBtn">' + (ui.narrEdit ? 'Done' : 'Edit Narrative') + '</button>' : '<span class="muted small">Read-only</span>') + '</div>';
    if (ui.narrEdit && !canLayoutEdit()) ui.narrEdit = false;
    if (canLayoutEdit()) h = h; 
    if (ui.narrEdit) h += '<textarea id="hmgbNarrText" rows="9" aria-label="Base brief narrative">' + esc(L.narrative) + '</textarea><p class="muted small">Link a box or pin with double brackets, e.g. [[Pad 1]], [[Fuel Pit]], [[Nearest Gym]].</p>';
    else h += '<div class="hnarrative" id="hmgbNarrative">' + narrativeHtml(L.narrative) + '</div>';
    h += '</div>';
    return h;
  }
  function narrativeHtml(text) {
    var out = '', re = /\[\[([^\]]+)\]\]/g, last = 0, m;
    text = String(text || '');
    while ((m = re.exec(text))) {
      out += esc(text.slice(last, m.index)).replace(/\n/g, '<br>');
      var it = findItemByLabel(m[1]);
      out += '<button type="button" class="hnarrlink' + (it ? '' : ' missing') + '" data-act="narrLink" data-label="' + attr(m[1]) + '"' + (it ? ' data-item="' + attr(it.id) + '"' : '') + '>' + esc(m[1]) + '</button>';
      last = m.index + m[0].length;
    }
    out += esc(text.slice(last)).replace(/\n/g, '<br>');
    return out;
  }
  function dirLinks(c) {
    if (!c) return '<span class="muted small">No coordinates</span>';
    var ll = c.lat.toFixed(5) + ',' + c.lon.toFixed(5);
    return '<div class="hcontactbtns hdirs"><a class="hbtn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=' + ll + '">Google Maps</a>' +
      '<a class="hbtn" target="_blank" rel="noopener" href="https://maps.apple.com/?daddr=' + ll + '">Apple Maps</a>' +
      '<a class="hbtn" href="foreflightmobile://maps/search?q=' + c.lat.toFixed(5) + '/' + c.lon.toFixed(5) + '">ForeFlight</a>' +
      '<button type="button" class="hbtn" data-act="copyLL" data-ll="' + ll + '">Copy ' + ll + '</button></div>';
  }
  function itemEditorHtml() {
    var it = ui.selectedItem ? findItem(ui.selectedItem) : null;
    if (!it) return '<div class="muted small" id="hmgbNoSel">Tap a box or a narrative link to open its details.</div>';
    var idx = base().layout.items.indexOf(it);
    var p = 'B.layout.items.' + idx; var b = base();
    var edLock = !canLayoutEdit();
    var h = '<div class="heditor' + (edLock ? ' hreadonly' : '') + '" id="hmgbEditor" data-item="' + attr(it.id) + '" data-locked="' + edLock + '"><div class="heditorhead"><strong>' + esc(it.label) + '</strong><span class="hbadge">' + esc(KIND_LABEL[it.kind]) + '</span></div>';
    h += '<div class="hgrid2"><label class="hfield"><span>Label</span><input type="text" data-path="' + p + '.label" value="' + attr(it.label) + '"></label>' +
      '<label class="hfield"><span>Type</span><select data-path="' + p + '.kind" data-rerender="1">' + Object.keys(KIND_LABEL).map(function (k) { return '<option value="' + k + '"' + (it.kind === k ? ' selected' : '') + '>' + esc(KIND_LABEL[k]) + '</option>'; }).join('') + '</select></label></div>';
    if (it.kind === 'pad') {
      h += '<div class="hgrid2"><label class="hfield"><span>Pad #</span><input type="text" data-path="' + p + '.pad" value="' + attr(it.pad) + '"></label>' +
        '<label class="hfield"><span>Helicopter Type &amp; Model</span><input type="text" data-path="' + p + '.typeModel" value="' + attr(it.typeModel) + '" placeholder="Type 1 · UH-60A"></label>' +
        '<label class="hfield"><span>Tail #</span><input type="text" data-path="' + p + '.tail" value="' + attr(it.tail) + '" autocapitalize="characters"></label>' +
        '<label class="hfield"><span>Operator / Company</span><input type="text" data-path="' + p + '.company" value="' + attr(it.company) + '"></label></div>';
    }
    h += '<label class="hfield"><span>Notes</span><input type="text" data-path="' + p + '.notes" value="' + attr(it.notes) + '"></label>';
    h += '<div class="hgrid2"><label class="hfield"><span>Latitude</span><input type="text" inputmode="decimal" data-path="' + p + '.lat" value="' + attr(it.lat === null || it.lat === undefined ? '' : it.lat) + '" placeholder="' + attr(base().lat === null ? '' : base().lat) + '"></label>' +
      '<label class="hfield"><span>Longitude</span><input type="text" inputmode="decimal" data-path="' + p + '.lon" value="' + attr(it.lon === null || it.lon === undefined ? '' : it.lon) + '" placeholder="' + attr(base().lon === null ? '' : base().lon) + '"></label></div>';
    h += '<div class="hgrid2"><label class="hfield"><span>Width %</span><input type="number" min="4" max="100" data-path="' + p + '.w" value="' + attr(it.w) + '"></label>' +
      '<label class="hfield"><span>Height %</span><input type="number" min="3" max="100" data-path="' + p + '.h" value="' + attr(it.h) + '"></label></div>';
    h += '<div class="muted small">Directions' + (it.lat === null || it.lat === undefined || it.lat === '' ? ' (base coordinates)' : '') + ':</div>' + dirLinks(itemCoords(it));
    if (!edLock) h += '<div class="hbtnrow"><button type="button" class="btn small" data-act="delItem" id="hmgbDelItem">Delete Box</button></div>';
    if (b.layoutLog && b.layoutLog.length) h += '<div class="muted small" id="hmgbLayoutStamp">Last layout edit by ' + esc(b.layoutLog[b.layoutLog.length - 1].handle) + ' at ' + esc(stamp(b.layoutLog[b.layoutLog.length - 1].at)) + '</div>';
    h += '</div>';
    return h;
  }
  function selectItem(id, zoom) {
    ui.selectedItem = id;
    ui.mapZoom = !!zoom;
    render();
    var el = document.querySelector('#hmgbMap .hitem[data-item="' + id + '"]');
    if (el) { el.classList.add('pulse'); try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { el.scrollIntoView(); } }
    else if (id === '__base') { var m = $('hmgbMap'); if (m) m.scrollIntoView({ block: 'center' }); }
  }

  function readImage(file, maxPx, cb) {
    var fr = new FileReader();
    fr.onload = function () {
      var img = new Image();
      img.onload = function () {
        var sc = Math.min(1, maxPx / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * sc)); c.height = Math.max(1, Math.round(img.height * sc));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        cb(c.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = function () { toast('Could not read image'); };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  }

  // drag & drop of boxes
  var drag = null;
  function onPointerDown(ev) {
    var el = ev.target.closest && ev.target.closest('#hmgbMap .hitem');
    if (!el) return;
    var it = findItem(el.dataset.item); if (!it) return;
    if (!canLayoutEdit()) { ui.selectedItem = it.id; ui.mapZoom = false; render(); return; }
    var map = $('hmgbMap').getBoundingClientRect();
    drag = { id: it.id, el: el, sx: ev.clientX, sy: ev.clientY, ox: it.x, oy: it.y, mw: map.width, mh: map.height, moved: false };
    try { el.setPointerCapture(ev.pointerId); } catch (e) {}
  }
  function onPointerMove(ev) {
    if (!drag) return;
    var dx = ev.clientX - drag.sx, dy = ev.clientY - drag.sy;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
    drag.moved = true;
    var it = findItem(drag.id); if (!it) return;
    it.x = Math.max(0, Math.min(100 - it.w, drag.ox + dx / drag.mw * 100));
    it.y = Math.max(0, Math.min(100 - it.h, drag.oy + dy / drag.mh * 100));
    drag.el.style.left = it.x + '%'; drag.el.style.top = it.y + '%';
    ev.preventDefault();
  }
  function onPointerUp() {
    if (!drag) return;
    var d = drag; drag = null;
    if (d.moved) { persist(); ui.selectedItem = d.id; ui.suppressClick = true; render(); setTimeout(function () { ui.suppressClick = false; }, 50); }
    else { ui.selectedItem = d.id; ui.mapZoom = false; render(); }
  }

  // ---------------- Sub-view 3: Multi-Fire Hub & TDFM Comms ----------------
  var PIN_TYPES = [['dip', 'Dip Site'], ['drop', 'Drop Point'], ['checkpoint', 'Checkpoint'], ['hold', 'Holding Area'], ['hazard', 'LZ Hazard']];
  function pinTypeLabel(t) { var l = t; PIN_TYPES.forEach(function (x) { if (x[0] === t) l = x[1]; }); return l; }
  function renderFires() {
    var s = store(), b = base(), f = fire();
    var h = '<div class="card hcard"><h3 class="cardtitle">Fires attached to ' + esc(b.name) + '</h3>';
    h += '<div class="hchips" id="hmgbFireChips">' + b.fires.map(function (x) { return '<button type="button" class="hchip' + (f && x.id === f.id ? ' active' : '') + '" data-act="switchFire" data-id="' + attr(x.id) + '">' + esc(x.name) + '</button>'; }).join('') +
      '<button type="button" class="hchip hadd" data-act="addFire" id="hmgbAddFire">+ Add Fire</button></div>';
    h += '<p class="muted small">Pins, photos, comms and messages are scoped to the selected fire — no cross-talk between incidents on the same base.</p></div>';
    if (!f) return h + '<div class="card hcard"><p class="muted">No fires yet. Tap “+ Add Fire”.</p></div>';
    h += lockNote('member');
    h += '<div class="hfirename" id="hmgbActiveFire" data-fire="' + attr(f.id) + '">Active fire: <strong>' + esc(f.name) + '</strong>' + (f.demo ? ' <span class="hdemobadge">Example</span>' : '') + '</div>';

    // pins
    h += '<div class="card hcard"><h3 class="cardtitle">Air Attack (ATGS) Pins &amp; Dip Sites</h3>';
    h += '<div class="haddrow"><select id="hmgbPinType">' + PIN_TYPES.map(function (x) { return '<option value="' + x[0] + '"' + (ui.pinType === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>' +
      '<input type="text" id="hmgbPinName" placeholder="Name, e.g. Moose Creek Dip">' +
      '<input type="text" id="hmgbPinCoord" placeholder="Coords (any Garmin / ForeFlight format)"></div>' +
      '<div class="hbtnrow"><button type="button" class="btn primary" data-act="addPin" id="hmgbAddPin">+ Add Pin</button></div>';
    h += '<div id="hmgbPinList" class="hpinlist">';
    if (!f.pins.length) h += '<div class="muted small">No pins for this fire yet.</div>';
    f.pins.forEach(function (p, i) {
      var ll = (p.lat !== null && p.lat !== '' && isFinite(+p.lat)) ? (+p.lat).toFixed(5) + ', ' + (+p.lon).toFixed(5) : (p.coordText || '—');
      h += '<div class="hpin" data-pin="' + attr(p.id) + '"><div class="hpinhead"><span class="hbadge hp-' + p.type + '">' + esc(pinTypeLabel(p.type)) + '</span><strong>' + esc(p.name) + '</strong></div>' +
        '<div class="hpincoord">' + esc(ll) + '</div>' + (p.notes ? '<div class="muted small">' + esc(p.notes) + '</div>' : '') +
        (p.photo ? '<img class="hthumb" src="' + attr(p.photo) + '" alt="' + attr(p.name) + ' photo">' : '') +
        '<div class="hcontactbtns"><button type="button" class="hbtn" data-act="copyPin" data-i="' + i + '">Copy Coords</button>' +
        '<button type="button" class="hbtn" data-act="pinKml" data-i="' + i + '">ForeFlight KML</button>' +
        '<button type="button" class="hbtn" data-act="pinGpx" data-i="' + i + '">ForeFlight GPX</button>' +
        (p.type === 'dip' ? '<label class="hbtn hupload">Photo<input type="file" accept="image/*" hidden data-pinphoto="' + i + '"></label>' : '') +
        '<button type="button" class="hbtn" data-act="delPin" data-i="' + i + '">Delete</button></div></div>';
    });
    h += '</div>';
    h += '<div class="hbtnrow"><button type="button" class="btn" data-act="fireKml" id="hmgbFireKml">Export Fire KML (ForeFlight)</button><button type="button" class="btn" data-act="fireGpx" id="hmgbFireGpx">Export Fire GPX (ForeFlight)</button></div>';
    h += '<textarea id="hmgbExportText" data-no-upper="1" class="hexport' + (ui.exportText ? '' : ' hidden') + '" rows="4" readonly aria-label="Export preview">' + esc(ui.exportText) + '</textarea>';
    h += '</div>';

    // comms
    h += renderComms(f);

    // message board
    h += '<div class="card hcard"><h3 class="cardtitle">Message Board · ' + esc(f.name) + '</h3><div id="hmgbMsgList" class="hmsgs">';
    if (!f.messages.length) h += '<div class="muted small">No messages for this fire yet.</div>';
    f.messages.forEach(function (m) { h += '<div class="hmsg"><div class="hmsgmeta"><strong>' + esc(m.author || m.role) + '</strong> · ' + esc(m.role) + ' · ' + esc(stamp(m.ts)) + '</div><div>' + esc(m.text) + '</div></div>'; });
    h += '</div><div class="haddrow"><input type="text" id="hmgbMsgText" placeholder="Post to ' + attr(f.name) + ' board"><button type="button" class="btn" data-act="postMsg" id="hmgbPostMsg">Post</button></div></div>';

    // photo feed
    h += '<div class="card hcard"><h3 class="cardtitle">Fire Photo Feed · ' + esc(f.name) + '</h3><p class="muted small">Ephemeral, offline-cached on this device, scoped to this fire.</p>';
    h += '<div class="hbtnrow"><label class="btn hupload">+ Add Photo<input type="file" accept="image/*" id="hmgbFeedUpload" hidden></label></div>';
    h += '<div class="hfeed" id="hmgbFeed">' + (f.photos.length ? f.photos.map(function (p, i) { return '<figure class="hfeeditem"><img src="' + attr(p.data) + '" alt="Fire photo"><figcaption>' + esc(p.caption || '') + ' <span class="muted small">' + esc(stamp(p.ts)) + '</span> <button type="button" class="hbtn" data-act="delFeed" data-i="' + i + '">Delete</button></figcaption></figure>'; }).join('') : '<div class="muted small">No photos for this fire yet.</div>') + '</div></div>';
    return h;
  }
  function isAm(r) { return r.band === 'VHF-AM'; }
  function isRpt(r) { return r.band === 'TDFM Repeater' || (r.tx && r.rx && r.tx !== r.rx); }
  function fmtF(v) { var n = parseFloat(v); return isFinite(n) && String(v).trim() !== '' ? n.toFixed(3) : (v || '\u2014'); }
  function radioCtlH(r, i, pathPrefix) { try { return window.FBRadioPreset ? window.FBRadioPreset.control(r, i, pathPrefix.indexOf('scratch') >= 0 ? 'scratch' : 'official') : ''; } catch (e) { return ''; } }
  window.FBHmgbRows = function (scope) { try { var f = fire(); if (!f) return []; return scope === 'scratch' ? (scratchRows(f).rows || []) : ((f.comms && f.comms.rows) || []); } catch (e) { return []; } };
  function commsTable(rows, editable, pathPrefix, id) {
    var scratch = pathPrefix.indexOf('scratch') >= 0;
    var h = '<div class="hcommslist" id="' + id + '">';
    if (!rows.length) h += '<div class="muted small">No channels yet.</div>';
    rows.forEach(function (r, i) {
      var P = pathPrefix + '.' + i;
      h += '<div class="hcommrow' + (editable ? ' editing' : '') + '" data-row="' + i + '">';
      if (!editable) {
        h += '<div class="hcommmain">' + radioCtlH(r, i, pathPrefix) + '<span class="hcommname">' + esc(r.label || '\u2014') + '</span><span class="hcommfreq">' + esc(fmtF(r.rx)) + '</span></div>';
        var bits = [];
        if (isRpt(r) && r.tx) bits.push('<span><b>Repeater TX</b> ' + esc(fmtF(r.tx)) + '</span>');
        if (!isAm(r)) {
          if (r.rxTone && r.rxTone !== 'CSQ') bits.push('<span><b>RX Tone/NAC</b> ' + esc(r.rxTone) + '</span>');
          if (r.txTone) bits.push('<span><b>TX Tone/NAC</b> ' + esc(r.txTone) + '</span>');
          if (r.bw === 'W') bits.push('<span><b>Wide</b></span>');
          if (r.mode === 'P25') bits.push('<span><b>P25</b></span>');
        }
        if (r.tac || r.label === 'Ground Contact') bits.push('<span><b>Tactical</b> ' + esc(fmtF(r.tac)) + '</span>');
        if (bits.length) h += '<div class="hcommextra">' + bits.join('') + '</div>';
      } else {
        h += '<div class="hcommedit">' + radioCtlH(r, i, pathPrefix) +
          '<label class="hfield hce-name"><span>Channel</span><input type="text" data-path="' + P + '.label" value="' + attr(r.label) + '"></label>' +
          '<label class="hfield hce-rx"><span>Frequency</span><input type="text" inputmode="decimal" data-path="' + P + '.rx" value="' + attr(r.rx) + '"></label>' +
          '<label class="hfield hce-tx"><span>Repeater TX (if split)</span><input type="text" inputmode="decimal" data-path="' + P + '.tx" value="' + attr(r.tx && r.tx !== r.rx ? r.tx : (isRpt(r) ? r.tx : '')) + '" placeholder="\u2014"></label>' +
          '<label class="hfield hce-tac"><span>Tactical</span><input type="text" inputmode="decimal" data-path="' + P + '.tac" value="' + attr(r.tac || '') + '" placeholder="\u2014"></label>' +
          '<label class="hfield"><span>RX Tone / NAC</span><input type="text" data-path="' + P + '.rxTone" value="' + attr(r.rxTone) + '"></label>' +
          '<label class="hfield"><span>TX Tone / NAC</span><input type="text" data-path="' + P + '.txTone" value="' + attr(r.txTone) + '"></label>' +
          '<label class="hfield"><span>N / W</span><select data-path="' + P + '.bw"><option' + (r.bw !== 'W' ? ' selected' : '') + '>N</option><option' + (r.bw === 'W' ? ' selected' : '') + '>W</option></select></label>' +
          '<label class="hfield"><span>Analog / P25</span><select data-path="' + P + '.mode"><option' + (r.mode !== 'P25' ? ' selected' : '') + '>Analog</option><option' + (r.mode === 'P25' ? ' selected' : '') + '>P25</option></select></label>' +
          '<button type="button" class="hbtn hce-del" data-act="delComm" data-i="' + i + '" data-scope="' + (scratch ? 'scratch' : 'official') + '">Delete</button>' +
          '</div>';
      }
      h += '</div>';
    });
    return h + '</div>';
  }
  function scratchRows(f) {
    var s = store();
    if (!f.scratch) f.scratch = {};
    if (!f.scratch[s.role + '|' + s.myName]) f.scratch[s.role + '|' + s.myName] = { rows: [], copiedAt: '' };
    return f.scratch[s.role + '|' + s.myName];
  }
  function renderComms(f) {
    var s = store();
    var canEdit = canCommsEdit();
    var fi = base().fires.indexOf(f);
    var h = '<div class="card hcard" id="hmgbCommsCard"><h3 class="cardtitle">Incident Comms Sheet · ' + esc(f.name) + '</h3>';
    h += '<div class="hgrid2"><label class="hfield"><span>Viewing as role (safety lock)</span><select id="hmgbCommsRole" data-path="S.role" data-rerender="1">' + ROLES.map(function (r) { return '<option' + (s.role === r ? ' selected' : '') + '>' + r + '</option>'; }).join('') + '</select></label></div>';
    h += '<div class="hlock ' + (canEdit ? 'unlocked' : 'locked') + '" id="hmgbCommsLock" data-locked="' + (!canEdit) + '">' + (canEdit ? '🔓 Editable — verified ' + esc(s.role) : '🔒 Read-only — Official sheet editable only by HEBM / HMGB / ATGS') + '</div>';
    h += '<div class="hwarn">Verify against current IAP / Air Attack.</div>';
    h += commsTable(f.comms.rows, canEdit, 'F.comms.rows', 'hmgbOfficialComms');
    if (canEdit) h += '<div class="hbtnrow"><button type="button" class="btn" data-act="addComm" id="hmgbAddComm">+ Add Channel</button></div>';
    h += '<div class="muted small" id="hmgbCommsStamp">' + (f.comms.updatedAt ? 'Updated by ' + esc(f.comms.updatedBy) + ' at ' + esc(stamp(f.comms.updatedAt)) : 'Not yet updated by HEBM / HMGB / ATGS' + (f.demo ? ' · example frequencies for demo only' : '')) + '</div></div>';
    var sc = scratchRows(f);
    h += '<div class="card hcard" id="hmgbScratchCard"><h3 class="cardtitle">My Private Daily Scratchpad</h3><p class="muted small">Your own copy for today. Editing here never changes the official base frequencies.</p>';
    h += '<div class="hbtnrow"><button type="button" class="btn primary" data-act="copyOfficial" id="hmgbCopyOfficial">Copy from Official Sheet</button><button type="button" class="btn" data-act="addScratch">+ Add Row</button></div>';
    h += commsTable(sc.rows, true, 'F.scratch.' + (s.role + '|' + s.myName).replace(/\./g, '') + '.rows', 'hmgbScratchComms');
    if (sc.copiedAt) h += '<div class="muted small">Copied from official sheet ' + esc(stamp(sc.copiedAt)) + '</div>';
    h += '</div>';
    return h;
  }
  function touchComms(f) { f.comms.updatedBy = opHandle(); f.comms.updatedAt = nowISO(); }

  function parseCoord(text) {
    text = String(text || '').trim();
    if (!text) return null;
    if (window.GpsConvert && window.GpsConvert.parse) {
      try { var r = window.GpsConvert.parse(text); if (r && isFinite(r.lat) && isFinite(r.lon)) return { lat: +r.lat, lon: +r.lon }; if (r && r.decimal && isFinite(r.decimal.lat)) return { lat: +r.decimal.lat, lon: +r.decimal.lon }; } catch (e) {}
    }
    var m = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,\/ ]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (m) return { lat: +m[1], lon: +m[2] };
    return null;
  }
  function xmlEsc(s) { return esc(s); }
  function kmlFor(name, pins) {
    return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>' + xmlEsc(name) + '</name>' +
      pins.filter(function (p) { return isFinite(+p.lat) && isFinite(+p.lon) && p.lat !== null; }).map(function (p) { return '<Placemark><name>' + xmlEsc(p.name) + '</name><description>' + xmlEsc(pinTypeLabel(p.type) + (p.notes ? ' — ' + p.notes : '')) + '</description><Point><coordinates>' + (+p.lon).toFixed(6) + ',' + (+p.lat).toFixed(6) + ',0</coordinates></Point></Placemark>'; }).join('') +
      '</Document></kml>\n';
  }
  function gpxFor(name, pins) {
    return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Fire Bug" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>' + xmlEsc(name) + '</name></metadata>' +
      pins.filter(function (p) { return isFinite(+p.lat) && isFinite(+p.lon) && p.lat !== null; }).map(function (p) { return '<wpt lat="' + (+p.lat).toFixed(6) + '" lon="' + (+p.lon).toFixed(6) + '"><name>' + xmlEsc(p.name) + '</name><desc>' + xmlEsc(pinTypeLabel(p.type)) + '</desc></wpt>'; }).join('') +
      '</gpx>\n';
  }
  function safeName(s) { return String(s || 'fire').replace(/[^A-Za-z0-9_-]+/g, '_'); }

  // ---------------- Sub-view 4: MATOC Pre-Use & Billing ----------------
  var PREUSE = [
    ['aircraft', 'Aircraft', ['Make / Model / Tail Number recorded', 'Aircraft data card current & carded missions match contract', 'Flight manual, charts & performance / load calc complete', 'Seat belts & harnesses', 'High-visibility paint — main rotor', 'Required FM radio(s)', 'Required AM radio(s)', 'Auxiliary radio adapter', 'GPS', 'High skid gear', '9-pin plug (Type 2 & 3)', 'Strobe lights', 'Survival kit', 'Fire shelter & fire shelter training documentation', 'PFD (personal flotation device)', 'First aid kit', 'Fire extinguisher(s)', 'Cargo hook / convex mirror', 'Current aeronautical charts', 'Current contract on board', 'HazMat guide / ERG', 'Bucket(s) size verified', 'Anti-theft security measures', 'Condition: skin & exterior, windows, doors', 'Condition: upholstery, cargo compartment', 'Condition: skids / wheels, fixed tank']],
    ['fsv', 'Fuel Servicing Truck', ['Service vehicle inspection card & inspection date', 'Filter change date placarded', 'Fire extinguisher(s) inspected', 'Spare set of filters', 'HAZMAT markings and placards', 'Bonding cables', 'Fuel quality control logs', 'Spill containment kit / absorbent materials', 'SPCC plan on board (if required)', 'Rapid refueling plan on board', 'Fire shelter & training documentation', 'Fuel sample jars', 'Fuel port locking devices', 'Beginning odometer recorded']],
    ['crew', 'Crew & Cards (PIC/SIC/Mech/Fueler)', ['PIC — Helicopter Pilot Qualification Card current', 'SIC / Relief Pilot — qualification card current', 'PIC / SIC — last day off recorded', 'Mechanic — name & card expiration recorded', 'Mechanic — logbook & inspection program up-to-date', 'Turbine engine trend analysis (HCM-5) on board', 'Power check completed / documented / satisfactory', 'Fueler / FSV driver — name & qualifications', '14 CFR 133 / 135 / 137 certificates available', 'Complete awarded contract with aircraft', 'SMS manual available']],
    ['support', 'Trailer / Support Equipment', ['Support trailer condition & registration', 'Tie-downs, chocks & grounding equipment', 'Tooling & spare parts inventory', 'Ground support PPE', 'Communications / radio kit', 'Crew transport vehicle']]
  ];
  function preuseRec() {
    var s = store(), b = base(), key = b.id + '|' + (b.ship.tail || '');
    if (!s.preuse[key]) s.preuse[key] = { items: {}, remarks: {}, inspector: '', vendor: '', signedAt: '', hobbsStart: '', hobbsArrive: '' };
    return s.preuse[key];
  }
  function preuseStats() {
    var r = preuseRec(), total = 0, done = 0, fail = 0;
    PREUSE.forEach(function (sec) { sec[2].forEach(function (lbl, i) { total++; var v = r.items[sec[0] + '.' + i]; if (v) done++; if (v === 'Fail') fail++; }); });
    return { total: total, done: done, fail: fail, complete: done === total && !!r.signedAt };
  }
  function billingRec() {
    var s = store(), b = base(), key = b.id + '|' + todayISO();
    if (!s.billing[key]) s.billing[key] = { date: todayISO(), availRate: '', flightHrs: '', flightRate: '', extHrs: '', extRate: '', miles: '', mileRate: '', travel: '', lodging: '', perDiem: '', other: '', pulledFrom: '', hmgbSign: '', operatorSign: '' };
    return s.billing[key];
  }
  function billingCalc(r) {
    var avail = num(r.availRate), flight = num(r.flightHrs) * num(r.flightRate), ext = num(r.extHrs) * num(r.extRate), miles = num(r.miles) * num(r.mileRate);
    var exp = num(r.travel) + num(r.lodging) + num(r.perDiem) + num(r.other);
    return { avail: avail, flight: flight, ext: ext, miles: miles, exp: exp, total: avail + flight + ext + miles + exp };
  }
  function todayFlightHrs() {
    try {
      var st = window.HLog && window.HLog.state; if (!st) return 0;
      var t = todayISO(), sum = 0;
      st.entries.forEach(function (e) { if (e.date === t) sum += (+e.totalHrs || 0); });
      return Math.round(sum * 10) / 10;
    } catch (e) { return 0; }
  }
  function renderMatoc() {
    var b = base(), r = preuseRec(), st = preuseStats();
    var h = '<div class="card hcard" id="hmgbPreuseCard"><div class="hmaphead"><h3 class="cardtitle">MATOC Arrival / Pre-Use Check-In</h3><span class="hbadge ' + (st.complete ? 'hokbg' : '') + '" id="hmgbPreuseBadge">' + (st.complete ? '✓ PRE-USE COMPLETE' : st.done + ' / ' + st.total + ' checked') + '</span></div>';
    h += '<p class="muted small">USFS MATOC B.11 Inspection and Acceptance · Attachment 12 Helicopter and Fuel Service Truck Pre-Use Checklist · Attachment 6 Fuel Servicing Equipment Requirements.</p>';
    h += '<div class="hshiprec" id="hmgbMatocCrew"><strong>Ship:</strong> ' + esc(b.ship.tail || '—') + ' · ' + esc(b.ship.company || b.company || '—') + ' · ' + esc(b.ship.pad || '—') + (b.crewImportedAt ? ' <span class="hbadge">Crew from QR ' + esc(stamp(b.crewImportedAt)) + '</span>' : '') +
      '<div class="hcrewmini">' + CREW_SLOTS.map(function (c) { var p = b.crew[c[0]] || {}; return '<span><b>' + c[1] + ':</b> ' + esc(p.name || '—') + '</span>'; }).join('') + '</div></div>';
    h += '<div class="hgrid2"><label class="hfield"><span>Start Hobbs</span><input type="text" inputmode="decimal" data-path="P.hobbsStart" value="' + attr(r.hobbsStart) + '"></label><label class="hfield"><span>Arrive Hobbs</span><input type="text" inputmode="decimal" data-path="P.hobbsArrive" value="' + attr(r.hobbsArrive) + '"></label></div>';
    h += '<div class="hsubpills hpresecs" role="tablist">' + PREUSE.map(function (sec) {
      var d = 0; sec[2].forEach(function (l, i) { if (r.items[sec[0] + '.' + i]) d++; });
      return '<button type="button" class="hsubpill' + (ui.preuseSec === sec[0] ? ' active' : '') + '" data-act="preSec" data-sec="' + sec[0] + '">' + esc(sec[1]) + ' <small>' + d + '/' + sec[2].length + '</small></button>';
    }).join('') + '</div>';
    var sec = PREUSE.filter(function (x) { return x[0] === ui.preuseSec; })[0] || PREUSE[0];
    h += '<div id="hmgbPreuseList" class="hprelist">';
    sec[2].forEach(function (lbl, i) {
      var k = sec[0] + '.' + i, v = r.items[k] || '';
      h += '<div class="hprerow" data-k="' + k + '"><div class="hprelbl">' + esc(lbl) + '</div><div class="hprebtns">' + ['Pass', 'Fail', 'N/A'].map(function (o) { return '<button type="button" class="hprebtn' + (v === o ? ' sel-' + o.replace('/', '') : '') + '" data-act="preItem" data-k="' + k + '" data-v="' + o + '">' + o + '</button>'; }).join('') + '</div>' +
        '<input type="text" class="hprerem" data-path="P.remarks.' + k + '" value="' + attr(r.remarks[k] || '') + '" placeholder="Remarks"></div>';
    });
    h += '</div>';
    h += '<div class="hgrid2"><label class="hfield"><span>Government Inspector (HEBM / HMGB) sign-off</span><input type="text" data-path="P.inspector" value="' + attr(r.inspector) + '" placeholder="Print name"></label>' +
      '<label class="hfield"><span>Vendor Representative</span><input type="text" data-path="P.vendor" value="' + attr(r.vendor) + '" placeholder="Print name"></label></div>';
    h += '<div class="hbtnrow"><button type="button" class="btn primary" data-act="preSign" id="hmgbPreSign">' + (r.signedAt ? 'Signed ' + esc(stamp(r.signedAt)) : 'Sign Off Pre-Use') + '</button></div>';
    if (st.fail) h += '<div class="herr" id="hmgbPreuseFail">' + st.fail + ' item(s) marked Fail — document in remarks.</div>';
    h += '</div>';

    // billing
    var br = billingRec(), c = billingCalc(br);
    h += '<div class="card hcard" id="hmgbBillingCard"><h3 class="cardtitle">MATOC Daily Contract &amp; Billing Worksheet</h3>';
    h += '<p class="muted small">C.15 Availability · C.16 Extended Standby · C.17 Flight · C.18 Fuel Servicing Vehicle Mileage · C.23 Overnight Allowance · C.25 Miscellaneous — IBS / AMD-23 ready. Date: ' + esc(br.date) + '</p>';
    h += '<label class="hfield"><span>Daily Availability Rate (C.15)</span><input type="number" inputmode="decimal" data-path="R.availRate" data-bill="1" value="' + attr(br.availRate) + '" placeholder="$"></label>';
    h += '<div class="hgrid2"><label class="hfield"><span>Flight Time Hours (C.17)</span><input type="number" inputmode="decimal" step="0.1" id="hmgbBillFlightHrs" data-path="R.flightHrs" data-bill="1" value="' + attr(br.flightHrs) + '"></label>' +
      '<label class="hfield"><span>Flight Hourly Rate</span><input type="number" inputmode="decimal" data-path="R.flightRate" data-bill="1" value="' + attr(br.flightRate) + '" placeholder="$"></label></div>';
    h += '<div class="hbtnrow"><button type="button" class="btn" data-act="pullDuty" id="hmgbPullDuty">Pull Today\'s Flight Time from Logbook / Duty Day</button></div><div class="muted small" id="hmgbPulledFrom">' + esc(br.pulledFrom) + '</div>';
    h += '<div class="hgrid2"><label class="hfield"><span>Extended Standby Hours (C.16)</span><input type="number" inputmode="decimal" step="0.1" data-path="R.extHrs" data-bill="1" value="' + attr(br.extHrs) + '"></label>' +
      '<label class="hfield"><span>Extended Standby Hourly Rate</span><input type="number" inputmode="decimal" data-path="R.extRate" data-bill="1" value="' + attr(br.extRate) + '"></label></div>';
    h += '<div class="hgrid2"><label class="hfield"><span>Fuel / Service Truck Miles (C.18)</span><input type="number" inputmode="decimal" data-path="R.miles" data-bill="1" value="' + attr(br.miles) + '"></label>' +
      '<label class="hfield"><span>Mileage Rate</span><input type="number" inputmode="decimal" step="0.01" data-path="R.mileRate" data-bill="1" value="' + attr(br.mileRate) + '"></label></div>';
    h += '<div class="hgrid2"><label class="hfield"><span>Travel (C.25)</span><input type="number" inputmode="decimal" data-path="R.travel" data-bill="1" value="' + attr(br.travel) + '"></label>' +
      '<label class="hfield"><span>Lodging (C.23)</span><input type="number" inputmode="decimal" data-path="R.lodging" data-bill="1" value="' + attr(br.lodging) + '"></label>' +
      '<label class="hfield"><span>Per Diem (C.23)</span><input type="number" inputmode="decimal" data-path="R.perDiem" data-bill="1" value="' + attr(br.perDiem) + '"></label>' +
      '<label class="hfield"><span>Other / Misc (C.25)</span><input type="number" inputmode="decimal" data-path="R.other" data-bill="1" value="' + attr(br.other) + '"></label></div>';
    h += '<div class="hbillsum" id="hmgbBillSummary">' + billSummaryHtml(br) + '</div>';
    h += '<div class="hgrid2"><label class="hfield"><span>HMGB Sign-off</span><input type="text" data-path="R.hmgbSign" value="' + attr(br.hmgbSign) + '"></label><label class="hfield"><span>Operator Sign-off</span><input type="text" data-path="R.operatorSign" value="' + attr(br.operatorSign) + '"></label></div>';
    h += '<div class="hbtnrow"><button type="button" class="btn primary" data-act="billCsv" id="hmgbBillCsv">Export CSV Summary</button><button type="button" class="btn" data-act="billCopy" id="hmgbBillCopy">Copy Summary</button></div>';
    h += '<textarea id="hmgbBillCsvText" data-no-upper="1" class="hexport' + (ui.billCsv ? '' : ' hidden') + '" rows="4" readonly>' + esc(ui.billCsv || '') + '</textarea></div>';
    return h;
  }
  function billSummaryHtml(br) {
    var c = billingCalc(br);
    return '<div><span>Availability (C.15)</span><b>' + money(c.avail) + '</b></div><div><span>Flight ' + esc(br.flightHrs || 0) + ' hr (C.17)</span><b>' + money(c.flight) + '</b></div>' +
      '<div><span>Extended Standby (C.16)</span><b>' + money(c.ext) + '</b></div><div><span>Service Truck Mileage (C.18)</span><b>' + money(c.miles) + '</b></div>' +
      '<div><span>Travel / Lodging / Per Diem / Misc</span><b>' + money(c.exp) + '</b></div><div class="hbilltotal"><span>Daily Total</span><b id="hmgbBillTotal">' + money(c.total) + '</b></div>';
  }
  function billingCsv() {
    var b = base(), br = billingRec(), c = billingCalc(br);
    var rows = [['Fire Bug MATOC Daily Contract & Billing Worksheet (C.15-C.25)'], ['Date', br.date], ['Base', b.name], ['Tail #', b.ship.tail], ['Company', b.ship.company || b.company],
      ['Line', 'Qty', 'Rate', 'Amount'],
      ['Daily Availability (C.15)', '1', br.availRate, c.avail.toFixed(2)],
      ['Flight Time (C.17)', br.flightHrs, br.flightRate, c.flight.toFixed(2)],
      ['Extended Standby (C.16)', br.extHrs, br.extRate, c.ext.toFixed(2)],
      ['Fuel Servicing Vehicle Mileage (C.18)', br.miles, br.mileRate, c.miles.toFixed(2)],
      ['Travel (C.25)', '', '', num(br.travel).toFixed(2)], ['Lodging (C.23)', '', '', num(br.lodging).toFixed(2)], ['Per Diem (C.23)', '', '', num(br.perDiem).toFixed(2)], ['Other / Misc (C.25)', '', '', num(br.other).toFixed(2)],
      ['Daily Total', '', '', c.total.toFixed(2)], ['HMGB Sign-off', br.hmgbSign], ['Operator Sign-off', br.operatorSign]];
    return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }
  function billingText() {
    var b = base(), br = billingRec(), c = billingCalc(br);
    return 'Fire Bug MATOC Daily Billing — ' + br.date + ' — ' + b.name + ' — ' + (b.ship.tail || '') + '\nAvailability: ' + money(c.avail) + '\nFlight: ' + money(c.flight) + '\nExtended Standby: ' + money(c.ext) + '\nService Truck Mileage: ' + money(c.miles) + '\nTravel/Lodging/Per Diem/Misc: ' + money(c.exp) + '\nDaily Total: ' + money(c.total);
  }

  // ---------------- path resolver incl. preuse/billing ----------------
  function resolveRoot(path) {
    var parts = path.split('.');
    var root;
    if (parts[0] === 'P') root = preuseRec();
    else if (parts[0] === 'R') root = billingRec();
    else if (parts[0] === 'S') root = store();
    else if (parts[0] === 'B') root = base();
    else if (parts[0] === 'F') root = fire();
    var cur = root;
    for (var i = 1; i < parts.length - 1 && cur; i++) cur = cur[parts[i]];
    return { obj: cur, key: parts[parts.length - 1] };
  }

  // ---------------- events ----------------
  var bound = false;
  function init() {
    var root = $('hmgbRoot');
    if (!root || bound) return;
    bound = true;
    store();
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', onInput);
    root.addEventListener('pointerdown', onPointerDown);
    root.addEventListener('pointermove', onPointerMove);
    root.addEventListener('pointerup', onPointerUp);
    root.addEventListener('click', function (ev) { var el = ev.target.closest && ev.target.closest('#hmgbMap .hitem'); if (!el || drag) return; if (ui.suppressClick) return; if (ui.selectedItem === el.dataset.item && document.getElementById('hmgbEditor')) return; ui.selectedItem = el.dataset.item; ui.mapZoom = false; render(); });
    root.addEventListener('pointercancel', function () { drag = null; });
  }
  function onInput(ev) {
    var t = ev.target;
    if (t.id === 'hmgbBaseSearch') {
      ui.baseSearch = t.value;
      var box = $('hmgbBaseResults'); if (box) box.innerHTML = baseResultsHtml();
      return;
    }
    if (t.id === 'hmgbImportText') { ui.importText = t.value; return; }
    if (t.id === 'hmgbNarrText') { if (!canLayoutEdit()) return; base().layout.narrative = t.value; persist(); return; }
    if (t.dataset && t.dataset.bill && t.dataset.path) {
      var r = resolveRoot(t.dataset.path); if (r.obj) r.obj[r.key] = t.value; persist();
      var sum = $('hmgbBillSummary'); if (sum) sum.innerHTML = billSummaryHtml(billingRec());
    }
  }
  function onChange(ev) {
    var t = ev.target;
    if (t.id === 'hmgbConsent') { store().consent = t.checked; if (t.checked) store().consentAt = nowISO(); persist(); render(); return; }
    if (t.id === 'hmgbBgUpload' && t.files && t.files[0]) { if (!canLayoutEdit()) { toast('Layout edits need the Manager Access QR'); return; } readImage(t.files[0], 1600, function (d) { base().layout.bg = d; persist(); render(); toast('Overhead photo set as map background'); }); return; }
    if (t.dataset && t.dataset.pinphoto !== undefined && t.files && t.files[0]) { if (!canMemberEdit()) { toast('Scan the Briefing QR to add photos'); return; } var f = fire(), p = f.pins[+t.dataset.pinphoto]; readImage(t.files[0], 900, function (d) { p.photo = d; f.photos.push({ id: uid('ph'), data: d, caption: p.name, ts: nowISO() }); persist(); render(); toast('Dip site photo added'); }); return; }
    if (t.id === 'hmgbFeedUpload' && t.files && t.files[0]) { if (!canMemberEdit()) { toast('Scan the Briefing QR to add photos'); return; } var ff = fire(); readImage(t.files[0], 900, function (d) { ff.photos.push({ id: uid('ph'), data: d, caption: '', ts: nowISO(), by: opHandle() }); audit('photo-upload', ff.name); persist(); render(); }); return; }
    if (t.id === 'hmgbAddKind') { ui.addKind = t.value; return; }
    if (t.id === 'hmgbPinType') { ui.pinType = t.value; return; }
    if (t.id === 'hmgbPrivacy') { store().privacy = t.checked; persist(); render(); return; }
    if (t.id === 'hmgbBaseWide') { store().baseWidePreview = t.checked; persist(); render(); return; }
    if (t.dataset && t.dataset.path) {
      var rr = resolveRoot(t.dataset.path);
      if (/^B\.layout/.test(t.dataset.path) && !canLayoutEdit()) { toast('Layout edits need the Manager Access QR'); render(); return; }
      if (/^F\.comms\.rows/.test(t.dataset.path) && !canCommsEdit()) { toast('Official frequencies: Manager Access QR + HEBM / HMGB / ATGS role required'); render(); return; }
      if (/^(B\.crew|B\.managers)/.test(t.dataset.path) && !store().consent) { toast('Check \u201cI Read & Understand\u201d first'); render(); return; }
      if (rr.obj) {
        var v = t.value;
        if (/\.(lat|lon|w|h)$/.test(t.dataset.path) && t.dataset.path.indexOf('layout.items') >= 0) v = v === '' ? null : (isFinite(parseFloat(v)) ? parseFloat(v) : null);
        rr.obj[rr.key] = v;
      }
      if (/^F\.comms\.rows/.test(t.dataset.path)) { touchComms(fire()); audit('official-comms-edit', fire().name); }
      if (/^B\.layout/.test(t.dataset.path)) base().layoutLog.push({ handle: opHandle(), at: nowISO() });
      persist();
      if (t.dataset.rerender || /^B\.layout\.items/.test(t.dataset.path) || /^F\.comms/.test(t.dataset.path) || /^B\.managers|^B\.crew/.test(t.dataset.path)) {
        var id = t.id, pos = t.selectionStart;
        render();
        if (id && $(id)) { try { $(id).focus(); } catch (e) {} }
      }
    }
  }
  function onClick(ev) {
    var t = ev.target;
    var sub = t.closest('[data-hsub]');
    if (sub) { store().sub = sub.dataset.hsub; persist(); render(); window.scrollTo(0, 0); return; }
    var itemEl = t.closest('#hmgbMap .hitem');
    if (itemEl) { if (ui.suppressClick) return; return; } // selection handled on pointerup
    var a = t.closest('[data-act]');
    if (!a) return;
    var act = a.dataset.act, s = store(), b = base(), f = fire();
    if (act === 'loadKsmn') { s.activeBaseId = 'KSMN'; persist(); render(); toast('Salmon Helibase (KSMN) showcase loaded'); }
    else if (act === 'pickBase') {
      var ap = window.HLog.airportByIcao(a.dataset.code);
      if (ap) { assignBase(newBaseRecord({ id: ap.icao, code: ap.icao, name: ap.name + (ap.city ? ' · ' + ap.city : ''), kind: badge(ap), lat: ap.lat, lon: ap.lon })); ui.baseSearch = ''; toast('Assigned base: ' + ap.name); }
    }
    else if (act === 'customLz') {
      var nm = prompt('Custom off-airport LZ / helibase name:');
      if (nm && nm.trim()) { assignBase(newBaseRecord({ id: 'LZ:' + nm.trim(), code: 'LZ', name: nm.trim() + ' (Off-Airport LZ)', kind: 'Off-Airport LZ' }), true); }
    }
    else if (act === 'switchBase') { s.activeBaseId = a.dataset.id; ui.selectedItem = null; persist(); render(); }
    else if (act === 'addExtra') { b.managers.extras.push({ name: '', cell: '', email: '', slot: 'Trainee / Additional Manager' }); persist(); render(); }
    else if (act === 'rmExtra') { b.managers.extras.splice(+a.dataset.i, 1); persist(); render(); }
    else if (act === 'copyBaseQr') copyText(baseQrPayload(), 'Briefing QR payload copied');
    else if (act === 'copyMgrQr') copyText(managerQrPayload(), 'Manager key payload copied');
    else if (act === 'releasePurge') {
      var pb = base();
      CREW_SLOTS.forEach(function (c) { pb.crew[c[0]] = person(); });
      pb.managers.hebm = person(); pb.managers.hmgb = person(); pb.managers.extras = [];
      pb.crewImportedAt = '';
      s.myName = ''; s.consent = false; s.purgedAt = nowISO();
      (s.audit || []).forEach(function (x) { x.privateName = ''; });
      audit('personal-info-purged', pb.id);
      persist(); render(); toast('Personal contact info deleted from this incident');
    }
    else if (act === 'copyCrewQr') copyText(crewQrPayload(), 'Ship crew QR payload copied');
    else if (act === 'importQr') importQr(($('hmgbImportText') || {}).value || '');
    else if (act === 'confirmJoin') confirmJoin(($('hmgbJoinRole') || {}).value);
    else if (act === 'cancelJoin') { ui.pendingJoin = null; render(); }
    else if (act === 'resetLayout') { if (!canLayoutEdit()) { toast('Layout edits need the Manager Access QR'); return; } b.layout = demoLayout(); ui.selectedItem = null; persist(); render(); toast('KSMN demo layout reset'); }
    else if (act === 'clearBg') { if (!canLayoutEdit()) return; b.layout.bg = ''; persist(); render(); }
    else if (act === 'addItem') { if (!canLayoutEdit()) { toast('Layout edits need the Manager Access QR'); return; }
      var k = ui.addKind, n = b.layout.items.filter(function (x) { return x.kind === k; }).length + 1;
      var lbl = k === 'pad' ? 'Pad ' + n : KIND_LABEL[k] + (n > 1 ? ' ' + n : '');
      var it = item(k, lbl, 40, 40, k === 'pad' ? { pad: String(n) } : {});
      b.layout.items.push(it); ui.selectedItem = it.id; persist(); render();
    }
    else if (act === 'delItem') { if (!canLayoutEdit()) return; b.layout.items = b.layout.items.filter(function (x) { return x.id !== ui.selectedItem; }); ui.selectedItem = null; persist(); render(); }
    else if (act === 'toggleNarr') { ui.narrEdit = !ui.narrEdit; render(); }
    else if (act === 'narrLink') {
      var found = findItemByLabel(a.dataset.label);
      if (!found) { toast('No box named “' + a.dataset.label + '” on this map'); return; }
      selectItem(found.id, true);
    }
    else if (act === 'copyLL') copyText(a.dataset.ll, 'Coordinates copied');
    else if (act === 'switchFire') { b.activeFireId = a.dataset.id; ui.exportText = ''; persist(); render(); }
    else if (act === 'addFire') { if (!canMemberEdit()) { toast('Scan this base\u2019s Briefing QR to add a fire'); return; }
      var fn = prompt('Fire name:');
      if (fn && fn.trim()) { var nf = { id: uid('fire'), name: fn.trim(), pins: [], messages: [], photos: [], comms: { rows: defaultCommsRows(), updatedBy: '', updatedAt: '' }, scratch: {} }; b.fires.push(nf); b.activeFireId = nf.id; persist(); render(); }
    }
    else if (act === 'addPin') {
      if (!f) return;
      if (!canMemberEdit()) { toast('Scan this base\u2019s Briefing QR to add pins'); return; }
      var pn = ($('hmgbPinName').value || '').trim(), pc = ($('hmgbPinCoord').value || '').trim();
      if (!pn) { toast('Enter a pin name'); return; }
      var co = parseCoord(pc);
      if (pc && !co) { toast('Could not read coordinates — try 45.3012, -114.4521'); return; }
      var np = pin(ui.pinType, pn, co ? co.lat : null, co ? co.lon : null, '');
      if (!co && pc) np.coordText = pc;
      np.by = opHandle(); f.pins.push(np); audit('pin-add', np.name); persist(); render();
    }
    else if (act === 'delPin') { if (!canMemberEdit()) { toast('Scan this base\u2019s Briefing QR to edit pins'); return; } f.pins.splice(+a.dataset.i, 1); persist(); render(); }
    else if (act === 'copyPin') { var cp = f.pins[+a.dataset.i]; copyText((+cp.lat).toFixed(5) + ', ' + (+cp.lon).toFixed(5), 'Coordinates copied'); }
    else if (act === 'pinKml') { var kp = f.pins[+a.dataset.i]; ui.exportText = kmlFor(kp.name, [kp]); download(safeName(kp.name) + '.kml', ui.exportText, 'application/vnd.google-earth.kml+xml'); render(); }
    else if (act === 'pinGpx') { var gp = f.pins[+a.dataset.i]; ui.exportText = gpxFor(gp.name, [gp]); download(safeName(gp.name) + '.gpx', ui.exportText, 'application/gpx+xml'); render(); }
    else if (act === 'fireKml') { ui.exportText = kmlFor(f.name, f.pins); download(safeName(f.name) + '.kml', ui.exportText, 'application/vnd.google-earth.kml+xml'); render(); }
    else if (act === 'fireGpx') { ui.exportText = gpxFor(f.name, f.pins); download(safeName(f.name) + '.gpx', ui.exportText, 'application/gpx+xml'); render(); }
    else if (act === 'postMsg') {
      var mt = ($('hmgbMsgText').value || '').trim(); if (!mt) return;
      if (!canMemberEdit()) { toast('Scan this base\u2019s Briefing QR to post'); return; }
      f.messages.push({ id: uid('msg'), author: opHandle(), role: s.role, text: mt, ts: nowISO() }); audit('message-post', f.name); persist(); render();
    }
    else if (act === 'delFeed') { f.photos.splice(+a.dataset.i, 1); persist(); render(); }
    else if (act === 'bandFilter') { ui.bandFilter = a.dataset.v; render(); }
    else if (act === 'addComm') { if (!canCommsEdit()) { toast('Official frequencies: Manager Access QR + HEBM / HMGB / ATGS role required'); return; } if (!isManager(s.role)) { toast('Only HEBM / HMGB / ATGS can edit the official sheet'); return; } f.comms.rows.push(commsRow('New Channel', '', '', '', '', 'N', 'Analog', ui.bandFilter === 'VHF-AM' ? 'VHF-AM' : 'TDFM FM')); touchComms(f); persist(); render(); }
    else if (act === 'delComm') {
      if (a.dataset.scope === 'scratch') scratchRows(f).rows.splice(+a.dataset.i, 1);
      else { if (!canCommsEdit()) return; f.comms.rows.splice(+a.dataset.i, 1); touchComms(f); audit('official-comms-edit', f.name); }
      persist(); render();
    }
    else if (act === 'copyOfficial') { var sc = scratchRows(f); sc.rows = JSON.parse(JSON.stringify(f.comms.rows)).map(function (r) { r.id = uid('ch'); return r; }); sc.copiedAt = nowISO(); persist(); render(); toast('Copied official sheet to your private scratchpad'); }
    else if (act === 'addScratch') { scratchRows(f).rows.push(commsRow('')); persist(); render(); }
    else if (act === 'preSec') { ui.preuseSec = a.dataset.sec; render(); }
    else if (act === 'preItem') { var pr = preuseRec(); pr.items[a.dataset.k] = pr.items[a.dataset.k] === a.dataset.v ? '' : a.dataset.v; persist(); render(); }
    else if (act === 'preSign') { var ps = preuseRec(); if (!ps.inspector) { toast('Enter inspector name first'); return; } ps.signedAt = nowISO(); persist(); render(); }
    else if (act === 'pullDuty') { var br = billingRec(); var hrs = todayFlightHrs(); br.flightHrs = String(hrs); br.pulledFrom = 'Pulled ' + hrs.toFixed(1) + ' hr logged today (' + todayISO() + ')'; persist(); render(); }
    else if (act === 'billCsv') { ui.billCsv = billingCsv(); download('fire-bug-matoc-billing-' + todayISO() + '.csv', ui.billCsv, 'text/csv;charset=utf-8'); render(); }
    else if (act === 'billCopy') { copyText(billingText(), 'Billing summary copied'); }
  }

  // v36.4: Cockpit Frequency Card sync with Helibase / Incident Comms
  function activeComms() {
    var b = base(); var f = fire();
    var rows = f && f.comms && Array.isArray(f.comms.rows) ? f.comms.rows : [];
    return { baseId: b ? b.id : '', fireId: f ? f.id : '', baseName: b ? b.name : '', fireName: f ? f.name : '', rows: JSON.parse(JSON.stringify(rows)), updatedAt: f && f.comms ? f.comms.updatedAt : '' };
  }
  function savePilotComms(rows) {
    var f = fire(); if (!f) return false;
    var sc = scratchRows(f);
    sc.rows = JSON.parse(JSON.stringify(rows || []));
    sc.copiedAt = nowISO();
    persist();
    return true;
  }

  window.FBHmgb = {
    persist: persist, newBaseRecord: newBaseRecord, // v36.6: cloud hydration hooks
    init: init, activeComms: activeComms, savePilotComms: savePilotComms, render: render, store: store, parseQrPayload: parseQrPayload, baseQrPayload: baseQrPayload, crewQrPayload: crewQrPayload,
    importQr: importQr, managerQrPayload: managerQrPayload, accessLevel: accessLevel, opHandle: opHandle, kmlFor: kmlFor, gpxFor: gpxFor, billingCalc: billingCalc, billingCsv: billingCsv, preuseStats: preuseStats, findItemByLabel: findItemByLabel
  };
})();
