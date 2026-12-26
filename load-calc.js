/* Fire Bug v37.3 — Digital Interagency Helicopter Load Calculation
 * USFS/OAS Attachment 11 — OAS-67 / FS 5700-17 (11/03).
 *
 * SAFETY: Fire Bug never computes, guesses or looks up hover-ceiling performance.
 * The pilot enters Computed Gross Weight (Line 7b) for HIGE / HOGE / HOGE-J straight
 * from the approved Rotorcraft Flight Manual / RFM Supplement (e.g. BLR FastFin RFMS).
 * This module only does the form's arithmetic on the numbers the pilot enters.
 *
 * Official line numbering (Attachment 11):
 *   1 Departure PA/OAT · 2 Destination PA/OAT · 3 Equipped Wt · 4 Flight Crew Wt ·
 *   5 Fuel Wt (gal x lb/gal, rounded up) · 6 Operating Wt (3+4+5) ·
 *   7a Performance Ref · 7b Computed Gross Wt · 8 Wt Reduction · 9 Adjusted Wt (7b-8) ·
 *   10 Gross Wt Limit · 11 Selected Wt (lowest of 9 or 10) · 12 Operating Wt (from 6) ·
 *   13 Allowable Payload (11-12) · 14 Passengers/Cargo (bucket & longline) ·
 *   15 Actual Payload.  Actual Allowable Payload (HOGE-J) = Line 13 HOGE-J − bucket/longline.
 */
