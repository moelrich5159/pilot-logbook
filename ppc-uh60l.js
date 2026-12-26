/* Fire Bug v37.3 — UH-60L Performance Planning Card (Army PPC / IPAC-style)
 *
 * SAFETY — ZERO FABRICATED PERFORMANCE DATA:
 * This module contains NO TM 1-1520-237-10 chart values. Chapter 7A of
 * TM 1-1520-237-10 (31 January 2019, Change 1, 30 October 2020) presents its
 * performance data as graphical charts (Fig 7A-4 Maximum Torque Available,
 * Fig 7A-6 Hover - Clean, cruise charts Fig 7A-9..7A-30, Fig 7A-35 Climb/Descent).
 * Those curves are not digitized here. Every chart-derived PPC value is entered
 * by the pilot from the approved -10 / RFM / IPAC and is saved per tail.
 *
 * What this module DOES compute (arithmetic only, on pilot-entered numbers or
 * standard atmosphere):
 *   - ISA temperature and Density Altitude (standard atmosphere)
 *   - Torque margins (torque available − torque required), Go/No-Go margin
 *   - Gross weight margin vs pilot-entered max gross weights
 *   - Endurance / time to bingo from fuel on board, pilot burn rate and reserve
 *   - Textual -10 corrections that are printed as numbers in the manual
 *     (bleed-air torque reductions, blade erosion kit / UES hover factors,
 *      UH-60L weight limitations) — each cited.
 */
