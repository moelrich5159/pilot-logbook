/* GPS coordinate converter (v17) — 100% offline pure JS, WGS84.
 * Parses DD, DDM, DMS, UTM and MGRS and formats Garmin / ForeFlight / readback strings.
 * UTM & MGRS math follows the standard USGS/DMA series formulas (as used by proj/mgrs). */
(function (root) {
  'use strict';
  var A_AXIS = 6378137.0;
  var ECC2 = 0.00669438;
  var K0 = 0.9996;
  function degToRad(d) { return d * Math.PI / 180; }
  function radToDeg(r) { return r * 180 / Math.PI; }

  function bandLetter(lat) {
    var bands = 'CDEFGHJKLMNPQRSTUVWX';
    if (lat < -80 || lat > 84) return 'Z';
    if (lat >= 72) return 'X';
    var i = Math.floor((lat + 80) / 8);
    return bands.charAt(Math.min(i, bands.length - 1));
  }

  function llToUtm(lat, lon) {
    var zone = Math.floor((lon + 180) / 6) + 1;
    if (lon === 180) zone = 60;
    if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) zone = 32;
    if (lat >= 72 && lat < 84) {
      if (lon >= 0 && lon < 9) zone = 31;
      else if (lon >= 9 && lon < 21) zone = 33;
      else if (lon >= 21 && lon < 33) zone = 35;
      else if (lon >= 33 && lon < 42) zone = 37;
    }
    var lonOrigin = (zone - 1) * 6 - 180 + 3;
    var latR = degToRad(lat), lonR = degToRad(lon), lonO = degToRad(lonOrigin);
    var ep2 = ECC2 / (1 - ECC2);
    var N = A_AXIS / Math.sqrt(1 - ECC2 * Math.sin(latR) * Math.sin(latR));
    var T = Math.tan(latR) * Math.tan(latR);
    var C = ep2 * Math.cos(latR) * Math.cos(latR);
    var AA = Math.cos(latR) * (lonR - lonO);
    var M = A_AXIS * ((1 - ECC2 / 4 - 3 * ECC2 * ECC2 / 64 - 5 * ECC2 * ECC2 * ECC2 / 256) * latR
      - (3 * ECC2 / 8 + 3 * ECC2 * ECC2 / 32 + 45 * ECC2 * ECC2 * ECC2 / 1024) * Math.sin(2 * latR)
      + (15 * ECC2 * ECC2 / 256 + 45 * ECC2 * ECC2 * ECC2 / 1024) * Math.sin(4 * latR)
      - (35 * ECC2 * ECC2 * ECC2 / 3072) * Math.sin(6 * latR));
    var e = K0 * N * (AA + (1 - T + C) * Math.pow(AA, 3) / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * Math.pow(AA, 5) / 120) + 500000;
    var n = K0 * (M + N * Math.tan(latR) * (AA * AA / 2 + (5 - T + 9 * C + 4 * C * C) * Math.pow(AA, 4) / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * Math.pow(AA, 6) / 720));
    if (lat < 0) n += 10000000;
    return { zone: zone, band: bandLetter(lat), easting: e, northing: n, north: lat >= 0 };
  }

  // zoneLetter: any latitude band letter (or N/S hemisphere) — only its hemisphere matters.
  function utmToLl(zone, zoneLetter, easting, northing) {
    var ep2 = ECC2 / (1 - ECC2);
    var e1 = (1 - Math.sqrt(1 - ECC2)) / (1 + Math.sqrt(1 - ECC2));
    var x = easting - 500000, y = northing;
    if (String(zoneLetter).toUpperCase() < 'N') y -= 10000000;
    var lonOrigin = (zone - 1) * 6 - 180 + 3;
    var M = y / K0;
    var mu = M / (A_AXIS * (1 - ECC2 / 4 - 3 * ECC2 * ECC2 / 64 - 5 * ECC2 * ECC2 * ECC2 / 256));
    var phi1 = mu + (3 * e1 / 2 - 27 * e1 * e1 * e1 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * Math.pow(e1, 4) / 32) * Math.sin(4 * mu) + (151 * e1 * e1 * e1 / 96) * Math.sin(6 * mu);
    var N1 = A_AXIS / Math.sqrt(1 - ECC2 * Math.sin(phi1) * Math.sin(phi1));
    var T1 = Math.tan(phi1) * Math.tan(phi1);
    var C1 = ep2 * Math.cos(phi1) * Math.cos(phi1);
    var R1 = A_AXIS * (1 - ECC2) / Math.pow(1 - ECC2 * Math.sin(phi1) * Math.sin(phi1), 1.5);
    var D = x / (N1 * K0);
    var lat = phi1 - (N1 * Math.tan(phi1) / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * Math.pow(D, 4) / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * Math.pow(D, 6) / 720);
    var lon = (D - (1 + 2 * T1 + C1) * Math.pow(D, 3) / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * Math.pow(D, 5) / 120) / Math.cos(phi1);
    return { lat: radToDeg(lat), lon: lonOrigin + radToDeg(lon) };
  }

  // ---- MGRS 100 km square letters ----
  var SET_COL = 'AJSAJS', SET_ROW = 'AFAFAF';
  var COLS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // 24 letters
  var ROWS = 'ABCDEFGHJKLMNPQRSTUV';     // 20 letters
  function setForZone(z) { var s = z % 6; return s === 0 ? 6 : s; }
  function get100k(easting, northing, zone) {
    var set = setForZone(zone) - 1;
    var col = Math.floor(easting / 100000); // 1..8
    var colIdx = (COLS.indexOf(SET_COL.charAt(set)) + col - 1) % 24;
    var row = Math.floor(northing / 100000) % 20;
    var rowIdx = (ROWS.indexOf(SET_ROW.charAt(set)) + row) % 20;
    return COLS.charAt(colIdx) + ROWS.charAt(rowIdx);
  }
  var MIN_NORTHING = { C: 1100000, D: 2000000, E: 2800000, F: 3700000, G: 4600000, H: 5500000, J: 6400000, K: 7300000, L: 8200000, M: 9100000, N: 0, P: 800000, Q: 1700000, R: 2600000, S: 3500000, T: 4400000, U: 5300000, V: 6200000, W: 7000000, X: 7900000 };
  function mgrsToUtm(zone, band, sq, digits) {
    var set = setForZone(zone) - 1;
    var ci = COLS.indexOf(sq.charAt(0)), ri = ROWS.indexOf(sq.charAt(1));
    if (ci < 0 || ri < 0) return null;
    var col = ci - COLS.indexOf(SET_COL.charAt(set)) + 1;
    if (col <= 0) col += 24;
    if (col < 1 || col > 8) return null;
    var row = ri - ROWS.indexOf(SET_ROW.charAt(set));
    if (row < 0) row += 20;
    var half = digits.length / 2;
    var unit = Math.pow(10, 5 - half);
    var e = col * 100000 + (half ? parseInt(digits.slice(0, half), 10) : 0) * unit + unit / 2;
    var n = row * 100000 + (half ? parseInt(digits.slice(half), 10) : 0) * unit + unit / 2;
    var minN = MIN_NORTHING[band];
    if (minN === undefined) return null;
    while (n < minN) n += 2000000;
    return { easting: e, northing: n, precisionM: unit };
  }

  // ---------------- parsing ----------------
  function clean(s) {
    s = String(s || '').toUpperCase();
    s = s.replace(/[\u2212\u2013\u2014]/g, '-');
    s = s.replace(/[\u00BA\u02DA\u02D9]/g, '\u00B0');
    s = s.replace(/[\u2032\u2019\u2018\u02B9\u0060\u00B4]/g, "'");
    s = s.replace(/[\u2033\u201C\u201D\u02BA]/g, '"');
    s = s.replace(/\b(LAT(ITUDE)?|LON(GITUDE)?|LONG|EASTING|NORTHING|ZONE|MGRS|UTM|GPS|COORDS?|COORDINATES?)\b[:.]?/g, ' ');
    return s.trim();
  }
  function fail(msg) { return { ok: false, error: msg }; }
  function validLL(lat, lon) { return isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180; }

  function parseGrid(s) {
    // MGRS: 13T DE 93555 92796 / 13TDE9355592796 / 6-8-10 digit
    var m = s.match(/^(\d{1,2})\s*([C-HJ-NP-X])\s*([A-HJ-NP-Z])\s*([A-HJ-NP-V])\s*([\d\s]*)$/);
    if (m) {
      var digits = m[5].replace(/\s+/g, '');
      if (digits.length % 2 === 0 && digits.length <= 10) {
        var zone = parseInt(m[1], 10);
        if (zone < 1 || zone > 60) return fail('UTM zone must be 1\u201360.');
        var u = mgrsToUtm(zone, m[2], m[3] + m[4], digits);
        if (!u) return fail('Could not read that MGRS 100 km square.');
        var ll = utmToLl(zone, m[2], u.easting, u.northing);
        if (!validLL(ll.lat, ll.lon)) return fail('MGRS position is out of range.');
        return { ok: true, lat: ll.lat, lon: ll.lon, format: 'MGRS (' + digits.length + '-digit)', precisionM: u.precisionM };
      }
      return fail('MGRS needs an even number of digits (6, 8 or 10).');
    }
    // UTM: 13T 493555 4492796 / 13N ... / 13S ... / 13 T 493555E 4492796N
    var t = s.replace(/(\d)\s*[ME]\b/g, '$1').replace(/(\d)\s*M?\s*N\s*$/g, '$1');
    var um = t.match(/^(\d{1,2})\s*([C-HJ-NP-X])\s+(\d{1,7}(?:\.\d+)?)\s*[,\s]\s*(\d{1,8}(?:\.\d+)?)\s*$/);
    if (!um) um = t.match(/^(\d{1,2})\s*([C-HJ-NP-X])\s*(\d{6}(?:\.\d+)?)\s+(\d{6,7}(?:\.\d+)?)\s*$/);
    if (um) {
      var z = parseInt(um[1], 10), letter = um[2], ea = parseFloat(um[3]), no = parseFloat(um[4]);
      if (z < 1 || z > 60) return fail('UTM zone must be 1\u201360.');
      if (ea < 10000 || ea > 1500000 || no < 0 || no > 10000000) return fail('UTM easting/northing look out of range.');
      var hemiNote = '';
      var band = letter;
      if (letter === 'N' || letter === 'S') {
        // "13N" / "13S" may be a hemisphere designator or a latitude band. Prefer the band only if the northing fits it.
        var probe = utmToLl(z, letter, ea, no);
        if (bandLetter(probe.lat) !== letter) { band = letter === 'N' ? 'P' : 'M'; hemiNote = ' (' + letter + ' read as ' + (letter === 'N' ? 'northern' : 'southern') + ' hemisphere)'; }
      }
      var p = utmToLl(z, band, ea, no);
      if (!validLL(p.lat, p.lon)) return fail('UTM position is out of range.');
      return { ok: true, lat: p.lat, lon: p.lon, format: 'UTM' + hemiNote };
    }
    return null;
  }

  // Parse one lat or lon part. Returns { value, hemi } where value is positive magnitude.
  function parsePart(part, isLat, mode, defHemi) {
    var hemi = null, neg = false;
    var letters = part.match(/[NSEW]/g) || [];
    if (letters.length > 1) return fail('Too many N/S/E/W letters in "' + part.trim() + '".');
    if (letters.length === 1) hemi = letters[0];
    if (hemi && (isLat ? 'EW' : 'NS').indexOf(hemi) >= 0) return fail((isLat ? 'Latitude' : 'Longitude') + ' has a ' + hemi + ' \u2014 check N/S and E/W.');
    var body = part.replace(/[NSEW]/g, ' ');
    if (/(^|\s)-/.test(body) || /^-/.test(body.trim())) neg = true;
    body = body.replace(/-/g, ' ');
    var nums = body.match(/\d+(?:\.\d+)?|\.\d+/g) || [];
    // Compact ForeFlight style: 4035.12N / 10504.57W (DDM) or 403507N / 1050434W (DMS)
    if (nums.length === 1) {
      var cm = nums[0].match(/^(\d+)(?:\.(\d+))?$/);
      var ip = cm ? cm[1] : '', fp = cm && cm[2] !== undefined ? cm[2] : null;
      var degLen = isLat ? 2 : 3;
      if (fp !== null && ip.length === degLen + 2 && (mode === 'AUTO' || mode === 'DDM')) {
        nums = [ip.slice(0, degLen), ip.slice(degLen) + '.' + fp];
      } else if (fp === null && ip.length === degLen + 4 && (mode === 'AUTO' || mode === 'DMS')) {
        nums = [ip.slice(0, degLen), ip.slice(degLen, degLen + 2), ip.slice(degLen + 2)];
      } else if (fp === null && ip.length === degLen + 2 && mode === 'DDM') {
        nums = [ip.slice(0, degLen), ip.slice(degLen)];
      } else if (fp !== null && ip.length === degLen + 4 && (mode === 'AUTO' || mode === 'DMS')) {
        nums = [ip.slice(0, degLen), ip.slice(degLen, degLen + 2), ip.slice(degLen + 2) + '.' + fp];
      }
    }
    if (!nums.length) return fail('No numbers found in "' + part.trim() + '".');
    if (nums.length > 3) return fail('Too many numbers in "' + part.trim() + '".');
    var n = nums.map(Number);
    var kind;
    if (mode === 'DD') kind = 'DD';
    else if (mode === 'DDM') kind = 'DDM';
    else if (mode === 'DMS') kind = 'DMS';
    else kind = nums.length === 1 ? 'DD' : nums.length === 2 ? 'DDM' : 'DMS';
    if (kind === 'DD' && nums.length !== 1) return fail('Decimal degrees expects one number per latitude/longitude (got ' + nums.length + ').');
    if (kind === 'DDM' && nums.length !== 2) return fail('Degrees decimal minutes expects degrees + minutes (got ' + nums.length + ' number' + (nums.length > 1 ? 's' : '') + ').');
    if (kind === 'DMS' && nums.length !== 3) return fail('Degrees minutes seconds expects degrees + minutes + seconds (got ' + nums.length + ' number' + (nums.length > 1 ? 's' : '') + ').');
    var v;
    if (kind === 'DD') v = n[0];
    else if (kind === 'DDM') {
      if (n[1] >= 60) return fail('Minutes must be less than 60.');
      if (Math.floor(n[0]) !== n[0]) return fail('Degrees must be a whole number in degrees-minutes format.');
      v = n[0] + n[1] / 60;
    } else {
      if (n[1] >= 60) return fail('Minutes must be less than 60.');
      if (n[2] >= 60) return fail('Seconds must be less than 60.');
      if (Math.floor(n[0]) !== n[0] || Math.floor(n[1]) !== n[1]) return fail('Degrees and minutes must be whole numbers in DMS format.');
      v = n[0] + n[1] / 60 + n[2] / 3600;
    }
    var sign;
    if (hemi) sign = (hemi === 'S' || hemi === 'W') ? -1 : 1;
    else if (neg) sign = -1;
    else sign = (defHemi === 'S' || defHemi === 'W') ? -1 : 1;
    if (neg && hemi && (hemi === 'N' || hemi === 'E')) sign = -1;
    return { ok: true, value: sign * v, kind: kind, explicit: !!hemi || neg };
  }

  function splitParts(s) {
    // Explicit separators first
    var pieces = s.split(/[\/,;|]/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (pieces.length === 2) return pieces;
    if (pieces.length > 2) return null;
    var t = s;
    // suffix hemisphere on latitude: 40 35.12 N 105 04.57 W
    var suf = t.match(/^(.*?\d\s*['"\u00B0]?\s*[NS])\s*(.*\d.*)$/);
    if (suf) return [suf[1], suf[2]];
    // prefix hemisphere on longitude: N 40 35.12 W 105 04.57
    var pre = t.match(/^(.*\d.*?)\s*([EW]\s*[-+]?\s*\d.*)$/);
    if (pre && /\d/.test(pre[1])) return [pre[1], pre[2]];
    // minus sign before longitude
    var mn = t.match(/^(.*\d)\s*(-\s*\d.*)$/);
    if (mn) return [mn[1], mn[2]];
    // plain numbers
    var nums = t.match(/\d+(?:\.\d+)?|\.\d+/g) || [];
    if (nums.length && nums.length % 2 === 0) {
      var h = nums.length / 2, count = 0;
      var re = /\d+(?:\.\d+)?|\.\d+/g, mm, idx = -1;
      while ((mm = re.exec(t))) { count++; if (count === h) { idx = mm.index + mm[0].length; break; } }
      if (idx > 0) return [t.slice(0, idx), t.slice(idx)];
    }
    return null;
  }

  // ---------------- digits-only smart detection (v17) ----------------
  // Matt can type pure digits: "403512 1050457", "4035121050457", "40 35 12 105 04 57", "40 35 105 04".
  function lonDegLen(b) {
    if (b.length >= 3 && b.charAt(0) === '1' && parseInt(b.slice(0, 3), 10) <= 180) return 3;
    return 2;
  }
  function blockOptions(b, isLat) {
    var dl = isLat ? 2 : lonDegLen(b);
    var deg = parseInt(b.slice(0, dl), 10), rest = b.slice(dl);
    var lim = isLat ? 90 : 180;
    var opts = {};
    if (b.length < dl) return { opts: opts, deg: deg, rest: rest, dl: dl };
    var dd = parseFloat(b.slice(0, dl) + '.' + (rest || '0'));
    if (dd <= lim) opts.DD = dd;
    if (rest.length >= 2) {
      var mi = parseInt(rest.slice(0, 2), 10);
      var mfrac = rest.slice(2);
      var mins = parseFloat(rest.slice(0, 2) + (mfrac ? '.' + mfrac : ''));
      if (mins < 60) opts.DDM = deg + mins / 60;
      if (rest.length >= 4) {
        var sec = parseInt(rest.slice(2, 4), 10);
        var sfrac = rest.slice(4);
        var secs = parseFloat(rest.slice(2, 4) + (sfrac ? '.' + sfrac : ''));
        if (mi < 60 && secs < 60) opts.DMS = deg + mi / 60 + secs / 3600;
      }
    } else if (rest.length === 0) {
      opts.DDM = deg; opts.DMS = deg;
    }
    ['DD', 'DDM', 'DMS'].forEach(function (k) { if (opts[k] !== undefined && opts[k] > lim) delete opts[k]; });
    return { opts: opts, deg: deg, rest: rest, dl: dl };
  }
  function dmLabel(kind, lat, lon) {
    var f = formats(lat, lon);
    if (kind === 'DD') return 'DD ' + Math.abs(lat).toFixed(Math.max(0, 0)) ;
    return kind;
  }
  function interpLabel(kind, lat, lon) {
    var HL = lat < 0 ? 'S' : 'N', HO = lon < 0 ? 'W' : 'E';
    if (kind === 'DD') {
      return 'DD ' + Math.abs(lat).toFixed(5).replace(/0+$/, '').replace(/\.$/, '') + '\u00B0';
    }
    if (kind === 'DDM') { var a = dm(lat, 2); return 'DDM ' + a.d + '\u00B0' + a.m + "'"; }
    var s = dms(lat, 0); return 'DMS ' + s.d + '\u00B0' + pad2(s.m) + "'" + pad2(+s.s) + '"';
  }
  function applyHemi(v, isLat, explicitNeg, defHemi) {
    var neg = explicitNeg || (isLat ? defHemi === 'S' : defHemi === 'W');
    return neg ? -Math.abs(v) : Math.abs(v);
  }
  function buildInterps(latB, lonB, kinds, defLat, defLon, latNeg, lonNeg) {
    var L = blockOptions(latB, true), O = blockOptions(lonB, false);
    var out = [];
    kinds.forEach(function (k) {
      if (L.opts[k] === undefined || O.opts[k] === undefined) return;
      var lat = applyHemi(L.opts[k], true, latNeg, defLat), lon = applyHemi(O.opts[k], false, lonNeg, defLon);
      out.push({ kind: k, lat: lat, lon: lon, label: interpLabel(k, lat, lon) });
    });
    return out;
  }
  function chooseDefault(interps, prefer) {
    var order = prefer || ['DDM', 'DD', 'DMS'];
    for (var i = 0; i < order.length; i++) for (var j = 0; j < interps.length; j++) if (interps[j].kind === order[i]) return j;
    return 0;
  }
  function parseDigits(s, defLat, defLon, mode) {
    var toks = s.trim().split(/\s+/);
    var latB, lonB, grouped = null;
    if (toks.length === 1) {
      var t = toks[0];
      // continuous block: latitude is 2 degree digits; try splits and keep the ones both sides can read
      var best = null;
      for (var cut = 4; cut <= t.length - 4; cut++) {
        var a = t.slice(0, cut), b = t.slice(cut);
        var la = blockOptions(a, true), lo = blockOptions(b, false);
        var common = ['DDM', 'DMS', 'DD'].filter(function (k) { return la.opts[k] !== undefined && lo.opts[k] !== undefined; });
        if (!common.length) continue;
        // prefer splits where lat/lon fractional digit counts line up (lon has one more degree digit)
        var want = lo.dl === 3 ? a.length + 1 : a.length;
        var score = (b.length === want ? 10 : 0) + common.length;
        if (a.length < 4 || b.length < 4) score -= 5;
        if (!best || score > best.score) best = { a: a, b: b, score: score };
      }
      if (!best) return fail('Could not split those digits into latitude and longitude. Put a space between them.');
      latB = best.a; lonB = best.b;
    } else if (toks.length === 2) {
      latB = toks[0]; lonB = toks[1];
    } else if (toks.length === 4) {
      grouped = 'DDM';
      latB = toks[0] + padMin(toks[1]); lonB = toks[2] + padMin(toks[3]);
    } else if (toks.length === 6) {
      grouped = 'DMS';
      latB = toks[0] + padMin(toks[1]) + padMin(toks[2]); lonB = toks[3] + padMin(toks[4]) + padMin(toks[5]);
    } else {
      return fail('Digits only: enter latitude and longitude separated by a space, e.g. 403512 1050457.');
    }
    if (!/^\d+$/.test(latB) || !/^\d+$/.test(lonB)) return fail('Digits only: use numbers and a space.');
    var kinds = ['DDM', 'DMS', 'DD'];
    var interps;
    if (grouped === 'DDM') {
      interps = buildInterps(latB, lonB, ['DDM'], defLat, defLon);
      if (!interps.length) return fail('Minutes must be less than 60.');
    } else if (grouped === 'DMS') {
      interps = buildInterps(latB, lonB, ['DMS'], defLat, defLon);
      if (!interps.length) return fail('Minutes and seconds must be less than 60.');
    } else {
      interps = buildInterps(latB, lonB, kinds, defLat, defLon);
    }
    if (!interps.length) return fail('Could not read those digits as a coordinate.');
    var pick = 0;
    if (mode === 'DD' || mode === 'DDM' || mode === 'DMS') {
      for (var i = 0; i < interps.length; i++) if (interps[i].kind === mode) pick = i;
    } else pick = chooseDefault(interps);
    var c = interps[pick];
    var names = { DD: 'Decimal Degrees', DDM: 'Degrees Decimal Minutes', DMS: 'Degrees Minutes Seconds' };
    return {
      ok: true, lat: c.lat, lon: c.lon, format: names[c.kind] + ' (digits only)', digitsOnly: true,
      interps: interps.length > 1 ? interps : [], chosen: c.kind,
      assumed: [defLat, defLon]
    };
  }
  function padMin(x) { x = String(x); return x.length < 2 ? ('00' + x).slice(-2) : x; }

  function parse(input, opts) {
    opts = opts || {};
    var mode = (opts.mode || 'auto').toUpperCase();
    var defLat = opts.defLat === 'S' ? 'S' : 'N';
    var defLon = opts.defLon === 'E' ? 'E' : 'W';
    var s = clean(input);
    if (!s) return fail('Enter or paste a coordinate.');
    if (!/\d/.test(s)) return fail('No numbers found.');
    if (mode === 'AUTO' || mode === 'UTM' || mode === 'MGRS' || mode === 'UTMMGRS') {
      var g = parseGrid(s);
      if (g) return g;
      if (mode !== 'AUTO') return fail('Could not read that as UTM or MGRS. Examples: 13T 493555 4492796 or 13T DE 93555 92796.');
    }
    if (/^[\d\s]+$/.test(s) && mode !== 'UTM' && mode !== 'MGRS' && mode !== 'UTMMGRS') {
      var dg = parseDigits(s, defLat, defLon, mode);
      if (dg.ok || /^[\d\s]+$/.test(s)) return dg;
    }
    var geoMode = (mode === 'AUTO' || mode === 'UTM' || mode === 'MGRS' || mode === 'UTMMGRS') ? 'AUTO' : mode;
    var parts = splitParts(s);
    if (!parts) return fail('Could not tell where latitude ends and longitude begins. Put a space, comma or "/" between them.');
    var la = parsePart(parts[0], true, geoMode, defLat);
    if (!la.ok) return la;
    var lo = parsePart(parts[1], false, geoMode, defLon);
    if (!lo.ok) return lo;
    if (!validLL(la.value, lo.value)) {
      if (Math.abs(la.value) > 90 && Math.abs(lo.value) <= 90) return fail('Latitude is over 90\u00B0 \u2014 are latitude and longitude swapped?');
      return fail('Coordinate is out of range (lat \u00B190, lon \u00B1180).');
    }
    var fmtName = la.kind === 'DD' ? 'Decimal Degrees' : la.kind === 'DDM' ? 'Degrees Decimal Minutes' : 'Degrees Minutes Seconds';
    var assumed = [];
    if (!la.explicit) assumed.push(defLat);
    if (!lo.explicit) assumed.push(defLon);
    return { ok: true, lat: la.value, lon: lo.value, format: fmtName, assumed: assumed };
  }

  // ---------------- formatting ----------------
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function pad3(n) { return (n < 10 ? '00' : n < 100 ? '0' : '') + n; }
  function dm(v, dec) {
    var a = Math.abs(v);
    var d = Math.floor(a);
    var m = (a - d) * 60;
    var f = Math.pow(10, dec);
    m = Math.round(m * f) / f;
    if (m >= 60) { m -= 60; d += 1; }
    return { d: d, m: m.toFixed(dec) };
  }
  function dms(v, dec) {
    var a = Math.abs(v);
    var d = Math.floor(a);
    var mf = (a - d) * 60;
    var m = Math.floor(mf);
    var s = (mf - m) * 60;
    var f = Math.pow(10, dec);
    s = Math.round(s * f) / f;
    if (s >= 60) { s -= 60; m += 1; }
    if (m >= 60) { m -= 60; d += 1; }
    return { d: d, m: m, s: dec ? s.toFixed(dec) : String(Math.round(s)) };
  }
  function hLat(lat) { return lat < 0 ? 'S' : 'N'; }
  function hLon(lon) { return lon < 0 ? 'W' : 'E'; }

  function formats(lat, lon) {
    var HL = hLat(lat), HO = hLon(lon);
    var la2 = dm(lat, 2), lo2 = dm(lon, 2), la3 = dm(lat, 3), lo3 = dm(lon, 3);
    var ls = dms(lat, 1), os = dms(lon, 1), ls0 = dms(lat, 0), os0 = dms(lon, 0);
    var u = llToUtm(lat, lon);
    var ue = Math.round(u.easting), un = Math.round(u.northing);
    var sq = get100k(u.easting, u.northing, u.zone);
    var me = String(Math.round(u.easting) % 100000), mn = String(Math.round(u.northing) % 100000);
    me = ('00000' + me).slice(-5); mn = ('00000' + mn).slice(-5);
    var dd = lat.toFixed(5) + ', ' + lon.toFixed(5);
    return {
      garmin2: HL + ' ' + pad2(la2.d) + '\u00B0 ' + pad2(Math.floor(+la2.m)) + la2.m.slice(la2.m.indexOf('.')) + "'   " + HO + ' ' + pad3(lo2.d) + '\u00B0 ' + pad2(Math.floor(+lo2.m)) + lo2.m.slice(lo2.m.indexOf('.')) + "'",
      garminLat2: HL + ' ' + pad2(la2.d) + '\u00B0 ' + pad2(Math.floor(+la2.m)) + la2.m.slice(la2.m.indexOf('.')) + "'",
      garminLon2: HO + ' ' + pad3(lo2.d) + '\u00B0 ' + pad2(Math.floor(+lo2.m)) + lo2.m.slice(lo2.m.indexOf('.')) + "'",
      garminLat3: HL + ' ' + pad2(la3.d) + '\u00B0 ' + pad2(Math.floor(+la3.m)) + la3.m.slice(la3.m.indexOf('.')) + "'",
      garminLon3: HO + ' ' + pad3(lo3.d) + '\u00B0 ' + pad2(Math.floor(+lo3.m)) + lo3.m.slice(lo3.m.indexOf('.')) + "'",
      ffDDMLat: pad2(la2.d) + pad2(Math.floor(+la2.m)) + la2.m.slice(la2.m.indexOf('.')) + HL,
      ffDDMLon: pad3(lo2.d) + pad2(Math.floor(+lo2.m)) + lo2.m.slice(lo2.m.indexOf('.')) + HO,
      ffDDLat: lat.toFixed(5),
      ffDDLon: lon.toFixed(5),
      garmin3: HL + ' ' + pad2(la3.d) + '\u00B0 ' + pad2(Math.floor(+la3.m)) + la3.m.slice(la3.m.indexOf('.')) + "'   " + HO + ' ' + pad3(lo3.d) + '\u00B0 ' + pad2(Math.floor(+lo3.m)) + lo3.m.slice(lo3.m.indexOf('.')) + "'",
      ffDD: lat.toFixed(5) + '/' + lon.toFixed(5),
      ffDDMShow: pad2(la2.d) + pad2(Math.floor(+la2.m)) + la2.m.slice(la2.m.indexOf('.')) + HL + ' / ' + pad3(lo2.d) + pad2(Math.floor(+lo2.m)) + lo2.m.slice(lo2.m.indexOf('.')) + HO,
      ffDDShow: lat.toFixed(5) + ' / ' + lon.toFixed(5),
      ffDDM: pad2(la2.d) + pad2(Math.floor(+la2.m)) + la2.m.slice(la2.m.indexOf('.')) + HL + '/' + pad3(lo2.d) + pad2(Math.floor(+lo2.m)) + lo2.m.slice(lo2.m.indexOf('.')) + HO,
      ffDMS: pad2(ls0.d) + pad2(ls0.m) + pad2(+ls0.s) + HL + '/' + pad3(os0.d) + pad2(os0.m) + pad2(+os0.s) + HO,
      dms: HL + ' ' + pad2(ls.d) + '\u00B0 ' + pad2(ls.m) + "' " + (ls.s < 10 ? '0' : '') + ls.s + '"  ' + HO + ' ' + pad3(os.d) + '\u00B0 ' + pad2(os.m) + "' " + (os.s < 10 ? '0' : '') + os.s + '"',
      dd: dd,
      utm: u.zone + u.band + ' ' + ue + 'E ' + un + 'N',
      mgrs: u.zone + u.band + ' ' + sq + ' ' + me + ' ' + mn,
      short: HL + ' ' + pad2(la2.d) + '\u00B0 ' + la2.m + "'  " + HO + ' ' + pad3(lo2.d) + '\u00B0 ' + pad2(Math.floor(+lo2.m)) + lo2.m.slice(lo2.m.indexOf('.')) + "'"
    };
  }

  function distanceM(lat1, lon1, lat2, lon2) {
    var R = 6371008.8;
    var p1 = degToRad(lat1), p2 = degToRad(lat2), dp = p2 - p1, dl = degToRad(lon2 - lon1);
    var a = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  var api = { parse: parse, parseDigits: parseDigits, formats: formats, llToUtm: llToUtm, utmToLl: utmToLl, distanceM: distanceM, bandLetter: bandLetter };
  root.GpsConvert = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