(function () {
  'use strict';

  var IS_DEMO = new URLSearchParams(location.search).get('demo') === '1';
  function lsKey(k) { return IS_DEMO ? 'demo.' + k : k; }
  function load(k, fb) { try { var v = localStorage.getItem(lsKey(k)); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } }
  function save(k, v) { try { localStorage.setItem(lsKey(k), JSON.stringify(v)); return true; } catch (e) { toast('Could not save on this device'); return false; } }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(m) { var t = $('toast'), tm = $('toastMsg'); if (!t || !tm) return; tm.textContent = m; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 2800); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function nowISO() { return new Date().toISOString(); }
  function uid() { return 'LC-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase(); }
  function stamp(iso) { if (!iso) return ''; try { var d = new Date(iso); return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function numOrNull(v) {
    if (v === '' || v === null || v === undefined) return null;
    var n = parseFloat(String(v).replace(/,/g, ''));
    return isFinite(n) ? n : null;
  }
  function fmtLb(n) { return n === null || n === undefined ? '—' : Math.round(n).toLocaleString('en-US'); }
  function fmtNum(n) { return n === null || n === undefined ? '' : String(n); }

  var LC_LS = 'hlog.loadcalc.v371';
  var BRIEF_LS = 'hlog.loadcalcbrief.v371';
  var CK_LS = 'hlog.opsChecklist.v1';
  var COLS = ['hige', 'hoge', 'hogej'];
  var COL_LABEL = { hige: 'HIGE', hoge: 'HOGE', hogej: 'HOGE-J' };
  var SAFETY_NOTE = 'Pilot must verify Computed Gross Weight from the approved Rotorcraft Flight Manual / RFM Supplement.';

  // ---------------- store ----------------
  function store() {
    var s = load(LC_LS, null);
    if (!s || typeof s !== 'object') s = {};
    if (!Array.isArray(s.cards)) s.cards = [];
    if (!s.working || typeof s.working !== 'object') s.working = {};
    return s;
  }
  function saveStore(s) { save(LC_LS, s); }
  function brief() { var b = load(BRIEF_LS, null); return b && typeof b === 'object' ? b : null; }

  function blankCard(tail) {
    return {
      id: uid(), tail: tail || '', date: todayISO(), time: '', model: '', incident: '', pilots: '', mission: '',
      depName: '', depPA: '', depOAT: '', destName: '', destPA: '', destOAT: '', restrictive: '',
      equipped: '', picWt: '', sicWt: '', crewWt: '',
      fuelMode: 'gal', fuelGal: '', fuelLbGal: '7.0', fuelLbsDirect: '',
      ref: { hige: '', hoge: '', hogej: '' },
      cgw: { hige: '', hoge: '', hogej: '' },
      wtRed: { hige: '', hoge: '', hogej: '' },
      gwLim: { hige: '', hoge: '', hogej: '' },
      gwLimRef: '',
      l14: { hige: '', hoge: '', hogej: '' },
      l14Note: '',
      hazmat: '',
      status: 'draft',
      picSig: null, hmgbSig: null,
      carriedFrom: '', createdAt: nowISO(), updatedAt: nowISO()
    };
  }

  // ---------------- aircraft context ----------------
  function activeTail() {
    var sel = $('opsTail');
    if (sel) {
      var v = sel.value;
      if (v === '__new') { var ni = $('opsNewTailInput'); v = ni ? ni.value : ''; }
      if (v) return String(v).trim().toUpperCase();
    }
    var lt = load('hlog.lastTail.v1', '');
    return lt ? String(lt).trim().toUpperCase() : '';
  }
  function activeModel(tail) {
    var fleet = window.FireBugCrew && window.FireBugCrew.COMPANY_FLEET;
    if (fleet && tail) {
      for (var i = 0; i < fleet.length; i++) if (String(fleet[i].tail).toUpperCase() === tail) return fleet[i].variant || fleet[i].type || '';
    }
    var t = $('opsType');
    if (t && t.value && t.value !== '__custom') return t.value;
    return '';
  }
  function activeBaseName() {
    var b = load('hlog.hmgb.v36', null);
    try {
      if (b && b.bases) {
        var base = b.bases[b.activeBaseId] || null;
        if (!base) { var k = Object.keys(b.bases)[0]; base = k ? b.bases[k] : null; }
        if (base && base.name) return base.name;
      }
      if (b && b.base && b.base.name) return b.base.name;
    } catch (e) {}
    return '';
  }
  function personaName() {
    try {
      if (window.FireBugCrew && window.FireBugCrew.activePersona) {
        var p = window.FireBugCrew.activePersona();
        if (p && p.name) return p.name;
      }
    } catch (e) {}
    var prof = load('hlog.sb.profile.v1', {});
    return prof.handle || '';
  }

  // ---------------- math (form arithmetic only) ----------------
  function crewTotal(c) {
    var a = numOrNull(c.picWt), b = numOrNull(c.sicWt), d = numOrNull(c.crewWt);
    if (a === null && b === null && d === null) return null;
    return (a || 0) + (b || 0) + (d || 0);
  }
  function fuelWeight(c) {
    if (c.fuelMode === 'lbs') return numOrNull(c.fuelLbsDirect);
    var g = numOrNull(c.fuelGal), f = numOrNull(c.fuelLbGal);
    if (g === null) return null;
    if (f === null) f = 7.0;
    // Attachment 11 item 5: gallons x lb/gal, rounded UP to the next whole number.
    return Math.ceil(g * f - 1e-9);
  }
  function operatingWeight(c) {
    var e = numOrNull(c.equipped), cr = crewTotal(c), fu = fuelWeight(c);
    if (e === null && cr === null && fu === null) return null;
    return (e || 0) + (cr || 0) + (fu || 0);
  }
  function calc(c) {
    var op = operatingWeight(c);
    var out = { crew: crewTotal(c), fuel: fuelWeight(c), operating: op, cols: {} };
    COLS.forEach(function (k) {
      var cgw = numOrNull(c.cgw[k]);
      var red = numOrNull(c.wtRed[k]);
      var lim = numOrNull(c.gwLim[k]);
      var adj = cgw === null ? null : cgw - (red || 0);
      var sel = null, selFrom = '';
      if (adj !== null && lim !== null) { sel = Math.min(adj, lim); selFrom = lim < adj ? '10' : '9'; }
      else if (adj !== null) { sel = adj; selFrom = '9'; }
      else if (lim !== null) { sel = lim; selFrom = '10'; }
      var allow = (sel !== null && op !== null) ? sel - op : null;
      var l14 = numOrNull(c.l14[k]);
      var actualAllow = allow === null ? null : allow - (l14 || 0);
      out.cols[k] = { cgw: cgw, red: red, adj: adj, lim: lim, sel: sel, selFrom: selFrom, operating: op, allow: allow, l14: l14, actualAllow: actualAllow };
    });
    return out;
  }

  // ---------------- working card ----------------
  var currentTail = '';
  var expanded = false;

  function lastSavedForTail(s, tail, excludeId) {
    var best = null;
    s.cards.forEach(function (c) {
      if (c.tail !== tail || c.id === excludeId) return;
      if (!best || String(c.updatedAt) > String(best.updatedAt)) best = c;
    });
    return best;
  }

  var CARRY_FIELDS = ['model', 'incident', 'pilots', 'mission', 'depName', 'destName', 'equipped', 'picWt', 'sicWt', 'crewWt', 'fuelMode', 'fuelGal', 'fuelLbGal', 'fuelLbsDirect', 'gwLimRef', 'l14Note'];
  function carryOver(target, src) {
    CARRY_FIELDS.forEach(function (f) { if (src[f] !== undefined && src[f] !== '') target[f] = src[f]; });
    ['ref', 'wtRed', 'gwLim', 'l14'].forEach(function (g) {
      COLS.forEach(function (k) { if (src[g] && src[g][k] !== undefined && src[g][k] !== '') target[g][k] = src[g][k]; });
    });
    // Computed Gross Weight is deliberately NOT carried over: it depends on today's PA/Temp
    // and must be re-read by the pilot from the approved RFM / RFMS.
    target.carriedFrom = src.date || '';
  }

  function applyBriefDefaults(c) {
    var b = brief();
    if (!b) return;
    if (c.depPA === '' && b.depPA !== '' && b.depPA !== undefined) c.depPA = b.depPA;
    if (c.depOAT === '' && b.depOAT !== '' && b.depOAT !== undefined) c.depOAT = b.depOAT;
    if (c.destPA === '' && b.destPA !== '' && b.destPA !== undefined) c.destPA = b.destPA;
    if (c.destOAT === '' && b.destOAT !== '' && b.destOAT !== undefined) c.destOAT = b.destOAT;
  }

  function workingCard(tail) {
    var s = store();
    var c = s.working[tail];
    if (c && c.status === 'draft') {
      var before = JSON.stringify([c.depPA, c.depOAT, c.destPA, c.destOAT]);
      applyBriefDefaults(c);
      if (JSON.stringify([c.depPA, c.depOAT, c.destPA, c.destOAT]) !== before) saveStore(s);
    }
    if (!c) {
      c = blankCard(tail);
      c.model = activeModel(tail);
      c.incident = activeBaseName();
      var prev = lastSavedForTail(s, tail);
      if (prev) carryOver(c, prev);
      if (!c.model) c.model = activeModel(tail);
      applyBriefDefaults(c);
      s.working[tail] = c;
      saveStore(s);
    }
    return c;
  }
  function saveWorking(c) {
    var s = store();
    c.updatedAt = nowISO();
    s.working[c.tail] = c;
    // Keep archive copy in sync if this card is already archived (PIC signed).
    for (var i = 0; i < s.cards.length; i++) if (s.cards[i].id === c.id) s.cards[i] = JSON.parse(JSON.stringify(c));
    saveStore(s);
  }
  function archiveCard(c) {
    var s = store();
    var found = false;
    for (var i = 0; i < s.cards.length; i++) if (s.cards[i].id === c.id) { s.cards[i] = JSON.parse(JSON.stringify(c)); found = true; }
    if (!found) s.cards.push(JSON.parse(JSON.stringify(c)));
    saveStore(s);
  }

  function briefDiffs(c) {
    var b = brief();
    if (!b) return [];
    var diffs = [];
    [['depPA', 'Dep PA'], ['depOAT', 'Dep Temp'], ['destPA', 'Dest PA'], ['destOAT', 'Dest Temp']].forEach(function (f) {
      var bv = numOrNull(b[f[0]]), cv = numOrNull(c[f[0]]);
      if (bv !== null && cv !== null && bv !== cv) diffs.push(f[1]);
    });
    return diffs;
  }

  function statusLabel(c) {
    if (c.status === 'locked') return 'DUAL SIGNED · LOCKED';
    if (c.status === 'pic') return 'PIC SIGNED · SENT TO HMGB';
    return 'DRAFT';
  }
  function isLocked(c) { return c.status === 'locked'; }
  function isPicSigned(c) { return c.status === 'pic' || c.status === 'locked'; }

  // ---------------- v37.2: verified recalculation rules ----------------
  var RULES_HTML = '<details class="lcrules" id="lcRules" open><summary>When a New Load Calc Is Required (USFS / Interagency)</summary>' +
    '<ul>' +
    '<li><strong>Daily:</strong> a load calculation must be completed daily, and it must be signed by <strong>both the pilot and the government representative (HMGB)</strong>.</li>' +
    '<li><strong>Temperature:</strong> new calculation when temperature changes by <strong>&plusmn;5&deg;C</strong>.</li>' +
    '<li><strong>Altitude:</strong> new calculation when elevation / pressure altitude changes by <strong>&plusmn;1,000 ft</strong>.</li>' +
    '<li><strong>Operating weight:</strong> new calculation when the Helicopter Operating Weight changes &mdash; Equipped Weight, flight crew weight, or fuel load.</li>' +
    '<li><strong>Fuel burn:</strong> using extra payload from fuel burned at the same temperature and elevation must be documented on a load calculation or manifest, with the current fuel load from the pilot.</li>' +
    '</ul>' +
    '<div class="lcrulessrc">Sources: 2026 USFS MATOC Attachment 11 (OAS-67 / FS 5700-17) Instructions; MATOC B.4(d)(31) (original signed PIC and manager load calculation required on site); NWCG Standards for Helicopter Operations, PMS 510 (May 2023), Ch. 7 &ldquo;Frequency of Completion&rdquo; and &ldquo;Mutual Responsibility&rdquo;, Exhibit 7.1.</div>' +
    '</details>';

  function todayLockedCard(tail) {
    var s = store(), best = null;
    s.cards.forEach(function (c) {
      if (c.tail !== tail || c.status !== 'locked' || c.date !== todayISO()) return;
      if (!best || String(c.updatedAt) > String(best.updatedAt)) best = c;
    });
    return best;
  }
  function briefExceeds(signed) {
    var b = brief();
    if (!b || !signed) return [];
    var signedAt = (signed.hmgbSig && signed.hmgbSig.at) || signed.updatedAt;
    if (!(b.at && signedAt && String(b.at) > String(signedAt))) return [];
    var hits = [];
    [['depPA', 'Dep PA', 1000, 'ft'], ['destPA', 'Dest/Fire PA', 1000, 'ft'], ['depOAT', 'Dep Temp', 5, '&deg;C'], ['destOAT', 'Dest/Fire Temp', 5, '&deg;C']].forEach(function (f) {
      var bv = numOrNull(b[f[0]]), sv = numOrNull(signed[f[0]]);
      if (bv === null || sv === null) return;
      var d = bv - sv;
      if (Math.abs(d) >= f[2]) hits.push(f[1] + ' ' + sv + ' &rarr; ' + bv + ' (' + (d > 0 ? '+' : '') + Math.round(d) + f[3] + ')');
    });
    return hits;
  }
  function recalcBannerHtml(tail) {
    var signed = todayLockedCard(tail);
    var w = store().working[tail];
    // Already started the updated card from this signed card: don't keep nagging.
    if (w && signed && w.updatedFrom === signed.id) return '';
    var hits = briefExceeds(signed);
    if (!hits.length) return '';
    return '<div class="lcrecalc" id="lcRecalcBanner" role="alert"><strong>New Load Calc Required &mdash; PA/Temp exceeded USFS threshold</strong>' +
      '<div class="small">HMGB brief posted ' + esc(stamp(brief().at)) + ' vs signed card: ' + hits.join(' · ') + '. Rule: &plusmn;1,000 ft or &plusmn;5&deg;C.</div>' +
      '<button type="button" class="btn primary lcwide" data-lc-act="startUpdated">Start Updated Load Calc</button></div>';
  }

  // ---------------- rendering: pilot card ----------------
  function inp(c, field, label, opts) {
    opts = opts || {};
    var ro = isLocked(c) || (isPicSigned(c) && !opts.mgrField) || (opts.mgrField && isLocked(c));
    var type = opts.type || 'text';
    var attrs = ' data-lc="' + field + '"' + (ro ? ' readonly' : '') + (opts.ph ? ' placeholder="' + esc(opts.ph) + '"' : '');
    if (type === 'number') attrs += ' type="text" inputmode="decimal"';
    else if (type === 'date' || type === 'time') attrs += ' type="' + type + '"';
    else attrs += ' type="text"';
    return '<label class="lcfield' + (opts.cls ? ' ' + opts.cls : '') + '"><span>' + label + '</span><input' + attrs + ' value="' + esc(opts.val !== undefined ? opts.val : c[field]) + '"></label>';
  }

  function colInputs(c, group, opts) {
    opts = opts || {};
    return COLS.map(function (k) {
      var ro = isLocked(c) || (isPicSigned(c) && !opts.mgrField);
      return '<td><input type="text" inputmode="decimal" data-lc="' + group + '.' + k + '" aria-label="' + esc(opts.name + ' ' + COL_LABEL[k]) + '" value="' + esc(c[group][k]) + '"' + (ro ? ' readonly' : '') + (opts.ph ? ' placeholder="' + esc(opts.ph) + '"' : '') + '></td>';
    }).join('');
  }
  function colTextInputs(c, group, name) {
    return COLS.map(function (k) {
      var ro = isLocked(c) || isPicSigned(c);
      return '<td><input type="text" data-lc="' + group + '.' + k + '" aria-label="' + esc(name + ' ' + COL_LABEL[k]) + '" value="' + esc(c[group][k]) + '"' + (ro ? ' readonly' : '') + ' placeholder="RFM/RFMS pg"></td>';
    }).join('');
  }
  function colOut(m, key, cls) {
    return COLS.map(function (k) {
      var v = m.cols[k][key];
      return '<td class="lcout ' + (cls || '') + (v !== null && v < 0 ? ' lcneg' : '') + '" data-lc-out="' + key + '.' + k + '">' + fmtLb(v) + '</td>';
    }).join('');
  }

  function sigBlock(c, who) {
    var sig = who === 'pic' ? c.picSig : c.hmgbSig;
    var title = who === 'pic' ? 'PILOT SIGNATURE (PIC)' : 'MGR SIGNATURE (HMGB)';
    var html = '<div class="lcsig" data-lc-sigblock="' + who + '"><div class="lcsigtitle">' + title + '</div>';
    if (sig && sig.data) {
      html += '<img class="lcsigimg" alt="' + esc(title) + '" src="' + sig.data + '">' +
        '<div class="lcsigmeta"><strong>' + esc(sig.name || '') + '</strong><span>' + esc(stamp(sig.at)) + '</span></div>';
    } else if (who === 'pic') {
      if (isPicSigned(c)) html += '<p class="muted small">Signed</p>';
      else html += '<canvas class="lcsigpad" data-lc-pad="pic" width="600" height="180" aria-label="PIC signature pad"></canvas>' +
        '<div class="lcsigrow"><input type="text" data-lc-signame="pic" placeholder="PIC printed name" value="' + esc(personaName()) + '">' +
        '<button type="button" class="btn small" data-lc-act="clearSig" data-who="pic">Clear</button></div>' +
        '<button type="button" class="btn primary lcwide" data-lc-act="signPic">Sign as PIC &amp; Send to HMGB</button>';
    } else {
      if (c.status === 'pic') {
        html += '<canvas class="lcsigpad" data-lc-pad="hmgb" width="600" height="180" aria-label="HMGB signature pad"></canvas>' +
          '<div class="lcsigrow"><input type="text" data-lc-signame="hmgb" placeholder="HMGB printed name" value="' + esc(personaName()) + '">' +
          '<button type="button" class="btn small" data-lc-act="clearSig" data-who="hmgb">Clear</button></div>' +
          '<button type="button" class="btn primary lcwide" data-lc-act="signHmgb">Counter-Sign as HMGB &amp; Lock</button>';
      } else {
        html += '<p class="muted small">Waiting for PIC signature.</p>';
      }
    }
    html += '</div>';
    return html;
  }

  function cardHtml(c) {
    var m = calc(c);
    var diffs = briefDiffs(c);
    var b = brief();
    var ro = isLocked(c) || isPicSigned(c);
    var html = '<div class="lccard" id="lcCard" data-lc-id="' + esc(c.id) + '" data-lc-status="' + esc(c.status) + '">';
    html += '<div class="lchead"><div><div class="lctitle">INTERAGENCY HELICOPTER LOAD CALCULATION</div><div class="lcsub">OAS-67 / FS 5700-17 (11/03) · USFS Attachment 11</div></div>' +
      '<span class="lcstatus lcstatus-' + esc(c.status) + '" id="lcStatus">' + statusLabel(c) + '</span></div>';

    html += '<div class="lcbriefbar" id="lcBriefBar">';
    if (b) {
      html += '<span>HMGB brief ' + esc(stamp(b.at)) + ': Dep <strong>' + esc(fmtNum(b.depPA) || '—') + ' ft / ' + esc(fmtNum(b.depOAT) || '—') + '°C</strong> · Dest/Fire <strong>' + esc(fmtNum(b.destPA) || '—') + ' ft / ' + esc(fmtNum(b.destOAT) || '—') + '°C</strong></span>';
      if (!ro) html += '<button type="button" class="btn small" data-lc-act="useBrief">Use HMGB brief</button>';
    } else {
      html += '<span class="muted">No HMGB PA &amp; Temp brief posted yet (Base tab). Enter PA &amp; Temp from the briefing.</span>';
    }
    if (diffs.length) html += '<span class="lcpill-adjusted" id="lcAdjustedPill">PIC adjusted from HMGB brief (' + esc(diffs.join(', ')) + ')</span>';
    html += '</div>';

    if (c.carriedFrom) html += '<div class="lccarry muted small" id="lcCarryNote">Carried over from ' + esc(c.carriedFrom) + ' — update Date, PA/Temp and Computed Gross Weight. Computed Gross Weight is never carried over.</div>';

    html += '<div class="lcgrid">' +
      inp(c, 'tail', 'N# (Tail)', { ph: 'N273PL' }) +
      inp(c, 'model', 'MODEL', { ph: 'UH-60L + BLR FastFin' }) +
      inp(c, 'date', 'DATE', { type: 'date' }) +
      inp(c, 'time', 'TIME', { type: 'time' }) +
      inp(c, 'pilots', 'PILOT(S)') +
      inp(c, 'mission', 'MISSION', { ph: 'Bucket / Pax / Cargo' }) +
      inp(c, 'incident', 'INCIDENT / BASE', { cls: 'lcspan2' }) +
      '</div>' +
      (window.FBPilotRoster && !(isPicSigned(c)) ? window.FBPilotRoster.chipsHtml(c.tail, c.pilots, 'lc') : '');

    html += '<div class="lcsec">1 · DEPARTURE &nbsp; 2 · DESTINATION</div><div class="lcgrid lcgrid3">' +
      inp(c, 'depName', '1 DEPARTURE', { ph: 'Helibase' }) +
      inp(c, 'depPA', 'PA (ft)', { type: 'number' }) +
      inp(c, 'depOAT', 'OAT (°C)', { type: 'number' }) +
      inp(c, 'destName', '2 DESTINATION', { ph: 'Fire / Helispot' }) +
      inp(c, 'destPA', 'PA (ft)', { type: 'number' }) +
      inp(c, 'destOAT', 'OAT (°C)', { type: 'number' }) +
      '</div>' +
      '<div class="lcrestrict"><span>Most restrictive used for Line 7b:</span>' +
      '<label><input type="radio" name="lcRestrict" data-lc="restrictive" value="dep"' + (c.restrictive === 'dep' ? ' checked' : '') + (ro ? ' disabled' : '') + '> 1 Departure</label>' +
      '<label><input type="radio" name="lcRestrict" data-lc="restrictive" value="dest"' + (c.restrictive === 'dest' ? ' checked' : '') + (ro ? ' disabled' : '') + '> 2 Destination</label></div>';

    html += '<div class="lcsec">WEIGHTS</div><div class="lcgrid">' +
      inp(c, 'equipped', '3 HELICOPTER EQUIPPED WEIGHT (lbs)', { type: 'number' }) +
      inp(c, 'picWt', '4 PIC WEIGHT + GEAR (lbs)', { type: 'number' }) +
      inp(c, 'sicWt', '4 SIC / CREW WEIGHT + GEAR (lbs)', { type: 'number' }) +
      inp(c, 'crewWt', '4 OTHER FLIGHT CREW (lbs)', { type: 'number' }) +
      '</div>' +
      '<div class="lclineout"><span>4 FLIGHT CREW WEIGHT</span><strong data-lc-out="crew">' + fmtLb(m.crew) + '</strong></div>';

    html += '<div class="lcfuelrow"><div class="lcfueltoggle" role="group" aria-label="Fuel entry mode">' +
      '<button type="button" class="btn small' + (c.fuelMode !== 'lbs' ? ' active' : '') + '" data-lc-act="fuelMode" data-mode="gal"' + (ro ? ' disabled' : '') + '>Gallons</button>' +
      '<button type="button" class="btn small' + (c.fuelMode === 'lbs' ? ' active' : '') + '" data-lc-act="fuelMode" data-mode="lbs"' + (ro ? ' disabled' : '') + '>Direct lbs</button></div>';
    if (c.fuelMode === 'lbs') html += inp(c, 'fuelLbsDirect', '5 FUEL WT (lbs)', { type: 'number' });
    else html += inp(c, 'fuelGal', '5 FUEL (gallons)', { type: 'number' }) + inp(c, 'fuelLbGal', 'lbs per gal', { type: 'number' });
    html += '</div><div class="lclineout"><span>5 FUEL WT' + (c.fuelMode !== 'lbs' ? ' (rounded up)' : '') + '</span><strong data-lc-out="fuel">' + fmtLb(m.fuel) + '</strong></div>';

    html += '<div class="lclineout lcemph"><span>6 OPERATING WEIGHT (3 + 4 + 5)</span><strong data-lc-out="operating" data-lc-task-line="4">' + fmtLb(m.operating) + '</strong></div>';

    html += '<div class="lcsafe" id="lcSafetyNote">⚠ ' + SAFETY_NOTE + ' Fire Bug does not calculate hover performance.</div>';
    html += recalcBannerHtml(c.tail);
    html += RULES_HTML;

    html += '<div class="tablewrap lcscroll"><table class="lctable"><thead><tr><th></th><th colspan="2">Non-Jettisonable</th><th>Jettisonable</th></tr>' +
      '<tr><th>LINE</th><th>HIGE</th><th>HOGE</th><th>HOGE-J</th></tr></thead><tbody>' +
      '<tr><th>7a PERFORMANCE REF<br><small>(page/chart from FM / RFMS)</small></th>' + colTextInputs(c, 'ref', 'Performance ref') + '</tr>' +
      '<tr class="lcinrow"><th>7b COMPUTED GROSS WT<br><small>(FM / RFMS performance — pilot entered)</small></th>' + colInputs(c, 'cgw', { name: 'Computed gross weight' }) + '</tr>' +
      '<tr><th>8 WT REDUCTION<br><small>(req. non-jettisonable)</small></th>' + colInputs(c, 'wtRed', { name: 'Weight reduction' }) + '</tr>' +
      '<tr><th>9 ADJUSTED WEIGHT<br><small>(7b minus 8)</small></th>' + colOut(m, 'adj') + '</tr>' +
      '<tr><th>10 GROSS WT LIMIT<br><small>(FM limitations / WAT)</small></th>' + colInputs(c, 'gwLim', { name: 'Gross weight limit' }) + '</tr>' +
      '<tr class="lcrefrow"><td colspan="4"><label class="lcfield"><span>Line 10 reference (FM / RFMS limitations section)</span><input type="text" data-lc="gwLimRef" value="' + esc(c.gwLimRef) + '"' + (ro ? ' readonly' : '') + ' placeholder="e.g. RFMS Limitations, WAT"></label></td></tr>' +
      '<tr><th>11 SELECTED WEIGHT<br><small>(lowest of 9 or 10)</small></th>' + colOut(m, 'sel') + '</tr>' +
      '<tr><th>12 OPERATING WEIGHT<br><small>(from line 6)</small></th>' + colOut(m, 'operating') + '</tr>' +
      '<tr class="lchl"><th>13 ALLOWABLE PAYLOAD<br><small>(11 minus 12)</small></th>' + colOut(m, 'allow', 'lcbig') + '</tr>' +
      '<tr><th>14 PASSENGERS / CARGO<br><small>(bucket, longline, external gear lbs)</small></th>' + colInputs(c, 'l14', { name: 'Line 14 weight', mgrField: true }) + '</tr>' +
      '<tr class="lcrefrow"><td colspan="4"><label class="lcfield"><span>Line 14 manifest / notes (names, cargo, bucket &amp; longline)</span><input type="text" data-lc="l14Note" value="' + esc(c.l14Note) + '"' + (isLocked(c) ? ' readonly' : '') + '></label></td></tr>' +
      '<tr><th>15 ACTUAL PAYLOAD<br><small>(total of line 14 — must not exceed line 13)</small></th>' + colOut(m, 'l14') + '</tr>' +
      '<tr class="lchl lchl2"><th>ACTUAL ALLOWABLE PAYLOAD<br><small>(Line 13 − Line 14)</small></th>' + colOut(m, 'actualAllow', 'lcbig') + '</tr>' +
      '</tbody></table></div>';

    var aj = m.cols.hogej.actualAllow;
    html += '<div class="lcactual" id="lcActualAllow"><span>ACTUAL ALLOWABLE PAYLOAD (HOGE-J) · Line 13 HOGE-J − bucket/longline</span><strong data-lc-out="actualAllowHOGEJ" data-lc-task-line="15"' + (aj !== null && aj < 0 ? ' class="lcneg"' : '') + '>' + fmtLb(aj) + ' lbs</strong></div>';

    html += '<div class="lcrestrict"><span>HazMat:</span>' +
      '<label><input type="radio" name="lcHaz" data-lc="hazmat" value="yes"' + (c.hazmat === 'yes' ? ' checked' : '') + (isLocked(c) ? ' disabled' : '') + '> Yes</label>' +
      '<label><input type="radio" name="lcHaz" data-lc="hazmat" value="no"' + (c.hazmat === 'no' ? ' checked' : '') + (isLocked(c) ? ' disabled' : '') + '> No</label></div>';

    html += '<div class="lcsigs">' + sigBlock(c, 'pic') + sigBlock(c, 'hmgb') + '</div>';

    html += '<div class="lcactions">' +
      (!ro ? '<button type="button" class="btn" data-lc-act="carry">Carry Over Last Saved</button>' : '') +
      (!ro ? '<button type="button" class="btn" data-lc-act="saveDraft">Save Draft</button>' : '') +
      (isPicSigned(c) && !isLocked(c) ? '<button type="button" class="btn" data-lc-act="reopen">Reopen as Draft</button>' : '') +
      '<button type="button" class="btn" data-lc-act="newDay">New Daily Load Calc</button>' +
      '<button type="button" class="btn primary" data-lc-act="print">Print / PDF</button>' +
      '<button type="button" class="btn primary" data-lc-act="share">Share / Text</button>' +
      '<button type="button" class="btn" data-lc-act="copy">Copy Summary</button>' +
      '<button type="button" class="btn" data-lc-act="collapse">Close</button>' +
      '</div>';
    html += archiveHtml(c.tail);
    html += '</div>';
    return html;
  }

  function archiveHtml(tail) {
    var s = store();
    var list = s.cards.filter(function (c) { return !tail || c.tail === tail; }).sort(function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); });
    var html = '<details class="lcarchive" id="lcArchive"><summary>Signed Load Calc Archive · ' + esc(tail || 'All tails') + ' (' + list.length + ')</summary>';
    if (!list.length) html += '<p class="muted small">No signed cards yet. Cards are archived when the PIC signs.</p>';
    list.forEach(function (c) {
      var m = calc(c);
      html += '<div class="lcarchrow" data-lc-arch="' + esc(c.id) + '"><div><strong>' + esc(c.date) + ' · ' + esc(c.tail) + '</strong> <span class="lcstatus lcstatus-' + esc(c.status) + '">' + statusLabel(c) + '</span>' +
        '<div class="muted small">Allowable HOGE-J ' + fmtLb(m.cols.hogej.allow) + ' lbs · Actual allowable HOGE-J ' + fmtLb(m.cols.hogej.actualAllow) + ' lbs</div></div>' +
        '<div class="lcarchbtns"><button type="button" class="btn small" data-lc-act="viewArch" data-id="' + esc(c.id) + '">View</button>' +
        '<button type="button" class="btn small" data-lc-act="printArch" data-id="' + esc(c.id) + '">Print</button></div></div>';
    });
    html += '</details>';
    return html;
  }

  function renderPilot() {
    var slot = $('lcSlot');
    if (!slot) return;
    if (!expanded) {
      var c0 = null;
      try { c0 = store().working[activeTail()]; } catch (e) {}
      slot.innerHTML = recalcBannerHtml(activeTail()) + '<div class="lclaunch"><button type="button" class="btn primary lcwide" id="lcOpenBtn" data-lc-act="open">Open Load Calc</button>' +
        (c0 ? '<span class="lcstatus lcstatus-' + esc(c0.status) + '">' + statusLabel(c0) + '</span>' : '') + '</div>';
      return;
    }
    var tail = currentTail || activeTail();
    currentTail = tail;
    var c = workingCard(tail);
    slot.innerHTML = cardHtml(c);
    bindPads(slot);
  }

  function refreshOutputs() {
    var slot = $('lcSlot');
    if (!slot || !expanded) return;
    var c = workingCard(currentTail);
    var m = calc(c);
    function set(sel, v) { var el = slot.querySelector(sel); if (el) { el.textContent = fmtLb(v); el.classList.toggle('lcneg', v !== null && v < 0); } }
    set('[data-lc-out="crew"]', m.crew);
    set('[data-lc-out="fuel"]', m.fuel);
    set('[data-lc-out="operating"]', m.operating);
    COLS.forEach(function (k) {
      ['adj', 'sel', 'operating', 'allow', 'l14', 'actualAllow'].forEach(function (key) { set('[data-lc-out="' + key + '.' + k + '"]', m.cols[k][key]); });
    });
    set('[data-lc-out="actualAllowHOGEJ"]', m.cols.hogej.actualAllow);
    var bar = $('lcBriefBar');
    if (bar) {
      var diffs = briefDiffs(c);
      var pill = $('lcAdjustedPill');
      if (diffs.length && !pill) {
        pill = document.createElement('span'); pill.className = 'lcpill-adjusted'; pill.id = 'lcAdjustedPill'; bar.appendChild(pill);
      }
      if (pill) { if (diffs.length) pill.textContent = 'PIC adjusted from HMGB brief (' + diffs.join(', ') + ')'; else pill.remove(); }
    }
  }

  // ---------------- signature pads ----------------
  var pads = {};
  function bindPads(root) {
    Array.prototype.forEach.call(root.querySelectorAll('canvas.lcsigpad'), function (cv) {
      var who = cv.dataset.lcPad;
      var ctx = cv.getContext('2d');
      ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b162a';
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height);
      var drawing = false, last = null, dirty = false;
      function pos(ev) {
        var r = cv.getBoundingClientRect();
        return { x: (ev.clientX - r.left) * (cv.width / r.width), y: (ev.clientY - r.top) * (cv.height / r.height) };
      }
      cv.addEventListener('pointerdown', function (ev) { ev.preventDefault(); drawing = true; last = pos(ev); try { cv.setPointerCapture(ev.pointerId); } catch (e) {} });
      cv.addEventListener('pointermove', function (ev) {
        if (!drawing) return;
        ev.preventDefault();
        var p = pos(ev);
        ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
        last = p; dirty = true;
      });
      function end() { drawing = false; }
      cv.addEventListener('pointerup', end);
      cv.addEventListener('pointercancel', end);
      cv.addEventListener('pointerleave', end);
      pads[cv] = { who: who, dirty: function () { return dirty; }, clear: function () { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height); dirty = false; }, data: function () { return cv.toDataURL('image/png'); } };
    });
  }
  function padFor(root, who) {
    var cv = root.querySelector('canvas.lcsigpad[data-lc-pad="' + who + '"]');
    return cv ? pads[cv] : null;
  }

  // ---------------- checklist integration ----------------
  function markPreflightDone() {
    var row = document.querySelector('#view-fuel .ckrow[data-ck="loadcalc"]');
    if (window.HLog && typeof window.HLog.checkChecklistItem === 'function') { window.HLog.checkChecklistItem('loadcalc'); return; }
    var c = load(CK_LS, null) || {};
    if (!c.done) c.done = {};
    if (!c.done.loadcalc) {
      var d = new Date();
      c.done.loadcalc = { at: d.getTime(), t: pad(d.getHours()) + ':' + pad(d.getMinutes()) };
      save(CK_LS, c);
    }
    if (row) row.classList.add('hidden');
  }
  function checklistDone() { var c = load(CK_LS, null) || {}; return !!(c.done && c.done.loadcalc); }
  function unmarkPreflight() {
    var c = load(CK_LS, null) || {};
    if (!(c.done && c.done.loadcalc)) return;
    delete c.done.loadcalc;
    save(CK_LS, c);
    if (window.HLog && typeof window.HLog.renderChecklist === 'function') window.HLog.renderChecklist();
    else { var row = document.querySelector('#view-fuel .ckrow[data-ck="loadcalc"]'); if (row) row.classList.remove('hidden'); }
  }
  // v37.2: the Pre-Flight item completes only when BOTH PIC and HMGB have signed today's card for the active tail.
  function syncPreflightGate() {
    var c = store().working[activeTail()];
    if (c && c.status === 'locked' && c.date === todayISO()) { if (!checklistDone()) markPreflightDone(); }
    else if (checklistDone()) unmarkPreflight();
  }
  function refreshPreflightBadge() {
    syncPreflightGate();
    var badge = $('preLoadCalcStatus');
    if (!badge) return;
    var c = store().working[activeTail()];
    // Only touch the DOM when something actually changed: this runs from a MutationObserver on the checklist.
    if (c && c.status !== 'draft') {
      var txt = c.status === 'pic' ? 'WAITING ON HMGB SIGNATURE' : statusLabel(c), cls = 'lcstatus lcstatus-' + c.status + (c.status === 'pic' ? ' lcstatus-waiting' : '');
      if (badge.textContent !== txt) badge.textContent = txt;
      if (badge.className !== cls) badge.className = cls;
      if (badge.hidden) badge.hidden = false;
    } else if (!badge.hidden) badge.hidden = true;
  }

  function openCard(scroll) {
    expanded = true;
    currentTail = activeTail();
    var pre = $('preflightCard');
    if (pre && pre.classList.contains('collapsed') && $('preEditBtn')) $('preEditBtn').click();
    renderPilot();
    if (scroll !== false) {
      var el = $('lcCard') || $('lcSlot');
      if (el && el.scrollIntoView) setTimeout(function () { try { el.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) {} }, 50);
    }
  }

  // ---------------- print / share ----------------
  function v(x) { return x === '' || x === null || x === undefined ? '&nbsp;' : esc(x); }
  function printHtml(c) {
    var m = calc(c);
    function cells(getter) { return COLS.map(function (k) { return '<td>' + getter(k) + '</td>'; }).join(''); }
    function out(key) { return cells(function (k) { return fmtLb(m.cols[k][key]); }); }
    function inCells(g) { return cells(function (k) { return v(c[g][k]); }); }
    var sig = function (s, label) {
      return '<div class="psig"><div class="plabel">' + label + '</div>' + (s && s.data ? '<img src="' + s.data + '"><div>' + esc(s.name || '') + ' · ' + esc(stamp(s.at)) + '</div>' : '<div class="pline"></div>') + '</div>';
    };
    return '<div class="ppage">' +
      '<div class="pform">OAS-67/FS 5700-17 (11/03)</div>' +
      '<h1>INTERAGENCY HELICOPTER<br>LOAD CALCULATION</h1>' +
      '<table class="phead"><tr><td><b>MODEL</b><br>' + v(c.model) + '</td><td><b>N#</b><br>' + v(c.tail) + '</td></tr>' +
      '<tr><td><b>PILOT(S)</b><br>' + v(c.pilots) + '</td><td><b>DATE</b><br>' + v(c.date) + '</td></tr>' +
      '<tr><td><b>MISSION</b><br>' + v(c.mission) + '</td><td><b>TIME</b><br>' + v(c.time) + '</td></tr>' +
      '<tr><td colspan="2"><b>INCIDENT / BASE</b><br>' + v(c.incident) + '</td></tr></table>' +
      '<table class="pgrid">' +
      '<tr><td>1</td><td>' + (c.restrictive === 'dep' ? '☑' : '☐') + ' DEPARTURE<br>' + v(c.depName) + '</td><td>PA<br>' + v(c.depPA) + '</td><td>OAT<br>' + v(c.depOAT) + '</td><td></td></tr>' +
      '<tr><td>2</td><td>' + (c.restrictive === 'dest' ? '☑' : '☐') + ' DESTINATION<br>' + v(c.destName) + '</td><td>PA<br>' + v(c.destPA) + '</td><td>OAT<br>' + v(c.destOAT) + '</td><td></td></tr>' +
      '<tr><td>3</td><td colspan="3">HELICOPTER EQUIPPED WEIGHT</td><td>' + fmtLb(numOrNull(c.equipped)) + '</td></tr>' +
      '<tr><td>4</td><td colspan="3">FLIGHT CREW WEIGHT</td><td>' + fmtLb(m.crew) + '</td></tr>' +
      '<tr><td>5</td><td colspan="3">FUEL WT (' + (c.fuelMode === 'lbs' ? 'direct lbs' : v(c.fuelGal) + ' gallons X ' + v(c.fuelLbGal) + ' lbs per gal') + ')</td><td>' + fmtLb(m.fuel) + '</td></tr>' +
      '<tr><td>6</td><td colspan="3">OPERATING WEIGHT (3 + 4 + 5)</td><td>' + fmtLb(m.operating) + '</td></tr>' +
      '</table>' +
      '<table class="pgrid pcols"><tr><th></th><th></th><th colspan="2">Non-Jettisonable</th><th>Jettisonable</th></tr><tr><th></th><th></th><th>HIGE</th><th>HOGE</th><th>HOGE-J</th></tr>' +
      '<tr><td>7a</td><td>PERFORMANCE REF (page/chart from FM)</td>' + inCells('ref') + '</tr>' +
      '<tr><td>7b</td><td>COMPUTED GROSS WT (FM performance section)</td>' + inCells('cgw') + '</tr>' +
      '<tr><td>8</td><td>WT REDUCTION (req for all non-jettisonable)</td>' + inCells('wtRed') + '</tr>' +
      '<tr><td>9</td><td>ADJUSTED WEIGHT (7b minus 8)</td>' + out('adj') + '</tr>' +
      '<tr><td>10</td><td>GROSS WT LIMIT (FM limitations section) ' + (c.gwLimRef ? '· ' + esc(c.gwLimRef) : '') + '</td>' + inCells('gwLim') + '</tr>' +
      '<tr><td>11</td><td>SELECTED WEIGHT (lowest of 9 or 10)</td>' + out('sel') + '</tr>' +
      '<tr><td>12</td><td>OPERATING WEIGHT (from line 6)</td>' + out('operating') + '</tr>' +
      '<tr><td>13</td><td>ALLOWABLE PAYLOAD (11 minus 12)</td>' + out('allow') + '</tr>' +
      '<tr><td>14</td><td>PASSENGERS/CARGO MANIFEST ' + (c.l14Note ? '· ' + esc(c.l14Note) : '') + '</td>' + inCells('l14') + '</tr>' +
      '<tr><td>15</td><td>ACTUAL PAYLOAD (total of item 14; must not exceed line 13)</td>' + out('l14') + '</tr>' +
      '<tr><td></td><td>ACTUAL ALLOWABLE PAYLOAD (line 13 − bucket/longline) · HOGE-J: <b>' + fmtLb(m.cols.hogej.actualAllow) + '</b></td>' + out('actualAllow') + '</tr>' +
      '</table>' +
      '<div class="phaz">HazMat &nbsp; Yes ' + (c.hazmat === 'yes' ? '☑' : '☐') + ' &nbsp; No ' + (c.hazmat === 'no' ? '☑' : '☐') + ' &nbsp;&nbsp; Status: <b>' + statusLabel(c) + '</b></div>' +
      '<div class="psigs">' + sig(c.picSig, 'PILOT SIGNATURE') + sig(c.hmgbSig, 'MGR SIGNATURE') + '</div>' +
      '<div class="pnote">' + SAFETY_NOTE + ' Generated by Fire Bug Heli.</div>' +
      '</div>';
  }
  var PRINT_CSS = 'body{font-family:Arial,Helvetica,sans-serif;color:#000;background:#fff;margin:18px}' +
    '.ppage{max-width:760px;margin:0 auto}.pform{text-align:right;font-size:11px}h1{text-align:center;font-size:20px;margin:4px 0 10px}' +
    'table{border-collapse:collapse;width:100%;margin-bottom:8px}td,th{border:1px solid #000;padding:4px 6px;font-size:12px;vertical-align:top}' +
    '.pcols td:nth-child(n+3),.pcols th{text-align:center}.pgrid td:last-child{text-align:right}' +
    '.psigs{display:flex;gap:30px;margin-top:14px}.psig{flex:1}.psig img{height:70px;display:block;border-bottom:1px solid #000;background:#fff}.pline{height:60px;border-bottom:1px solid #000}.plabel{font-weight:bold;font-size:12px}' +
    '.phaz{font-size:12px;margin-top:6px}.pnote{font-size:10px;margin-top:12px;color:#333}@media print{body{margin:8mm}}';

  // v37.5: in-app fullscreen print preview with sticky Back / Share / Print bar (never window.open — traps standalone iPhone PWAs).
  function printCard(c) {
    window.FBPrintPreview.open({
      title: 'Load Calc ' + (c.tail || '') + ' ' + (c.date || ''),
      css: PRINT_CSS,
      html: printHtml(c),
      shareText: function () { return summaryText(c); },
      shareTitle: 'Load Calc ' + (c.tail || '') + ' ' + (c.date || '')
    });
    window.__lcLastPrint = { mode: 'preview', tail: c.tail, id: c.id };
    return true;
  }

  function summaryText(c) {
    var m = calc(c);
    var L = [];
    L.push('INTERAGENCY HELICOPTER LOAD CALCULATION (OAS-67 / FS 5700-17)');
    L.push('Status: ' + statusLabel(c));
    L.push('Date: ' + c.date + (c.time ? ' ' + c.time : '') + '   N#: ' + c.tail + '   Model: ' + (c.model || ''));
    if (c.incident) L.push('Incident/Base: ' + c.incident);
    L.push('1 Departure ' + (c.depName || '') + '  PA ' + (c.depPA || '—') + ' ft  OAT ' + (c.depOAT || '—') + '°C');
    L.push('2 Destination ' + (c.destName || '') + '  PA ' + (c.destPA || '—') + ' ft  OAT ' + (c.destOAT || '—') + '°C');
    var d = briefDiffs(c); if (d.length) L.push('PIC adjusted from HMGB brief (' + d.join(', ') + ')');
    L.push('3 Equipped Wt: ' + fmtLb(numOrNull(c.equipped)));
    L.push('4 Flight Crew Wt: ' + fmtLb(m.crew));
    L.push('5 Fuel Wt: ' + fmtLb(m.fuel));
    L.push('6 Operating Wt: ' + fmtLb(m.operating));
    L.push('            HIGE / HOGE / HOGE-J');
    function row(lbl, g) { L.push(lbl + ': ' + g('hige') + ' / ' + g('hoge') + ' / ' + g('hogej')); }
    row('7a Perf Ref', function (k) { return c.ref[k] || '—'; });
    row('7b Computed Gross Wt', function (k) { return fmtLb(m.cols[k].cgw); });
    row('8 Wt Reduction', function (k) { return fmtLb(m.cols[k].red || 0); });
    row('9 Adjusted Wt', function (k) { return fmtLb(m.cols[k].adj); });
    row('10 Gross Wt Limit', function (k) { return fmtLb(m.cols[k].lim); });
    row('11 Selected Wt', function (k) { return fmtLb(m.cols[k].sel); });
    row('13 Allowable Payload', function (k) { return fmtLb(m.cols[k].allow); });
    row('14 Bucket/Longline/Pax/Cargo', function (k) { return fmtLb(m.cols[k].l14 || 0); });
    L.push('Actual Allowable Payload (HOGE-J): ' + fmtLb(m.cols.hogej.actualAllow) + ' lbs');
    if (c.picSig) L.push('Pilot: ' + (c.picSig.name || '') + ' · ' + stamp(c.picSig.at));
    if (c.hmgbSig) L.push('Manager: ' + (c.hmgbSig.name || '') + ' · ' + stamp(c.hmgbSig.at));
    L.push(SAFETY_NOTE);
    return L.join('\n');
  }
  function copyText(t, msg) {
    function fb() { var ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('data-no-upper', '1'); document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} document.body.removeChild(ta); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast(msg || 'Copied'); }, fb); else { fb(); toast(msg || 'Copied'); }
  }
  function shareCard(c) {
    var text = summaryText(c);
    window.__lcLastShare = text;
    if (navigator.share) {
      navigator.share({ title: 'Load Calc ' + c.tail + ' ' + c.date, text: text }).then(function () { toast('Shared'); }, function () { copyText(text, 'Share cancelled — summary copied'); });
    } else {
      copyText(text, 'Load Calc summary copied — paste into a text');
    }
  }

  // ---------------- Base tab (HMGB) ----------------
  function baseHtml() {
    var b = brief() || {};
    var s = store();
    var pending = s.cards.filter(function (c) { return c.status === 'pic'; }).sort(function (a, c) { return String(c.updatedAt).localeCompare(String(a.updatedAt)); });
    var locked = s.cards.filter(function (c) { return c.status === 'locked'; }).sort(function (a, c) { return String(c.updatedAt).localeCompare(String(a.updatedAt)); });
    var html = '<div class="card lcbbrief" id="lcBriefCard"><div class="lchead"><h3 class="cardtitle">Daily Load Calc Brief (PA &amp; Temp)</h3>' +
      (b.at ? '<span class="muted small" id="lcBriefStamp">Posted ' + esc(stamp(b.at)) + (b.by ? ' · ' + esc(b.by) : '') + '</span>' : '<span class="muted small" id="lcBriefStamp">Not posted today</span>') + '</div>' +
      '<p class="muted small">Posted once by the HMGB. Auto-fills every ship\'s Load Calc as the starting default — pilots can still edit (HMGB sees "PIC adjusted").</p>' +
      '<div class="lcgrid lcgrid2">' +
      '<label class="lcfield"><span>Departure PA (ft)</span><input type="text" inputmode="decimal" id="lcBriefDepPA" value="' + esc(fmtNum(b.depPA)) + '"></label>' +
      '<label class="lcfield"><span>Departure Temp (°C)</span><input type="text" inputmode="decimal" id="lcBriefDepOAT" value="' + esc(fmtNum(b.depOAT)) + '"></label>' +
      '<label class="lcfield"><span>Destination / Fire PA (ft)</span><input type="text" inputmode="decimal" id="lcBriefDestPA" value="' + esc(fmtNum(b.destPA)) + '"></label>' +
      '<label class="lcfield"><span>Destination / Fire Temp (°C)</span><input type="text" inputmode="decimal" id="lcBriefDestOAT" value="' + esc(fmtNum(b.destOAT)) + '"></label>' +
      '</div><button type="button" class="btn primary lcwide" id="lcBriefPostBtn">Post Brief to All Ships</button></div>';

    html += '<div class="card lcpending" id="lcPendingCard"><div class="lchead"><h3 class="cardtitle">Pending Load Calcs</h3><span class="phasecount" id="lcPendingCount">' + pending.length + '</span></div>';
    if (!pending.length) html += '<p class="muted small">No PIC-signed Load Calcs waiting for HMGB counter-signature.</p>';
    pending.forEach(function (c) {
      var m = calc(c);
      var d = briefDiffs(c);
      html += '<div class="lcpendrow" data-lc-pending="' + esc(c.id) + '"><div><strong>' + esc(c.tail) + '</strong> · ' + esc(c.model || '') + ' · ' + esc(c.date) +
        ' <span class="lcstatus lcstatus-pic">' + statusLabel(c) + '</span>' + (d.length ? ' <span class="lcpill-adjusted">PIC adjusted from HMGB brief</span>' : '') +
        '<div class="muted small">Dep PA ' + esc(c.depPA || '—') + ' / ' + esc(c.depOAT || '—') + '°C · Dest PA ' + esc(c.destPA || '—') + ' / ' + esc(c.destOAT || '—') + '°C · Op Wt ' + fmtLb(m.operating) + ' · Allow HOGE-J ' + fmtLb(m.cols.hogej.allow) + ' · Actual allow HOGE-J ' + fmtLb(m.cols.hogej.actualAllow) + ' lbs</div>' +
        '<div class="muted small">PIC: ' + esc(c.picSig ? (c.picSig.name || '') + ' · ' + stamp(c.picSig.at) : '') + '</div></div>' +
        '<button type="button" class="btn primary" data-lc-base-act="review" data-id="' + esc(c.id) + '">Review &amp; Sign</button></div>';
      if (reviewId === c.id) html += '<div class="lcreview" id="lcReview">' + reviewHtml(c) + '</div>';
    });
    if (locked.length) {
      html += '<details class="lcarchive"><summary>Dual-Signed Load Calcs (' + locked.length + ')</summary>';
      locked.forEach(function (c) {
        html += '<div class="lcarchrow"><div><strong>' + esc(c.date) + ' · ' + esc(c.tail) + '</strong> <span class="lcstatus lcstatus-locked">' + statusLabel(c) + '</span></div>' +
          '<div class="lcarchbtns"><button type="button" class="btn small" data-lc-base-act="review" data-id="' + esc(c.id) + '">View</button><button type="button" class="btn small" data-lc-base-act="print" data-id="' + esc(c.id) + '">Print</button></div></div>';
        if (reviewId === c.id) html += '<div class="lcreview">' + reviewHtml(c) + '</div>';
      });
      html += '</details>';
    }
    html += '</div>';
    return html;
  }
  var reviewId = null;
  function reviewHtml(c) {
    var m = calc(c);
    function cols(g) { return COLS.map(function (k) { return '<td>' + fmtLb(g(k)) + '</td>'; }).join(''); }
    var html = '<div class="tablewrap lcscroll"><table class="lctable"><thead><tr><th>LINE</th><th>HIGE</th><th>HOGE</th><th>HOGE-J</th></tr></thead><tbody>' +
      '<tr><th>7b COMPUTED GROSS WT</th>' + cols(function (k) { return m.cols[k].cgw; }) + '</tr>' +
      '<tr><th>9 ADJUSTED WT</th>' + cols(function (k) { return m.cols[k].adj; }) + '</tr>' +
      '<tr><th>11 SELECTED WT</th>' + cols(function (k) { return m.cols[k].sel; }) + '</tr>' +
      '<tr><th>6/12 OPERATING WT</th><td colspan="3">' + fmtLb(m.operating) + '</td></tr>' +
      '<tr class="lchl"><th>13 ALLOWABLE PAYLOAD</th>' + cols(function (k) { return m.cols[k].allow; }) + '</tr>' +
      '<tr><th>14 BUCKET / LONGLINE / PAX / CARGO</th>' + COLS.map(function (k) {
        return '<td><input type="text" inputmode="decimal" data-lc-mgr="' + k + '" data-id="' + esc(c.id) + '" value="' + esc(c.l14[k]) + '"' + (isLocked(c) ? ' readonly' : '') + '></td>';
      }).join('') + '</tr>' +
      '<tr class="lchl2"><th>ACTUAL ALLOWABLE (13 − 14)</th>' + COLS.map(function (k) { return '<td data-lc-mgr-out="' + k + '">' + fmtLb(m.cols[k].actualAllow) + '</td>'; }).join('') + '</tr>' +
      '</tbody></table></div>';
    html += '<div class="lcsigs">' + sigBlock(c, 'pic') + sigBlock(c, 'hmgb') + '</div>' +
      '<div class="lcactions"><button type="button" class="btn primary" data-lc-base-act="print" data-id="' + esc(c.id) + '">Print / PDF</button>' +
      '<button type="button" class="btn" data-lc-base-act="share" data-id="' + esc(c.id) + '">Share / Text</button>' +
      '<button type="button" class="btn" data-lc-base-act="close">Close</button></div>';
    return html;
  }
  function renderBase() {
    var root = $('hmgbRoot');
    if (!root) return;
    var old = $('lcBaseSlot');
    if (old) old.remove();
    var slot = document.createElement('div');
    slot.id = 'lcBaseSlot';
    slot.innerHTML = baseHtml();
    root.insertBefore(slot, root.firstChild);
    bindPads(slot);
  }
  function findCard(id) {
    var s = store();
    for (var i = 0; i < s.cards.length; i++) if (s.cards[i].id === id) return s.cards[i];
    var keys = Object.keys(s.working);
    for (var j = 0; j < keys.length; j++) if (s.working[keys[j]].id === id) return s.working[keys[j]];
    return null;
  }
  function syncWorkingFromArchive(c) {
    var s = store();
    if (s.working[c.tail] && s.working[c.tail].id === c.id) { s.working[c.tail] = JSON.parse(JSON.stringify(c)); saveStore(s); }
  }

  function postBrief() {
    var g = function (id) { var el = $(id); return el ? el.value.trim() : ''; };
    var b = { depPA: g('lcBriefDepPA'), depOAT: g('lcBriefDepOAT'), destPA: g('lcBriefDestPA'), destOAT: g('lcBriefDestOAT'), at: nowISO(), by: personaName() };
    save(BRIEF_LS, b);
    // Pre-fill blank PA/Temp on draft cards only; never overwrite a pilot's entry.
    var s = store();
    Object.keys(s.working).forEach(function (t) { var c = s.working[t]; if (c.status === 'draft') applyBriefDefaults(c); });
    saveStore(s);
    renderBase();
    renderPilot();
    refreshPreflightBadge();
    toast('Load Calc brief posted to all ships');
  }

  // ---------------- events ----------------
  function setField(c, path, val) {
    var p = path.split('.');
    if (p.length === 2) c[p[0]][p[1]] = val; else c[p[0]] = val;
  }

  function onPilotChange(ev) {
    var el = ev.target;
    if (!el || !el.dataset || el.dataset.lc !== 'tail') return;
    var c = workingCard(currentTail);
    if (isPicSigned(c)) { el.value = c.tail; return; }
    var nt = String(el.value || '').trim().toUpperCase();
    if (!nt || nt === c.tail) { el.value = c.tail; return; }
    var s = store();
    delete s.working[c.tail];
    c.tail = nt;
    if (!c.model || c.model === activeModel(currentTail)) { var m = activeModel(nt); if (m) c.model = m; }
    s.working[nt] = c;
    saveStore(s);
    currentTail = nt;
    renderPilot();
  }

  function onPilotInput(ev) {
    var el = ev.target;
    if (!el || !el.dataset || el.dataset.lc === undefined) return;
    var c = workingCard(currentTail);
    var f = el.dataset.lc;
    if (f === 'restrictive' || f === 'hazmat') { if (!el.checked) return; }
    if (f === 'tail') return;
    setField(c, f, el.value);
    saveWorking(c);
    if (f === 'fuelMode') return;
    refreshOutputs();
  }

  function signPic() {
    var slot = $('lcSlot');
    var c = workingCard(currentTail);
    var pad = padFor(slot, 'pic');
    if (!pad || !pad.dirty()) { toast('Sign in the PIC signature box first'); return; }
    var nameEl = slot.querySelector('[data-lc-signame="pic"]');
    var m = calc(c);
    if (m.cols.hige.cgw === null && m.cols.hoge.cgw === null && m.cols.hogej.cgw === null) {
      if (!confirm('No Computed Gross Weight entered. Sign anyway?')) return;
    }
    c.picSig = { data: pad.data(), name: nameEl ? nameEl.value.trim() : '', at: nowISO() };
    c.status = 'pic';
    saveWorking(c);
    archiveCard(c);
    renderPilot();
    refreshPreflightBadge();
    renderBase();
    toast('PIC signed — sent to HMGB');
  }
  function signHmgb(root, c) {
    var pad = padFor(root, 'hmgb');
    if (!pad || !pad.dirty()) { toast('Sign in the HMGB signature box first'); return; }
    if (c.status !== 'pic') { toast('PIC must sign first'); return; }
    var nameEl = root.querySelector('[data-lc-signame="hmgb"]');
    c.hmgbSig = { data: pad.data(), name: nameEl ? nameEl.value.trim() : '', at: nowISO() };
    c.status = 'locked';
    archiveCard(c);
    syncWorkingFromArchive(c);
    renderBase();
    if (expanded) renderPilot();
    markPreflightDone();
    refreshPreflightBadge();
    toast('Dual signed — Load Calc locked');
  }

  function startUpdated(c) {
    var signed = todayLockedCard(c.tail) || c;
    var s = store();
    var fresh = blankCard(c.tail);
    carryOver(fresh, signed);
    fresh.carriedFrom = signed.date || '';
    if (!fresh.model) fresh.model = activeModel(c.tail);
    var b = brief();
    if (b) ['depPA', 'depOAT', 'destPA', 'destOAT'].forEach(function (f) { if (b[f] !== '' && b[f] !== undefined) fresh[f] = b[f]; });
    fresh.updatedFrom = signed.id;
    s.working[c.tail] = fresh;
    saveStore(s);
    expanded = true;
    currentTail = c.tail;
    renderPilot();
    refreshPreflightBadge();
    toast('Updated Load Calc started — re-enter Computed Gross Weight from the RFM / RFMS');
  }

  function newDaily(c) {
    var s = store();
    var fresh = blankCard(c.tail);
    var src = c.status !== 'draft' || c.equipped !== '' ? c : (lastSavedForTail(s, c.tail, c.id) || c);
    carryOver(fresh, src);
    fresh.carriedFrom = src.date || '';
    if (!fresh.model) fresh.model = activeModel(c.tail);
    applyBriefDefaults(fresh);
    if (c.status === 'draft' && !isPicSigned(c)) archiveCard(c.status === 'draft' && c.picSig ? c : c);
    s = store();
    s.working[c.tail] = fresh;
    saveStore(s);
    renderPilot();
    toast('New daily Load Calc — carried over static weights');
  }

  function onPilotClick(ev) {
    var pc = ev.target.closest && ev.target.closest('.pilotchip');
    if (pc && pc.closest('[data-pilot-scope="lc"]')) {
      ev.preventDefault();
      var cc = workingCard(currentTail);
      if (isPicSigned(cc)) return;
      cc.pilots = window.FBPilotRoster.toggleName(cc.pilots, pc.dataset.pilotName);
      var role = String(pc.dataset.pilotRole || '').toUpperCase();
      var w = pc.dataset.pilotWt;
      if (w && cc.pilots.toLowerCase().indexOf(pc.dataset.pilotName.toLowerCase()) >= 0) {
        if (role === 'SIC') { if (!cc.sicWt) cc.sicWt = w; } else if (!cc.picWt) cc.picWt = w;
      }
      saveWorking(cc);
      renderPilot();
      return;
    }
    var b = ev.target.closest('[data-lc-act]');
    if (!b) return;
    ev.preventDefault();
    var act = b.dataset.lcAct;
    if (act === 'open') { openCard(true); return; }
    if (!currentTail) currentTail = activeTail();
    var c = workingCard(currentTail);
    if (act === 'collapse') { expanded = false; renderPilot(); return; }
    if (act === 'fuelMode') { if (isPicSigned(c)) return; c.fuelMode = b.dataset.mode; saveWorking(c); renderPilot(); return; }
    if (act === 'useBrief') {
      var br = brief(); if (!br) return;
      ['depPA', 'depOAT', 'destPA', 'destOAT'].forEach(function (f) { if (br[f] !== '' && br[f] !== undefined) c[f] = br[f]; });
      saveWorking(c); renderPilot(); return;
    }
    if (act === 'carry') {
      var prev = lastSavedForTail(store(), c.tail, c.id);
      if (!prev) { toast('No previous saved Load Calc for ' + (c.tail || 'this tail')); return; }
      carryOver(c, prev); saveWorking(c); renderPilot(); toast('Carried over from ' + (prev.date || 'last card')); return;
    }
    if (act === 'saveDraft') { saveWorking(c); toast('Load Calc draft saved'); return; }
    if (act === 'clearSig') { var p = padFor($('lcSlot'), b.dataset.who); if (p) p.clear(); return; }
    if (act === 'signPic') { signPic(); return; }
    if (act === 'signHmgb') { signHmgb($('lcSlot'), c); return; }
    if (act === 'reopen') { c.status = 'draft'; c.picSig = null; saveWorking(c); renderPilot(); refreshPreflightBadge(); renderBase(); return; }
    if (act === 'newDay') { newDaily(c); return; }
    if (act === 'startUpdated') { startUpdated(c); return; }
    if (act === 'print') { printCard(c); return; }
    if (act === 'share') { shareCard(c); return; }
    if (act === 'copy') { copyText(summaryText(c), 'Load Calc summary copied'); return; }
    if (act === 'viewArch' || act === 'printArch') {
      var a = findCard(b.dataset.id);
      if (!a) return;
      if (act === 'printArch') { printCard(a); return; }
      var s = store();
      s.working[a.tail] = JSON.parse(JSON.stringify(a));
      saveStore(s);
      currentTail = a.tail;
      renderPilot();
      return;
    }
  }

  function onBaseClick(ev) {
    if (ev.target.closest('#lcBriefPostBtn')) { ev.preventDefault(); postBrief(); return; }
    var b = ev.target.closest('[data-lc-base-act]');
    if (b) {
      ev.preventDefault();
      var act = b.dataset.lcBaseAct;
      if (act === 'review') { reviewId = reviewId === b.dataset.id ? null : b.dataset.id; renderBase(); return; }
      if (act === 'close') { reviewId = null; renderBase(); return; }
      var c = findCard(b.dataset.id);
      if (!c) return;
      if (act === 'print') printCard(c);
      if (act === 'share') shareCard(c);
      return;
    }
    var sg = ev.target.closest('[data-lc-act]');
    if (sg) {
      ev.preventDefault();
      var slot = $('lcBaseSlot');
      if (sg.dataset.lcAct === 'clearSig') { var p = padFor(slot, sg.dataset.who); if (p) p.clear(); return; }
      if (sg.dataset.lcAct === 'signHmgb') { var rc = findCard(reviewId); if (rc) signHmgb(slot, rc); return; }
    }
  }
  function onBaseInput(ev) {
    var el = ev.target;
    if (!el || !el.dataset || el.dataset.lcMgr === undefined) return;
    var c = findCard(el.dataset.id);
    if (!c || isLocked(c)) return;
    c.l14[el.dataset.lcMgr] = el.value;
    archiveCard(c);
    syncWorkingFromArchive(c);
    var m = calc(c);
    var review = el.closest('.lcreview');
    if (review) COLS.forEach(function (k) { var o = review.querySelector('[data-lc-mgr-out="' + k + '"]'); if (o) o.textContent = fmtLb(m.cols[k].actualAllow); });
  }

  function hookHmgb() {
    if (!window.FBHmgb || typeof window.FBHmgb.render !== 'function' || window.FBHmgb.__lcHooked) return;
    var orig = window.FBHmgb.render;
    window.FBHmgb.render = function () {
      var r = orig.apply(this, arguments);
      try { renderBase(); } catch (e) { if (window.console) console.error(e); }
      return r;
    };
    window.FBHmgb.__lcHooked = true;
  }

  function init() {
    var list = $('preList');
    var slot = $('lcSlot');
    if (slot) {
      slot.addEventListener('click', onPilotClick);
      slot.addEventListener('input', onPilotInput);
      slot.addEventListener('change', onPilotInput);
      slot.addEventListener('change', onPilotChange);
    }
    var openBtn = $('preLoadCalcBtn');
    if (openBtn) openBtn.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); openCard(true); });
    var row = document.querySelector('#view-fuel .ckrow[data-ck="loadcalc"]');
    if (row) row.addEventListener('click', function (ev) { if (ev.target.closest('button')) ev.stopPropagation(); });
    var view = $('view-hmgb');
    if (view) { view.addEventListener('click', onBaseClick); view.addEventListener('input', onBaseInput); }
    var tailSel = $('opsTail');
    if (tailSel) tailSel.addEventListener('change', function () {
      setTimeout(function () {
        var t = activeTail();
        if (t !== currentTail) { currentTail = t; if (expanded) renderPilot(); }
        refreshPreflightBadge();
      }, 0);
    });
    hookHmgb();
    renderPilot();
    refreshPreflightBadge();
    if (window.FBHmgb && $('hmgbRoot') && $('hmgbRoot').children.length) renderBase();
    // Checklist rows are re-rendered by app.js; keep the status badge current.
    if (list && window.MutationObserver) {
      var mo = new MutationObserver(function () { refreshPreflightBadge(); });
      mo.observe(list, { attributes: true, subtree: true, attributeFilter: ['class'] });
    }
  }

  window.FireBugLoadCalc = {
    calc: calc,
    open: openCard,
    renderBase: renderBase,
    renderPilot: renderPilot,
    summaryText: function () { return summaryText(workingCard(currentTail || activeTail())); },
    printHtml: function () { return printHtml(workingCard(currentTail || activeTail())); },
    working: function () { return workingCard(currentTail || activeTail()); },
    dualSignedToday: function () { var c = store().working[activeTail()]; return !!(c && c.status === 'locked' && c.date === todayISO()); },
    store: store,
    brief: brief,
    SAFETY_NOTE: SAFETY_NOTE,
    // v37.3: UH-60L PPC copies pilot-entered Max GW into Line 7a/7b of a DRAFT card only.
    applyPpc: function (vals) {
      var tail = activeTail();
      var c = workingCard(tail);
      if (c.status === 'locked') return { ok: false, reason: 'locked' };
      if (c.status === 'pic') return { ok: false, reason: 'signed' };
      ['hige', 'hoge', 'hogej'].forEach(function (k) {
        if (vals[k] !== undefined && vals[k] !== '') {
          c.cgw[k] = String(vals[k]);
          c.ref[k] = String(vals.ref || '');
        }
      });
      saveWorking(c);
      currentTail = tail;
      renderPilot();
      return { ok: true };
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