(function () {
  'use strict';

  var IS_DEMO = new URLSearchParams(location.search).get('demo') === '1';
  var PPC_LS = 'hlog.ppc.uh60l.v373';
  var PACK_LS = 'hlog.ppc.chartpack.v373';
  var TM_CITE = 'TM 1-1520-237-10 (31 Jan 2019, Change 1, 30 Oct 2020)';
  var REF_BANNER = 'Reference Only — Pilot Must Verify Against Approved Aircraft RFM / -10';

  function lsKey(k) { return IS_DEMO ? 'demo.' + k : k; }
  function load(k, fb) { try { var v = localStorage.getItem(lsKey(k)); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } }
  function save(k, v) { try { localStorage.setItem(lsKey(k), JSON.stringify(v)); return true; } catch (e) { toast('Could not save on this device'); return false; } }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(m) { var t = $('toast'), tm = $('toastMsg'); if (!t || !tm) return; tm.textContent = m; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 2800); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function num(v) { if (v === '' || v === null || v === undefined) return null; var n = Number(String(v).replace(/,/g, '')); return isFinite(n) ? n : null; }
  function r0(n) { return n === null || n === undefined ? '—' : Math.round(n).toLocaleString('en-US'); }
  function r1(n) { return n === null || n === undefined ? '—' : (Math.round(n * 10) / 10).toFixed(1); }
  function txt(v) { return v === '' || v === null || v === undefined ? '—' : String(v); }

  // ---------------- aircraft context (same sources as the Load Calc) ----------------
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
  function lcApi() { return window.FireBugLoadCalc || null; }
  function lcCard() {
    var api = lcApi();
    if (!api) return null;
    try { return api.working(); } catch (e) { return null; }
  }
  function lcMath(c) {
    var api = lcApi();
    if (!api || !c) return null;
    try { return api.calc(c); } catch (e) { return null; }
  }

  // ---------------- store ----------------
  function store() { var s = load(PPC_LS, null); if (!s || typeof s !== 'object') s = {}; if (!s.tails || typeof s.tails !== 'object') s.tails = {}; return s; }

  var ENTRY_FIELDS = [
    'seMinKIAS', 'seMaxKIAS', 'seBucketKIAS', 'oei25', 'oei30', 'oeiCont', 'seMaxGW', 'seRocFpm', 'seTrqReq',
    'dual30', 'dual10', 'hovIGE', 'hovOGE', 'gngIGE', 'gngOGE', 'maxGWHige', 'maxGWHoge', 'maxGWHogej',
    'vne', 'maxRangeKIAS', 'maxEndKIAS', 'cruiseTrq', 'cruiseFF', 'burnPph', 'reserveLb', 'atf', 'etf', 'notes'
  ];
  // Per-tail saved defaults: aircraft/engine factors and pilot burn & reserve preferences.
  var DEFAULT_FIELDS = ['atf', 'etf', 'burnPph', 'reserveLb', 'kit', 'drag', 'bladeErosion', 'ues'];

  function blank(tail) {
    var c = {
      tail: tail || '', date: todayISO(), kit: 'nonblr', antiIce: false, heater: false, heaterCab: false, irBenign: false,
      bladeErosion: false, ues: false, drag: 'clean',
      depPA: '', depOAT: '', destPA: '', destOAT: '', gw: '', fuelLb: '',
      manual: {}, updatedAt: ''
    };
    ENTRY_FIELDS.forEach(function (f) { c[f] = ''; });
    return c;
  }
  function card(tail) {
    var s = store();
    var c = s.tails[tail];
    if (!c) {
      c = blank(tail);
      if (s.defaults && s.defaults[tail]) DEFAULT_FIELDS.forEach(function (f) { if (s.defaults[tail][f] !== undefined) c[f] = s.defaults[tail][f]; });
      s.tails[tail] = c;
      save(PPC_LS, s);
    }
    if (!c.manual) c.manual = {};
    ENTRY_FIELDS.forEach(function (f) { if (c[f] === undefined) c[f] = ''; });
    return c;
  }
  function saveCard(c) {
    var s = store();
    c.updatedAt = new Date().toISOString();
    s.tails[c.tail] = c;
    save(PPC_LS, s);
  }

  // Pull PA / OAT / GW / fuel from the Interagency Load Calc (which itself takes HMGB brief defaults).
  function syncFromLoadCalc(c, force) {
    var lc = lcCard();
    if (!lc) return false;
    var changed = false;
    [['depPA', 'depPA'], ['depOAT', 'depOAT'], ['destPA', 'destPA'], ['destOAT', 'destOAT']].forEach(function (p) {
      var v = lc[p[1]];
      if (v === undefined || v === null) v = '';
      if ((force || !c.manual[p[0]]) && String(c[p[0]]) !== String(v)) { c[p[0]] = String(v); changed = true; }
    });
    var m = lcMath(lc);
    if (m) {
      if ((force || !c.manual.gw) && m.operating !== null && m.operating !== undefined && String(c.gw) !== String(Math.round(m.operating))) { c.gw = String(Math.round(m.operating)); changed = true; }
      if ((force || !c.manual.fuelLb) && m.fuel !== null && m.fuel !== undefined && String(c.fuelLb) !== String(Math.round(m.fuel))) { c.fuelLb = String(Math.round(m.fuel)); changed = true; }
    }
    if (force) c.manual = {};
    if (c.date !== todayISO()) { c.date = todayISO(); changed = true; }
    if (changed || force) saveCard(c);
    return true;
  }

  // ---------------- atmosphere ----------------
  // Pressure altitude -> geopotential altitude is treated as equal (standard PPC practice).
  function isaC(paFt) { return 15 - 1.9812 * (paFt / 1000); }
  function densityAltitude(paFt, oatC) {
    if (paFt === null || oatC === null) return null;
    var isaK = 288.15 - 1.9812 * (paFt / 1000);
    var oatK = oatC + 273.15;
    if (oatK <= 0) return null;
    var sigma = Math.pow(1 - 6.8755856e-6 * paFt, 5.2558797) * (isaK / oatK);
    if (sigma <= 0) return null;
    return (1 - Math.pow(sigma, 0.2349690)) / 6.8755856e-6;
  }

  // ---------------- verified textual -10 corrections ----------------
  // TM 1-1520-237-10 para 7A-12 Engine Bleed Air (torque available reduction, per engine).
  function bleedReduction(c) {
    if (c.antiIce && c.heater) return { pct: 22, label: 'Anti-ice + cockpit/gunner heater −22% TRQ' };
    if (c.heater && c.heaterCab) return { pct: 5.5, label: 'Cockpit/gunner heater + Option II cabin heater −5.5% TRQ' };
    if (c.antiIce) return { pct: 18, label: 'Engine anti-ice −18% TRQ' };
    if (c.heater) return { pct: 4, label: 'Cockpit/gunner heater −4% TRQ' };
    return { pct: 0, label: 'Bleed air off — no reduction' };
  }
  function correctedAvail(v, c) {
    if (v === null) return null;
    var out = v - bleedReduction(c).pct;
    if (c.irBenign) out += 1; // para 7A-13: benign mode increases torque available by approximately 1% TRQ
    return out;
  }
  // Hover corrections: blade erosion kit para 7A-16 (TRQ x1.02, max GW x0.98); UES para 7A-17 (TRQ x1.02, max GW x0.986).
  function hoverTrqFactor(c) { var f = 1; if (c.bladeErosion) f *= 1.02; if (c.ues) f *= 1.02; return f; }
  function hoverGwFactor(c) { var f = 1; if (c.bladeErosion) f *= 0.98; if (c.ues) f *= 0.986; return f; }

  function compute(c) {
    var o = {};
    var depPA = num(c.depPA), depOAT = num(c.depOAT), destPA = num(c.destPA), destOAT = num(c.destOAT);
    o.depISA = depPA === null ? null : isaC(depPA);
    o.destISA = destPA === null ? null : isaC(destPA);
    o.depDA = densityAltitude(depPA, depOAT);
    o.destDA = densityAltitude(destPA, destOAT);
    o.gw = num(c.gw);
    o.fuel = num(c.fuelLb);
    o.bleed = bleedReduction(c);

    o.dual30 = correctedAvail(num(c.dual30), c);
    o.dual10 = correctedAvail(num(c.dual10), c);
    o.oei25 = correctedAvail(num(c.oei25), c);
    o.oei30 = correctedAvail(num(c.oei30), c);
    o.oeiCont = correctedAvail(num(c.oeiCont), c);

    var tf = hoverTrqFactor(c), gf = hoverGwFactor(c);
    o.hovIGE = num(c.hovIGE) === null ? null : num(c.hovIGE) * tf;
    o.hovOGE = num(c.hovOGE) === null ? null : num(c.hovOGE) * tf;
    o.maxGWHige = num(c.maxGWHige) === null ? null : num(c.maxGWHige) * gf;
    o.maxGWHoge = num(c.maxGWHoge) === null ? null : num(c.maxGWHoge) * gf;
    o.maxGWHogej = num(c.maxGWHogej) === null ? null : num(c.maxGWHogej) * gf;
    o.hovFactor = tf; o.gwFactor = gf;

    o.marginIGE = (o.dual30 !== null && o.hovIGE !== null) ? o.dual30 - o.hovIGE : null;
    o.marginOGE = (o.dual30 !== null && o.hovOGE !== null) ? o.dual30 - o.hovOGE : null;
    var gI = num(c.gngIGE), gO = num(c.gngOGE);
    o.gngMarginIGE = (gI !== null && o.hovIGE !== null) ? gI - o.hovIGE : null;
    o.gngMarginOGE = (gO !== null && o.hovOGE !== null) ? gO - o.hovOGE : null;
    o.gngIGE = gI === null ? null : (o.hovIGE === null ? null : (o.hovIGE <= gI ? 'GO' : 'NO-GO'));
    o.gngOGE = gO === null ? null : (o.hovOGE === null ? null : (o.hovOGE <= gO ? 'GO' : 'NO-GO'));

    o.gwMarginHige = (o.maxGWHige !== null && o.gw !== null) ? o.maxGWHige - o.gw : null;
    o.gwMarginHoge = (o.maxGWHoge !== null && o.gw !== null) ? o.maxGWHoge - o.gw : null;
    o.gwMarginHogej = (o.maxGWHogej !== null && o.gw !== null) ? o.maxGWHogej - o.gw : null;

    var seGW = num(c.seMaxGW);
    o.seMaxGW = seGW;
    o.seGwMargin = (seGW !== null && o.gw !== null) ? seGW - o.gw : null;
    var seReq = num(c.seTrqReq);
    o.seTrqMargin = (o.oei30 !== null && seReq !== null) ? o.oei30 - seReq : null;
    if (o.seGwMargin !== null) o.oeiStatus = o.seGwMargin >= 0 ? 'OEI LEVEL FLIGHT CAPABLE' : 'NOT OEI LEVEL-FLIGHT CAPABLE';
    else if (o.seTrqMargin !== null) o.oeiStatus = o.seTrqMargin >= 0 ? 'OEI TORQUE MARGIN POSITIVE' : 'OEI TORQUE MARGIN NEGATIVE';
    else o.oeiStatus = 'ENTER SE MAX GW FROM -10 / IPAC';

    var burn = num(c.burnPph), res = num(c.reserveLb);
    o.enduranceHr = (o.fuel !== null && burn !== null && burn > 0) ? o.fuel / burn : null;
    o.bingoHr = (o.fuel !== null && burn !== null && burn > 0 && res !== null) ? Math.max(0, o.fuel - res) / burn : null;
    return o;
  }

  function hm(h) { if (h === null) return '—'; var m = Math.round(h * 60); return Math.floor(m / 60) + '+' + pad(m % 60); }
  function marginTxt(n, unit) { if (n === null) return '—'; return (n > 0 ? '+' : '') + r1(n) + (unit || ''); }
  function gwMarginTxt(n) { if (n === null) return '—'; return (n > 0 ? '+' : '') + r0(n) + ' lb'; }

  // ---------------- chart pack ----------------
  function packStatus() {
    var p = load(PACK_LS, null);
    if (!p) return { loaded: false, text: 'No -10 chart pack loaded. Automatic -10 lookup is OFF — enter PPC values from your ' + TM_CITE + ' Chapter 7A or IPAC.' };
    return { loaded: true, text: 'Chart pack on this device: ' + (p.name || 'unnamed') + (p.citation ? ' · ' + p.citation : '') + '. Automatic lookup stays OFF until the pack is verified against the -10; pilot entries remain the source.' };
  }

  // ---------------- rendering ----------------
  var open = false;
  function field(c, f, label, unit, opts) {
    opts = opts || {};
    var sync = opts.sync && !c.manual[f] ? ' <span class="ppcsync">synced</span>' : (opts.sync ? ' <span class="ppcsync ppcmanual">PIC edited</span>' : '');
    return '<label class="ppcfield"><span>' + label + sync + '</span><input type="' + (opts.type || 'number') + '" inputmode="' + (opts.type === 'text' ? 'text' : 'decimal') + '" data-ppc="' + f + '" value="' + esc(c[f]) + '" ' + (opts.type === 'text' ? 'data-no-upper="1"' : 'step="any"') + '>' + (unit ? '<em>' + unit + '</em>' : '') + '</label>';
  }
  function chk(c, f, label) {
    return '<label class="ppcchk"><input type="checkbox" data-ppc-chk="' + f + '"' + (c[f] ? ' checked' : '') + '><span>' + label + '</span></label>';
  }
  function out(key, label, val, cls) {
    return '<div class="ppcout ' + (cls || '') + '" data-ppc-out="' + key + '"><span>' + label + '</span><strong>' + val + '</strong></div>';
  }

  function html(c) {
    var o = compute(c);
    var ps = packStatus();
    var lc = lcCard();
    var h = '';
    h += '<div class="ppcard" id="ppcCard">';
    h += '<div class="ppctabs" role="tablist"><button type="button" class="ppctab" data-ppc-act="showLC" role="tab">Interagency Load Calc (OAS-67)</button><button type="button" class="ppctab active" data-ppc-act="noop" role="tab" aria-selected="true">UH-60L PPC (IPAC)</button></div>';
    h += '<div class="ppchead"><div><div class="ppctitle">UH-60L Performance Planning Card</div><div class="ppcsub">Army PPC / IPAC-style · Tail ' + esc(c.tail || '—') + ' · ' + esc(c.date) + '</div></div><button type="button" class="btn small" data-ppc-act="close">Close</button></div>';
    h += '<div class="ppcref">' + REF_BANNER + '</div>';
    h += '<div class="ppcpack" id="ppcPackStatus"><strong>TM 1-1520-237-10 Chart Pack Import / Status</strong><div>' + esc(ps.text) + '</div>' +
      '<div class="ppcsmall">Source on file: ' + esc(TM_CITE) + ', Chapter 7A Performance Data (UH-60A / UH-60L, T700-GE-701C or 701D/CC). Chapter 7A charts are graphical; Fire Bug does not guess chart values. To unlock automatic lookup later, drop in a verified digitized -10 chart pack (JSON) or IPAC export.</div>' +
      '<label class="btn small ppcimport">Import Chart Pack (JSON)<input type="file" id="ppcPackFile" accept="application/json,.json" hidden></label>' +
      (ps.loaded ? ' <button type="button" class="btn small" data-ppc-act="clearPack">Remove Pack</button>' : '') + '</div>';

    // Conditions
    h += '<section class="ppcsec"><h4>Conditions &amp; Configuration</h4>';
    h += '<div class="ppcgrid">' +
      field(c, 'depPA', 'Departure PA', 'ft', { sync: true }) + field(c, 'depOAT', 'Departure OAT', '°C', { sync: true }) +
      field(c, 'destPA', 'Destination / Fire PA', 'ft', { sync: true }) + field(c, 'destOAT', 'Destination / Fire OAT', '°C', { sync: true }) +
      field(c, 'gw', 'Aircraft Gross Weight', 'lb', { sync: true }) + field(c, 'fuelLb', 'Fuel On Board', 'lb', { sync: true }) +
      '</div>';
    h += '<div class="ppcouts">' +
      out('depDA', 'Departure DA', r0(o.depDA) + ' ft') + out('destDA', 'Dest / Fire DA', r0(o.destDA) + ' ft') +
      out('depISA', 'Dep ISA / ΔISA', o.depISA === null ? '—' : r1(o.depISA) + '°C / ' + (num(c.depOAT) === null ? '—' : marginTxt(num(c.depOAT) - o.depISA, '°C'))) +
      out('destISA', 'Dest ISA / ΔISA', o.destISA === null ? '—' : r1(o.destISA) + '°C / ' + (num(c.destOAT) === null ? '—' : marginTxt(num(c.destOAT) - o.destISA, '°C'))) +
      '</div>';
    h += '<div class="ppcsmall">DA is standard-atmosphere density altitude computed from PA and OAT. Gross weight syncs from Load Calc Line 6 Operating Weight' + (lc ? ' (Load Calc status: ' + esc(lc.status || 'draft') + ')' : '') + '.</div>';
    h += '<div class="ppckit"><span class="ppclbl">Kit</span>' +
      '<label class="ppcchk"><input type="radio" name="ppcKit" data-ppc-kit="nonblr"' + (c.kit !== 'blr' ? ' checked' : '') + '><span>Standard UH-60L -10 (Non-BLR)</span></label>' +
      '<label class="ppcchk"><input type="radio" name="ppcKit" data-ppc-kit="blr"' + (c.kit === 'blr' ? ' checked' : '') + '><span>UH-60L w/ BLR FastFin (RFMS pending)</span></label></div>';
    if (c.kit === 'blr') h += '<div class="ppcwarn">BLR FastFin RFMS data is not loaded. Enter values from the approved BLR RFM Supplement for this tail.</div>';
    h += '<div class="ppckit"><span class="ppclbl">Airframe drag</span><select data-ppc-sel="drag"><option value="clean"' + (c.drag !== 'high' ? ' selected' : '') + '>Clean (Ch. 7A baseline)</option><option value="high"' + (c.drag === 'high' ? ' selected' : '') + '>High Drag (ESSS / external tanks, Fig 7A-7 / high-drag charts)</option></select></div>';
    h += '<div class="ppcchecks">' + chk(c, 'antiIce', 'Engine anti-ice') + chk(c, 'heater', 'Cockpit/gunner heater') + chk(c, 'heaterCab', 'Option II cabin heater') + chk(c, 'irBenign', 'IR suppressor benign (baffles removed)') + chk(c, 'bladeErosion', 'Blade erosion kit') + chk(c, 'ues', 'Upturned exhaust (UES)') + '</div>';
    h += '<div class="ppcouts">' + out('bleed', 'Bleed-air correction to torque available', esc(o.bleed.label) + (c.irBenign ? ' · IR benign ≈ +1% TRQ' : '')) + '</div>';
    h += '<div class="ppcsmall">Corrections from ' + esc(TM_CITE) + ' para 7A-12 (bleed air), 7A-13 (IR suppressor), 7A-16 (blade erosion kit: hover TRQ ×1.02, max hover GW ×0.98), 7A-17 (UES: hover TRQ ×1.02, max hover GW ×0.986). Applied only to the torque/weight values you enter.</div>';
    h += '<div class="ppcgrid">' + field(c, 'atf', 'Aircraft Torque Factor (ATF)', '') + field(c, 'etf', 'Engine Torque Factor (ETF)', '') + '</div>';
    h += '<button type="button" class="btn small" data-ppc-act="resync">Re-sync PA / OAT / GW from Load Calc &amp; HMGB Brief</button>';
    h += '</section>';

    // Single engine
    var oeiCls = o.oeiStatus.indexOf('NOT') === 0 || o.oeiStatus.indexOf('NEGATIVE') > 0 ? 'ppcbad' : (o.oeiStatus.indexOf('ENTER') === 0 ? 'ppcna' : 'ppcgood');
    h += '<section class="ppcsec ppcse"><h4>Single-Engine / OEI</h4>';
    h += '<div class="ppcbadge ' + oeiCls + '" data-ppc-out="oeiStatus">' + esc(o.oeiStatus) + '</div>';
    h += '<div class="ppcgrid">' +
      field(c, 'seMinKIAS', 'Single-Engine Airspeed — Min (V<sub>SE</sub>)', 'KIAS') +
      field(c, 'seMaxKIAS', 'Single-Engine Airspeed — Max', 'KIAS') +
      field(c, 'seBucketKIAS', 'Bucket / Min-Power SE Speed', 'KIAS') +
      field(c, 'oei25', 'Max Torque Avail OEI 2.5-min', '%') +
      field(c, 'oei30', 'Max Torque Avail OEI 30-min', '%') +
      field(c, 'oeiCont', 'Max Torque Avail OEI Max Cont', '%') +
      field(c, 'seMaxGW', 'SE Max Gross Weight (Level Flight)', 'lb') +
      field(c, 'seRocFpm', 'SE Rate of Climb (+) / Descent (−)', 'FPM') +
      field(c, 'seTrqReq', 'SE Torque Required (level flight, optional)', '%') +
      '</div>';
    h += '<div class="ppcouts">' +
      out('oei25c', 'OEI 2.5-min avail (corrected)', r1(o.oei25) + ' %') +
      out('oei30c', 'OEI 30-min avail (corrected)', r1(o.oei30) + ' %') +
      out('oeiContc', 'OEI Max Cont avail (corrected)', r1(o.oeiCont) + ' %') +
      out('seGwMargin', 'SE GW margin (SE Max GW − GW)', gwMarginTxt(o.seGwMargin)) +
      out('seTrqMargin', 'OEI torque margin (30-min − required)', marginTxt(o.seTrqMargin, ' %')) +
      '</div>';
    h += '<div class="ppcsmall">Single-engine airspeed band: ' + esc(TM_CITE) + ' para 7A-20 — minimum and maximum single-engine airspeed are read where single-engine torque available intersects the gross weight arc on the cruise chart; no intersection means no single-engine level flight capability. Enter those speeds from the chart / IPAC.</div>';
    h += '</section>';

    // Hover
    h += '<section class="ppcsec"><h4>Hover &amp; Takeoff</h4>';
    h += '<div class="ppcgrid">' +
      field(c, 'dual10', 'Max Torque Avail Dual 10-min', '%') +
      field(c, 'dual30', 'Max Torque Avail Dual 30-min', '%') +
      field(c, 'hovIGE', 'Hover Torque Required IGE', '%') +
      field(c, 'hovOGE', 'Hover Torque Required OGE', '%') +
      field(c, 'gngIGE', 'Go/No-Go Torque IGE', '%') +
      field(c, 'gngOGE', 'Go/No-Go Torque OGE', '%') +
      field(c, 'maxGWHige', 'Max Gross Weight HIGE', 'lb') +
      field(c, 'maxGWHoge', 'Max Gross Weight HOGE', 'lb') +
      field(c, 'maxGWHogej', 'Max Gross Weight HOGE-J', 'lb') +
      '</div>';
    h += '<div class="ppcouts">' +
      out('dual30c', 'Dual 30-min avail (corrected)', r1(o.dual30) + ' %') +
      out('dual10c', 'Dual 10-min avail (corrected)', r1(o.dual10) + ' %') +
      out('marginIGE', 'Hover torque margin IGE (30-min − IGE)', marginTxt(o.marginIGE, ' %')) +
      out('marginOGE', 'Hover torque margin OGE (30-min − OGE)', marginTxt(o.marginOGE, ' %')) +
      out('gngIGE', 'Go/No-Go IGE', (o.gngIGE || '—') + (o.gngMarginIGE === null ? '' : ' (' + marginTxt(o.gngMarginIGE, ' %') + ')'), o.gngIGE === 'NO-GO' ? 'ppcbad' : (o.gngIGE === 'GO' ? 'ppcgood' : '')) +
      out('gngOGE', 'Go/No-Go OGE', (o.gngOGE || '—') + (o.gngMarginOGE === null ? '' : ' (' + marginTxt(o.gngMarginOGE, ' %') + ')'), o.gngOGE === 'NO-GO' ? 'ppcbad' : (o.gngOGE === 'GO' ? 'ppcgood' : '')) +
      out('gwMarginHige', 'GW margin HIGE', gwMarginTxt(o.gwMarginHige)) +
      out('gwMarginHoge', 'GW margin HOGE', gwMarginTxt(o.gwMarginHoge)) +
      out('gwMarginHogej', 'GW margin HOGE-J', gwMarginTxt(o.gwMarginHogej)) +
      '</div>';
    h += '<div class="ppcsmall">Max torque available: Fig 7A-4 (Sheet 2 of 3 = 10-minute, Sheet 3 of 3 = 30-minute). Hover: Fig 7A-6 Hover - Clean / Fig 7A-7 Hover - High Drag. ' + esc(TM_CITE) + '.</div>';
    h += '<div class="ppcapply"><button type="button" class="btn primary" data-ppc-act="applyLC">Apply to Interagency Load Calc (Line 7a &amp; 7b)</button>' +
      '<div class="ppcsmall">' + REF_BANNER + '. Copies Max GW HIGE / HOGE / HOGE-J into Line 7b as editable starting values and writes the -10 reference into Line 7a. Only a draft Load Calc can be changed.</div></div>';
    h += '</section>';

    // Cruise
    h += '<section class="ppcsec"><h4>Cruise &amp; Limits</h4>';
    h += '<div class="ppcgrid">' +
      field(c, 'vne', 'V<sub>NE</sub> (Never-Exceed)', 'KIAS') +
      field(c, 'maxRangeKIAS', 'Max Range Airspeed', 'KIAS') +
      field(c, 'maxEndKIAS', 'Max Endurance Airspeed', 'KIAS') +
      field(c, 'cruiseTrq', 'Cruise Torque', '%') +
      field(c, 'cruiseFF', 'Cruise Fuel Flow', 'pph') +
      field(c, 'burnPph', 'Planning Burn Rate', 'lb/hr') +
      field(c, 'reserveLb', 'Reserve / Bingo Fuel', 'lb') +
      '</div>';
    h += '<div class="ppcouts">' +
      out('endurance', 'Endurance (fuel ÷ burn)', hm(o.enduranceHr)) +
      out('bingo', 'Time to Bingo (fuel − reserve)', hm(o.bingoHr)) +
      '</div>';
    h += '<div class="ppcsmall"><button type="button" class="btn small" data-ppc-act="reserve450">Use 450 lb reserve</button> UH-60L weight limitations (' + esc(TM_CITE) + ' para 5-14): 22,000 lb; external lift mission 23,500 lb; ESSS ferry 24,500 lb; 20,500 lb with seven-lug wheels.</div>';
    h += '<label class="ppcfield ppcnotes"><span>Notes</span><textarea data-ppc="notes" rows="2" data-no-upper="1">' + esc(c.notes) + '</textarea></label>';
    h += '</section>';

    h += '<div class="ppcsharebar">' +
      '<button type="button" class="btn primary ppcsharebtn" data-ppc-act="share">Share to Fire Manager</button>' +
      '<button type="button" class="btn primary ppcprintbtn" data-ppc-act="print">Print / Save PDF</button>' +
      '</div>';
    h += '<div class="lcactions ppcactions">' +
      '<button type="button" class="btn" data-ppc-act="defaults">Save as Tail Defaults</button>' +
      '<button type="button" class="btn" data-ppc-act="copy">Copy Summary</button>' +
      '<button type="button" class="btn" data-ppc-act="showLC">Open Load Calc</button>' +
      '<button type="button" class="btn" data-ppc-act="close">Close</button>' +
      '</div>';
    h += '</div>';
    return h;
  }

  function render() {
    var slot = $('ppcSlot');
    if (!slot) return;
    if (!open) { slot.innerHTML = ''; return; }
    var tail = activeTail();
    var c = card(tail);
    syncFromLoadCalc(c, false);
    slot.innerHTML = html(c);
  }

  function ensureTabsOnLoadCalc() {
    var lcCardEl = $('lcCard');
    if (!lcCardEl || lcCardEl.querySelector('.ppctabs')) return;
    var bar = document.createElement('div');
    bar.className = 'ppctabs';
    bar.setAttribute('role', 'tablist');
    bar.innerHTML = '<button type="button" class="ppctab active" aria-selected="true">Interagency Load Calc (OAS-67)</button><button type="button" class="ppctab" data-ppc-open="1">UH-60L PPC (IPAC)</button>';
    lcCardEl.insertBefore(bar, lcCardEl.firstChild);
    bar.querySelector('[data-ppc-open]').addEventListener('click', function () { openPpc(); });
  }

  function openPpc() {
    open = true;
    var lcSlot = $('lcSlot');
    if (lcSlot) lcSlot.classList.add('ppc-hide-lc');
    render();
    var el = $('ppcCard');
    if (el && el.scrollIntoView) setTimeout(function () { try { el.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) {} }, 60);
  }
  function closePpc() { open = false; render(); var lcSlot = $('lcSlot'); if (lcSlot) lcSlot.classList.remove('ppc-hide-lc'); }
  function showLC() {
    closePpc();
    if (lcApi() && lcApi().open) lcApi().open(true);
    setTimeout(ensureTabsOnLoadCalc, 80);
  }

  // ---------------- apply to load calc ----------------
  function refText(c) {
    var kit = c.kit === 'blr' ? 'BLR FastFin RFMS (pilot entered)' : TM_CITE + ' Ch. 7A Fig 7A-6 Hover-Clean' + (c.drag === 'high' ? ' / Fig 7A-7 High Drag' : '');
    return kit + ' — pilot entered';
  }
  function applyToLoadCalc() {
    var c = card(activeTail());
    var o = compute(c);
    var api = lcApi();
    if (!api || typeof api.applyPpc !== 'function') { toast('Load Calc not available'); return; }
    if (o.maxGWHige === null && o.maxGWHoge === null && o.maxGWHogej === null) { toast('Enter Max Gross Weight HIGE / HOGE / HOGE-J first'); return; }
    var res = api.applyPpc({
      ref: refText(c),
      hige: o.maxGWHige === null ? '' : String(Math.round(o.maxGWHige)),
      hoge: o.maxGWHoge === null ? '' : String(Math.round(o.maxGWHoge)),
      hogej: o.maxGWHogej === null ? '' : String(Math.round(o.maxGWHogej))
    });
    if (!res || !res.ok) { toast(res && res.reason === 'locked' ? 'Load Calc is dual signed and locked — start a new daily Load Calc to change it' : (res && res.reason === 'signed' ? 'Load Calc is PIC signed — reopen it as a draft first' : 'Could not apply to Load Calc')); return; }
    toast('Applied to Load Calc Line 7a & 7b — verify against RFM / -10');
  }

  // ---------------- summary / share / print ----------------
  function summaryText(c) {
    var o = compute(c);
    var L = [];
    L.push('UH-60L PERFORMANCE PLANNING CARD (Army PPC / IPAC-style)');
    L.push('Tail: ' + (c.tail || '—') + '   Date: ' + c.date);
    L.push('Kit: ' + (c.kit === 'blr' ? 'UH-60L w/ BLR FastFin (RFMS pending)' : 'Standard UH-60L -10 (Non-BLR)') + '   Drag: ' + (c.drag === 'high' ? 'High Drag' : 'Clean'));
    var cfg = [];
    if (c.antiIce) cfg.push('Anti-ice'); if (c.heater) cfg.push('Heater'); if (c.heaterCab) cfg.push('Option II cabin heater'); if (c.irBenign) cfg.push('IR benign'); if (c.bladeErosion) cfg.push('Blade erosion kit'); if (c.ues) cfg.push('UES');
    L.push('Config: ' + (cfg.length ? cfg.join(', ') : 'Bleed air off') + ' · ' + o.bleed.label);
    L.push('');
    L.push('CONDITIONS');
    L.push('Departure: PA ' + txt(c.depPA) + ' ft  OAT ' + txt(c.depOAT) + '°C  DA ' + r0(o.depDA) + ' ft');
    L.push('Dest/Fire: PA ' + txt(c.destPA) + ' ft  OAT ' + txt(c.destOAT) + '°C  DA ' + r0(o.destDA) + ' ft');
    L.push('Gross Weight: ' + r0(o.gw) + ' lb   Fuel: ' + r0(o.fuel) + ' lb');
    if (c.atf || c.etf) L.push('ATF ' + txt(c.atf) + '   ETF ' + txt(c.etf));
    L.push('');
    L.push('SINGLE-ENGINE / OEI — ' + o.oeiStatus);
    L.push('SE Airspeed Min/Max: ' + txt(c.seMinKIAS) + ' / ' + txt(c.seMaxKIAS) + ' KIAS   Bucket/Min-Power: ' + txt(c.seBucketKIAS) + ' KIAS');
    L.push('OEI Torque Avail 2.5-min / 30-min / Cont: ' + r1(o.oei25) + ' / ' + r1(o.oei30) + ' / ' + r1(o.oeiCont) + ' %');
    L.push('SE Max GW (Level Flight): ' + r0(o.seMaxGW) + ' lb   Margin: ' + gwMarginTxt(o.seGwMargin));
    L.push('SE Rate of Climb/Descent: ' + txt(c.seRocFpm) + ' FPM');
    L.push('');
    L.push('HOVER & TAKEOFF');
    L.push('Max Torque Avail Dual 10-min / 30-min: ' + r1(o.dual10) + ' / ' + r1(o.dual30) + ' %');
    L.push('Hover Torque Req IGE / OGE: ' + r1(o.hovIGE) + ' / ' + r1(o.hovOGE) + ' %');
    L.push('Hover Torque Margin IGE / OGE: ' + marginTxt(o.marginIGE, ' %') + ' / ' + marginTxt(o.marginOGE, ' %'));
    L.push('Go/No-Go IGE: ' + txt(c.gngIGE) + ' → ' + (o.gngIGE || '—') + '   OGE: ' + txt(c.gngOGE) + ' → ' + (o.gngOGE || '—'));
    L.push('Max GW HIGE / HOGE / HOGE-J: ' + r0(o.maxGWHige) + ' / ' + r0(o.maxGWHoge) + ' / ' + r0(o.maxGWHogej) + ' lb');
    L.push('');
    L.push('CRUISE & LIMITS');
    L.push('Vne: ' + txt(c.vne) + ' KIAS   Max Range: ' + txt(c.maxRangeKIAS) + ' KIAS   Max Endurance: ' + txt(c.maxEndKIAS) + ' KIAS');
    L.push('Cruise Torque: ' + txt(c.cruiseTrq) + ' %   Cruise Fuel Flow: ' + txt(c.cruiseFF) + ' pph');
    L.push('Endurance: ' + hm(o.enduranceHr) + '   Time to Bingo: ' + hm(o.bingoHr) + (c.reserveLb ? ' (reserve ' + c.reserveLb + ' lb)' : ''));
    if (c.notes) L.push('Notes: ' + c.notes);
    L.push('');
    L.push('Chart values entered by the pilot from ' + TM_CITE + ' / IPAC.');
    L.push(REF_BANNER);
    L.push('Sent from Fire Bug — firebugheli.com');
    return L.join('\n');
  }
  function copyText(t, msg) {
    function fb() { var ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('data-no-upper', '1'); document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} document.body.removeChild(ta); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast(msg || 'Copied'); }, function () { fb(); toast(msg || 'Copied'); });
    else { fb(); toast(msg || 'Copied'); }
  }
  function shareCard() {
    var c = card(activeTail());
    var text = summaryText(c);
    window.__ppcLastShare = text;
    if (navigator.share) {
      navigator.share({ title: 'UH-60L PPC ' + (c.tail || '') + ' ' + c.date, text: text }).then(function () { toast('PPC shared'); }, function () { copyText(text, 'Share cancelled — PPC summary copied'); });
    } else {
      copyText(text, 'PPC summary copied — paste into a text to your Fire Manager');
    }
  }
  var PRINT_CSS = 'body{font-family:Arial,Helvetica,sans-serif;color:#000;margin:14px}h1{font-size:18px;margin:0 0 2px}h2{font-size:13px;margin:12px 0 4px;border-bottom:2px solid #000}' +
    '.sub{font-size:11px;margin-bottom:6px}.ref{border:2px solid #000;padding:4px 6px;font-weight:bold;font-size:11px;margin:6px 0}' +
    'table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #444;padding:3px 6px;text-align:left}th{width:62%;background:#eee}' +
    '.badge{font-weight:bold;font-size:13px;margin:4px 0}.foot{font-size:10px;margin-top:10px}@media print{body{margin:8mm}}';
  function row(k, v) { return '<tr><th>' + k + '</th><td>' + v + '</td></tr>'; }
  function printHtml(c) {
    var o = compute(c);
    var h = '<h1>UH-60L Performance Planning Card</h1><div class="sub">Army PPC / IPAC-style · Tail ' + esc(c.tail || '—') + ' · ' + esc(c.date) + ' · ' + (c.kit === 'blr' ? 'UH-60L w/ BLR FastFin (RFMS pending)' : 'Standard UH-60L -10 (Non-BLR)') + ' · ' + (c.drag === 'high' ? 'High Drag' : 'Clean') + '</div>';
    h += '<div class="ref">' + REF_BANNER + '</div>';
    h += '<h2>Conditions</h2><table>' +
      row('Departure PA / OAT', esc(txt(c.depPA)) + ' ft / ' + esc(txt(c.depOAT)) + ' °C') +
      row('Departure Density Altitude', r0(o.depDA) + ' ft') +
      row('Destination / Fire PA / OAT', esc(txt(c.destPA)) + ' ft / ' + esc(txt(c.destOAT)) + ' °C') +
      row('Destination / Fire Density Altitude', r0(o.destDA) + ' ft') +
      row('Aircraft Gross Weight', r0(o.gw) + ' lb') + row('Fuel On Board', r0(o.fuel) + ' lb') +
      row('Bleed-air correction', esc(o.bleed.label)) + '</table>';
    h += '<h2>Single-Engine / OEI</h2><div class="badge">' + esc(o.oeiStatus) + '</div><table>' +
      row('Single-Engine Airspeed Min / Max', esc(txt(c.seMinKIAS)) + ' / ' + esc(txt(c.seMaxKIAS)) + ' KIAS') +
      row('Bucket / Min-Power SE Speed', esc(txt(c.seBucketKIAS)) + ' KIAS') +
      row('Max Torque Avail OEI 2.5-min / 30-min / Cont', r1(o.oei25) + ' / ' + r1(o.oei30) + ' / ' + r1(o.oeiCont) + ' %') +
      row('SE Max Gross Weight (Level Flight)', r0(o.seMaxGW) + ' lb') +
      row('SE GW Margin', gwMarginTxt(o.seGwMargin)) +
      row('SE Rate of Climb / Descent', esc(txt(c.seRocFpm)) + ' FPM') + '</table>';
    h += '<h2>Hover &amp; Takeoff</h2><table>' +
      row('Max Torque Avail Dual 10-min / 30-min', r1(o.dual10) + ' / ' + r1(o.dual30) + ' %') +
      row('Hover Torque Required IGE / OGE', r1(o.hovIGE) + ' / ' + r1(o.hovOGE) + ' %') +
      row('Hover Torque Margin IGE / OGE', marginTxt(o.marginIGE, ' %') + ' / ' + marginTxt(o.marginOGE, ' %')) +
      row('Go/No-Go Torque IGE / OGE', esc(txt(c.gngIGE)) + ' / ' + esc(txt(c.gngOGE)) + ' %') +
      row('Go/No-Go Result IGE / OGE', (o.gngIGE || '—') + ' / ' + (o.gngOGE || '—')) +
      row('Max Gross Weight HIGE / HOGE / HOGE-J', r0(o.maxGWHige) + ' / ' + r0(o.maxGWHoge) + ' / ' + r0(o.maxGWHogej) + ' lb') + '</table>';
    h += '<h2>Cruise &amp; Limits</h2><table>' +
      row('V<sub>NE</sub>', esc(txt(c.vne)) + ' KIAS') +
      row('Max Range / Max Endurance', esc(txt(c.maxRangeKIAS)) + ' / ' + esc(txt(c.maxEndKIAS)) + ' KIAS') +
      row('Cruise Torque / Fuel Flow', esc(txt(c.cruiseTrq)) + ' % / ' + esc(txt(c.cruiseFF)) + ' pph') +
      row('Endurance / Time to Bingo', hm(o.enduranceHr) + ' / ' + hm(o.bingoHr)) + '</table>';
    if (c.notes) h += '<h2>Notes</h2><div>' + esc(c.notes) + '</div>';
    h += '<div class="foot">Chart-derived values entered by the pilot from ' + esc(TM_CITE) + ' Chapter 7A / IPAC. Fire Bug computes only standard-atmosphere DA, margins, and endurance. Fire Bug — firebugheli.com</div>';
    return h;
  }
  function printCard() {
    var c = card(activeTail());
    var htmlDoc = '<!doctype html><html><head><meta charset="utf-8"><title>UH-60L PPC ' + esc(c.tail) + ' ' + esc(c.date) + '</title><style>' + PRINT_CSS + '</style></head><body>' + printHtml(c) +
      '<script>window.onload=function(){setTimeout(function(){window.print();},250);};<\/script></body></html>';
    var w = null;
    try { w = window.open('', '_blank'); } catch (e) { w = null; }
    if (w && w.document) {
      w.document.open(); w.document.write(htmlDoc); w.document.close();
      window.__ppcLastPrint = { mode: 'window', tail: c.tail };
      return;
    }
    var root = $('ppcPrintRoot');
    if (!root) { root = document.createElement('div'); root.id = 'ppcPrintRoot'; document.body.appendChild(root); }
    root.innerHTML = '<style>' + PRINT_CSS + '</style>' + printHtml(c);
    document.body.classList.add('ppc-printing');
    window.__ppcLastPrint = { mode: 'inline', tail: c.tail };
    var cleanup = function () { document.body.classList.remove('ppc-printing'); window.removeEventListener('afterprint', cleanup); };
    window.addEventListener('afterprint', cleanup);
    try { window.print(); } catch (e) {}
  }

  // ---------------- events ----------------
  function onInput(ev) {
    var el = ev.target;
    if (!el || !el.dataset) return;
    var c = card(activeTail());
    if (el.dataset.ppc !== undefined) {
      c[el.dataset.ppc] = el.value;
      if (['depPA', 'depOAT', 'destPA', 'destOAT', 'gw', 'fuelLb'].indexOf(el.dataset.ppc) >= 0) c.manual[el.dataset.ppc] = true;
      saveCard(c);
      refreshOutputs();
    }
  }
  function onChange(ev) {
    var el = ev.target;
    if (!el || !el.dataset) return;
    var c = card(activeTail());
    if (el.dataset.ppcChk !== undefined) { c[el.dataset.ppcChk] = !!el.checked; saveCard(c); render(); return; }
    if (el.dataset.ppcKit !== undefined) { c.kit = el.dataset.ppcKit; saveCard(c); render(); return; }
    if (el.dataset.ppcSel !== undefined) { c[el.dataset.ppcSel] = el.value; saveCard(c); render(); return; }
    if (el.id === 'ppcPackFile' && el.files && el.files[0]) {
      var f = el.files[0];
      var rd = new FileReader();
      rd.onload = function () {
        var parsed = null;
        try { parsed = JSON.parse(String(rd.result)); } catch (e) { parsed = null; }
        if (!parsed || typeof parsed !== 'object') { toast('Chart pack must be a JSON file'); return; }
        save(PACK_LS, { name: f.name, citation: typeof parsed.citation === 'string' ? parsed.citation.slice(0, 200) : '', importedAt: new Date().toISOString() });
        toast('Chart pack saved on this device — lookup stays off until verified');
        render();
      };
      rd.readAsText(f);
    }
  }
  function refreshOutputs() {
    // Re-render outputs without losing focus: update text nodes only.
    var slot = $('ppcSlot');
    if (!slot || !open) return;
    var c = card(activeTail());
    var tmp = document.createElement('div');
    tmp.innerHTML = html(c);
    Array.prototype.forEach.call(tmp.querySelectorAll('[data-ppc-out]'), function (n) {
      var cur = slot.querySelector('[data-ppc-out="' + n.getAttribute('data-ppc-out') + '"]');
      if (cur) { cur.innerHTML = n.innerHTML; cur.className = n.className; }
    });
  }
  function onClick(ev) {
    var b = ev.target.closest ? ev.target.closest('[data-ppc-act],[data-ppc-open],#prePpcBtn') : null;
    if (!b) return;
    if (b.id === 'prePpcBtn' || b.dataset.ppcOpen) { ev.preventDefault(); openPpc(); return; }
    var act = b.dataset.ppcAct;
    if (act === 'noop') return;
    if (act === 'close') { closePpc(); return; }
    if (act === 'showLC') { showLC(); return; }
    if (act === 'share') { shareCard(); return; }
    if (act === 'print') { printCard(); return; }
    if (act === 'copy') { copyText(summaryText(card(activeTail())), 'PPC summary copied'); return; }
    if (act === 'applyLC') { applyToLoadCalc(); return; }
    if (act === 'resync') { var c = card(activeTail()); syncFromLoadCalc(c, true); render(); toast('PPC synced from Load Calc / HMGB brief'); return; }
    if (act === 'reserve450') { var c2 = card(activeTail()); c2.reserveLb = '450'; saveCard(c2); render(); return; }
    if (act === 'defaults') {
      var c3 = card(activeTail()); var s = store(); if (!s.defaults) s.defaults = {};
      var d = {}; DEFAULT_FIELDS.forEach(function (f) { d[f] = c3[f]; }); s.defaults[c3.tail] = d; s.tails[c3.tail] = c3; save(PPC_LS, s);
      toast('Saved as defaults for ' + (c3.tail || 'this tail')); return;
    }
    if (act === 'clearPack') { try { localStorage.removeItem(lsKey(PACK_LS)); } catch (e) {} render(); return; }
  }

  function init() {
    if (!$('ppcSlot')) {
      var lc = $('lcSlot');
      if (lc) { var s = document.createElement('div'); s.id = 'ppcSlot'; s.className = 'ppcslot'; lc.parentNode.insertBefore(s, lc.nextSibling); }
    }
    var row = document.querySelector('.ckrow.ckloadcalc');
    if (row && !$('prePpcBtn')) {
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'btn small ckloadcalcbtn ckppcbtn'; btn.id = 'prePpcBtn';
      btn.textContent = 'Open UH-60L PPC';
      var lcBtn = $('preLoadCalcBtn');
      if (lcBtn && lcBtn.parentNode === row) row.insertBefore(btn, lcBtn.nextSibling); else row.appendChild(btn);
    }
    document.addEventListener('click', onClick, true);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    var tailSel = $('opsTail');
    if (tailSel) tailSel.addEventListener('change', function () { setTimeout(render, 50); });
    var lcSlot = $('lcSlot');
    if (lcSlot && window.MutationObserver) new MutationObserver(function () { ensureTabsOnLoadCalc(); }).observe(lcSlot, { childList: true, subtree: true });
    ensureTabsOnLoadCalc();
  }

  window.FireBugPPC = {
    open: openPpc,
    close: closePpc,
    render: render,
    card: function () { return card(activeTail()); },
    compute: function () { return compute(card(activeTail())); },
    summaryText: function () { return summaryText(card(activeTail())); },
    printHtml: function () { return printHtml(card(activeTail())); },
    densityAltitude: densityAltitude,
    TM_CITE: TM_CITE
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
