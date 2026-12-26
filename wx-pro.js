/* Fire Bug v37.0 — Real Aviation METAR + Official TAF, Flight-Category Beacon, Sky SVGs,
 * Clean PA/DA formatting, Sunset + EECT Visual Indicator, and 5-min RTB Buffer Slider. */
(function () {
  'use strict';
  var IS_DEMO = new URLSearchParams(location.search).get('demo') === '1';
  function lsKey(k) { return IS_DEMO ? 'demo.' + k : k; }
  function load(k, fb) { try { var v = localStorage.getItem(lsKey(k)); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } }
  function save(k, v) { try { localStorage.setItem(lsKey(k), JSON.stringify(v)); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(id) { return document.getElementById(id); }

  var WX_CACHE_LS = 'hlog.wxpro.cache.v37';
  var RTB_BUF_LS = 'hlog.rtbBufferMin.v365';

  // ---------------- Math & Format Helpers ----------------
  function haversineNm(lat1, lon1, lat2, lon2) {
    var R = 3440.065; // nautical miles
    var dLat = (lat2 - lat1) * Math.PI / 180;
    var dLon = (lon2 - lon1) * Math.PI / 180;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  function bearingDeg(lat1, lon1, lat2, lon2) {
    var y = Math.sin((lon2 - lon1) * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180);
    var x = Math.cos(lat1 * Math.PI / 180) * Math.sin(lat2 * Math.PI / 180) -
      Math.sin(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.cos((lon2 - lon1) * Math.PI / 180);
    var brng = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
    return Math.round(brng);
  }
  function cardinal(deg) {
    var dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    return dirs[Math.round(((deg % 360) / 45)) % 8];
  }
  function fmtWholeFt(v) {
    if (v === null || v === undefined || !isFinite(+v)) return '\u2014';
    return Math.round(+v).toLocaleString('en-US') + ' ft';
  }
  function computePA(elevFt, altimInHg) {
    if (!isFinite(elevFt) || !isFinite(altimInHg)) return null;
    return Math.round(elevFt + (29.92 - altimInHg) * 1000);
  }
  function computeDA(paFt, tempC) {
    if (!isFinite(paFt) || !isFinite(tempC)) return null;
    var isaC = 15 - (paFt / 1000) * 1.98;
    return Math.round(paFt + 120 * (tempC - isaC));
  }

  // ---------------- Inline SVG Sky Icons & Flight-Category Beacon ----------------
  function skyIconSvg(cond) {
    var c = String(cond || 'clear').toLowerCase();
    if (/smoke|haze|fu|hz|br|fg|mist/.test(c)) {
      return '<svg class="wxsky-svg" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">' +
        '<path d="M5 13h22M3 18h20M7 23h20" stroke="#94a3b8" stroke-width="2.4" stroke-linecap="round" opacity="0.85"/>' +
        '<circle cx="16" cy="9" r="3.5" fill="#fbbf24" opacity="0.7"/></svg>';
    }
    if (/snow|sn|blsn|pl|gr/.test(c)) {
      return '<svg class="wxsky-svg" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">' +
        '<path d="M9 18h14a4.5 4.5 0 0 0 .8-8.9A6 6 0 0 0 12 7.8 4.8 4.8 0 0 0 9 18z" fill="#cbd5e1"/>' +
        '<circle cx="11" cy="23" r="1.5" fill="#e0f2fe"/><circle cx="16" cy="25" r="1.5" fill="#e0f2fe"/><circle cx="21" cy="23" r="1.5" fill="#e0f2fe"/></svg>';
    }
    if (/rain|ra|sh|ts|dz|storm/.test(c)) {
      return '<svg class="wxsky-svg" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">' +
        '<path d="M9 17h14a4.5 4.5 0 0 0 .8-8.9A6 6 0 0 0 12 6.8 4.8 4.8 0 0 0 9 17z" fill="#94a3b8"/>' +
        '<path d="M11 21l-1.5 4M16 21l-1.5 4M21 21l-1.5 4" stroke="#38bdf8" stroke-width="2" stroke-linecap="round"/></svg>';
    }
    if (/ovc|overcast|bkn|broken/.test(c)) {
      return '<svg class="wxsky-svg" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">' +
        '<path d="M8 21h16a5 5 0 0 0 .8-9.9A6.5 6.5 0 0 0 12 9.5 5.2 5.2 0 0 0 8 21z" fill="#94a3b8"/></svg>';
    }
    if (/sct|few|partly/.test(c)) {
      return '<svg class="wxsky-svg" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">' +
        '<circle cx="12" cy="11" r="4.5" fill="#fbbf24"/>' +
        '<path d="M11 22h13a4 4 0 0 0 .6-7.9A5.2 5.2 0 0 0 14.5 13 4.2 4.2 0 0 0 11 22z" fill="#cbd5e1"/></svg>';
    }
    return '<svg class="wxsky-svg" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">' +
      '<circle cx="16" cy="16" r="5.5" fill="#fbbf24"/>' +
      '<path d="M16 4v3M16 25v3M4 16h3M25 16h3M7.5 7.5l2.2 2.2M22.3 22.3l2.2 2.2M24.5 7.5l-2.2 2.2M9.7 22.3l-2.2 2.2" stroke="#fbbf24" stroke-width="2" stroke-linecap="round"/></svg>';
  }

  function classifyFlightCat(visSm, ceilingFt) {
    var v = (visSm === null || visSm === undefined || !isFinite(+visSm)) ? 10 : +visSm;
    var c = (ceilingFt === null || ceilingFt === undefined || !isFinite(+ceilingFt)) ? 99999 : +ceilingFt;
    if (c < 500 || v < 1) return 'LIFR';
    if (c < 1000 || v < 3) return 'IFR';
    if (c <= 3000 || v <= 5) return 'MVFR';
    return 'VFR';
  }

  function beaconHtml(cat) {
    var c = String(cat || 'VFR').toUpperCase();
    var cls = c === 'LIFR' ? 'lifr' : (c === 'IFR' ? 'ifr' : (c === 'MVFR' ? 'mvfr' : 'vfr'));
    return '<span class="wxbeacon ' + cls + '" title="Flight Category: ' + esc(c) + '"><span class="wxbeacon-dot"></span>' + esc(c) + '</span>';
  }

  function settingSunSvg() {
    return '<svg class="eectsun-svg" viewBox="0 0 28 24" width="22" height="19" aria-hidden="true">' +
      '<path d="M3 18h22" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M7 18a7 7 0 0 1 14 0" fill="#f59e0b" opacity="0.9"/>' +
      '<path d="M14 3v3M6.5 8.5l2 2M21.5 8.5l-2 2M14 21l-2.5-2.5M14 21l2.5-2.5" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  // ---------------- Airport / Station Lookup ----------------
  function findStation(query) {
    var q = String(query || '').trim().toUpperCase();
    if (!q) return null;
    // Check lat,lon format
    var m = q.match(/^(-?\d+\.?\d*)[,\s/]+(-?\d+\.?\d*)$/);
    if (m) {
      var lat = parseFloat(m[1]), lon = parseFloat(m[2]);
      if (isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
        return { icao: lat.toFixed(3) + ',' + lon.toFixed(3), name: 'Custom GPS Point', lat: lat, lon: lon, elevFt: null, isPoint: true };
      }
    }
    var list = (window.HLog && window.HLog.apList) ? window.HLog.apList() : [];
    var hit = null;
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      var code = String(a.icao || '').toUpperCase();
      var faa = String(a.faa || '').toUpperCase();
      if (code === q || faa === q || code === 'K' + q) { hit = a; break; }
    }
    if (!hit) {
      for (var j = 0; j < list.length; j++) {
        var b = list[j];
        if (String(b.name || '').toUpperCase().indexOf(q) >= 0 || String(b.city || '').toUpperCase().indexOf(q) >= 0) { hit = b; break; }
      }
    }
    if (hit) {
      return {
        icao: hit.icao || q,
        name: hit.name || hit.city || hit.icao || q,
        lat: hit.lat, lon: hit.lon,
        elevFt: hit.elev != null ? hit.elev : (hit.elevFt != null ? hit.elevFt : null)
      };
    }
    if (/^[A-Z0-9]{3,4}$/.test(q)) {
      return { icao: q.length === 3 ? 'K' + q : q, name: q, lat: null, lon: null, elevFt: null };
    }
    return null;
  }

  function nearestAirports(lat, lon, limit) {
    var list = (window.HLog && window.HLog.apList) ? window.HLog.apList() : [];
    var scored = [];
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      if (a.lat == null || a.lon == null) continue;
      var d = haversineNm(lat, lon, a.lat, a.lon);
      scored.push({ ap: a, distNm: d, brng: bearingDeg(lat, lon, a.lat, a.lon) });
    }
    scored.sort(function (x, y) { return x.distNm - y.distNm; });
    return scored.slice(0, limit || 8);
  }

  // ---------------- Live Aviation METAR + TAF + Open-Meteo Fetcher ----------------
  function fetchJsonTimeout(url, ms) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, ms || 8000) : null;
    return fetch(url, ctrl ? { signal: ctrl.signal } : {}).then(function (r) {
      if (timer) clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  function parseMetarItem(m, st) {
    if (!m) return null;
    var raw = m.rawOb || m.raw_text || '';
    var tempC = m.temp != null ? +m.temp : null;
    var dewpC = m.dewp != null ? +m.dewp : null;
    var altimHpa = m.altim != null ? +m.altim : null;
    // aviationweather.gov JSON returns altim in hPa (e.g. 1013.2) unless < 50 (inHg)
    var altimInHg = altimHpa != null ? (altimHpa > 50 ? +(altimHpa * 0.029529983).toFixed(2) : +altimHpa) : null;
    var elevFt = m.elev != null ? Math.round(+m.elev * 3.28084) : (st && st.elevFt != null ? st.elevFt : null);
    var pa = computePA(elevFt, altimInHg);
    var da = computeDA(pa, tempC);
    var visSm = m.visib != null ? parseFloat(String(m.visib).replace('+', '')) : null;
    var ceilFt = null;
    var skyCond = 'clear';
    if (Array.isArray(m.clouds) && m.clouds.length) {
      m.clouds.forEach(function (cl) {
        var cv = String(cl.cover || '').toUpperCase();
        if ((cv === 'BKN' || cv === 'OVC' || cv === 'VV') && cl.base != null) {
          if (ceilFt === null || +cl.base < ceilFt) ceilFt = +cl.base;
        }
        if (cv === 'OVC' || cv === 'BKN') skyCond = 'overcast';
        else if ((cv === 'SCT' || cv === 'FEW') && skyCond === 'clear') skyCond = 'partly';
      });
    }
    var wxStr = m.wxString || '';
    if (/FU|HZ|BR|FG/.test(wxStr)) skyCond = 'smoke';
    else if (/SN|PL|GR/.test(wxStr)) skyCond = 'snow';
    else if (/RA|TS|SH|DZ/.test(wxStr)) skyCond = 'rain';
    var fltCat = m.fltCat || classifyFlightCat(visSm, ceilFt);
    var wdir = m.wdir != null ? m.wdir : 'VRB';
    var wspd = m.wspd != null ? m.wspd : 0;
    var wgst = m.wgst != null ? 'G' + m.wgst : '';
    var windStr = wspd ? (wdir + '\u00b0 @ ' + wspd + wgst + ' kt') : 'Calm';
    return {
      station: m.icaoId || (st && st.icao) || '',
      stationName: m.name || (st && st.name) || '',
      rawMetar: raw,
      obsTime: m.reportTime || m.obsTime || new Date().toISOString(),
      tempC: tempC, dewpC: dewpC, altimInHg: altimInHg,
      elevFt: elevFt, paFt: pa, daFt: da,
      windStr: windStr, visSm: visSm, ceilFt: ceilFt,
      wxString: wxStr, skyCond: skyCond, fltCat: fltCat,
      lat: m.lat != null ? +m.lat : (st ? st.lat : null),
      lon: m.lon != null ? +m.lon : (st ? st.lon : null),
      source: 'AviationWeather.gov METAR'
    };
  }

  function fetchAviationWx(queryOrStation) {
    var st = typeof queryOrStation === 'string' ? findStation(queryOrStation) : queryOrStation;
    if (!st) st = { icao: 'KSMN', name: 'Salmon Helibase, ID (KSMN)', lat: 45.1222, lon: -113.882, elevFt: 4043 };
    var ids = [];
    if (st.icao && /^[A-Z0-9]{4}$/.test(st.icao)) ids.push(st.icao);
    var nearby = (st.lat != null && st.lon != null) ? nearestAirports(st.lat, st.lon, 10) : [];
    nearby.forEach(function (n) {
      var code = String(n.ap.icao || '').toUpperCase();
      if (/^[A-Z0-9]{4}$/.test(code) && ids.indexOf(code) < 0) ids.push(code);
    });
    var idList = ids.slice(0, 8).join(',');
    var metarUrl = idList ? ('https://aviationweather.gov/api/data/metar?ids=' + encodeURIComponent(idList) + '&format=json') : null;
    var tafUrl = idList ? ('https://aviationweather.gov/api/data/taf?ids=' + encodeURIComponent(idList) + '&format=json') : null;

    var metarP = metarUrl ? fetchJsonTimeout(metarUrl, 6500).catch(function () { return []; }) : Promise.resolve([]);
    var tafP = tafUrl ? fetchJsonTimeout(tafUrl, 6500).catch(function () { return []; }) : Promise.resolve([]);

    return Promise.all([metarP, tafP]).then(function (res) {
      var metars = Array.isArray(res[0]) ? res[0] : [];
      var tafs = Array.isArray(res[1]) ? res[1] : [];

      // Pick exact METAR or nearest METAR
      var pickedMetar = null, metarDistNm = 0, metarBrng = null;
      if (metars.length) {
        for (var i = 0; i < metars.length; i++) {
          if (metars[i].icaoId === st.icao) { pickedMetar = metars[i]; break; }
        }
        if (!pickedMetar) {
          if (st.lat != null && st.lon != null) {
            metars.sort(function (a, b) {
              return haversineNm(st.lat, st.lon, a.lat || 0, a.lon || 0) - haversineNm(st.lat, st.lon, b.lat || 0, b.lon || 0);
            });
            pickedMetar = metars[0];
            if (pickedMetar.lat != null && pickedMetar.lon != null) {
              metarDistNm = Math.round(haversineNm(st.lat, st.lon, pickedMetar.lat, pickedMetar.lon));
              metarBrng = bearingDeg(st.lat, st.lon, pickedMetar.lat, pickedMetar.lon);
            }
          } else pickedMetar = metars[0];
        }
      }

      // Pick exact TAF or nearest TAF
      var pickedTaf = null, tafDistNm = 0, tafBrng = null;
      if (tafs.length) {
        for (var j = 0; j < tafs.length; j++) {
          if (tafs[j].icaoId === st.icao) { pickedTaf = tafs[j]; break; }
        }
        if (!pickedTaf) {
          if (st.lat != null && st.lon != null) {
            tafs.sort(function (a, b) {
              return haversineNm(st.lat, st.lon, a.lat || 0, a.lon || 0) - haversineNm(st.lat, st.lon, b.lat || 0, b.lon || 0);
            });
            pickedTaf = tafs[0];
            if (pickedTaf.lat != null && pickedTaf.lon != null) {
              tafDistNm = Math.round(haversineNm(st.lat, st.lon, pickedTaf.lat, pickedTaf.lon));
              tafBrng = bearingDeg(st.lat, st.lon, pickedTaf.lat, pickedTaf.lon);
            }
          } else pickedTaf = tafs[0];
        }
      }

      var parsed = parseMetarItem(pickedMetar, st);
      if (parsed) {
        parsed.requestedIcao = st.icao;
        parsed.metarDistNm = metarDistNm;
        parsed.metarBrng = metarBrng;
        parsed.taf = pickedTaf ? {
          icao: pickedTaf.icaoId,
          raw: pickedTaf.rawTAF || pickedTaf.raw_text || '',
          distNm: tafDistNm,
          brng: tafBrng,
          brngCard: tafBrng != null ? cardinal(tafBrng) : ''
        } : null;
        parsed.fetchedAt = Date.now();
        save(WX_CACHE_LS, parsed);
        return parsed;
      }

      // Fallback: Open-Meteo point weather (CORS-open everywhere)
      var lat = st.lat != null ? st.lat : 45.1222;
      var lon = st.lon != null ? st.lon : -113.882;
      var omUrl = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
        '&current=temperature_2m,dew_point_2m,surface_pressure,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,cloud_cover,visibility&wind_speed_unit=kn&timezone=auto';
      return fetchJsonTimeout(omUrl, 6500).then(function (om) {
        var cur = om.current || {};
        var elevFt = st.elevFt != null ? st.elevFt : (om.elevation != null ? Math.round(om.elevation * 3.28084) : 4000);
        var altimInHg = cur.pressure_msl != null ? +(cur.pressure_msl * 0.029529983).toFixed(2) : 29.92;
        var tempC = cur.temperature_2m != null ? Math.round(cur.temperature_2m) : null;
        var dewpC = cur.dew_point_2m != null ? Math.round(cur.dew_point_2m) : null;
        var pa = computePA(elevFt, altimInHg);
        var da = computeDA(pa, tempC);
        var visSm = cur.visibility != null ? +(cur.visibility / 1609.34).toFixed(1) : 10;
        var wc = cur.weather_code || 0;
        var skyCond = wc >= 71 ? 'snow' : (wc >= 51 ? 'rain' : (wc === 45 || wc === 48 ? 'smoke' : (cur.cloud_cover > 75 ? 'overcast' : (cur.cloud_cover > 25 ? 'partly' : 'clear'))));
        var ceilFt = cur.cloud_cover > 75 ? 4500 : null;
        var fltCat = classifyFlightCat(visSm, ceilFt);
        var out = {
          station: st.icao, stationName: st.name, requestedIcao: st.icao,
          rawMetar: 'POINT WX (' + st.icao + ') ' + (cur.wind_direction_10m || 0) + '\u00b0 @ ' + Math.round(cur.wind_speed_10m || 0) + 'kt · Vis ' + visSm + 'SM · ' + tempC + '/' + dewpC + '\u00b0C · A' + String(altimInHg).replace('.', ''),
          obsTime: cur.time || new Date().toISOString(),
          tempC: tempC, dewpC: dewpC, altimInHg: altimInHg,
          elevFt: elevFt, paFt: pa, daFt: da,
          windStr: Math.round(cur.wind_direction_10m || 0) + '\u00b0 @ ' + Math.round(cur.wind_speed_10m || 0) + (cur.wind_gusts_10m > (cur.wind_speed_10m || 0) + 5 ? 'G' + Math.round(cur.wind_gusts_10m) : '') + ' kt',
          visSm: visSm, ceilFt: ceilFt, wxString: '', skyCond: skyCond, fltCat: fltCat,
          lat: lat, lon: lon,
          taf: pickedTaf ? {
            icao: pickedTaf.icaoId,
            raw: pickedTaf.rawTAF || '',
            distNm: tafDistNm,
            brng: tafBrng,
            brngCard: tafBrng != null ? cardinal(tafBrng) : ''
          } : null,
          source: 'Open-Meteo Point WX (METAR unavailable)',
          fetchedAt: Date.now()
        };
        save(WX_CACHE_LS, out);
        return out;
      }).catch(function () {
        var cached = load(WX_CACHE_LS, null);
        if (cached) { cached.offline = true; return cached; }
        return {
          station: st.icao, stationName: st.name, requestedIcao: st.icao,
          rawMetar: 'Offline — connect to fetch live METAR & TAF',
          elevFt: st.elevFt, paFt: st.elevFt, daFt: st.elevFt,
          windStr: '\u2014', visSm: null, skyCond: 'clear', fltCat: 'VFR',
          source: 'Offline Cache', offline: true
        };
      });
    });
  }

  // ---------------- RTB Buffer Slider (5-90 min, step 5) & Sunset + EECT Strip ----------------
  function getRtbBuffer() {
    var v = parseInt(load(RTB_BUF_LS, 30), 10);
    if (!isFinite(v) || v < 0) v = 30;
    if (v > 90) v = 90;
    return Math.round(v / 5) * 5;
  }
  function setRtbBuffer(v) {
    var pv = parseInt(v, 10);
    v = Math.max(0, Math.min(90, Math.round((isFinite(pv) ? pv : 30) / 5) * 5));
    save(RTB_BUF_LS, v);
    if (window.HLog && typeof window.HLog.renderSolar === 'function') window.HLog.renderSolar();
    renderAllSolarStrips();
    return v;
  }
  function fmtHM(ms) {
    if (!ms || !isFinite(ms)) return '\u2014';
    var d = new Date(ms);
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function renderSolarStripHtml() {
    var solar = window.FireBugSolar;
    var loc = (window.__firebugSolarTest && window.__firebugSolarTest.location) ? window.__firebugSolarTest.location() : { lat: 45.1222, lon: -113.882, label: 'KSMN' };
    var now = Date.now();
    var t = solar ? solar.solarTimes(new Date(now), loc.lat, loc.lon) : null;
    var buf = getRtbBuffer();
    var sunsetMs = t && t.sunsetMs ? t.sunsetMs : null;
    var eectMs = t && t.eectMs ? t.eectMs : null;
    var rtbMs = eectMs ? eectMs - buf * 60000 : null;
    var minsToEect = eectMs ? Math.round((eectMs - now) / 60000) : null;
    var tier = minsToEect === null ? 'green' : (minsToEect <= 30 ? 'red' : (minsToEect <= 60 ? 'yellow' : 'green'));
    var cdText = minsToEect === null ? '\u2014' : (minsToEect <= 0 ? 'PAST EECT' : (Math.floor(minsToEect / 60) + 'h ' + ('0' + (minsToEect % 60)).slice(-2) + 'm to EECT'));
    return '<div class="eectpro-card tier-' + tier + '">' +
      '<div class="eectpro-head">' +
        '<span class="eectpro-title">' + settingSunSvg() + ' Daylight &amp; EECT (MATOC)</span>' +
        '<span class="eectpro-cd ' + tier + '">' + esc(cdText) + '</span>' +
      '</div>' +
      '<div class="eectpro-grid">' +
        '<div class="eectpro-cell"><span>BMCT</span><strong>' + fmtHM(t && t.bmctMs) + '</strong></div>' +
        '<div class="eectpro-cell"><span>Sunrise</span><strong>' + fmtHM(t && t.sunriseMs) + '</strong></div>' +
        '<div class="eectpro-cell"><span>Sunset</span><strong>' + fmtHM(sunsetMs) + '</strong></div>' +
        '<div class="eectpro-cell"><span>EECT</span><strong>' + fmtHM(eectMs) + '</strong></div>' +
        '<div class="eectpro-cell hi"><span>RTB By</span><strong>' + fmtHM(rtbMs) + '</strong></div>' +
      '</div>' +
      '<div class="eectpro-slider">' +
        '<label><span>RTB Buffer: <strong class="rtbBufVal">' + buf + ' min</strong></span>' +
        '<input type="range" class="rtbBufRange" min="0" max="90" step="5" value="' + buf + '" aria-label="RTB buffer minutes"></label>' +
      '</div>' +
    '</div>';
  }
  function renderAllSolarStrips() {
    var html = renderSolarStripHtml();
    document.querySelectorAll('.wxpro-solar-slot').forEach(function (el) {
      // v37.5: if the strip already exists, update it in place so a range slider being dragged is never destroyed mid-touch.
      var cur = el.querySelector('.eectpro-card');
      if (cur) {
        var tmp = document.createElement('div');
        tmp.innerHTML = html;
        var next = tmp.firstChild;
        var slider = cur.querySelector('.rtbBufRange');
        var nextSlider = next.querySelector('.rtbBufRange');
        if (slider && nextSlider) {
          var keep = slider;
          if (document.activeElement !== keep && String(keep.value) !== String(nextSlider.value)) keep.value = nextSlider.value;
          nextSlider.parentNode.replaceChild(keep, nextSlider);
        }
        el.replaceChild(next, cur);
        return;
      }
      el.innerHTML = html;
    });
  }

  // ---------------- Render Weather Widget (Pre-Flight + Cockpit WX) ----------------
  function renderWxCardHtml(w, idPrefix) {
    var cur = w || load(WX_CACHE_LS, null);
    var qVal = cur ? (cur.requestedIcao || cur.station || 'KSMN') : 'KSMN';
    var h = '<div class="wxpro-box" data-wx-prefix="' + esc(idPrefix) + '">';
    h += '<div class="wxpro-head"><div class="wxpro-titlewrap"><h3 class="cardtitle" style="margin:0">Aviation Weather (METAR &amp; TAF)</h3>' +
      (cur ? beaconHtml(cur.fltCat) : '') + '</div>' +
      '<span class="muted small">' + (cur && cur.source ? esc(cur.source) : 'Live NOAA / AWC') + '</span></div>';
    h += '<div class="wxpro-search">' +
      '<input type="text" class="wxpro-q" value="' + esc(qVal) + '" placeholder="ICAO, FAA LID, LZ, or lat,lon" autocapitalize="characters">' +
      '<button type="button" class="btn small primary wxpro-fetch">Fetch WX</button>' +
      '<button type="button" class="btn small wxpro-gps">Use My GPS</button>' +
      '</div>';
    if (cur) {
      h += '<div class="wxpro-main">' +
        '<div class="wxpro-sky">' + skyIconSvg(cur.skyCond) + '<div><strong>' + esc(cur.station) + '</strong>' +
        '<div class="muted small">' + esc(cur.stationName || '') + (cur.metarDistNm ? ' &middot; ' + cur.metarDistNm + ' NM ' + cardinal(cur.metarBrng || 0) : '') + '</div></div></div>' +
        '<div class="wxpro-metrics">' +
          '<div><span>Wind</span><strong>' + esc(cur.windStr || '\u2014') + '</strong></div>' +
          '<div><span>Temp / Dew</span><strong>' + (cur.tempC != null ? cur.tempC + '\u00b0C' : '\u2014') + (cur.dewpC != null ? ' / ' + cur.dewpC + '\u00b0C' : '') + '</strong></div>' +
          '<div><span>Altimeter</span><strong>' + (cur.altimInHg ? cur.altimInHg.toFixed(2) + ' inHg' : '\u2014') + '</strong></div>' +
          '<div><span>Vis</span><strong>' + (cur.visSm != null ? cur.visSm + ' SM' : '\u2014') + '</strong></div>' +
          '<div><span>Elev</span><strong>' + fmtWholeFt(cur.elevFt) + '</strong></div>' +
          '<div><span>PA</span><strong>' + fmtWholeFt(cur.paFt) + '</strong></div>' +
          '<div class="hi"><span>Density Alt</span><strong>' + fmtWholeFt(cur.daFt) + '</strong></div>' +
        '</div>' +
      '</div>';
      h += '<div class="wxpro-raw"><span class="wxpro-tag">METAR</span><code>' + esc(cur.rawMetar || '\u2014') + '</code></div>';
      if (cur.taf && cur.taf.raw) {
        var tafNote = cur.taf.distNm ? ('Nearest TAF: ' + cur.taf.icao + ' (' + cur.taf.distNm + ' NM ' + cur.taf.brngCard + ')') : ('Official TAF: ' + cur.taf.icao);
        h += '<div class="wxpro-raw taf"><span class="wxpro-tag">' + esc(tafNote) + '</span><code>' + esc(cur.taf.raw) + '</code></div>';
      } else {
        h += '<div class="wxpro-raw taf"><span class="wxpro-tag">TAF</span><span class="muted small">No official TAF within range (non-TAF helibase)</span></div>';
      }
    } else {
      h += '<p class="muted small">Tap <b>Fetch WX</b> or <b>Use My GPS</b> for live METAR, nearest TAF, PA &amp; Density Altitude.</p>';
    }
    h += '</div>';
    return h;
  }

  function renderAllWxWidgets(w) {
    document.querySelectorAll('.wxpro-slot').forEach(function (el) {
      el.innerHTML = renderWxCardHtml(w, el.dataset.wxSlot || 'wx');
    });
  }

  function handleWxFetch(query, btn) {
    if (btn) { btn.disabled = true; btn.textContent = 'Loading\u2026'; }
    return fetchAviationWx(query).then(function (w) {
      renderAllWxWidgets(w);
      renderAllSolarStrips();
      return w;
    });
  }

  function handleWxGps(btn) {
    if (btn) { btn.disabled = true; btn.textContent = 'GPS\u2026'; }
    var onPos = function (lat, lon) {
      var near = nearestAirports(lat, lon, 1);
      var st = near.length && near[0].distNm <= 35
        ? { icao: near[0].ap.icao, name: near[0].ap.name || near[0].ap.icao, lat: lat, lon: lon, elevFt: near[0].ap.elev || null }
        : { icao: lat.toFixed(3) + ',' + lon.toFixed(3), name: 'GPS Position', lat: lat, lon: lon, elevFt: null };
      handleWxFetch(st, btn);
    };
    if (window.HLog && typeof window.HLog.getOneShotGps === 'function') {
      window.HLog.getOneShotGps(function (pos) { onPos(pos.coords.latitude, pos.coords.longitude); }, function (err) {
        if (btn) { btn.disabled = false; btn.textContent = 'Use My GPS'; }
        // v37.5: never silently fall back to a base (KSMN) position on a GPS tap.
        var t = document.getElementById('toast'), tm = document.getElementById('toastMsg');
        if (t && tm) { tm.textContent = (err && err.code === 1) ? 'Weather GPS: location permission denied — allow Location for Fire Bug.' : 'Weather GPS: no GPS fix yet — try again in open sky.'; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 3200); }
      });
    } else if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(function (pos) { onPos(pos.coords.latitude, pos.coords.longitude); }, function () {
        if (btn) { btn.disabled = false; btn.textContent = 'Use My GPS'; }
      }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 });
    }
  }

  function init() {
    renderAllSolarStrips();
    renderAllWxWidgets(load(WX_CACHE_LS, null));
    document.addEventListener('click', function (ev) {
      var fetchBtn = ev.target.closest ? ev.target.closest('.wxpro-fetch') : null;
      if (fetchBtn) {
        var box = fetchBtn.closest('.wxpro-box');
        var q = box ? box.querySelector('.wxpro-q').value : 'KSMN';
        handleWxFetch(q, fetchBtn);
        return;
      }
      var gpsBtn = ev.target.closest ? ev.target.closest('.wxpro-gps') : null;
      if (gpsBtn) { handleWxGps(gpsBtn); return; }
    });
    document.addEventListener('input', function (ev) {
      if (ev.target && ev.target.classList && ev.target.classList.contains('rtbBufRange')) {
        setRtbBuffer(ev.target.value);
      }
    });
    setInterval(renderAllSolarStrips, 30000);
  }

  window.FireBugWx = {
    fetch: handleWxFetch,
    fmtWholeFt: fmtWholeFt,
    classifyFlightCat: classifyFlightCat,
    beaconHtml: beaconHtml,
    skyIconSvg: skyIconSvg,
    getRtbBuffer: getRtbBuffer,
    setRtbBuffer: setRtbBuffer,
    nearestAirports: nearestAirports,
    renderAll: function () { renderAllSolarStrips(); renderAllWxWidgets(load(WX_CACHE_LS, null)); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
