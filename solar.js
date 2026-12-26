/* Fire Bug v36.5 — offline NOAA solar calculator: BMCT / Sunrise / Sunset / EECT.
 * NOAA Global Monitoring Laboratory solar equations (gml.noaa.gov/grad/solcalc).
 * Zeniths: official sunrise/sunset 90.833 deg (upper limb on horizon, -0.833 deg),
 * civil twilight 96 deg (sun centre 6 deg below horizon). Works for any timezone:
 * the event is found as a UTC instant on the local calendar day and formatted in local time. */
(function (root) {
  'use strict';
  var RAD = Math.PI / 180;
  function julianDay(y, m, d) {
    if (m <= 2) { y -= 1; m += 12; }
    var A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
  }
  function sunParams(jd) {
    var T = (jd - 2451545) / 36525;
    var L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
    var M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    var e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    var C = Math.sin(M * RAD) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * RAD) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * RAD) * 0.000289;
    var omega = 125.04 - 1934.136 * T;
    var lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(omega * RAD);
    var eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
    var eps = eps0 + 0.00256 * Math.cos(omega * RAD);
    var decl = Math.asin(Math.sin(eps * RAD) * Math.sin(lambda * RAD)) / RAD;
    var y = Math.tan(eps / 2 * RAD); y *= y;
    var eqTime = 4 * (y * Math.sin(2 * L0 * RAD) - 2 * e * Math.sin(M * RAD) + 4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L0 * RAD) - 0.5 * y * y * Math.sin(4 * L0 * RAD) - 1.25 * e * e * Math.sin(2 * M * RAD)) / RAD;
    return { decl: decl, eqTime: eqTime };
  }
  // Minutes (UTC) from 00:00 UTC of the JD day for the event. morning=true -> rising side.
  function eventUtcMinutes(jd0, lat, lonEast, zenith, morning) {
    var t = 720 - 4 * lonEast; // first guess: solar noon
    for (var i = 0; i < 3; i++) {
      var p = sunParams(jd0 + t / 1440);
      var cosH = Math.cos(zenith * RAD) / (Math.cos(lat * RAD) * Math.cos(p.decl * RAD)) - Math.tan(lat * RAD) * Math.tan(p.decl * RAD);
      if (cosH > 1 || cosH < -1) return { none: true, polar: cosH > 1 ? 'night' : 'day' };
      var H = Math.acos(cosH) / RAD;
      t = 720 - 4 * (lonEast + (morning ? H : -H)) - p.eqTime;
    }
    return { min: t };
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function tzAbbr(d) {
    try {
      var parts = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(d);
      for (var i = 0; i < parts.length; i++) if (parts[i].type === 'timeZoneName') return parts[i].value;
    } catch (e) {}
    return '';
  }
  function fmtLocal(ms) {
    if (ms === null || ms === undefined || !isFinite(ms)) return '—';
    var d = new Date(ms);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  /* date: Date (local calendar day used) or 'YYYY-MM-DD'. Returns ms timestamps (null if the sun never reaches that angle). */
  function solarTimes(date, lat, lon) {
    var y, m, d;
    if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(date)) { y = +date.slice(0, 4); m = +date.slice(5, 7); d = +date.slice(8, 10); }
    else { var dd = date instanceof Date ? date : new Date(date || Date.now()); y = dd.getFullYear(); m = dd.getMonth() + 1; d = dd.getDate(); }
    lat = +lat; lon = +lon;
    var jd0 = julianDay(y, m, d);
    // Local midnight expressed in UTC ms, and the UTC calendar day that contains it.
    var localMidnightUtc = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
    // Solar noon anchors the solar day: the transit closest to local noon of the requested date.
    var pn = sunParams(jd0 + 0.5 - lon / 360);
    var noonMs = Date.UTC(y, m - 1, d) + (720 - 4 * lon - pn.eqTime) * 60000;
    var localNoon = localMidnightUtc + 43200000;
    while (noonMs - localNoon > 43200000) noonMs -= 86400000;
    while (localNoon - noonMs > 43200000) noonMs += 86400000;
    function toMs(ev, morning) {
      if (ev.none) return null;
      var ms = Date.UTC(y, m - 1, d) + ev.min * 60000;
      var best = ms, bd = Infinity;
      for (var k = -2; k <= 2; k++) {
        var c = ms + k * 86400000;
        var diff = Math.abs(c - noonMs);
        // rising events precede noon, setting events follow it
        if (morning ? c > noonMs : c < noonMs) continue;
        if (diff < bd) { best = c; bd = diff; }
      }
      return best;
    }
    var bmct = eventUtcMinutes(jd0, lat, lon, 96, true);
    var rise = eventUtcMinutes(jd0, lat, lon, 90.833, true);
    var set = eventUtcMinutes(jd0, lat, lon, 90.833, false);
    var eect = eventUtcMinutes(jd0, lat, lon, 96, false);
    var out = { date: y + '-' + pad(m) + '-' + pad(d), lat: lat, lon: lon, bmctMs: toMs(bmct, true), sunriseMs: toMs(rise, true), sunsetMs: toMs(set, false), eectMs: toMs(eect, false), noonMs: noonMs };
    out.bmct = fmtLocal(out.bmctMs); out.sunrise = fmtLocal(out.sunriseMs); out.sunset = fmtLocal(out.sunsetMs); out.eect = fmtLocal(out.eectMs);
    out.tz = tzAbbr(new Date(localMidnightUtc + 43200000));
    out.polar = (bmct.none || eect.none) ? (bmct.polar || eect.polar) : '';
    return out;
  }
  root.FireBugSolar = { solarTimes: solarTimes, fmtLocal: fmtLocal, tzAbbr: tzAbbr };
})(typeof window !== 'undefined' ? window : globalThis);
