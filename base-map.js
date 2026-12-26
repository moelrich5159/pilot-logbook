/* Fire Bug v37.0 — Interactive Aerial Base Map (Leaflet + USGS National Map / Esri World Imagery + Offline Fallback),
 * 10 Overhead 2D Helicopter Silhouettes, Vehicles/Base Equipment Palette, Radio Tower & Drawable Powerlines Hazards,
 * HMGB Welcome & House Rules, and Crew Local Intel Message Board with Profanity Filter. */
(function () {
  'use strict';
  var IS_DEMO = new URLSearchParams(location.search).get('demo') === '1';
  function lsKey(k) { return IS_DEMO ? 'demo.' + k : k; }
  function load(k, fb) { try { var v = localStorage.getItem(lsKey(k)); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } }
  function save(k, v) { try { localStorage.setItem(lsKey(k), JSON.stringify(v)); return true; } catch (e) { return false; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uid(p) { return (p || 'm') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6); }
  function $(id) { return document.getElementById(id); }
  function toast(m) { var t = $('toast'), tm = $('toastMsg'); if (!t || !tm) return; tm.textContent = m; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 2800); }

  var MAP_LS = 'hlog.basemap.v37';
  var INTEL_LS = 'hlog.localintel.v37';

  // ---------------- Overhead 2D Helicopter Silhouettes (v37.5 redraw: planform-accurate, nose up) ----------------
  var HELI_TYPES = [
    { id: 'uh60',  name: 'UH-60 / S-70 Black Hawk' },
    { id: 'ch47',  name: 'CH-47 Chinook' },
    { id: 's64',   name: 'S-64 Skycrane' },
    { id: 'ch46',  name: 'CH-46 / BV-107' },
    { id: 's61',   name: 'S-61 Sea King' },
    { id: 'b205',  name: 'Bell 212 / 205' },
    { id: 'b407',  name: 'Bell 407' },
    { id: 'as350', name: 'AS350 / H125' },
    { id: 'md500', name: 'MD500' },
    { id: 'kmax',  name: 'K-Max' },
    { id: 'b206',  name: 'Bell 206' },
    { id: 'empty', name: 'Empty Pad (No Aircraft)' }
  ];
  var PAD_PICK_TYPES = HELI_TYPES.filter(function (h) { return h.id !== 'b206'; });

  // Rotor blade from hub (hx,hy) at compass angle deg (0 = up/nose, clockwise), length L.
  function blade(hx, hy, deg, L, w, fill, sweep) {
    var a = deg * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a), px = Math.cos(a), py = Math.sin(a);
    var hw = w / 2, tip = L, sw = sweep || 0;
    function P(along, side) { return (hx + dx * along + px * side).toFixed(2) + ',' + (hy + dy * along + py * side).toFixed(2); }
    return '<polygon points="' + P(1.5, -hw) + ' ' + P(tip - L * 0.12, -hw) + ' ' + P(tip, -hw + sw) + ' ' + P(tip, hw + sw) + ' ' + P(tip - L * 0.12, hw) + ' ' + P(1.5, hw) + '" fill="' + fill + '" stroke="#0f172a" stroke-width="0.45" stroke-linejoin="round"/>';
  }
  function rotor(hx, hy, n, L, w, fill, startDeg, sweep, hub) {
    var s = '<circle cx="' + hx + '" cy="' + hy + '" r="' + L + '" fill="none" stroke="' + fill + '" stroke-width="0.5" stroke-dasharray="1.6 1.6" opacity="0.55"/>';
    for (var i = 0; i < n; i++) s += blade(hx, hy, (startDeg || 0) + i * 360 / n, L, w, fill, sweep);
    s += '<circle cx="' + hx + '" cy="' + hy + '" r="' + (hub || 2.2) + '" fill="#334155" stroke="#0f172a" stroke-width="0.6"/>';
    return s;
  }
  function tailRotor(cx, cy, r, vertical) {
    // small tail rotor disc seen edge/plan on the starboard side
    var s = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="rgba(248,250,252,0.18)" stroke="#f8fafc" stroke-width="0.6"/>';
    s += vertical ? '<path d="M' + cx + ' ' + (cy - r) + 'V' + (cy + r) + '" stroke="#f8fafc" stroke-width="1"/>' : '<path d="M' + (cx - r) + ' ' + cy + 'H' + (cx + r) + '" stroke="#f8fafc" stroke-width="1"/>';
    s += '<circle cx="' + cx + '" cy="' + cy + '" r="0.9" fill="#f59e0b"/>';
    return s;
  }
  var BODY = '#e2e8f0', DARK = '#0f172a';

  function heliSvg(type, size) {
    var s = size || 44;
    var t = type || 'uh60';
    var inner = '';
    if (t === 'empty') {
      inner = '<circle cx="32" cy="32" r="22" fill="rgba(15,23,42,0.35)" stroke="#fbbf24" stroke-width="2" stroke-dasharray="5 3"/><path d="M32 20v24M20 32h24" stroke="#fbbf24" stroke-width="1.6" opacity="0.8"/>';
    } else if (t === 'ch47') {
      // KEEP: Matt likes the existing Chinook
      inner = '<rect x="26" y="13" width="12" height="38" rx="6" fill="#f8fafc" stroke="#0f172a" stroke-width="1.5"/>' +
        '<rect x="24" y="20" width="3" height="24" rx="1.5" fill="#cbd5e1"/><rect x="37" y="20" width="3" height="24" rx="1.5" fill="#cbd5e1"/>' +
        '<circle cx="32" cy="18" r="14" fill="none" stroke="#f59e0b" stroke-width="1.6" stroke-dasharray="4 3"/>' +
        '<circle cx="32" cy="46" r="14" fill="none" stroke="#f59e0b" stroke-width="1.6" stroke-dasharray="4 3"/>' +
        '<path d="M18 18h28M32 4v28M18 46h28M32 32v28" stroke="#f8fafc" stroke-width="1.8" stroke-linecap="round"/>' +
        '<circle cx="32" cy="18" r="2.5" fill="#f59e0b"/><circle cx="32" cy="46" r="2.5" fill="#f59e0b"/>';
    } else if (t === 'uh60') {
      // UH-60 / S-70 Black Hawk: tapered nose, wide cabin, twin engine nacelles on the shoulders,
      // slim tail boom, wide swept stabilator, starboard tail rotor, 4-blade rotor with swept tips.
      inner =
        // stabilator (wide, slightly swept trapezoid) drawn first so boom sits on top
        '<path d="M20.5 55.2 L28.6 52.2 H35.4 L43.5 55.2 L42.6 58.4 L35 56.6 H29 L21.4 58.4 Z" fill="#cbd5e1" stroke="' + DARK + '" stroke-width="0.7" stroke-linejoin="round"/>' +
        // tail boom + tail pylon
        '<path d="M29.6 36 L28.9 53.5 Q28.9 56 30.4 57.6 H33.6 Q35.1 56 35.1 53.5 L34.4 36 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.7" stroke-linejoin="round"/>' +
        // tail rotor drive shaft fairing on starboard side of pylon + tail rotor (starboard)
        '<path d="M34.6 53.2 H38.2" stroke="' + BODY + '" stroke-width="1.6" stroke-linecap="round"/>' +
        tailRotor(40.4, 53.4, 3.6, true) +
        // engine nacelles (cheek/shoulder pods) left & right of upper cabin
        '<path d="M22.2 17.5 Q22 14.5 24.6 14.2 Q27 14.2 27 17.5 L27 27 Q26.8 29.6 24.6 29.6 Q22.3 29.4 22.2 26.8 Z" fill="#94a3b8" stroke="' + DARK + '" stroke-width="0.7"/>' +
        '<path d="M41.8 17.5 Q42 14.5 39.4 14.2 Q37 14.2 37 17.5 L37 27 Q37.2 29.6 39.4 29.6 Q41.7 29.4 41.8 26.8 Z" fill="#94a3b8" stroke="' + DARK + '" stroke-width="0.7"/>' +
        '<path d="M23.4 28.6h2.4M38.2 28.6h2.4" stroke="#1e293b" stroke-width="1.2"/>' +
        // fuselage: pointed nose, cockpit, wide cabin, taper to boom
        '<path d="M32 3.2 C34.4 4.2 36.2 7.2 36.8 11.2 C37.3 14.6 37.4 18 37.3 22 C37.2 27.5 36.4 32.2 34.6 36.2 H29.4 C27.6 32.2 26.8 27.5 26.7 22 C26.6 18 26.7 14.6 27.2 11.2 C27.8 7.2 29.6 4.2 32 3.2 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.8" stroke-linejoin="round"/>' +
        // cockpit glazing
        '<path d="M32 5.2 C33.6 6.2 34.8 8.4 35.2 11.2 H28.8 C29.2 8.4 30.4 6.2 32 5.2 Z" fill="#1e3a5f" stroke="' + DARK + '" stroke-width="0.4"/>' +
        '<path d="M27.4 12.6 H36.6" stroke="#1e3a5f" stroke-width="1.1"/>' +
        // cabin roof panel line
        '<path d="M28.6 17 H35.4 V31 H28.6 Z" fill="none" stroke="#94a3b8" stroke-width="0.5"/>' +
        // main gear sponsons
        '<ellipse cx="25.6" cy="31.5" rx="1.3" ry="3" fill="#94a3b8" stroke="' + DARK + '" stroke-width="0.5"/>' +
        '<ellipse cx="38.4" cy="31.5" rx="1.3" ry="3" fill="#94a3b8" stroke="' + DARK + '" stroke-width="0.5"/>' +
        rotor(32, 23.5, 4, 21.5, 2.3, '#f8fafc', 22, 1.1, 2.4);
    } else if (t === 's64') {
      // S-64 Skycrane: forward cockpit pod, narrow spine/tail boom, no cabin, wide splayed main gear legs, 6-blade rotor
      inner =
        // tailplane
        '<path d="M26.5 55 L37.5 55 L37 57.4 L27 57.4 Z" fill="#cbd5e1" stroke="' + DARK + '" stroke-width="0.6"/>' +
        // spine
        '<path d="M29.6 17 H34.4 L34 54.5 H30 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.7"/>' +
        '<path d="M30.4 54.5 L29.6 59 H34.4 L33.6 54.5 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.6"/>' +
        tailRotor(36.6, 56.4, 2.8, true) +
        // outrigger main gear legs
        '<path d="M29.8 33 L19.5 36.5 M34.2 33 L44.5 36.5" stroke="#cbd5e1" stroke-width="1.8" stroke-linecap="round"/>' +
        '<path d="M19.5 33.5 V40 M44.5 33.5 V40" stroke="#1e293b" stroke-width="2.4" stroke-linecap="round"/>' +
        // cockpit pod
        '<path d="M32 3.5 C35.6 3.5 37.6 6.5 37.6 10.5 V16.5 Q37.6 19 35 19 H29 Q26.4 19 26.4 16.5 V10.5 C26.4 6.5 28.4 3.5 32 3.5 Z" fill="#f97316" stroke="' + DARK + '" stroke-width="0.8"/>' +
        '<path d="M32 5 C34.4 5 35.8 7.2 35.8 10.4 H28.2 C28.2 7.2 29.6 5 32 5 Z" fill="#1e3a5f" stroke="' + DARK + '" stroke-width="0.4"/>' +
        rotor(32, 25.5, 6, 22, 2.0, '#f8fafc', 0, 0.6, 2.6);
    } else if (t === 'ch46') {
      // CH-46 / BV-107: tandem rotors, slim fuselage, aft stub-wing sponsons
      inner =
        '<path d="M20.5 42.5 L27 40.5 H37 L43.5 42.5 L43 47.5 L37 46 H27 L21 47.5 Z" fill="#cbd5e1" stroke="' + DARK + '" stroke-width="0.7" stroke-linejoin="round"/>' +
        '<path d="M32 5.5 C35 5.5 36.6 8 36.8 12 V47 Q36.8 52 34.5 53.5 H29.5 Q27.2 52 27.2 47 V12 C27.4 8 29 5.5 32 5.5 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.8"/>' +
        '<path d="M32 6.8 C34 6.8 35.2 8.6 35.3 11.4 H28.7 C28.8 8.6 30 6.8 32 6.8 Z" fill="#1e3a5f" stroke="' + DARK + '" stroke-width="0.4"/>' +
        '<path d="M28.6 49.5 H35.4" stroke="#64748b" stroke-width="0.8"/>' +
        rotor(32, 14.5, 3, 15.5, 1.9, '#f8fafc', 0, 0.6, 1.9) +
        rotor(32, 45.5, 3, 15.5, 1.9, '#f8fafc', 60, 0.6, 1.9);
    } else if (t === 's61') {
      // S-61 Sea King: boat-hull fuselage, mid sponsons with floats, 5-blade rotor, tail rotor, folding tail pylon
      inner =
        '<path d="M29.8 40 L29.2 54 H34.8 L34.2 40 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.7"/>' +
        '<path d="M28.6 53.5 L27.4 59.5 H36.6 L35.4 53.5 Z" fill="#cbd5e1" stroke="' + DARK + '" stroke-width="0.6"/>' +
        '<path d="M34.6 55 H37.4" stroke="' + BODY + '" stroke-width="1.4"/>' +
        tailRotor(39.4, 55.2, 3.2, true) +
        // sponsons + floats
        '<path d="M25.5 31 L17.5 33.5 L17.5 38 L25.5 37 Z" fill="#94a3b8" stroke="' + DARK + '" stroke-width="0.6"/>' +
        '<path d="M38.5 31 L46.5 33.5 L46.5 38 L38.5 37 Z" fill="#94a3b8" stroke="' + DARK + '" stroke-width="0.6"/>' +
        '<ellipse cx="17.8" cy="36" rx="2.6" ry="6.2" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.7"/>' +
        '<ellipse cx="46.2" cy="36" rx="2.6" ry="6.2" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.7"/>' +
        // hull
        '<path d="M32 4 C36 4.5 38.2 8 38.6 13.5 L39 30 C39 36 37.6 40.5 35 42.5 H29 C26.4 40.5 25 36 25 30 L25.4 13.5 C25.8 8 28 4.5 32 4 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.8"/>' +
        '<path d="M32 5.6 C34.8 6 36.4 8.6 36.7 12 H27.3 C27.6 8.6 29.2 6 32 5.6 Z" fill="#1e3a5f" stroke="' + DARK + '" stroke-width="0.4"/>' +
        rotor(32, 22, 5, 21, 2.1, '#f8fafc', 0, 0.7, 2.3);
    } else if (t === 'b205' || t === 'b212') {
      // Bell 205 / 212: rounded Huey cabin, long slim boom, skids, big 2-blade main rotor, tail rotor
      inner =
        '<path d="M30.2 31 L29.6 55.5 H34.4 L33.8 31 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.7"/>' +
        '<path d="M27 53.5 H37 L36.4 56.2 H27.6 Z" fill="#cbd5e1" stroke="' + DARK + '" stroke-width="0.5"/>' +
        '<path d="M31.2 55.5 L30.6 60 H33.4 L32.8 55.5 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.5"/>' +
        tailRotor(36.4, 56.8, 3.4, true) +
        // skids
        '<path d="M23.6 12.5 V36 M40.4 12.5 V36" stroke="#cbd5e1" stroke-width="1.3" stroke-linecap="round"/>' +
        '<path d="M23.6 19 H27 M23.6 30 H27 M40.4 19 H37 M40.4 30 H37" stroke="#cbd5e1" stroke-width="0.9"/>' +
        // cabin
        '<path d="M32 5 C37.4 5 40.2 9.5 40.2 16 V25 C40.2 30 37.4 33 32 33 C26.6 33 23.8 30 23.8 25 V16 C23.8 9.5 26.6 5 32 5 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.8"/>' +
        '<path d="M32 6.6 C36 6.6 38.2 10 38.4 14.6 H25.6 C25.8 10 28 6.6 32 6.6 Z" fill="#1e3a5f" stroke="' + DARK + '" stroke-width="0.4"/>' +
        rotor(32, 21.5, 2, 26, 3.0, '#f8fafc', 78, 0, 2.2);
    } else if (t === 'b407') {
      // Bell 407: slim cabin, skids, 4-blade rotor, tail rotor
      inner =
        '<path d="M30.8 30 L30.3 55 H33.7 L33.2 30 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.6"/>' +
        '<path d="M27.6 52.5 H36.4 L36 54.8 H28 Z" fill="#cbd5e1" stroke="' + DARK + '" stroke-width="0.5"/>' +
        '<path d="M31.4 55 L31 59.5 H33 L32.6 55 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.5"/>' +
        tailRotor(35.8, 56.2, 3.0, true) +
        '<path d="M24.6 15 V35 M39.4 15 V35" stroke="#cbd5e1" stroke-width="1.2" stroke-linecap="round"/>' +
        '<path d="M32 5.5 C36 5.5 38.2 10 38.2 16.5 V25 C38.2 29.5 35.8 32 32 32 C28.2 32 25.8 29.5 25.8 25 V16.5 C25.8 10 28 5.5 32 5.5 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.8"/>' +
        '<path d="M32 7 C34.8 7 36.4 10.2 36.6 14.6 H27.4 C27.6 10.2 29.2 7 32 7 Z" fill="#1e3a5f" stroke="' + DARK + '" stroke-width="0.4"/>' +
        rotor(32, 21, 4, 22.5, 1.9, '#f8fafc', 30, 0.5, 1.9);
    } else if (t === 'as350') {
      // AS350 / H125 AStar: teardrop cabin, skids, 3-blade Starflex rotor, tail rotor
      inner =
        '<path d="M30.9 29 L30.4 54.5 H33.6 L33.1 29 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.6"/>' +
        '<path d="M27.5 51.5 H36.5 L36 54 H28 Z" fill="#cbd5e1" stroke="' + DARK + '" stroke-width="0.5"/>' +
        '<path d="M31.4 54.5 L31 59.5 H33 L32.6 54.5 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.5"/>' +
        tailRotor(35.8, 55.8, 3.0, true) +
        '<path d="M24.4 16 V36 M39.6 16 V36" stroke="#cbd5e1" stroke-width="1.2" stroke-linecap="round"/>' +
        '<path d="M32 5 C36.6 5 39 10.5 39 17.5 C39 25 36.6 31.5 32 31.5 C27.4 31.5 25 25 25 17.5 C25 10.5 27.4 5 32 5 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.8"/>' +
        '<path d="M32 6.6 C35.2 6.6 37 10.4 37.2 15.2 H26.8 C27 10.4 28.8 6.6 32 6.6 Z" fill="#1e3a5f" stroke="' + DARK + '" stroke-width="0.4"/>' +
        rotor(32, 20.5, 3, 22, 2.4, '#f8fafc', 0, 0.4, 2.2);
    } else if (t === 'md500') {
      // MD500: egg-shaped fuselage, slim boom, T-tail with endplates, 5-blade rotor
      inner =
        '<path d="M31.2 31 L30.9 53 H33.1 L32.8 31 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.6"/>' +
        '<path d="M26.5 53.5 H37.5 V56 H26.5 Z" fill="#cbd5e1" stroke="' + DARK + '" stroke-width="0.5"/>' +
        '<path d="M26.5 51.5 V58 M37.5 51.5 V58" stroke="#cbd5e1" stroke-width="1.3" stroke-linecap="round"/>' +
        tailRotor(35.2, 54.8, 2.6, true) +
        '<path d="M24.8 20 V35 M39.2 20 V35" stroke="#cbd5e1" stroke-width="1.1" stroke-linecap="round"/>' +
        '<ellipse cx="32" cy="19.5" rx="7.2" ry="12.5" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.8"/>' +
        '<path d="M32 8.4 C35.4 8.4 37.4 12 37.6 17 H26.4 C26.6 12 28.6 8.4 32 8.4 Z" fill="#1e3a5f" stroke="' + DARK + '" stroke-width="0.4"/>' +
        rotor(32, 21.5, 5, 19.5, 1.6, '#f8fafc', 0, 0.4, 1.8);
    } else if (t === 'kmax') {
      // K-Max: very narrow fuselage, twin intermeshing rotors on canted pylons, small tail
      inner =
        '<path d="M30.8 34 L30.4 55 H33.6 L33.2 34 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.6"/>' +
        '<path d="M28 53 H36 V55.4 H28 Z" fill="#cbd5e1" stroke="' + DARK + '" stroke-width="0.5"/>' +
        tailRotor(35.8, 55.5, 2.6, true) +
        '<path d="M25.5 30 L22 40 M38.5 30 L42 40" stroke="#cbd5e1" stroke-width="1.2"/>' +
        '<path d="M20 40.5 H24 M40 40.5 H44" stroke="#1e293b" stroke-width="2" stroke-linecap="round"/>' +
        '<path d="M32 6 C34.4 6 35.6 9 35.6 14 L35.2 34 H28.8 L28.4 14 C28.4 9 29.6 6 32 6 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.8"/>' +
        '<path d="M32 7.4 C33.6 7.4 34.4 9.6 34.4 13 H29.6 C29.6 9.6 30.4 7.4 32 7.4 Z" fill="#1e3a5f" stroke="' + DARK + '" stroke-width="0.4"/>' +
        '<path d="M28.6 20 L24.5 22.5 M35.4 20 L39.5 22.5" stroke="#94a3b8" stroke-width="1.8" stroke-linecap="round"/>' +
        rotor(24.5, 23, 2, 20, 2.2, '#f8fafc', 62, 0, 1.8) +
        rotor(39.5, 23, 2, 20, 2.2, '#f8fafc', -62, 0, 1.8);
    } else {
      // Bell 206: light single, 2-blade
      inner =
        '<path d="M31 30 L30.6 55 H33.4 L33 30 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.6"/>' +
        '<path d="M28 52.5 H36 V54.6 H28 Z" fill="#cbd5e1" stroke="' + DARK + '" stroke-width="0.5"/>' +
        tailRotor(35.6, 55.6, 2.8, true) +
        '<path d="M25.2 16 V35 M38.8 16 V35" stroke="#cbd5e1" stroke-width="1.1" stroke-linecap="round"/>' +
        '<path d="M32 6 C36 6 38 10.5 38 17 V25 C38 29.5 35.6 32 32 32 C28.4 32 26 29.5 26 25 V17 C26 10.5 28 6 32 6 Z" fill="' + BODY + '" stroke="' + DARK + '" stroke-width="0.8"/>' +
        '<path d="M32 7.4 C34.8 7.4 36.2 10.6 36.4 14.8 H27.6 C27.8 10.6 29.2 7.4 32 7.4 Z" fill="#1e3a5f" stroke="' + DARK + '" stroke-width="0.4"/>' +
        rotor(32, 21, 2, 23, 2.4, '#f8fafc', 80, 0, 1.8);
    }
    return '<svg viewBox="0 0 64 64" width="' + s + '" height="' + s + '" class="heli-svg" data-heli="' + esc(t) + '" aria-hidden="true">' + inner + '</svg>';
  }

  // ---------------- Base Equipment, Vehicles & Hazards Palette ----------------
  var MARKER_CATALOG = [
    // Base & Facilities
    { id: 'portajohn', group: 'Base & Facilities', label: 'Porta-John / Latrine', color: '#38bdf8', vb: '0 0 36 28', icon: '<rect x="2" y="5" width="15" height="21" rx="2" fill="#2563eb" stroke="#0f172a" stroke-width="1.2"/><rect x="19" y="5" width="15" height="21" rx="2" fill="#16a34a" stroke="#0f172a" stroke-width="1.2"/><path d="M2.8 9 Q9.5 1.5 16.2 9 Z" fill="#f8fafc" stroke="#94a3b8" stroke-width="0.8"/><path d="M19.8 9 Q26.5 1.5 33.2 9 Z" fill="#f8fafc" stroke="#94a3b8" stroke-width="0.8"/><path d="M4.5 7.6 Q9.5 3.6 14.5 7.6" fill="none" stroke="#cbd5e1" stroke-width="0.8"/><path d="M21.5 7.6 Q26.5 3.6 31.5 7.6" fill="none" stroke="#cbd5e1" stroke-width="0.8"/><circle cx="14.2" cy="6.2" r="1.5" fill="#475569" stroke="#f8fafc" stroke-width="0.6"/><circle cx="31.2" cy="6.2" r="1.5" fill="#475569" stroke="#f8fafc" stroke-width="0.6"/><text x="9.5" y="21" text-anchor="middle" fill="#fff" font-size="10" font-weight="900" font-family="Arial, sans-serif">M</text><text x="26.5" y="21" text-anchor="middle" fill="#fff" font-size="10" font-weight="900" font-family="Arial, sans-serif">F</text>' },
    { id: 'baseops',   group: 'Base & Facilities', label: 'Base Ops',   color: '#f59e0b', icon: '<path d="M4 13l10-8 10 8v11H4z" fill="#f59e0b" stroke="#0f172a" stroke-width="1.5"/><rect x="11" y="16" width="6" height="8" fill="#0f172a"/>' },
    { id: 'atc',       group: 'Base & Facilities', label: 'ATC / Temp Tower', color: '#a855f7', icon: '<path d="M9 24l2-11h6l2 11M7 13h14l2-6H5zM14 7V3" fill="#a855f7" stroke="#0f172a" stroke-width="1.5"/>' },
    { id: 'fuelpit',   group: 'Base & Facilities', label: 'Fuel Pit',   color: '#ef4444', icon: '<rect x="6" y="7" width="11" height="17" rx="2" fill="#ef4444" stroke="#0f172a" stroke-width="1.5"/><path d="M17 11h4v8a2 2 0 0 1-2 2h-2" fill="none" stroke="#f8fafc" stroke-width="2"/><rect x="9" y="10" width="5" height="4" fill="#f8fafc"/>' },
    { id: 'briefing',  group: 'Base & Facilities', label: 'Morning Briefing', color: '#22c55e', icon: '<rect x="4" y="6" width="20" height="14" rx="2" fill="#22c55e" stroke="#0f172a" stroke-width="1.5"/><path d="M8 11h12M8 15h8M10 20l-2 4M18 20l2 4" stroke="#0f172a" stroke-width="1.8" stroke-linecap="round"/>' },
    { id: 'gym',       group: 'Base & Facilities', label: 'Gym',        color: '#eab308', icon: '<path d="M4 14h20M7 9v10M21 9v10M10 11v6M18 11v6" stroke="#eab308" stroke-width="2.6" stroke-linecap="round"/>' },
    { id: 'bbq',       group: 'Base & Facilities', label: 'BBQ Grill',  color: '#f97316', icon: '<path d="M6 12h16a8 8 0 0 1-16 0z" fill="#f97316" stroke="#0f172a" stroke-width="1.5"/><path d="M10 19l-2 5M18 19l2 5M10 8c0-2 2-2 2-4M16 8c0-2 2-2 2-4" stroke="#f8fafc" stroke-width="1.6" stroke-linecap="round"/>' },
    { id: 'windsock',  group: 'Base & Facilities', label: 'Wind Sock',  color: '#fb923c', icon: '<path d="M7 4v20" stroke="#f8fafc" stroke-width="2.2" stroke-linecap="round"/><path d="M7 6l16 3-16 4z" fill="#fb923c" stroke="#0f172a" stroke-width="1.2"/>' },
    { id: 'medical',   group: 'Base & Facilities', label: 'First Aid / Med', color: '#ef4444', icon: '<rect x="4" y="4" width="20" height="20" rx="4" fill="#ef4444"/><path d="M14 8v12M8 14h12" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/>' },
    { id: 'parking',   group: 'Base & Facilities', label: 'Parking',    color: '#3b82f6', icon: '<rect x="4" y="4" width="20" height="20" rx="4" fill="#3b82f6"/><text x="14" y="19" text-anchor="middle" fill="#fff" font-size="14" font-weight="800">P</text>' },
    { id: 'water',     group: 'Base & Facilities', label: 'Water / Potable', color: '#0ea5e9', icon: '<path d="M14 3 C18 9 22 13 22 17.5 A8 8 0 0 1 6 17.5 C6 13 10 9 14 3 Z" fill="#0ea5e9" stroke="#0f172a" stroke-width="1.4"/>' },
    { id: 'ice',       group: 'Base & Facilities', label: 'Ice',        color: '#bae6fd', icon: '<rect x="4" y="4" width="20" height="20" rx="3" fill="#e0f2fe" stroke="#0284c7" stroke-width="1.5"/><path d="M14 7v14M8 10.5l12 7M20 10.5l-12 7" stroke="#0284c7" stroke-width="1.6" stroke-linecap="round"/>' },
    { id: 'shower',    group: 'Base & Facilities', label: 'Shower',     color: '#38bdf8', icon: '<path d="M6 12 A8 8 0 0 1 22 12 Z" fill="#94a3b8" stroke="#0f172a" stroke-width="1.3"/><path d="M14 4 V2.5" stroke="#0f172a" stroke-width="1.5"/><path d="M8 16v3M12 16v5M16 16v3M20 16v5" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round"/>' },
    // Air Tankers & Scoopers (v37.5) — top-down fixed-wing planforms, nose up
    { id: 'lat', group: 'Air Tankers & Scoopers', label: 'Large Air Tanker (LAT)', color: '#f8fafc', vb: '0 0 64 64', icon: '<path d="M32 3 C34.2 3 35.4 6 35.6 10 L35.8 24 L61 35 L61 38.5 L35.8 33.5 L35.6 48 L44 53.5 L44 56 L35.2 54.5 L34.6 60 L29.4 60 L28.8 54.5 L20 56 L20 53.5 L28.4 48 L28.2 33.5 L3 38.5 L3 35 L28.2 24 L28.4 10 C28.6 6 29.8 3 32 3 Z" fill="#f8fafc" stroke="#0f172a" stroke-width="1.1" stroke-linejoin="round"/><rect x="14" y="31.5" width="4.2" height="9" rx="2" fill="#cbd5e1" stroke="#0f172a" stroke-width="0.8"/><rect x="21" y="29.5" width="4.2" height="9" rx="2" fill="#cbd5e1" stroke="#0f172a" stroke-width="0.8"/><rect x="38.8" y="29.5" width="4.2" height="9" rx="2" fill="#cbd5e1" stroke="#0f172a" stroke-width="0.8"/><rect x="45.8" y="31.5" width="4.2" height="9" rx="2" fill="#cbd5e1" stroke="#0f172a" stroke-width="0.8"/><path d="M30 7.5 H34" stroke="#1e3a5f" stroke-width="1.6"/><path d="M32 40 V50" stroke="#ef4444" stroke-width="2.2"/>' },
    { id: 'scooper', group: 'Air Tankers & Scoopers', label: 'Big Scooper (CL-415 / CL-215)', color: '#facc15', vb: '0 0 64 64', icon: '<path d="M2 17 H62 V23 H2 Z" fill="#facc15" stroke="#0f172a" stroke-width="1.1" stroke-linejoin="round"/><ellipse cx="22" cy="22" rx="3.2" ry="6.5" fill="#e2e8f0" stroke="#0f172a" stroke-width="0.9"/><ellipse cx="42" cy="22" rx="3.2" ry="6.5" fill="#e2e8f0" stroke="#0f172a" stroke-width="0.9"/><circle cx="22" cy="16.5" r="2.6" fill="none" stroke="#0f172a" stroke-width="0.8"/><circle cx="42" cy="16.5" r="2.6" fill="none" stroke="#0f172a" stroke-width="0.8"/><path d="M22 13.5 V19.5 M19 16.5 H25 M42 13.5 V19.5 M39 16.5 H45" stroke="#0f172a" stroke-width="0.7"/><path d="M6 23 V30 M58 23 V30" stroke="#94a3b8" stroke-width="1"/><ellipse cx="6" cy="31.5" rx="2.2" ry="4" fill="#f8fafc" stroke="#0f172a" stroke-width="0.8"/><ellipse cx="58" cy="31.5" rx="2.2" ry="4" fill="#f8fafc" stroke="#0f172a" stroke-width="0.8"/><path d="M32 4 C35.5 4 37.5 8 37.8 14 L38 44 C38 50 36 54 32 55 C28 54 26 50 26 44 L26.2 14 C26.5 8 28.5 4 32 4 Z" fill="#facc15" stroke="#0f172a" stroke-width="1.1" stroke-linejoin="round"/><path d="M28 40 H36 L35 55 H29 Z" fill="#ef4444" opacity="0.9"/><path d="M32 6 C34 6 35.2 8.5 35.4 12 H28.6 C28.8 8.5 30 6 32 6 Z" fill="#1e3a5f"/><path d="M22 55 H42 V59 H22 Z" fill="#f8fafc" stroke="#0f172a" stroke-width="0.9"/><path d="M32 50 V60" stroke="#facc15" stroke-width="2.4"/>' },
    { id: 'at802', group: 'Air Tankers & Scoopers', label: 'Air Tractor / Fire Boss (AT-802 SEAT)', color: '#fde047', vb: '0 0 64 64', icon: '<path d="M3 27 H61 V32.5 H3 Z" fill="#fde047" stroke="#0f172a" stroke-width="1.1" stroke-linejoin="round"/><ellipse cx="20" cy="40" rx="3" ry="11" fill="#f8fafc" stroke="#0f172a" stroke-width="0.9"/><ellipse cx="44" cy="40" rx="3" ry="11" fill="#f8fafc" stroke="#0f172a" stroke-width="0.9"/><path d="M20 30 V34 M44 30 V34" stroke="#64748b" stroke-width="1.2"/><path d="M32 2.5 L35 5 L34.4 22 L34 50 L33.2 59 H30.8 L30 50 L29.6 22 L29 5 Z" fill="#fde047" stroke="#0f172a" stroke-width="1" stroke-linejoin="round"/><path d="M27 3.5 H37" stroke="#0f172a" stroke-width="1.2"/><ellipse cx="32" cy="2.8" rx="9" ry="1.1" fill="none" stroke="#475569" stroke-width="0.8"/><path d="M30.4 15 H33.6 V21 H30.4 Z" fill="#1e3a5f"/><path d="M24 53 H40 V56.5 H24 Z" fill="#f8fafc" stroke="#0f172a" stroke-width="0.9"/>' },
    { id: 'custom',    group: 'Base & Facilities', label: 'Custom Pin', color: '#94a3b8', icon: '<path d="M14 3a7 7 0 0 1 7 7c0 5-7 14-7 14S7 15 7 10a7 7 0 0 1 7-7z" fill="#94a3b8" stroke="#0f172a" stroke-width="1.5"/><circle cx="14" cy="10" r="2.5" fill="#0f172a"/>' },
    // Vehicles & Staging
    { id: 'fueltruck', group: 'Vehicles & Staging', label: 'Fuel Truck / Jet-A', color: '#ef4444', icon: '<rect x="3" y="9" width="14" height="10" rx="3" fill="#ef4444" stroke="#0f172a" stroke-width="1.4"/><path d="M17 12h5l3 4v3h-8z" fill="#f8fafc" stroke="#0f172a" stroke-width="1.4"/><circle cx="8" cy="20" r="2.3" fill="#0f172a"/><circle cx="21" cy="20" r="2.3" fill="#0f172a"/>' },
    { id: 'watertender', group: 'Vehicles & Staging', label: 'Water Tender', color: '#0ea5e9', icon: '<rect x="3" y="9" width="14" height="10" rx="4" fill="#0ea5e9" stroke="#0f172a" stroke-width="1.4"/><path d="M17 12h5l3 4v3h-8z" fill="#e0f2fe" stroke="#0f172a" stroke-width="1.4"/><circle cx="8" cy="20" r="2.3" fill="#0f172a"/><circle cx="21" cy="20" r="2.3" fill="#0f172a"/>' },
    { id: 'pickup',    group: 'Vehicles & Staging', label: 'Crew Pickup', color: '#64748b', icon: '<path d="M3 14h8l3-5h6l4 5v5H3z" fill="#94a3b8" stroke="#0f172a" stroke-width="1.4"/><circle cx="8" cy="20" r="2.3" fill="#0f172a"/><circle cx="20" cy="20" r="2.3" fill="#0f172a"/>' },
    { id: 'mxtrailer', group: 'Vehicles & Staging', label: 'Maint Trailer', color: '#d97706', icon: '<rect x="3" y="8" width="20" height="11" rx="2" fill="#d97706" stroke="#0f172a" stroke-width="1.4"/><path d="M23 16h3" stroke="#f8fafc" stroke-width="2"/><circle cx="9" cy="20" r="2.2" fill="#0f172a"/><circle cx="17" cy="20" r="2.2" fill="#0f172a"/>' },
    { id: 'staging',   group: 'Vehicles & Staging', label: 'Bucket / Sling Staging', color: '#f59e0b', icon: '<path d="M8 10h12l-2 12H10z" fill="#f59e0b" stroke="#0f172a" stroke-width="1.5"/><path d="M10 10a4 4 0 0 1 8 0" fill="none" stroke="#f8fafc" stroke-width="1.8"/>' },
    { id: 'diptank',   group: 'Vehicles & Staging', label: 'Dip / Retardant Tank', color: '#06b6d4', icon: '<ellipse cx="14" cy="14" rx="10" ry="7" fill="#06b6d4" stroke="#f8fafc" stroke-width="2"/><ellipse cx="14" cy="14" rx="6" ry="3.5" fill="#0284c7"/>' },
    // Aviation Hazards
    { id: 'tower',     group: 'Aviation Hazards', label: 'Obstruction / Radio Tower', color: '#ef4444', icon: '<path d="M14 4l-6 20h12L14 4zM10 15h8M11 10h6" fill="none" stroke="#ef4444" stroke-width="2" stroke-linejoin="round"/><circle cx="14" cy="4" r="2.5" fill="#facc15"/><path d="M8 5a7 7 0 0 1 0 6M20 5a7 7 0 0 0 0 6" fill="none" stroke="#facc15" stroke-width="1.5"/>' }
  ];

  function markerMeta(kind) {
    for (var i = 0; i < MARKER_CATALOG.length; i++) if (MARKER_CATALOG[i].id === kind) return MARKER_CATALOG[i];
    return MARKER_CATALOG[10];
  }
  function markerSvg(kind, size) {
    var m = markerMeta(kind);
    return '<svg viewBox="' + (m.vb || '0 0 28 28') + '" width="' + (size || 24) + '" height="' + (size || 24) + '" aria-hidden="true">' + m.icon + '</svg>';
  }

  // ---------------- Default Map State (Salmon Helibase KSMN) ----------------
  function defaultMapState(baseId, lat, lon) {
    var clat = isFinite(+lat) ? +lat : 45.1239;
    var clon = isFinite(+lon) ? +lon : -113.8814;
    return {
      baseId: baseId || 'KSMN',
      lat: clat, lon: clon,
      layer: 'usgs',
      pads: [
        { id: 'pad-1', padNum: '1', tail: 'N273PL', type: 'uh60', company: 'Fire Bug Heli', lat: clat + 0.00055, lon: clon - 0.00075 },
        { id: 'pad-2', padNum: '2', tail: 'N47CH',  type: 'ch47', company: 'Columbia Basin', lat: clat + 0.00055, lon: clon + 0.00015 },
        { id: 'pad-3', padNum: '3', tail: 'N46SK',  type: 'ch46', company: 'Cascade Rotor',  lat: clat - 0.00015, lon: clon - 0.00075 },
        { id: 'pad-4', padNum: '4', tail: 'N64SC',  type: 's64',  company: 'Erickson Air',   lat: clat - 0.00015, lon: clon + 0.00025 }
      ],
      markers: [
        { id: 'mk-1', kind: 'baseops',   label: 'Base Ops',         lat: clat + 0.00085, lon: clon + 0.00085 },
        { id: 'mk-2', kind: 'fueltruck', label: 'Jet-A Tender #1',  lat: clat + 0.00015, lon: clon + 0.00095 },
        { id: 'mk-3', kind: 'briefing',  label: 'Morning Briefing', lat: clat + 0.00095, lon: clon + 0.00035 },
        { id: 'mk-4', kind: 'tower',     label: 'Radio Tower 120ft AGL', lat: clat - 0.00085, lon: clon + 0.00110 }
      ],
      powerlines: [
        { id: 'pl-1', label: 'East Approach Powerline (45ft AGL)', points: [[clat - 0.00095, clon + 0.00065], [clat - 0.00045, clon + 0.00135], [clat + 0.00035, clon + 0.00155]] }
      ]
    };
  }

  function getMapState(baseId, lat, lon) {
    var all = load(MAP_LS, {});
    var key = baseId || 'KSMN';
    if (!all[key]) { all[key] = defaultMapState(key, lat, lon); save(MAP_LS, all); }
    return all[key];
  }
  function saveMapState(st) {
    var all = load(MAP_LS, {});
    all[st.baseId || 'KSMN'] = st;
    save(MAP_LS, all);
  }

  // ---------------- Leaflet Dynamic Loader (with graceful offline fallback) ----------------
  var leafletPromise = null;
  function ensureLeaflet() {
    if (window.L && window.L.map) return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;
    leafletPromise = new Promise(function (resolve) {
      if (!document.getElementById('leafletCss')) {
        var link = document.createElement('link');
        link.id = 'leafletCss';
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }
      var s = document.createElement('script');
      s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      s.async = true;
      var done = false;
      s.onload = function () { if (!done) { done = true; resolve(window.L || null); } };
      s.onerror = function () { if (!done) { done = true; resolve(null); } };
      setTimeout(function () { if (!done) { done = true; resolve(window.L || null); } }, 5000);
      document.head.appendChild(s);
    });
    return leafletPromise;
  }


  // ---------------- Interactive Map Runtime (v37.5) ----------------
  var activeMap = null;
  var activeTile = null;
  var drawMode = false;
  var drawPts = [];
  var drawLine = null;
  var drawDots = [];
  var activeBaseCtx = { id: 'KSMN', name: 'Salmon Helibase, ID (KSMN)', lat: 45.1239, lon: -113.8814 };
  var editingPadId = null;
  var editingMarkerId = null;
  var selectedPlId = null;
  var padPickerOpen = false;
  var objPickerOpen = false;
  var pendingPadType = 'uh60';
  var savedView = null;      // { baseId, lat, lon, zoom } preserved across re-renders
  var lastDeletedPl = null;
  var plTapAt = 0;  // for Undo after deleting a powerline
  var markerRefs = {};       // id -> { marker, kind: 'pad'|'marker' }
  var plRefs = {};           // id -> visible polyline
  var REF_ZOOM_DEFAULT = 17;

  function normRot(v) { v = Math.round(+v || 0) % 360; if (v < 0) v += 360; return v; }
  function normalizeState(st) {
    st.pads = st.pads || []; st.markers = st.markers || []; st.powerlines = st.powerlines || [];
    st.pads.forEach(function (p) { if (p.rotation == null) p.rotation = 0; });
    st.markers.forEach(function (m) { if (m.rotation == null) m.rotation = 0; if (m.notes == null) m.notes = ''; });
    if (st.notesOn == null) st.notesOn = true;
    if (!st.refZoom) st.refZoom = REF_ZOOM_DEFAULT;
    return st;
  }
  function curState() { return normalizeState(getMapState(activeBaseCtx.id, activeBaseCtx.lat, activeBaseCtx.lon)); }
  function rerender() { var slot = $('baseMapSlot'); if (slot) renderMapContainer(slot, activeBaseCtx); }
  function findPad(st, id) { return st.pads.filter(function (p) { return p.id === id; })[0]; }
  function findMk(st, id) { return st.markers.filter(function (m) { return m.id === id; })[0]; }
  function findPl(st, id) { return (st.powerlines || []).filter(function (p) { return p.id === id; })[0]; }
  function typeName(id) { var h = HELI_TYPES.filter(function (x) { return x.id === id; })[0]; return h ? h.name : (id || ''); }

  function rememberView() {
    if (activeMap) {
      try { var c = activeMap.getCenter(); savedView = { baseId: activeBaseCtx.id, lat: c.lat, lon: c.lng, zoom: activeMap.getZoom() }; } catch (e) {}
    }
  }

  function zoomScale(map, st) {
    var z = map.getZoom();
    var s = Math.pow(2, z - (st.refZoom || REF_ZOOM_DEFAULT));
    return Math.max(0.28, Math.min(2.2, s));
  }
  function applyZoomScale(st) {
    if (!activeMap) return;
    var el = activeMap.getContainer();
    el.style.setProperty('--bm-zoom-scale', zoomScale(activeMap, st).toFixed(3));
    el.setAttribute('data-zoom', String(activeMap.getZoom()));
  }

  function hdgControls(kind, id, rot) {
    rot = normRot(rot);
    var b = function (d) { return '<button type="button" class="btn small bmap-rot-btn" data-rotkind="' + kind + '" data-rotid="' + esc(id) + '" data-rot="' + d + '">' + (d > 0 ? '+' : '\u2212') + Math.abs(d) + '\u00b0</button>'; };
    return '<div class="bmap-hdg" data-hdg-for="' + esc(id) + '">' +
      '<div class="bmap-hdg-head"><span>Heading / Rotate</span><b class="bmap-hdg-val" id="bmapHdgVal">HDG ' + String(rot).padStart(3, '0') + '\u00b0</b></div>' +
      '<div class="bmap-hdg-btns">' + b(-45) + b(-15) + b(15) + b(45) + b(90) +
        '<button type="button" class="btn small bmap-rot-btn" data-rotkind="' + kind + '" data-rotid="' + esc(id) + '" data-rot="abs0">N 0\u00b0</button></div>' +
      '<input type="range" class="bmap-rot-slider" min="0" max="359" step="1" value="' + rot + '" data-rotkind="' + kind + '" data-rotid="' + esc(id) + '" aria-label="Heading degrees">' +
    '</div>';
  }

  function applyRotationLive(kind, id, rot) {
    rot = normRot(rot);
    var st = curState();
    var it = kind === 'pad' ? findPad(st, id) : findMk(st, id);
    if (!it) return;
    it.rotation = rot;
    saveMapState(st);
    var ref = markerRefs[id];
    if (ref && ref.marker && ref.marker.getElement()) {
      var g = ref.marker.getElement().querySelector('.bmap-rot');
      if (g) g.style.transform = 'rotate(' + rot + 'deg)';
    }
    var v = $('bmapHdgVal');
    if (v) v.textContent = 'HDG ' + String(rot).padStart(3, '0') + '\u00b0';
  }

  function renderMapContainer(container, baseCtx) {
    if (!container) return;
    rememberView();
    if (baseCtx && baseCtx.id !== activeBaseCtx.id) { savedView = null; editingPadId = null; editingMarkerId = null; selectedPlId = null; }
    if (baseCtx) activeBaseCtx = baseCtx;
    var st = curState();
    if (editingPadId && !findPad(st, editingPadId)) editingPadId = null;
    if (editingMarkerId && !findMk(st, editingMarkerId)) editingMarkerId = null;
    if (selectedPlId && !findPl(st, selectedPlId)) selectedPlId = null;

    var h = '<div class="bmap-wrap' + (st.notesOn ? '' : ' bmap-notes-off') + '">';
    h += '<div class="bmap-toolbar">' +
      '<div class="bmap-toolrow">' +
        '<button type="button" class="btn small primary" id="bmapAddPadBtn" aria-expanded="' + padPickerOpen + '">+ Add Pad</button>' +
        '<button type="button" class="btn small primary" id="bmapAddObjectBtn" aria-expanded="' + objPickerOpen + '">+ Add Object</button>' +
        '<button type="button" class="btn small" id="bmapNotesBtn" aria-pressed="' + (!st.notesOn) + '">Notes: ' + (st.notesOn ? 'On' : 'Off') + '</button>' +
        '<button type="button" class="btn small" id="bmapLayerBtn">Layer: ' + (st.layer === 'esri' ? 'Esri Sat' : 'USGS Sat') + '</button>' +
      '</div>' +
      '<div class="bmap-toolrow bmap-pltools" id="bmapPlTools">' +
        '<button type="button" class="btn small warn" id="bmapDrawPlBtn">' + (drawMode ? '\u26a1 Drawing\u2026' : '\u26a1 Draw Powerlines') + '</button>' +
        (drawMode ? '<button type="button" class="btn small" id="bmapUndoPtBtn"' + (drawPts.length ? '' : ' disabled') + '>\u21b6 Undo Last Point</button>' +
          '<button type="button" class="btn small primary" id="bmapFinishPlBtn">Finish</button>' +
          '<button type="button" class="btn small" id="bmapCancelPlBtn">Cancel</button>'
        : '<button type="button" class="btn small" id="bmapUndoPtBtn"' + (lastDeletedPl ? '' : ' disabled') + '>\u21b6 Undo</button>') +
        '<button type="button" class="btn small danger" id="bmapDelSelPlBtn"' + (selectedPlId ? '' : (st.powerlines.length ? '' : ' disabled')) + '>Delete Powerline</button>' +
      '</div>' +
      '<div class="bmap-hint muted small" id="bmapHint">' +
        (drawMode ? 'Powerline points: ' + drawPts.length + ' \u2014 tap the map to add points, Undo Last Point to back up, then Finish.' :
          (selectedPlId ? 'Powerline selected \u2014 tap Delete Powerline (next to Draw Powerlines) to remove it.' : 'Drag pads & objects on satellite imagery. Tap any pad, object or custom pin to edit it, rotate its heading, or delete it. Tap a powerline to select it.')) +
      '</div>' +
    '</div>';

    // Add Pad: aircraft type picker (UH-60 / S-70 Black Hawk first & default)
    if (padPickerOpen) {
      h += '<div class="card bmap-picker" id="bmapPadPicker"><div class="bmap-edhead"><strong>New Pad \u00b7 Choose Aircraft Type</strong><button type="button" class="btn small" id="bmapPadPickerClose">Close</button></div>' +
        '<div class="bmap-typegrid" role="radiogroup" aria-label="Aircraft type">';
      PAD_PICK_TYPES.forEach(function (ht) {
        h += '<button type="button" class="bmap-typeopt' + (pendingPadType === ht.id ? ' active' : '') + '" role="radio" aria-checked="' + (pendingPadType === ht.id) + '" data-padtype="' + ht.id + '">' + heliSvg(ht.id, 40) + '<span>' + esc(ht.name) + '</span></button>';
      });
      h += '</div><div class="btnrow"><button type="button" class="btn small primary" id="bmapConfirmAddPad">Add Pad \u00b7 ' + esc(typeName(pendingPadType)) + '</button></div></div>';
    }

    // Add Object picker
    if (objPickerOpen) {
      var cats = [
        ['Vehicles / Fuel', ['fueltruck', 'watertender', 'pickup', 'mxtrailer', 'fuelpit', 'staging', 'diptank']],
        ['Facilities / Porta-Jon / Water / Ice / Shower', ['portajohn', 'water', 'ice', 'shower', 'medical', 'gym', 'bbq', 'parking', 'windsock']],
        ['Ops / Briefing / Tents', ['baseops', 'briefing']],
        ['Hazards / Tower', ['tower', 'atc']],
        ['Air Tankers / Fixed-Wing', ['lat', 'scooper', 'at802']],
        ['Custom', ['custom']]
      ];
      h += '<div class="card bmap-picker" id="bmapObjPicker"><div class="bmap-edhead"><strong>Add Object</strong><button type="button" class="btn small" id="bmapObjPickerClose">Close</button></div>';
      cats.forEach(function (c) {
        h += '<div class="bmap-objcat">' + esc(c[0]) + '</div><div class="bmap-objgrid">';
        c[1].forEach(function (k) {
          var m = markerMeta(k);
          h += '<button type="button" class="bmap-objopt" data-objkind="' + esc(k) + '">' + markerSvg(k, 26) + '<span>' + esc(m.label) + '</span></button>';
        });
        h += '</div>';
      });
      h += '</div>';
    }

    h += '<div id="bmapCanvas" class="bmap-canvas" role="application" aria-label="Interactive aerial helibase map"></div>';

    // Pad editor
    if (editingPadId) {
      var pad = findPad(st, editingPadId);
      if (pad) {
        h += '<div class="card bmap-editor" id="bmapPadEditor">' +
          '<div class="bmap-edhead"><strong>Edit Pad ' + esc(pad.padNum) + '</strong><span class="bmap-edpreview" id="bmapEdPreview">' + heliSvg(pad.type, 36) + '</span><button type="button" class="btn small" id="bmapCloseEdBtn">Close</button></div>' +
          '<div class="grid2">' +
            '<label class="field"><span>Pad #</span><input type="text" id="bmapEdPadNum" value="' + esc(pad.padNum) + '" maxlength="8"></label>' +
            '<label class="field"><span>Tail #</span><input type="text" id="bmapEdTail" value="' + esc(pad.tail) + '" maxlength="12" autocapitalize="characters"></label>' +
          '</div>' +
          '<div class="grid2">' +
            '<label class="field"><span>Aircraft Type</span><select id="bmapEdType">' +
              HELI_TYPES.map(function (ht) { return '<option value="' + ht.id + '"' + (pad.type === ht.id ? ' selected' : '') + '>' + esc(ht.name) + '</option>'; }).join('') +
            '</select></label>' +
            '<label class="field"><span>Company</span><input type="text" id="bmapEdCo" value="' + esc(pad.company || '') + '" maxlength="32"></label>' +
          '</div>' +
          hdgControls('pad', pad.id, pad.rotation) +
          '<div class="btnrow"><button type="button" class="btn small primary" id="bmapSavePadBtn">Save Pad</button><button type="button" class="btn small danger" id="bmapDelPadBtn">Delete Pad</button></div>' +
        '</div>';
      }
    }

    // Object / custom pin editor
    if (editingMarkerId) {
      var mk = findMk(st, editingMarkerId);
      if (mk) {
        var meta = markerMeta(mk.kind);
        h += '<div class="card bmap-editor" id="bmapObjEditor" data-mkid="' + esc(mk.id) + '">' +
          '<div class="bmap-edhead"><strong>' + (mk.kind === 'custom' ? 'Edit Custom Pin' : 'Edit Object') + '</strong><span class="bmap-edpreview">' + markerSvg(mk.kind, 30) + '</span><button type="button" class="btn small" id="bmapCloseObjBtn">Close</button></div>' +
          '<div class="grid2">' +
            '<label class="field"><span>Label / Name</span><input type="text" id="bmapObjLabel" value="' + esc(mk.label || '') + '" maxlength="40"></label>' +
            '<label class="field"><span>Object Type</span><select id="bmapObjKind">' + MARKER_CATALOG.map(function (m) { return '<option value="' + esc(m.id) + '"' + (mk.kind === m.id ? ' selected' : '') + '>' + esc(m.label) + '</option>'; }).join('') + '</select></label>' +
          '</div>' +
          '<label class="field"><span>Notes</span><input type="text" id="bmapObjNotes" value="' + esc(mk.notes || '') + '" maxlength="80" placeholder="Optional note shown under the icon"></label>' +
          '<label class="bmap-check"><input type="checkbox" id="bmapObjHideNote"' + (mk.hideNote ? ' checked' : '') + '> Hide description on map</label>' +
          hdgControls('marker', mk.id, mk.rotation) +
          '<div class="btnrow"><button type="button" class="btn small primary" id="bmapSaveObjBtn">Save Object</button><button type="button" class="btn small danger" id="bmapDelObjBtn">Delete Object</button></div>' +
        '</div>';
      }
    }

    // Selected powerline editor
    if (selectedPlId) {
      var spl = findPl(st, selectedPlId);
      if (spl) {
        h += '<div class="card bmap-editor bmap-pleditor" id="bmapPlEditor"><div class="bmap-edhead"><strong>\u26a1 ' + esc(spl.label) + '</strong><button type="button" class="btn small" id="bmapClosePlBtn">Close</button></div>' +
          '<label class="field"><span>Label</span><input type="text" id="bmapPlLabel" value="' + esc(spl.label || '') + '" maxlength="60"></label>' +
          '<div class="btnrow"><button type="button" class="btn small" id="bmapSavePlBtn">Save Label</button><button type="button" class="btn small danger bmap-delpl" data-plid="' + esc(spl.id) + '">Delete Powerline</button></div></div>';
      }
    }

    // Powerline & Hazard quick list
    if (st.powerlines && st.powerlines.length) {
      h += '<div class="card bmap-hazlist"><h4 class="cardtitle" style="margin:0 0 6px">Powerlines &amp; Wire Hazards (' + st.powerlines.length + ')</h4>';
      st.powerlines.forEach(function (pl) {
        h += '<div class="bmap-hazrow' + (selectedPlId === pl.id ? ' selected' : '') + '"><button type="button" class="linkbtn bmap-selpl" data-plid="' + esc(pl.id) + '">\u26a1 ' + esc(pl.label) + ' (' + pl.points.length + ' pts)</button>' +
          '<button type="button" class="btn small danger bmap-delpl" data-plid="' + esc(pl.id) + '">Remove</button></div>';
      });
      h += '</div>';
    }

    // Compact Pad Roster summary under map
    h += '<div class="card bmap-roster"><h4 class="cardtitle" style="margin:0 0 8px">Active Pads (' + st.pads.length + ')</h4><div class="bmap-padchips">';
    st.pads.forEach(function (p) {
      h += '<button type="button" class="bmap-padchip" data-padid="' + esc(p.id) + '">' +
        heliSvg(p.type, 28) + '<span><b>Pad ' + esc(p.padNum) + '</b><small>' + esc(p.tail || 'Open') + ' &middot; ' + esc(typeName(p.type).split(' ')[0]) + '</small></span></button>';
    });
    h += '</div></div>';
    h += '<div class="card bmap-roster bmap-objroster"><h4 class="cardtitle" style="margin:0 0 8px">Objects &amp; Pins (' + st.markers.length + ')</h4><div class="bmap-padchips">';
    st.markers.forEach(function (m) {
      h += '<button type="button" class="bmap-padchip bmap-objchip" data-mkid="' + esc(m.id) + '">' + markerSvg(m.kind, 22) + '<span><b>' + esc(m.label || markerMeta(m.kind).label) + '</b><small>' + esc(markerMeta(m.kind).label) + '</small></span></button>';
    });
    h += '</div></div>';
    h += '</div>';

    container.innerHTML = h;
    mountLeafletOrFallback(container.querySelector('#bmapCanvas'), st);
  }

  function selectPad(id) { editingPadId = id; editingMarkerId = null; selectedPlId = null; rerender(); focusIfOffscreen('pad', id); }
  function selectMarker(id) { editingMarkerId = id; editingPadId = null; selectedPlId = null; rerender(); focusIfOffscreen('marker', id); }
  function selectPl(id) { selectedPlId = id; editingPadId = null; editingMarkerId = null; rerender(); }
  function focusIfOffscreen(kind, id) {
    if (!activeMap) return;
    var st = curState();
    var it = kind === 'pad' ? findPad(st, id) : findMk(st, id);
    if (!it) return;
    try {
      var pt = activeMap.latLngToContainerPoint([it.lat, it.lon]);
      var sz = activeMap.getSize();
      var m = 40;
      if (pt.x < m || pt.y < m || pt.x > sz.x - m || pt.y > sz.y - m) activeMap.panTo([it.lat, it.lon], { animate: true });
    } catch (e) {}
  }

  function mountLeafletOrFallback(el, st) {
    if (!el) return;
    if (activeMap) { try { activeMap.remove(); } catch (e) {} activeMap = null; }
    markerRefs = {}; plRefs = {};
    ensureLeaflet().then(function (L) {
      if (!el || !document.body.contains(el)) return;
      if (!L || !L.map) { renderOfflineGridFallback(el, st); return; }
      var useSaved = savedView && savedView.baseId === st.baseId;
      var map = L.map(el, { zoomControl: true, attributionControl: true, zoomSnap: 0.5 }).setView(useSaved ? [savedView.lat, savedView.lon] : [st.lat, st.lon], useSaved ? savedView.zoom : REF_ZOOM_DEFAULT);
      activeMap = map;

      var usgsUrl = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}';
      var esriUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
      activeTile = L.tileLayer(st.layer === 'esri' ? esriUrl : usgsUrl, {
        maxZoom: 19,
        attribution: st.layer === 'esri' ? 'Esri World Imagery' : 'USGS National Map Imagery'
      }).addTo(map);

      applyZoomScale(st);
      map.on('zoom zoomend', function () { applyZoomScale(st); });
      map.on('moveend zoomend', function () { rememberView(); });

      // Helicopter Pads
      st.pads.forEach(function (p) {
        var icon = L.divIcon({
          className: 'bmap-pad-icon',
          html: '<div class="bmap-scale"><div class="bmap-pad-pin' + (editingPadId === p.id ? ' selected' : '') + '" data-padid="' + esc(p.id) + '"><span class="bmap-pad-num">P' + esc(p.padNum) + '</span><span class="bmap-rot" style="transform:rotate(' + normRot(p.rotation) + 'deg)">' + heliSvg(p.type, 40) + '</span></div></div>',
          iconSize: [52, 54],
          iconAnchor: [26, 27]
        });
        var mk = L.marker([p.lat, p.lon], { icon: icon, draggable: true }).addTo(map);
        markerRefs[p.id] = { marker: mk, kind: 'pad' };
        mk.on('dragend', function (ev) {
          var ll = ev.target.getLatLng();
          p.lat = +ll.lat.toFixed(6); p.lon = +ll.lng.toFixed(6);
          saveMapState(st);
          toast('Pad ' + p.padNum + ' moved');
        });
        mk.on('click', function (ev) { if (drawMode) { addDrawPoint(ev.latlng); return; } selectPad(p.id); });
      });

      // Objects, vehicles, facilities, hazards & custom pins
      st.markers.forEach(function (m) {
        var showNote = st.notesOn && !m.hideNote;
        var sub = m.notes ? m.notes : '';
        var icon = L.divIcon({
          className: 'bmap-item-icon',
          html: '<div class="bmap-scale"><div class="bmap-item-pin' + (editingMarkerId === m.id ? ' selected' : '') + (showNote ? '' : ' nonote') + '" data-mkid="' + esc(m.id) + '" data-kind="' + esc(m.kind) + '" title="' + esc(m.label) + '">' +
            '<span class="bmap-rot" style="transform:rotate(' + normRot(m.rotation) + 'deg)">' + markerSvg(m.kind, 24) + '</span>' +
            '<span class="bmap-item-lbl">' + esc(m.label) + '</span>' +
            (sub ? '<span class="bmap-item-note">' + esc(sub) + '</span>' : '') +
            '</div></div>',
          iconSize: [34, 34],
          iconAnchor: [17, 17]
        });
        var marker = L.marker([m.lat, m.lon], { icon: icon, draggable: true }).addTo(map);
        markerRefs[m.id] = { marker: marker, kind: 'marker' };
        marker.on('dragend', function (ev) {
          var ll = ev.target.getLatLng();
          m.lat = +ll.lat.toFixed(6); m.lon = +ll.lng.toFixed(6);
          saveMapState(st);
        });
        marker.on('click', function (ev) { if (drawMode) { addDrawPoint(ev.latlng); return; } selectMarker(m.id); });
      });

      // Powerlines (seeded + drawn): all selectable & deletable
      (st.powerlines || []).forEach(function (pl) {
        if (!pl.points || pl.points.length < 2) return;
        var sel = selectedPlId === pl.id;
        if (sel) L.polyline(pl.points, { color: '#ff5a1f', weight: 11, opacity: 0.55, interactive: false }).addTo(map);
        L.polyline(pl.points, { color: '#ef4444', weight: 5, opacity: 0.9, interactive: false }).addTo(map);
        var line = L.polyline(pl.points, { color: '#facc15', weight: 3, dashArray: '10, 8', opacity: 1, interactive: false }).addTo(map);
        var hit = L.polyline(pl.points, { color: '#000', weight: 26, opacity: 0, className: 'bmap-pl-hit', interactive: true }).addTo(map);
        hit.bindTooltip('\u26a1 ' + esc(pl.label), { sticky: true });
        plRefs[pl.id] = line;
        hit.on('click', function (ev) {
          if (drawMode) { addDrawPoint(ev.latlng); return; }
          // v37.5: keep the map's click handler from immediately deselecting this powerline
          plTapAt = Date.now();
          if (ev.originalEvent) L.DomEvent.stopPropagation(ev.originalEvent);
          selectPl(selectedPlId === pl.id ? null : pl.id);
        });
      });

      // In-progress drawing preview
      if (drawMode && drawPts.length) redrawDrawPreview();

      map.on('click', function (ev) {
        if (drawMode) { addDrawPoint(ev.latlng); return; }
        if (Date.now() - plTapAt < 400) return;
        if (selectedPlId) { selectedPlId = null; rerender(); }
      });
    });
  }

  function addDrawPoint(latlng) {
    if (!drawMode || !latlng) return;
    drawPts.push([+latlng.lat.toFixed(6), +latlng.lng.toFixed(6)]);
    redrawDrawPreview();
    updateDrawUi();
  }
  function redrawDrawPreview() {
    if (!activeMap || !window.L) return;
    if (drawLine) { try { activeMap.removeLayer(drawLine); } catch (e) {} drawLine = null; }
    drawDots.forEach(function (d) { try { activeMap.removeLayer(d); } catch (e) {} });
    drawDots = [];
    if (drawPts.length) drawLine = L.polyline(drawPts, { color: '#facc15', weight: 4, dashArray: '8, 6', interactive: false }).addTo(activeMap);
    drawPts.forEach(function (pt) { drawDots.push(L.circleMarker(pt, { radius: 5, color: '#0f172a', weight: 1.5, fillColor: '#facc15', fillOpacity: 1, interactive: false }).addTo(activeMap)); });
  }
  function updateDrawUi() {
    var hint = $('bmapHint');
    if (hint && drawMode) hint.textContent = 'Powerline points: ' + drawPts.length + ' \u2014 tap the map to add points, Undo Last Point to back up, then Finish.';
    var u = $('bmapUndoPtBtn');
    if (u) u.disabled = drawMode ? !drawPts.length : !lastDeletedPl;
  }
  function clearDraw() {
    drawMode = false; drawPts = [];
    if (drawLine && activeMap) { try { activeMap.removeLayer(drawLine); } catch (e) {} }
    drawLine = null; drawDots = [];
  }
  function deletePowerline(id) {
    var st = curState();
    var pl = findPl(st, id);
    if (!pl) { toast('Tap a powerline on the map to select it first'); return; }
    lastDeletedPl = { baseId: st.baseId, pl: JSON.parse(JSON.stringify(pl)), idx: st.powerlines.indexOf(pl) };
    st.powerlines = st.powerlines.filter(function (p) { return p.id !== id; });
    saveMapState(st);
    if (selectedPlId === id) selectedPlId = null;
    rerender();
    toast('Powerline deleted \u00b7 tap Undo to restore');
  }
  function placeAtCenter(st) {
    if (activeMap) { try { var c = activeMap.getCenter(); return { lat: +c.lat.toFixed(6), lon: +c.lng.toFixed(6) }; } catch (e) {} }
    return { lat: st.lat, lon: st.lon };
  }

  function renderOfflineGridFallback(el, st) {
    el.innerHTML = '<div class="bmap-offline">' +
      '<div class="bmap-offline-bar">OFFLINE SATELLITE GRID FALLBACK &middot; ' + esc(st.baseId) + ' (' + st.lat.toFixed(4) + ', ' + st.lon.toFixed(4) + ')</div>' +
      '<div class="bmap-offline-pads">' +
      st.pads.map(function (p) {
        return '<button type="button" class="bmap-padchip" data-padid="' + esc(p.id) + '">' + heliSvg(p.type, 40) + '<span><b>Pad ' + esc(p.padNum) + '</b><small>' + esc(p.tail) + '</small></span></button>';
      }).join('') +
      '</div></div>';
  }

  // ---------------- HMGB Welcome & House Rules + Crew Local Intel Message Board ----------------
  var BAD_WORDS = ['fuck', 'shit', 'bitch', 'asshole', 'bastard', 'cunt', 'dick', 'pussy', 'slut', 'whore', 'faggot', 'nigger', 'retard', 'motherfucker', 'bullshit', 'cocksucker'];
  function containsProfanity(text) {
    var clean = String(text || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
    for (var i = 0; i < BAD_WORDS.length; i++) {
      var rx = new RegExp('\\b' + BAD_WORDS[i] + '\\b', 'i');
      if (rx.test(clean)) return BAD_WORDS[i];
    }
    return null;
  }

  function defaultIntel(baseId) {
    return {
      baseId: baseId || 'KSMN',
      welcome: {
        gymHours: '0500–2200 daily. Wipe down racks & re-rack plates. Do not prop exterior door open.',
        offLimits: 'USFS Dispatch Office, Fuel Farm containment berm, and North Ramp Hangar 2 are USFS/Ops personnel only.',
        houseRules: 'Keep briefing area spotless after 0730 morning brief. Quiet hours in trailer row after 2130. Pack out all trash.',
        updatedBy: 'Dana Reyes (HMGB)',
        updatedAt: new Date().toISOString()
      },
      posts: [
        {
          id: 'post-1', tag: 'Food', author: 'Alex Vance · SIC (N273PL)', pinned: true, reported: false,
          text: 'Call ahead for dinner at Bertram\u2019s Brewery on Fridays — kitchen fills up fast by 1830.',
          createdAt: new Date(Date.now() - 3600000 * 5).toISOString()
        },
        {
          id: 'post-2', tag: 'Town/Hours', author: 'Jake Miller · Crew Chief', pinned: false, reported: false,
          text: 'Saveway Market downtown closes at 2000 on Sundays. Grab ice & crew snacks before shift end.',
          createdAt: new Date(Date.now() - 3600000 * 2).toISOString()
        }
      ]
    };
  }

  function getIntel(baseId) {
    var all = load(INTEL_LS, {});
    var key = baseId || 'KSMN';
    if (!all[key]) { all[key] = defaultIntel(key); save(INTEL_LS, all); }
    return all[key];
  }
  function saveIntel(rec) {
    var all = load(INTEL_LS, {});
    all[rec.baseId || 'KSMN'] = rec;
    save(INTEL_LS, all);
  }

  function isManagerActive() {
    if (window.FireBugCrew && typeof window.FireBugCrew.activeRole === 'function') {
      var r = window.FireBugCrew.activeRole();
      return r === 'HMGB' || r === 'HEBM' || r === 'ATGS';
    }
    return false;
  }
  function currentHandle() {
    if (window.FireBugCrew && typeof window.FireBugCrew.activePersonaLabel === 'function') {
      return window.FireBugCrew.activePersonaLabel();
    }
    return 'Crew Member';
  }

  var welcomeEditing = false;

  function renderLocalIntel(container, baseId) {
    if (!container) return;
    var key = baseId || activeBaseCtx.id || 'KSMN';
    var rec = getIntel(key);
    var mgr = isManagerActive();
    var w = rec.welcome || {};
    var upd = w.updatedAt ? new Date(w.updatedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

    var h = '<div class="card intel-welcome">';
    h += '<div class="intel-whead"><div><h3 class="cardtitle" style="margin:0">HMGB Welcome &amp; House Rules</h3>' +
      '<div class="muted small">Last updated ' + esc(upd) + (w.updatedBy ? ' &middot; ' + esc(w.updatedBy) : '') + '</div></div>' +
      '<button type="button" class="btn small" id="intelEditWelcomeBtn">' + (welcomeEditing ? 'Cancel' : (mgr ? 'Edit Rules' : 'HMGB Edit')) + '</button></div>';

    if (welcomeEditing) {
      h += '<div class="intel-wform">' +
        '<label class="field"><span>Gym Hours &amp; Etiquette</span><textarea id="intelGymIn" rows="2">' + esc(w.gymHours || '') + '</textarea></label>' +
        '<label class="field"><span>Off-Limits / USFS-Only Areas</span><textarea id="intelOffIn" rows="2">' + esc(w.offLimits || '') + '</textarea></label>' +
        '<label class="field"><span>Base House Rules</span><textarea id="intelRulesIn" rows="2">' + esc(w.houseRules || '') + '</textarea></label>' +
        '<button type="button" class="btn small primary" id="intelSaveWelcomeBtn">Save Weekly Update</button>' +
      '</div>';
    } else {
      h += '<div class="intel-wgrid">' +
        '<div class="intel-witem"><strong>\ud83c\udfcb\ufe0f Gym Hours &amp; Etiquette</strong><p>' + esc(w.gymHours || 'Not posted yet.') + '</p></div>' +
        '<div class="intel-witem warn"><strong>\u26d4 Off-Limits / USFS-Only Areas</strong><p>' + esc(w.offLimits || 'None listed.') + '</p></div>' +
        '<div class="intel-witem"><strong>\ud83d\udccb House Rules</strong><p>' + esc(w.houseRules || 'Clean up after yourself.') + '</p></div>' +
      '</div>';
    }
    h += '</div>';

    // Crew Message Board
    h += '<div class="card intel-board">';
    h += '<h3 class="cardtitle">Crew Message Board (Local Intel)</h3>';
    h += '<p class="intel-notice">Operational &amp; local intel only &mdash; keep it professional, post at your own risk.</p>';
    h += '<div class="intel-composer">' +
      '<div class="intel-comp-row">' +
        '<select id="intelTagSel" aria-label="Category tag">' +
          '<option value="Food">Food</option><option value="Warning">Warning</option><option value="Town/Hours">Town/Hours</option><option value="Lodging">Lodging</option><option value="Gym/Misc">Gym/Misc</option>' +
        '</select>' +
        '<input type="text" id="intelPostInput" maxlength="280" placeholder="Share restaurant tips, store hours, warnings…">' +
        '<button type="button" class="btn small primary" id="intelPostBtn">Post</button>' +
      '</div>' +
      '<div class="intel-err hidden" id="intelPostErr" role="alert"></div>' +
    '</div>';

    var posts = (rec.posts || []).slice().sort(function (a, b) {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    h += '<div class="intel-feed">';
    if (!posts.length) {
      h += '<p class="muted small">No local intel posts yet. Share helpful town or base tips above.</p>';
    } else {
      posts.forEach(function (p) {
        var ts = p.createdAt ? new Date(p.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
        h += '<div class="intel-post' + (p.pinned ? ' pinned' : '') + (p.reported ? ' reported' : '') + '">' +
          '<div class="intel-post-head">' +
            '<span class="intel-tag tag-' + esc(String(p.tag || 'Misc').toLowerCase().replace(/[^a-z]/g, '')) + '">' + esc(p.tag) + '</span>' +
            (p.pinned ? '<span class="intel-pinbadge">PINNED</span>' : '') +
            '<span class="intel-author">' + esc(p.author) + '</span>' +
            '<span class="muted small">' + esc(ts) + '</span>' +
          '</div>' +
          '<p class="intel-post-txt">' + esc(p.text) + '</p>' +
          '<div class="intel-post-acts">' +
            '<button type="button" class="linkbtn intel-report" data-pid="' + esc(p.id) + '">' + (p.reported ? 'Reported' : 'Report') + '</button>' +
            (mgr ? '<button type="button" class="linkbtn intel-pin" data-pid="' + esc(p.id) + '">' + (p.pinned ? 'Unpin' : 'Pin') + '</button>' : '') +
            (mgr ? '<button type="button" class="linkbtn danger intel-del" data-pid="' + esc(p.id) + '">Delete</button>' : '') +
          '</div>' +
        '</div>';
      });
    }
    h += '</div></div>';
    container.innerHTML = h;
  }


  // ---------------- Global Delegated Event Wiring ----------------
  function init() {
    document.addEventListener('click', function (ev) {
      var t = ev.target.closest ? ev.target.closest('button') : null;
      if (!t) return;

      // Map buttons
      if (t.id === 'bmapAddPadBtn') {
        padPickerOpen = !padPickerOpen; objPickerOpen = false;
        if (padPickerOpen) pendingPadType = 'uh60';
        rerender();
        return;
      }
      if (t.id === 'bmapPadPickerClose') { padPickerOpen = false; rerender(); return; }
      if (t.classList.contains('bmap-typeopt') && t.dataset.padtype) {
        pendingPadType = t.dataset.padtype;
        var pk = $('bmapPadPicker');
        if (pk) {
          pk.querySelectorAll('.bmap-typeopt').forEach(function (b) { var on = b.dataset.padtype === pendingPadType; b.classList.toggle('active', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
          var cb = $('bmapConfirmAddPad'); if (cb) cb.textContent = 'Add Pad \u00b7 ' + typeName(pendingPadType);
        }
        return;
      }
      if (t.id === 'bmapConfirmAddPad') {
        var st = curState();
        var nextNum = String(st.pads.reduce(function (mx, p) { var n = parseInt(p.padNum, 10); return isFinite(n) && n > mx ? n : mx; }, 0) + 1);
        var c = placeAtCenter(st);
        var off = (st.pads.length % 4) * 0.00012;
        var newPad = { id: uid('pad'), padNum: nextNum, tail: '', type: pendingPadType || 'uh60', company: '', rotation: 0, lat: +(c.lat - 0.0002 - off).toFixed(6), lon: +(c.lon + off).toFixed(6) };
        st.pads.push(newPad);
        saveMapState(st);
        padPickerOpen = false;
        editingPadId = newPad.id; editingMarkerId = null; selectedPlId = null;
        rerender();
        toast('Pad ' + nextNum + ' added \u00b7 ' + typeName(newPad.type));
        return;
      }
      if (t.id === 'bmapAddObjectBtn') { objPickerOpen = !objPickerOpen; padPickerOpen = false; rerender(); return; }
      if (t.id === 'bmapObjPickerClose') { objPickerOpen = false; rerender(); return; }
      if (t.classList.contains('bmap-objopt') && t.dataset.objkind) {
        var kind = t.dataset.objkind;
        var meta = markerMeta(kind);
        var st2 = curState();
        var c2 = placeAtCenter(st2);
        var jit = ((st2.markers.length % 5) - 2) * 0.00008;
        var nm = { id: uid('mk'), kind: kind, label: kind === 'custom' ? 'Custom Pin' : meta.label, notes: '', rotation: 0, lat: +(c2.lat + 0.0002).toFixed(6), lon: +(c2.lon + jit).toFixed(6) };
        st2.markers.push(nm);
        saveMapState(st2);
        objPickerOpen = false;
        editingMarkerId = nm.id; editingPadId = null; selectedPlId = null;
        rerender();
        toast(meta.label + ' placed \u00b7 edit label, heading & notes below');
        return;
      }
      if (t.id === 'bmapNotesBtn') {
        var stn = curState();
        stn.notesOn = !stn.notesOn;
        saveMapState(stn);
        rerender();
        return;
      }
      if (t.id === 'bmapDrawPlBtn') {
        if (!drawMode) { drawMode = true; drawPts = []; selectedPlId = null; editingPadId = null; editingMarkerId = null; rerender(); }
        return;
      }
      if (t.id === 'bmapUndoPtBtn') {
        if (drawMode) {
          if (drawPts.length) { drawPts.pop(); redrawDrawPreview(); updateDrawUi(); }
        } else if (lastDeletedPl) {
          var stu = curState();
          if (lastDeletedPl.baseId === stu.baseId) {
            stu.powerlines.splice(Math.min(lastDeletedPl.idx, stu.powerlines.length), 0, lastDeletedPl.pl);
            saveMapState(stu);
            toast('Powerline restored');
          }
          lastDeletedPl = null;
          rerender();
        }
        return;
      }
      if (t.id === 'bmapFinishPlBtn') {
        var st3 = curState();
        if (drawPts.length >= 2) {
          st3.powerlines.push({ id: uid('pl'), label: 'Powerline Hazard #' + (st3.powerlines.length + 1), points: drawPts.slice() });
          saveMapState(st3);
          toast('Powerline hazard saved');
        } else {
          toast('Need at least 2 points for a powerline');
          return;
        }
        clearDraw();
        rerender();
        return;
      }
      if (t.id === 'bmapCancelPlBtn') { clearDraw(); rerender(); return; }
      if (t.id === 'bmapDelSelPlBtn') {
        var sts = curState();
        if (selectedPlId) deletePowerline(selectedPlId);
        else if (sts.powerlines.length === 1) deletePowerline(sts.powerlines[0].id);
        else toast('Tap a powerline on the map to select it, then tap Delete Powerline');
        return;
      }
      if (t.classList.contains('bmap-delpl') && t.dataset.plid) { deletePowerline(t.dataset.plid); return; }
      if (t.classList.contains('bmap-selpl') && t.dataset.plid) { selectPl(t.dataset.plid); return; }
      if (t.id === 'bmapClosePlBtn') { selectedPlId = null; rerender(); return; }
      if (t.id === 'bmapSavePlBtn' && selectedPlId) {
        var stp = curState();
        var pl = findPl(stp, selectedPlId);
        if (pl && $('bmapPlLabel')) pl.label = ($('bmapPlLabel').value || pl.label).trim();
        saveMapState(stp);
        rerender();
        toast('Powerline updated');
        return;
      }
      if (t.id === 'bmapLayerBtn') {
        var st4 = curState();
        st4.layer = st4.layer === 'esri' ? 'usgs' : 'esri';
        saveMapState(st4);
        rerender();
        return;
      }
      if (t.classList.contains('bmap-rot-btn')) {
        var rk = t.dataset.rotkind, rid = t.dataset.rotid;
        var stq = curState();
        var itq = rk === 'pad' ? findPad(stq, rid) : findMk(stq, rid);
        if (!itq) return;
        var nr = t.dataset.rot === 'abs0' ? 0 : normRot((+itq.rotation || 0) + (+t.dataset.rot));
        applyRotationLive(rk, rid, nr);
        var sl = document.querySelector('.bmap-rot-slider[data-rotid="' + rid + '"]');
        if (sl) sl.value = nr;
        return;
      }
      if (t.classList.contains('bmap-padchip') && t.dataset.padid) { selectPad(t.dataset.padid); return; }
      if (t.classList.contains('bmap-objchip') && t.dataset.mkid) { selectMarker(t.dataset.mkid); return; }
      if (t.id === 'bmapCloseEdBtn') { editingPadId = null; rerender(); return; }
      if (t.id === 'bmapCloseObjBtn') { editingMarkerId = null; rerender(); return; }
      if (t.id === 'bmapSavePadBtn' && editingPadId) {
        var st5 = curState();
        st5.pads.forEach(function (p) {
          if (p.id === editingPadId) {
            p.padNum = ($('bmapEdPadNum').value || p.padNum).trim();
            p.tail = ($('bmapEdTail').value || '').trim().toUpperCase();
            p.type = $('bmapEdType').value || p.type;
            p.company = ($('bmapEdCo').value || '').trim();
          }
        });
        saveMapState(st5);
        editingPadId = null;
        rerender();
        toast('Pad updated');
        return;
      }
      if (t.id === 'bmapDelPadBtn' && editingPadId) {
        var st6 = curState();
        st6.pads = st6.pads.filter(function (p) { return p.id !== editingPadId; });
        saveMapState(st6);
        editingPadId = null;
        rerender();
        toast('Pad removed');
        return;
      }
      if (t.id === 'bmapSaveObjBtn' && editingMarkerId) {
        var st7 = curState();
        st7.markers.forEach(function (m) {
          if (m.id === editingMarkerId) {
            m.label = ($('bmapObjLabel').value || '').trim() || markerMeta(m.kind).label;
            m.kind = $('bmapObjKind').value || m.kind;
            m.notes = ($('bmapObjNotes').value || '').trim();
            m.hideNote = !!($('bmapObjHideNote') && $('bmapObjHideNote').checked);
          }
        });
        saveMapState(st7);
        editingMarkerId = null;
        rerender();
        toast('Object updated');
        return;
      }
      if (t.id === 'bmapDelObjBtn' && editingMarkerId) {
        var st8 = curState();
        st8.markers = st8.markers.filter(function (m) { return m.id !== editingMarkerId; });
        saveMapState(st8);
        editingMarkerId = null;
        rerender();
        toast('Object removed');
        return;
      }
      if (t.classList.contains('bmap-delmk') && t.dataset.mkid) {
        var st9 = curState();
        st9.markers = st9.markers.filter(function (m) { return m.id !== t.dataset.mkid; });
        saveMapState(st9);
        rerender();
        return;
      }

      // Welcome & Local Intel Message Board
      if (t.id === 'intelEditWelcomeBtn') {
        welcomeEditing = !welcomeEditing;
        if (intelSlot) renderLocalIntel(intelSlot, activeBaseCtx.id);
        return;
      }
      if (t.id === 'intelSaveWelcomeBtn') {
        var rec = getIntel(activeBaseCtx.id);
        rec.welcome = {
          gymHours: ($('intelGymIn').value || '').trim(),
          offLimits: ($('intelOffIn').value || '').trim(),
          houseRules: ($('intelRulesIn').value || '').trim(),
          updatedBy: currentHandle(),
          updatedAt: new Date().toISOString()
        };
        saveIntel(rec);
        welcomeEditing = false;
        if (intelSlot) renderLocalIntel(intelSlot, activeBaseCtx.id);
        toast('Welcome & House Rules updated');
        return;
      }
      if (t.id === 'intelPostBtn') {
        var inp = $('intelPostInput');
        var errEl = $('intelPostErr');
        var txt = inp ? inp.value.trim() : '';
        if (!txt) {
          if (errEl) { errEl.textContent = 'Enter a message before posting.'; errEl.classList.remove('hidden'); }
          return;
        }
        var bad = containsProfanity(txt);
        if (bad) {
          if (errEl) { errEl.textContent = 'Post blocked by profanity filter. Please keep local intel professional.'; errEl.classList.remove('hidden'); }
          return;
        }
        if (errEl) errEl.classList.add('hidden');
        var rec2 = getIntel(activeBaseCtx.id);
        rec2.posts = rec2.posts || [];
        rec2.posts.unshift({
          id: uid('post'),
          tag: ($('intelTagSel') && $('intelTagSel').value) || 'Food',
          author: currentHandle(),
          text: txt,
          pinned: false,
          reported: false,
          createdAt: new Date().toISOString()
        });
        saveIntel(rec2);
        if (intelSlot) renderLocalIntel(intelSlot, activeBaseCtx.id);
        toast('Posted to Local Intel');
        return;
      }
      if (t.classList.contains('intel-report') && t.dataset.pid) {
        var rec3 = getIntel(activeBaseCtx.id);
        (rec3.posts || []).forEach(function (p) { if (p.id === t.dataset.pid) p.reported = true; });
        saveIntel(rec3);
        if (intelSlot) renderLocalIntel(intelSlot, activeBaseCtx.id);
        toast('Post flagged for HMGB review');
        return;
      }
      if (t.classList.contains('intel-pin') && t.dataset.pid) {
        var rec4 = getIntel(activeBaseCtx.id);
        (rec4.posts || []).forEach(function (p) { if (p.id === t.dataset.pid) p.pinned = !p.pinned; });
        saveIntel(rec4);
        if (intelSlot) renderLocalIntel(intelSlot, activeBaseCtx.id);
        return;
      }
      if (t.classList.contains('intel-del') && t.dataset.pid) {
        var rec5 = getIntel(activeBaseCtx.id);
        rec5.posts = (rec5.posts || []).filter(function (p) { return p.id !== t.dataset.pid; });
        saveIntel(rec5);
        if (intelSlot) renderLocalIntel(intelSlot, activeBaseCtx.id);
        toast('Post deleted');
        return;
      }
    });

    // Live silhouette preview when changing Aircraft Type in Pad Editor
    document.addEventListener('change', function (ev) {
      if (ev.target && ev.target.id === 'bmapEdType' && editingPadId) {
        var prev = $('bmapEdPreview');
        if (prev) prev.innerHTML = heliSvg(ev.target.value, 36);
      }
    });
    document.addEventListener('input', function (ev) {
      var s = ev.target;
      if (s && s.classList && s.classList.contains('bmap-rot-slider')) {
        applyRotationLive(s.dataset.rotkind, s.dataset.rotid, +s.value);
      }
    });
  }

  window.FireBugBaseMap = {
    HELI_TYPES: HELI_TYPES,
    MARKER_CATALOG: MARKER_CATALOG,
    heliSvg: heliSvg,
    markerSvg: markerSvg,
    containsProfanity: containsProfanity,
    renderMap: renderMapContainer,
    renderLocalIntel: renderLocalIntel,
    getMapState: getMapState,
    _debug: function () { return { map: activeMap, view: savedView, drawPts: drawPts.slice(), drawMode: drawMode, selectedPlId: selectedPlId, editingPadId: editingPadId, editingMarkerId: editingMarkerId }; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
