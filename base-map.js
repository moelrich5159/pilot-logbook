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

  // ---------------- 10 Overhead 2D Helicopter Silhouettes ----------------
  var HELI_TYPES = [
    { id: 'uh60',  name: 'Black Hawk (UH-60 / S-70)' },
    { id: 'ch47',  name: 'CH-47 Chinook' },
    { id: 'ch46',  name: 'CH-46 / BV-107 Sea Knight' },
    { id: 'kmax',  name: 'K-Max' },
    { id: 's64',   name: 'S-64 Skycrane' },
    { id: 'as350', name: 'AS350 / H125 AStar' },
    { id: 'b206',  name: 'Bell 206' },
    { id: 'b205',  name: 'Bell 205 / 212 / 412' },
    { id: 'b407',  name: 'Bell 407' },
    { id: 'md500', name: 'MD500' }
  ];

  function heliSvg(type, size) {
    var s = size || 44;
    var t = type || 'uh60';
    var inner = '';
    if (t === 'ch47') {
      // Tandem rotor heavy lift Chinook
      inner = '<rect x="26" y="13" width="12" height="38" rx="6" fill="#f8fafc" stroke="#0f172a" stroke-width="1.5"/>' +
        '<rect x="24" y="20" width="3" height="24" rx="1.5" fill="#cbd5e1"/><rect x="37" y="20" width="3" height="24" rx="1.5" fill="#cbd5e1"/>' +
        '<circle cx="32" cy="18" r="14" fill="none" stroke="#f59e0b" stroke-width="1.6" stroke-dasharray="4 3"/>' +
        '<circle cx="32" cy="46" r="14" fill="none" stroke="#f59e0b" stroke-width="1.6" stroke-dasharray="4 3"/>' +
        '<path d="M18 18h28M32 4v28M18 46h28M32 32v28" stroke="#f8fafc" stroke-width="1.8" stroke-linecap="round"/>' +
        '<circle cx="32" cy="18" r="2.5" fill="#f59e0b"/><circle cx="32" cy="46" r="2.5" fill="#f59e0b"/>';
    } else if (t === 'ch46') {
      // Tandem rotor CH-46 / BV-107 Sea Knight (slimmer fuselage + rear sponsons)
      inner = '<rect x="27" y="14" width="10" height="35" rx="5" fill="#f8fafc" stroke="#0f172a" stroke-width="1.5"/>' +
        '<path d="M23 41h18v5H23z" fill="#cbd5e1" stroke="#0f172a" stroke-width="1"/>' +
        '<circle cx="32" cy="19" r="13" fill="none" stroke="#38bdf8" stroke-width="1.5" stroke-dasharray="4 3"/>' +
        '<circle cx="32" cy="45" r="13" fill="none" stroke="#38bdf8" stroke-width="1.5" stroke-dasharray="4 3"/>' +
        '<path d="M20 19h24M25 10l14 18M39 10L25 28M20 45h24M25 36l14 18M39 36L25 54" stroke="#f8fafc" stroke-width="1.6" stroke-linecap="round"/>' +
        '<circle cx="32" cy="19" r="2.3" fill="#38bdf8"/><circle cx="32" cy="45" r="2.3" fill="#38bdf8"/>';
    } else if (t === 's64') {
      // S-64 Skycrane: skeletal spine, forward cockpit, wide straddle gear, 6-blade main rotor
      inner = '<rect x="26" y="10" width="12" height="10" rx="4" fill="#f97316" stroke="#0f172a" stroke-width="1.4"/>' +
        '<rect x="30" y="20" width="4" height="32" fill="#f8fafc" stroke="#0f172a" stroke-width="1.2"/>' +
        '<path d="M21 26h22M21 26v8M43 26v8M26 50h12" stroke="#f8fafc" stroke-width="2.2" stroke-linecap="round"/>' +
        '<circle cx="32" cy="28" r="19" fill="none" stroke="#f97316" stroke-width="1.5" stroke-dasharray="4 3"/>' +
        '<path d="M13 28h38M22 12l20 32M42 12L22 44" stroke="#f8fafc" stroke-width="1.8" stroke-linecap="round"/>' +
        '<circle cx="32" cy="28" r="3" fill="#f97316"/>';
    } else if (t === 'kmax') {
      // K-Max intermeshing twin synchropter
      inner = '<path d="M29 14h6l2 14-3 24h-4l-3-24z" fill="#f8fafc" stroke="#0f172a" stroke-width="1.4"/>' +
        '<path d="M25 49h14" stroke="#f8fafc" stroke-width="2" stroke-linecap="round"/>' +
        '<circle cx="28" cy="26" r="15" fill="none" stroke="#eab308" stroke-width="1.4" stroke-dasharray="3 3"/>' +
        '<circle cx="36" cy="26" r="15" fill="none" stroke="#eab308" stroke-width="1.4" stroke-dasharray="3 3"/>' +
        '<path d="M15 17l26 18M41 17L15 35M23 17l26 18M49 17L23 35" stroke="#f8fafc" stroke-width="1.7" stroke-linecap="round"/>' +
        '<circle cx="28" cy="26" r="2.2" fill="#eab308"/><circle cx="36" cy="26" r="2.2" fill="#eab308"/>';
    } else if (t === 'uh60') {
      // Black Hawk UH-60 / S-70: 4-blade rotor, wide horizontal stabilator, sleek fuselage
      inner = '<path d="M28 11c2-2 6-2 8 0l2 16-3 8-1 18h-4l-1-18-3-8z" fill="#f8fafc" stroke="#0f172a" stroke-width="1.4"/>' +
        '<path d="M22 50h20" stroke="#f8fafc" stroke-width="3" stroke-linecap="round"/>' +
        '<path d="M35 48v7" stroke="#f59e0b" stroke-width="2" stroke-linecap="round"/>' +
        '<circle cx="32" cy="26" r="18" fill="none" stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="4 3"/>' +
        '<path d="M14 26h36M32 8v36" stroke="#f8fafc" stroke-width="2.1" stroke-linecap="round"/>' +
        '<circle cx="32" cy="26" r="3" fill="#f59e0b"/>';
    } else if (t === 'b205') {
      // Bell 205 / 212 / 412: classic Huey wide 2-blade / 4-blade + long boom + skid gear
      inner = '<path d="M24 18v16M40 18v16" stroke="#cbd5e1" stroke-width="1.8" stroke-linecap="round"/>' +
        '<rect x="27" y="13" width="10" height="20" rx="5" fill="#f8fafc" stroke="#0f172a" stroke-width="1.4"/>' +
        '<rect x="30.5" y="33" width="3" height="21" fill="#f8fafc"/>' +
        '<path d="M25 48h14" stroke="#f8fafc" stroke-width="2.2" stroke-linecap="round"/>' +
        '<circle cx="32" cy="24" r="18" fill="none" stroke="#22c55e" stroke-width="1.4" stroke-dasharray="4 3"/>' +
        '<path d="M14 24h36" stroke="#f8fafc" stroke-width="2.6" stroke-linecap="round"/>' +
        '<circle cx="32" cy="24" r="2.8" fill="#22c55e"/>';
    } else if (t === 'as350') {
      // AS350 / H125 AStar: 3-blade rotor, teardrop cabin, skids
      inner = '<path d="M25 19v13M39 19v13" stroke="#cbd5e1" stroke-width="1.6" stroke-linecap="round"/>' +
        '<ellipse cx="32" cy="23" rx="5.5" ry="9" fill="#f8fafc" stroke="#0f172a" stroke-width="1.4"/>' +
        '<rect x="30.8" y="31" width="2.4" height="20" fill="#f8fafc"/>' +
        '<path d="M26 47h12" stroke="#f8fafc" stroke-width="2" stroke-linecap="round"/>' +
        '<circle cx="32" cy="24" r="15" fill="none" stroke="#38bdf8" stroke-width="1.4" stroke-dasharray="3 3"/>' +
        '<path d="M32 9v15M32 24l13 8M32 24l-13 8" stroke="#f8fafc" stroke-width="2" stroke-linecap="round"/>' +
        '<circle cx="32" cy="24" r="2.5" fill="#38bdf8"/>';
    } else if (t === 'b407') {
      // Bell 407: 4-blade light single
      inner = '<path d="M25 19v13M39 19v13" stroke="#cbd5e1" stroke-width="1.6"/>' +
        '<ellipse cx="32" cy="23" rx="5" ry="9" fill="#f8fafc" stroke="#0f172a" stroke-width="1.4"/>' +
        '<rect x="30.8" y="31" width="2.4" height="20" fill="#f8fafc"/>' +
        '<path d="M26 47h12" stroke="#f8fafc" stroke-width="2" stroke-linecap="round"/>' +
        '<circle cx="32" cy="24" r="15" fill="none" stroke="#a855f7" stroke-width="1.4" stroke-dasharray="3 3"/>' +
        '<path d="M17 24h30M32 9v30" stroke="#f8fafc" stroke-width="1.9" stroke-linecap="round"/>' +
        '<circle cx="32" cy="24" r="2.5" fill="#a855f7"/>';
    } else if (t === 'md500') {
      // MD500: egg fuselage, 5-blade compact rotor, T-tail
      inner = '<ellipse cx="32" cy="25" rx="5.5" ry="7.5" fill="#f8fafc" stroke="#0f172a" stroke-width="1.4"/>' +
        '<rect x="31" y="32" width="2" height="17" fill="#f8fafc"/>' +
        '<path d="M26 48h12" stroke="#f8fafc" stroke-width="2.2" stroke-linecap="round"/>' +
        '<circle cx="32" cy="25" r="13.5" fill="none" stroke="#ec4899" stroke-width="1.4" stroke-dasharray="3 3"/>' +
        '<path d="M32 12v13M32 25l12-4M32 25l8 10M32 25l-8 10M32 25l-12-4" stroke="#f8fafc" stroke-width="1.7" stroke-linecap="round"/>' +
        '<circle cx="32" cy="25" r="2.4" fill="#ec4899"/>';
    } else {
      // Bell 206: 2-blade light single
      inner = '<path d="M26 19v13M38 19v13" stroke="#cbd5e1" stroke-width="1.5"/>' +
        '<ellipse cx="32" cy="23" rx="4.5" ry="8.5" fill="#f8fafc" stroke="#0f172a" stroke-width="1.4"/>' +
        '<rect x="31" y="31" width="2" height="19" fill="#f8fafc"/>' +
        '<path d="M27 46h10" stroke="#f8fafc" stroke-width="2" stroke-linecap="round"/>' +
        '<circle cx="32" cy="24" r="14.5" fill="none" stroke="#14b8a6" stroke-width="1.4" stroke-dasharray="3 3"/>' +
        '<path d="M17.5 24h29" stroke="#f8fafc" stroke-width="2.2" stroke-linecap="round"/>' +
        '<circle cx="32" cy="24" r="2.3" fill="#14b8a6"/>';
    }
    return '<svg viewBox="0 0 64 64" width="' + s + '" height="' + s + '" class="heli-svg" aria-hidden="true">' + inner + '</svg>';
  }

  // ---------------- Base Equipment, Vehicles & Hazards Palette ----------------
  var MARKER_CATALOG = [
    // Base & Facilities
    { id: 'portajohn', group: 'Base & Facilities', label: 'Porta-John', color: '#38bdf8', icon: '<rect x="8" y="4" width="12" height="20" rx="2" fill="#38bdf8" stroke="#0f172a" stroke-width="1.5"/><path d="M14 4v20M11 13h2" stroke="#0f172a" stroke-width="1.5"/>' },
    { id: 'baseops',   group: 'Base & Facilities', label: 'Base Ops',   color: '#f59e0b', icon: '<path d="M4 13l10-8 10 8v11H4z" fill="#f59e0b" stroke="#0f172a" stroke-width="1.5"/><rect x="11" y="16" width="6" height="8" fill="#0f172a"/>' },
    { id: 'atc',       group: 'Base & Facilities', label: 'ATC / Temp Tower', color: '#a855f7', icon: '<path d="M9 24l2-11h6l2 11M7 13h14l2-6H5zM14 7V3" fill="#a855f7" stroke="#0f172a" stroke-width="1.5"/>' },
    { id: 'fuelpit',   group: 'Base & Facilities', label: 'Fuel Pit',   color: '#ef4444', icon: '<rect x="6" y="7" width="11" height="17" rx="2" fill="#ef4444" stroke="#0f172a" stroke-width="1.5"/><path d="M17 11h4v8a2 2 0 0 1-2 2h-2" fill="none" stroke="#f8fafc" stroke-width="2"/><rect x="9" y="10" width="5" height="4" fill="#f8fafc"/>' },
    { id: 'briefing',  group: 'Base & Facilities', label: 'Morning Briefing', color: '#22c55e', icon: '<rect x="4" y="6" width="20" height="14" rx="2" fill="#22c55e" stroke="#0f172a" stroke-width="1.5"/><path d="M8 11h12M8 15h8M10 20l-2 4M18 20l2 4" stroke="#0f172a" stroke-width="1.8" stroke-linecap="round"/>' },
    { id: 'gym',       group: 'Base & Facilities', label: 'Gym',        color: '#eab308', icon: '<path d="M4 14h20M7 9v10M21 9v10M10 11v6M18 11v6" stroke="#eab308" stroke-width="2.6" stroke-linecap="round"/>' },
    { id: 'bbq',       group: 'Base & Facilities', label: 'BBQ Grill',  color: '#f97316', icon: '<path d="M6 12h16a8 8 0 0 1-16 0z" fill="#f97316" stroke="#0f172a" stroke-width="1.5"/><path d="M10 19l-2 5M18 19l2 5M10 8c0-2 2-2 2-4M16 8c0-2 2-2 2-4" stroke="#f8fafc" stroke-width="1.6" stroke-linecap="round"/>' },
    { id: 'windsock',  group: 'Base & Facilities', label: 'Wind Sock',  color: '#fb923c', icon: '<path d="M7 4v20" stroke="#f8fafc" stroke-width="2.2" stroke-linecap="round"/><path d="M7 6l16 3-16 4z" fill="#fb923c" stroke="#0f172a" stroke-width="1.2"/>' },
    { id: 'medical',   group: 'Base & Facilities', label: 'First Aid / Med', color: '#ef4444', icon: '<rect x="4" y="4" width="20" height="20" rx="4" fill="#ef4444"/><path d="M14 8v12M8 14h12" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/>' },
    { id: 'parking',   group: 'Base & Facilities', label: 'Parking',    color: '#3b82f6', icon: '<rect x="4" y="4" width="20" height="20" rx="4" fill="#3b82f6"/><text x="14" y="19" text-anchor="middle" fill="#fff" font-size="14" font-weight="800">P</text>' },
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
    return '<svg viewBox="0 0 28 28" width="' + (size || 24) + '" height="' + (size || 24) + '" aria-hidden="true">' + m.icon + '</svg>';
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

  // ---------------- Interactive Map Runtime ----------------
  var activeMap = null;
  var activeTile = null;
  var drawMode = false;
  var drawPts = [];
  var drawLine = null;
  var activeBaseCtx = { id: 'KSMN', name: 'Salmon Helibase, ID (KSMN)', lat: 45.1239, lon: -113.8814 };
  var editingPadId = null;

  function renderMapContainer(container, baseCtx) {
    if (!container) return;
    if (baseCtx) activeBaseCtx = baseCtx;
    var st = getMapState(activeBaseCtx.id, activeBaseCtx.lat, activeBaseCtx.lon);

    var h = '<div class="bmap-wrap">';
    h += '<div class="bmap-toolbar">' +
      '<div class="bmap-toolrow">' +
        '<button type="button" class="btn small primary" id="bmapAddPadBtn">+ Add Pad</button>' +
        '<select id="bmapMarkerKind" class="bmap-sel" aria-label="Marker type">';
    var groups = ['Base & Facilities', 'Vehicles & Staging', 'Aviation Hazards'];
    groups.forEach(function (g) {
      h += '<optgroup label="' + esc(g) + '">';
      MARKER_CATALOG.filter(function (m) { return m.group === g; }).forEach(function (m) {
        h += '<option value="' + esc(m.id) + '">' + esc(m.label) + '</option>';
      });
      h += '</optgroup>';
    });
    h += '</select>' +
        '<button type="button" class="btn small" id="bmapAddMarkerBtn">+ Place Item</button>' +
        '<button type="button" class="btn small warn" id="bmapDrawPlBtn">' + (drawMode ? 'Finish Powerline' : '\u26a1 Draw Powerlines') + '</button>' +
        '<button type="button" class="btn small" id="bmapLayerBtn">Layer: ' + (st.layer === 'esri' ? 'Esri Sat' : 'USGS Sat') + '</button>' +
      '</div>' +
      '<div class="bmap-hint muted small" id="bmapHint">' +
        (drawMode ? 'Tap 2+ points on the map to trace a powerline hazard, then tap Finish Powerline.' : 'Drag pads & equipment on satellite imagery. Tap any helicopter pad to edit Pad #, Tail #, Type & Company.') +
      '</div>' +
    '</div>';

    h += '<div id="bmapCanvas" class="bmap-canvas" role="application" aria-label="Interactive aerial helibase map"></div>';

    // Pad editor drawer (when a pad is selected)
    if (editingPadId) {
      var pad = st.pads.filter(function (p) { return p.id === editingPadId; })[0];
      if (pad) {
        h += '<div class="card bmap-editor" id="bmapPadEditor">' +
          '<div class="bmap-edhead"><strong>Edit Pad ' + esc(pad.padNum) + '</strong>' + heliSvg(pad.type, 36) + '<button type="button" class="btn small" id="bmapCloseEdBtn">Close</button></div>' +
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
          '<div class="btnrow"><button type="button" class="btn small primary" id="bmapSavePadBtn">Save Pad</button><button type="button" class="btn small danger" id="bmapDelPadBtn">Delete Pad</button></div>' +
        '</div>';
      }
    }

    // Powerline & Hazard quick list
    if (st.powerlines && st.powerlines.length) {
      h += '<div class="card bmap-hazlist"><h4 class="cardtitle" style="margin:0 0 6px">Powerlines &amp; Wire Hazards (' + st.powerlines.length + ')</h4>';
      st.powerlines.forEach(function (pl) {
        h += '<div class="bmap-hazrow"><span>\u26a1 ' + esc(pl.label) + ' (' + pl.points.length + ' pts)</span>' +
          '<button type="button" class="btn small danger bmap-delpl" data-plid="' + esc(pl.id) + '">Remove</button></div>';
      });
      h += '</div>';
    }

    // Compact Pad Roster summary under map
    h += '<div class="card bmap-roster"><h4 class="cardtitle" style="margin:0 0 8px">Active Pads (' + st.pads.length + ')</h4><div class="bmap-padchips">';
    st.pads.forEach(function (p) {
      var ht = HELI_TYPES.filter(function (x) { return x.id === p.type; })[0];
      h += '<button type="button" class="bmap-padchip" data-padid="' + esc(p.id) + '">' +
        heliSvg(p.type, 28) + '<span><b>Pad ' + esc(p.padNum) + '</b><small>' + esc(p.tail || 'Open') + ' &middot; ' + esc(ht ? ht.name.split(' ')[0] : p.type) + '</small></span></button>';
    });
    h += '</div></div>';
    h += '</div>';

    container.innerHTML = h;
    mountLeafletOrFallback(container.querySelector('#bmapCanvas'), st);
  }

  function mountLeafletOrFallback(el, st) {
    if (!el) return;
    if (activeMap) { try { activeMap.remove(); } catch (e) {} activeMap = null; }
    ensureLeaflet().then(function (L) {
      if (!el || !document.body.contains(el)) return;
      if (!L || !L.map) {
        renderOfflineGridFallback(el, st);
        return;
      }
      var map = L.map(el, { zoomControl: true, attributionControl: true }).setView([st.lat, st.lon], 17);
      activeMap = map;

      var usgsUrl = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}';
      var esriUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
      activeTile = L.tileLayer(st.layer === 'esri' ? esriUrl : usgsUrl, {
        maxZoom: 19,
        attribution: st.layer === 'esri' ? 'Esri World Imagery' : 'USGS National Map Imagery'
      }).addTo(map);

      // Render Helicopter Pads
      st.pads.forEach(function (p) {
        var icon = L.divIcon({
          className: 'bmap-pad-icon',
          html: '<div class="bmap-pad-pin"><span class="bmap-pad-num">P' + esc(p.padNum) + '</span>' + heliSvg(p.type, 40) + '</div>',
          iconSize: [52, 54],
          iconAnchor: [26, 27]
        });
        var mk = L.marker([p.lat, p.lon], { icon: icon, draggable: true }).addTo(map);
        mk.on('dragend', function (ev) {
          var ll = ev.target.getLatLng();
          p.lat = +ll.lat.toFixed(6); p.lon = +ll.lng.toFixed(6);
          saveMapState(st);
          toast('Pad ' + p.padNum + ' moved');
        });
        mk.on('click', function () {
          editingPadId = p.id;
          var slot = $('baseMapSlot');
          if (slot) renderMapContainer(slot, activeBaseCtx);
        });
      });

      // Render Base Equipment, Vehicles & Tower Markers
      st.markers.forEach(function (m) {
        var icon = L.divIcon({
          className: 'bmap-item-icon',
          html: '<div class="bmap-item-pin" title="' + esc(m.label) + '">' + markerSvg(m.kind, 24) + '<span class="bmap-item-lbl">' + esc(m.label) + '</span></div>',
          iconSize: [34, 34],
          iconAnchor: [17, 17]
        });
        var mk = L.marker([m.lat, m.lon], { icon: icon, draggable: true }).addTo(map);
        mk.on('dragend', function (ev) {
          var ll = ev.target.getLatLng();
          m.lat = +ll.lat.toFixed(6); m.lon = +ll.lng.toFixed(6);
          saveMapState(st);
        });
        mk.bindPopup('<b>' + esc(m.label) + '</b><br><button type="button" class="btn small danger bmap-delmk" data-mkid="' + esc(m.id) + '">Remove</button>');
      });

      // Render Powerlines
      (st.powerlines || []).forEach(function (pl) {
        if (!pl.points || pl.points.length < 2) return;
        L.polyline(pl.points, { color: '#ef4444', weight: 5, opacity: 0.9 }).addTo(map);
        var line = L.polyline(pl.points, { color: '#facc15', weight: 3, dashArray: '10, 8', opacity: 1 }).addTo(map);
        line.bindTooltip('\u26a1 ' + esc(pl.label), { sticky: true });
      });

      // Draw Powerlines click handler
      map.on('click', function (ev) {
        if (!drawMode) return;
        drawPts.push([+ev.latlng.lat.toFixed(6), +ev.latlng.lng.toFixed(6)]);
        if (drawLine) map.removeLayer(drawLine);
        drawLine = L.polyline(drawPts, { color: '#facc15', weight: 4, dashArray: '8, 6' }).addTo(map);
        var hint = $('bmapHint');
        if (hint) hint.textContent = 'Powerline points: ' + drawPts.length + ' — tap more points or tap Finish Powerline.';
      });
    });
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
      var slot = $('baseMapSlot');
      var intelSlot = $('baseIntelSlot');

      // Map buttons
      if (t.id === 'bmapAddPadBtn') {
        var st = getMapState(activeBaseCtx.id, activeBaseCtx.lat, activeBaseCtx.lon);
        var nextNum = String(st.pads.length + 1);
        var off = (st.pads.length % 5) * 0.00025;
        var newPad = { id: uid('pad'), padNum: nextNum, tail: '', type: 'uh60', company: '', lat: +(st.lat + 0.0003 - off).toFixed(6), lon: +(st.lon - 0.0003 + off).toFixed(6) };
        st.pads.push(newPad);
        saveMapState(st);
        editingPadId = newPad.id;
        if (slot) renderMapContainer(slot, activeBaseCtx);
        toast('Pad ' + nextNum + ' added');
        return;
      }
      if (t.id === 'bmapAddMarkerBtn') {
        var sel = $('bmapMarkerKind');
        var kind = sel ? sel.value : 'fueltruck';
        var meta = markerMeta(kind);
        var st2 = getMapState(activeBaseCtx.id, activeBaseCtx.lat, activeBaseCtx.lon);
        var jitter = (Math.random() - 0.5) * 0.0006;
        st2.markers.push({ id: uid('mk'), kind: kind, label: meta.label, lat: +(st2.lat + jitter).toFixed(6), lon: +(st2.lon + jitter).toFixed(6) });
        saveMapState(st2);
        if (slot) renderMapContainer(slot, activeBaseCtx);
        toast(meta.label + ' placed on map');
        return;
      }
      if (t.id === 'bmapDrawPlBtn') {
        var st3 = getMapState(activeBaseCtx.id, activeBaseCtx.lat, activeBaseCtx.lon);
        if (!drawMode) {
          drawMode = true; drawPts = []; drawLine = null;
          if (slot) renderMapContainer(slot, activeBaseCtx);
        } else {
          if (drawPts.length >= 2) {
            st3.powerlines = st3.powerlines || [];
            st3.powerlines.push({ id: uid('pl'), label: 'Powerline Hazard #' + (st3.powerlines.length + 1), points: drawPts.slice() });
            saveMapState(st3);
            toast('Powerline hazard saved');
          } else {
            toast('Need at least 2 points for a powerline');
          }
          drawMode = false; drawPts = []; drawLine = null;
          if (slot) renderMapContainer(slot, activeBaseCtx);
        }
        return;
      }
      if (t.id === 'bmapLayerBtn') {
        var st4 = getMapState(activeBaseCtx.id, activeBaseCtx.lat, activeBaseCtx.lon);
        st4.layer = st4.layer === 'esri' ? 'usgs' : 'esri';
        saveMapState(st4);
        if (slot) renderMapContainer(slot, activeBaseCtx);
        return;
      }
      if (t.classList.contains('bmap-padchip') && t.dataset.padid) {
        editingPadId = t.dataset.padid;
        if (slot) renderMapContainer(slot, activeBaseCtx);
        return;
      }
      if (t.id === 'bmapCloseEdBtn') {
        editingPadId = null;
        if (slot) renderMapContainer(slot, activeBaseCtx);
        return;
      }
      if (t.id === 'bmapSavePadBtn' && editingPadId) {
        var st5 = getMapState(activeBaseCtx.id, activeBaseCtx.lat, activeBaseCtx.lon);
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
        if (slot) renderMapContainer(slot, activeBaseCtx);
        toast('Pad updated');
        return;
      }
      if (t.id === 'bmapDelPadBtn' && editingPadId) {
        var st6 = getMapState(activeBaseCtx.id, activeBaseCtx.lat, activeBaseCtx.lon);
        st6.pads = st6.pads.filter(function (p) { return p.id !== editingPadId; });
        saveMapState(st6);
        editingPadId = null;
        if (slot) renderMapContainer(slot, activeBaseCtx);
        toast('Pad removed');
        return;
      }
      if (t.classList.contains('bmap-delmk') && t.dataset.mkid) {
        var st7 = getMapState(activeBaseCtx.id, activeBaseCtx.lat, activeBaseCtx.lon);
        st7.markers = st7.markers.filter(function (m) { return m.id !== t.dataset.mkid; });
        saveMapState(st7);
        if (slot) renderMapContainer(slot, activeBaseCtx);
        return;
      }
      if (t.classList.contains('bmap-delpl') && t.dataset.plid) {
        var st8 = getMapState(activeBaseCtx.id, activeBaseCtx.lat, activeBaseCtx.lon);
        st8.powerlines = (st8.powerlines || []).filter(function (pl) { return pl.id !== t.dataset.plid; });
        saveMapState(st8);
        if (slot) renderMapContainer(slot, activeBaseCtx);
        toast('Powerline removed');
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
        var edHead = document.querySelector('#bmapPadEditor .bmap-edhead svg');
        if (edHead) {
          var tmp = document.createElement('div');
          tmp.innerHTML = heliSvg(ev.target.value, 36);
          edHead.replaceWith(tmp.firstChild);
        }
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
    getMapState: getMapState
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
