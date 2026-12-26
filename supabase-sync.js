/* Fire Bug v36.6 — Supabase auth + offline-first cloud sync (zero CDN, plain fetch).
 * Project: fire-bug-heli (xihlvobbdtfoumeyknzs). Only the PUBLIC publishable key lives here.
 * Offline-first: every screen reads local data; the cloud is pulled/pushed opportunistically.
 * localStorage keys (demo.-prefixed in ?demo=1):
 *   hlog.sb.session.v1      auth session (access_token, refresh_token, expires_at, user)
 *   hlog.sb.publicCache.v1  nationwide public helibase snapshot (helibases, incidents, incident_comms, helibase_map_boxes)
 *   hlog.sb.profile.v1      local copy of "Who are you? / What company?" onboarding
 *   hlog.sb.queue.v1        offline sync queue (profile saves, company joins)
 *   hlog.sb.applied.v1      signatures of cloud data applied to HMGB, to detect later local manager edits
 */
(function () {
  'use strict';
  var SB_URL = 'https://xihlvobbdtfoumeyknzs.supabase.co';
  var SB_KEY = 'sb_publishable_4-2lZtaL72-tmm3sWTxHOQ_0NfFY5XL';
  var IS_DEMO = new URLSearchParams(location.search).get('demo') === '1';
  function lsKey(k) { return IS_DEMO ? 'demo.' + k : k; }
  function load(k, fb) { try { var v = localStorage.getItem(lsKey(k)); return v === null ? fb : JSON.parse(v); } catch (e) { return fb; } }
  function save(k, v) { try { if (v === null || v === undefined) localStorage.removeItem(lsKey(k)); else localStorage.setItem(lsKey(k), JSON.stringify(v)); return true; } catch (e) { return false; } }
  var K_SESSION = 'hlog.sb.session.v1', K_CACHE = 'hlog.sb.publicCache.v1', K_PROFILE = 'hlog.sb.profile.v1', K_QUEUE = 'hlog.sb.queue.v1', K_APPLIED = 'hlog.sb.applied.v1';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(m) { var t = $('toast'), tm = $('toastMsg'); if (!t || !tm) return; tm.textContent = m; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 3200); }
  function online() { return navigator.onLine !== false; }
  function nowSec() { return Math.floor(Date.now() / 1000); }
  function stamp(ms) { try { var d = new Date(ms); return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function sig(o) { var s = JSON.stringify(o), h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h); }

  // ------------------------------------------------------------------ HTTP
  function req(path, opts) {
    opts = opts || {};
    var headers = { apikey: SB_KEY, Accept: 'application/json' };
    var sess = opts.auth === false ? null : session();
    headers.Authorization = 'Bearer ' + ((sess && sess.access_token) || SB_KEY);
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.prefer) headers.Prefer = opts.prefer;
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, opts.timeout || 15000) : null;
    return fetch(SB_URL + path, { method: opts.method || 'GET', headers: headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined, signal: ctrl ? ctrl.signal : undefined, cache: 'no-store' })
      .then(function (res) {
        if (timer) clearTimeout(timer);
        return res.text().then(function (txt) {
          var data = null; try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
          return { ok: res.ok, status: res.status, data: data };
        });
      }, function (err) { if (timer) clearTimeout(timer); var e = new Error('network'); e.network = true; e.cause = err; throw e; });
  }
  function errText(r) {
    var d = r && r.data;
    if (!d) return 'Request failed (' + (r ? r.status : '?') + ')';
    if (typeof d === 'string') return d;
    return d.msg || d.message || d.error_description || d.error || d.hint || ('Request failed (' + r.status + ')');
  }

  // ------------------------------------------------------------------ session
  function session() { var s = load(K_SESSION, null); return s && s.access_token ? s : null; }
  function storeSession(d) {
    if (!d || !d.access_token) return null;
    var s = { access_token: d.access_token, refresh_token: d.refresh_token, token_type: d.token_type || 'bearer', expires_at: d.expires_at || (nowSec() + (d.expires_in || 3600)), user: d.user ? { id: d.user.id, email: d.user.email, app_metadata: d.user.app_metadata ? { provider: d.user.app_metadata.provider } : undefined } : null };
    save(K_SESSION, s);
    return s;
  }
  var refreshing = null;
  function ensureFresh() {
    var s = session();
    if (!s) return Promise.resolve(null);
    if (s.expires_at && s.expires_at - nowSec() > 90) return Promise.resolve(s);
    if (!online()) return Promise.resolve(s); // keep the offline session; refresh when back online
    if (!s.refresh_token) return Promise.resolve(s);
    if (refreshing) return refreshing;
    refreshing = req('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh_token }, auth: false })
      .then(function (r) {
        refreshing = null;
        if (r.ok && r.data && r.data.access_token) return storeSession(r.data);
        if (r.status === 400 || r.status === 401 || r.status === 403) { save(K_SESSION, null); renderAll(); }
        return session();
      }, function () { refreshing = null; return session(); });
    return refreshing;
  }
  function authed(path, opts) {
    return ensureFresh().then(function (s) {
      if (!s) { var e = new Error('Sign in required'); e.signedOut = true; throw e; }
      return req(path, opts);
    }).then(function (r) {
      if (r.status === 401 && session() && session().refresh_token && online()) {
        var s = session(); s.expires_at = 0; save(K_SESSION, s);
        return ensureFresh().then(function () { return req(path, opts); });
      }
      return r;
    });
  }

  // ------------------------------------------------------------------ auth actions
  function signInPassword(email, password) {
    return req('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: email, password: password }, auth: false }).then(function (r) {
      if (r.ok && r.data && r.data.access_token) { storeSession(r.data); return { ok: true }; }
      return { ok: false, msg: errText(r) };
    });
  }
  function signUp(email, password) {
    var redirect = encodeURIComponent(cleanUrl());
    return req('/auth/v1/signup?redirect_to=' + redirect, { method: 'POST', body: { email: email, password: password }, auth: false }).then(function (r) {
      if (r.ok && r.data && r.data.access_token) { storeSession(r.data); return { ok: true, signedIn: true }; }
      if (r.ok) return { ok: true, confirm: true, msg: 'Account created. Check your email for the confirmation link, then sign in.' };
      return { ok: false, msg: errText(r) };
    });
  }
  function magicLink(email) {
    return req('/auth/v1/otp?redirect_to=' + encodeURIComponent(cleanUrl()), { method: 'POST', body: { email: email, create_user: true }, auth: false }).then(function (r) {
      if (r.ok) return { ok: true, msg: 'Magic link sent. Open the email on this device and tap the link to sign in.' };
      return { ok: false, msg: errText(r) };
    });
  }
  function cleanUrl() { return location.origin + location.pathname + (IS_DEMO ? '?demo=1' : ''); }
  var providerCache = null;
  function providers() {
    if (providerCache) return Promise.resolve(providerCache);
    return req('/auth/v1/settings', { auth: false }).then(function (r) { providerCache = (r.ok && r.data && r.data.external) || {}; return providerCache; }, function () { return {}; });
  }
  function oauth(provider) {
    var label = provider === 'google' ? 'Google' : 'Apple';
    if (!online()) { setMsg('You are offline. ' + label + ' sign-in needs a connection; the app keeps working offline.', true); return; }
    providers().then(function (ext) {
      if (!ext[provider]) { setMsg(label + ' sign-in is not enabled yet for Fire Bug. Use email + password or an email magic link for now.', true); return; }
      location.href = SB_URL + '/auth/v1/authorize?provider=' + provider + '&redirect_to=' + encodeURIComponent(cleanUrl());
    });
  }
  function signOut() {
    var s = session();
    var done = function () { save(K_SESSION, null); renderAll(); toast('Signed out — Fire Bug keeps working offline'); };
    if (s && online()) return req('/auth/v1/logout', { method: 'POST' }).then(done, done);
    done(); return Promise.resolve();
  }
  // Capture OAuth / magic-link / confirmation redirects (implicit flow: tokens in the URL hash; PKCE: ?code=)
  function captureRedirect() {
    var h = location.hash || '';
    if (h.indexOf('access_token=') >= 0 || h.indexOf('error=') >= 0) {
      var p = new URLSearchParams(h.replace(/^#/, ''));
      if (p.get('access_token')) {
        var user = null;
        try { var payload = JSON.parse(atob(p.get('access_token').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); user = { id: payload.sub, email: payload.email }; } catch (e) {}
        storeSession({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: +p.get('expires_in') || 3600, expires_at: +p.get('expires_at') || 0, token_type: p.get('token_type'), user: user });
        history.replaceState(null, '', cleanUrl());
        return ensureFresh().then(function () {
          var s = session();
          if (s && (!s.user || !s.user.email)) return req('/auth/v1/user').then(function (r) { if (r.ok && r.data) { s.user = { id: r.data.id, email: r.data.email }; save(K_SESSION, s); } }, function () {});
        }).then(function () { pendingOpen = true; });
      }
      if (p.get('error')) { history.replaceState(null, '', cleanUrl()); pendingMsg = p.get('error_description') || p.get('error'); pendingOpen = true; }
    }
    var q = new URLSearchParams(location.search);
    if (q.get('error_description')) { pendingMsg = q.get('error_description'); pendingOpen = true; history.replaceState(null, '', cleanUrl()); }
    return Promise.resolve();
  }
  var pendingOpen = false, pendingMsg = '';

  // ------------------------------------------------------------------ public helibase pull
  var pub = { status: 'idle', lastError: '' };
  function cache() { return load(K_CACHE, null); }
  function pullPublic() {
    if (!online()) { pub.status = cache() ? 'cache' : 'offline'; renderStatus(); return Promise.resolve(null); }
    pub.status = 'syncing'; renderStatus();
    var get = function (t) { return req('/rest/v1/' + t, { auth: false }).then(function (r) { if (!r.ok || !Array.isArray(r.data)) { var e = new Error(t + ': ' + errText(r)); e.status = r.status; throw e; } return r.data; }); };
    return Promise.all([
      get('helibases?select=id,base_code,name,airport_icao,lat,lng,aerial_map_url,narrative_md,amenities,is_public_readonly,updated_at&order=base_code'),
      get('incidents?select=id,helibase_id,incident_name,fire_number,status,started_at,closed_at,updated_at&order=started_at'),
      get('incident_comms?select=id,helibase_id,incident_id,channel_role,label,freq_mhz,tdfm_slot,rx_mhz,tx_mhz,rx_tone,tx_tone,nac_code,bandwidth,mode,is_locked_by_manager,sort_order,updated_at&order=sort_order'),
      get('helibase_map_boxes?select=id,helibase_id,box_type,label,x_pct,y_pct,w_pct,h_pct,tail_number,heli_type_model,company_name,narrative_anchor,claimed_by_handle,notes,updated_at&order=label')
    ]).then(function (a) {
      var snap = { fetchedAt: Date.now(), helibases: a[0], incidents: a[1], comms: a[2], boxes: a[3] };
      save(K_CACHE, snap);
      pub.status = 'live'; pub.lastError = '';
      hydrate(snap);
      renderStatus(); renderPublicSummary();
      return snap;
    }, function (e) {
      pub.status = cache() ? 'cache' : 'error'; pub.lastError = e && e.message || 'network';
      var c = cache(); if (c) hydrate(c);
      renderStatus(); renderPublicSummary();
      return null;
    });
  }

  // Map Supabase incident_comms rows -> HMGB comms row shape
  function mapComm(c) {
    var rx = c.rx_mhz !== null && c.rx_mhz !== undefined ? c.rx_mhz : c.freq_mhz;
    var tx = c.tx_mhz !== null && c.tx_mhz !== undefined ? c.tx_mhz : rx;
    var am = String(c.mode || '').toUpperCase() === 'AM';
    var rpt = !am && rx !== null && tx !== null && Number(rx) !== Number(tx);
    var f4 = function (v) { return v === null || v === undefined ? '' : Number(v).toFixed(4); };
    return { id: 'sb-' + c.id, label: c.label || c.channel_role || '', band: am ? 'VHF-AM' : (rpt ? 'TDFM Repeater' : 'TDFM FM'), rx: f4(rx), tx: f4(tx), rxTone: c.rx_tone || '', txTone: c.tx_tone || '', bw: c.bandwidth || (am ? '' : 'N'), mode: c.mode || 'Analog', tac: '', cloud: true, locked: !!c.is_locked_by_manager };
  }
  var BOX_KIND = { pad: 'pad', briefing: 'brief', deck_ops: 'deck', latrine: 'latrine', hazard: 'hazard', hq: 'hq', amenity: 'amenity', fuel: 'fuel' };
  function commSig(rows) { return sig((rows || []).map(function (r) { return [r.label, r.band, String(r.rx || ''), String(r.tx || ''), r.rxTone || '', r.txTone || '']; })); }
  function layoutSig(L) { return sig([(L && L.narrative) || '', ((L && L.items) || []).map(function (it) { return [it.kind, it.label, +it.x, +it.y, it.tail || '', it.company || '']; })]); }

  function hydrate(snap) {
    var H = window.FBHmgb;
    if (!H || !H.store || !snap) return;
    var s = H.store();
    var applied = load(K_APPLIED, {}) || {};
    var changed = false;
    (snap.helibases || []).forEach(function (hb) {
      var code = String(hb.base_code || '').toUpperCase();
      if (!code) return;
      var b = s.bases[code];
      if (!b && H.newBaseRecord) {
        b = H.newBaseRecord({ id: code, code: code, name: hb.name, kind: 'USFS Helibase', lat: hb.lat, lon: hb.lng });
        s.bases[code] = b; s.access = s.access || {}; if (!s.access[code]) s.access[code] = 'view';
        changed = true;
      }
      if (!b) return;
      b.cloud = { id: hb.id, syncedAt: snap.fetchedAt, airport: hb.airport_icao || '' };
      // ---- layout / narrative: only replace when the local layout has no manager edits since the last cloud apply
      var boxes = (snap.boxes || []).filter(function (x) { return x.helibase_id === hb.id; });
      if (b.layout && (boxes.length || hb.narrative_md)) {
        var cur = layoutSig(b.layout);
        var untouched = applied['L|' + code] ? cur === applied['L|' + code] : !(b.layoutLog && b.layoutLog.length);
        if (untouched) {
          var oldByLabel = {};
          (b.layout.items || []).forEach(function (it) { oldByLabel[String(it.label).toLowerCase()] = it; });
          if (boxes.length) {
            b.layout.items = boxes.map(function (x) {
              var old = oldByLabel[String(x.label).toLowerCase()] || {};
              var kind = BOX_KIND[x.box_type] || 'amenity';
              var pm = /^pad\s*(\d+)/i.exec(x.label || '');
              return { id: 'sb-' + x.id, kind: kind, label: x.label, x: +x.x_pct, y: +x.y_pct, w: x.w_pct !== null && x.w_pct !== undefined ? +x.w_pct : (old.w || 15), h: x.h_pct !== null && x.h_pct !== undefined ? +x.h_pct : (old.h || 9), pad: pm ? pm[1] : (old.pad || ''), typeModel: x.heli_type_model || '', tail: x.tail_number || '', company: x.company_name || '', notes: x.notes || '', lat: old.lat === undefined ? null : old.lat, lon: old.lon === undefined ? null : old.lon, anchor: x.narrative_anchor || '', claimedBy: x.claimed_by_handle || '' };
            });
          }
          if (hb.narrative_md) b.layout.narrative = hb.narrative_md;
          applied['L|' + code] = layoutSig(b.layout);
          changed = true;
        }
      }
      // ---- incidents -> fires, official comms
      var incs = (snap.incidents || []).filter(function (i) { return i.helibase_id === hb.id; });
      var baseWide = (snap.comms || []).filter(function (c) { return c.helibase_id === hb.id && !c.incident_id; });
      b.fires = b.fires || [];
      incs.forEach(function (inc) {
        var f = null;
        b.fires.forEach(function (x) { if (x.cloudId === inc.id || String(x.name).trim().toLowerCase() === String(inc.incident_name).trim().toLowerCase()) f = f || x; });
        if (!f) {
          f = { id: 'sb-' + inc.id, name: inc.incident_name, pins: [], messages: [], photos: [], comms: { rows: [], updatedBy: '', updatedAt: '' }, scratch: {} };
          b.fires.push(f); changed = true;
        }
        f.cloudId = inc.id; f.fireNumber = inc.fire_number || ''; f.status = inc.status;
        var rows = baseWide.concat((snap.comms || []).filter(function (c) { return c.incident_id === inc.id; }))
          .sort(function (a, c) { return (a.sort_order || 0) - (c.sort_order || 0); }).map(mapComm);
        if (!rows.length) return;
        if (!f.comms) f.comms = { rows: [], updatedBy: '', updatedAt: '' };
        var key = 'C|' + code + '|' + f.id;
        var curC = commSig(f.comms.rows);
        // Locally edited official sheet (manager touched it) is never overwritten.
        var localEdited = applied[key] ? curC !== applied[key] : !!f.comms.updatedAt;
        if (!localEdited && curC !== commSig(rows)) {
          f.comms.rows = rows; f.comms.cloudAt = snap.fetchedAt;
          applied[key] = commSig(rows); changed = true;
        } else if (!localEdited) { applied[key] = curC; }
        f.comms.cloudKeptLocal = localEdited;
      });
      if (!b.activeFireId && b.fires.length) b.activeFireId = b.fires[0].id;
    });
    save(K_APPLIED, applied);
    if (changed && H.persist) H.persist();
    try { if (H.render && document.querySelector('#view-hmgb.active')) H.render(); } catch (e) {}
    try { if (window.HLog && window.HLog.renderFreqCard) window.HLog.renderFreqCard(); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('firebug:cloudhydrated')); } catch (e) {}
  }

  // ------------------------------------------------------------------ profile / onboarding
  var ROLES = [
    ['type1_pic', 'Type 1 PIC'], ['type2_pic', 'Type 2 PIC'], ['type3_pic', 'Type 3 PIC'], ['sic', 'SIC'],
    ['mechanic', 'Mechanic'], ['fueler', 'Fueler'], ['hmgb', 'HMGB / HEBM'], ['air_attack', 'Air Attack'], ['helibase_crew', 'USFS / Agency (Free)']
  ];
  var TIER = { agency_free: 'AGENCY FREE', company_covered: 'COMPANY COVERED', pilot_pro: 'PILOT PRO', free_core: 'FREE CORE' };
  function localProfile() { return load(K_PROFILE, {}) || {}; }
  function queue() { var q = load(K_QUEUE, []); return Array.isArray(q) ? q : []; }
  function enqueue(op) {
    var q = queue().filter(function (x) { return !(op.type === 'profile' && x.type === 'profile'); }); // latest profile save wins
    q.push(op); save(K_QUEUE, q); renderAll();
  }
  function fetchProfile() {
    var s = session(); if (!s || !s.user) return Promise.resolve(null);
    return authed('/rest/v1/profiles?select=id,role,company_id,tail_number,operational_handle,custom_fuel_reserve_lbs,entitlement_tier,onboarding_completed_at&id=eq.' + encodeURIComponent(s.user.id)).then(function (r) {
      if (!r.ok || !Array.isArray(r.data)) return null;
      var p = r.data[0] || null;
      var lp = localProfile();
      if (p && !queue().some(function (x) { return x.type === 'profile' || x.type === 'join'; })) {
        lp.role = p.role || lp.role || ''; lp.tail = p.tail_number || ''; lp.handle = p.operational_handle || '';
        lp.companyId = p.company_id || null; lp.tier = p.entitlement_tier || 'free_core'; lp.done = !!p.onboarding_completed_at; lp.cloud = true;
        save(K_PROFILE, lp);
      }
      if (p && p.company_id) return authed('/rest/v1/companies?select=id,name,org_type,fleet_plan_status&id=eq.' + encodeURIComponent(p.company_id)).then(function (c) {
        if (c.ok && Array.isArray(c.data) && c.data[0]) { lp = localProfile(); lp.companyName = c.data[0].name; save(K_PROFILE, lp); }
        return p;
      }, function () { return p; });
      if (p && !p.company_id) { lp.companyName = ''; save(K_PROFILE, lp); }
      return p;
    });
  }
  function saveProfileCloud(fields) {
    var s = session(); if (!s || !s.user) return Promise.resolve({ ok: false, msg: 'Sign in required' });
    var body = { role: fields.role || null, tail_number: fields.tail || null, operational_handle: fields.handle || null, onboarding_completed_at: new Date().toISOString() };
    return authed('/rest/v1/profiles?id=eq.' + encodeURIComponent(s.user.id), { method: 'PATCH', body: body, prefer: 'return=representation' }).then(function (r) {
      if (r.ok && Array.isArray(r.data) && r.data.length === 0) {
        // No profile row yet (trigger normally creates it) — insert own row.
        var ins = { id: s.user.id }; Object.keys(body).forEach(function (k) { ins[k] = body[k]; });
        return authed('/rest/v1/profiles', { method: 'POST', body: ins, prefer: 'return=representation' });
      }
      return r;
    }).then(function (r) { return { ok: r.ok, msg: r.ok ? '' : errText(r), permanent: !r.ok && r.status >= 400 && r.status < 500 && r.status !== 401 && r.status !== 429 }; });
  }
  function joinCloud(code) {
    return authed('/rest/v1/rpc/join_company_by_code', { method: 'POST', body: { p_code: code } }).then(function (r) {
      return { ok: r.ok, companyId: r.ok ? r.data : null, msg: r.ok ? '' : errText(r), permanent: !r.ok && r.status >= 400 && r.status < 500 && r.status !== 401 && r.status !== 429 };
    });
  }
  var flushing = false;
  function flushQueue() {
    var q = queue();
    if (flushing || !q.length || !online() || !session()) return Promise.resolve();
    flushing = true;
    var step = function () {
      q = queue();
      if (!q.length || !online() || !session()) return Promise.resolve();
      var op = q[0];
      var p = op.type === 'join' ? joinCloud(op.code) : saveProfileCloud(op.fields || {});
      return p.then(function (res) {
        if (res.ok || res.permanent) {
          q = queue(); q.shift(); save(K_QUEUE, q);
          if (!res.ok) { var lp = localProfile(); lp.lastError = res.msg; save(K_PROFILE, lp); }
          return step();
        }
      }, function () { /* network: keep queued */ });
    };
    return step().then(function () { flushing = false; return fetchProfile().catch(function () {}); }).then(function () { renderAll(); }, function () { flushing = false; });
  }
  function submitOnboarding(fields, code) {
    var lp = localProfile();
    lp.role = fields.role; lp.tail = fields.tail; lp.handle = fields.handle; lp.done = true; lp.savedAt = Date.now();
    if (code) lp.pendingCode = code;
    save(K_PROFILE, lp);
    enqueue({ type: 'profile', fields: fields, at: Date.now() });
    if (code) enqueue({ type: 'join', code: code, at: Date.now() });
    if (!session()) { setMsg('Saved on this device. Sign in to sync your profile to the cloud.'); return Promise.resolve(); }
    if (!online()) { setMsg('Saved offline. It will sync to the cloud automatically when you are back online.'); return Promise.resolve(); }
    return flushQueue().then(function () {
      var left = queue().length, lp2 = localProfile();
      if (code && lp2.pendingCode && !left) { lp2.pendingCode = ''; save(K_PROFILE, lp2); }
      setMsg(left ? 'Saved on this device — ' + left + ' change(s) queued for cloud sync.' : (lp2.lastError ? 'Saved, but cloud said: ' + lp2.lastError : 'Saved and synced to the cloud.'), !!lp2.lastError);
      if (lp2.lastError) { lp2.lastError = ''; save(K_PROFILE, lp2); }
    });
  }

  // ------------------------------------------------------------------ UI
  function injectUi() {
    var row = document.querySelector('header.top .toprow');
    if (row && !$('sbAcctBtn')) {
      var b = document.createElement('button');
      b.type = 'button'; b.id = 'sbAcctBtn'; b.className = 'sbacct'; b.textContent = 'Sign In';
      b.setAttribute('aria-haspopup', 'dialog');
      var theme = $('themeBtn');
      row.insertBefore(b, theme || null);
      b.addEventListener('click', function () { openModal(); });
    }
    var modal = document.createElement('div');
    modal.id = 'sbModal'; modal.className = 'sbmodal hidden'; modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'sbModalTitle');
    modal.innerHTML = '<div class="sbdialog"><div class="sbhead"><h2 id="sbModalTitle">Account &amp; Cloud Sync</h2><button type="button" class="iconbtn" id="sbCloseBtn" aria-label="Close">&times;</button></div><div id="sbBody"></div></div>';
    document.body.appendChild(modal);
    modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
    $('sbCloseBtn').addEventListener('click', closeModal);

    var card = function (id) {
      var c = document.createElement('div'); c.className = 'card sbcard'; c.id = id;
      return c;
    };
    var bk = $('view-backup');
    if (bk && !$('sbBackupCard')) { var c1 = card('sbBackupCard'); var head = bk.querySelector('.viewhead'); if (head && head.nextSibling) bk.insertBefore(c1, head.nextSibling); else bk.appendChild(c1); }
    var hm = $('hmgbRoot');
    if (hm && hm.parentNode && !$('sbHmgbCard')) { var c2 = card('sbHmgbCard'); hm.parentNode.insertBefore(c2, hm); }
  }
  function statusInfo() {
    var c = cache();
    if (pub.status === 'syncing') return { txt: 'SYNCING…', cls: 'pending' };
    if (pub.status === 'live') return { txt: 'CLOUD LIVE', cls: 'ok' };
    if (c) return { txt: 'OFFLINE CACHE', cls: 'pending' };
    return { txt: online() ? 'CLOUD —' : 'OFFLINE', cls: '' };
  }
  function counts(c) {
    if (!c) return '';
    var ks = (c.helibases || []).filter(function (h) { return h.base_code === 'KSMN'; })[0];
    var base = (c.helibases || []).length + ' helibase' + ((c.helibases || []).length === 1 ? '' : 's');
    if (ks) {
      var inc = (c.incidents || []).filter(function (i) { return i.helibase_id === ks.id; }).length;
      var ids = {}; (c.incidents || []).forEach(function (i) { ids[i.id] = 1; });
      var cm = (c.comms || []).filter(function (x) { return x.helibase_id === ks.id; }).length;
      var bx = (c.boxes || []).filter(function (x) { return x.helibase_id === ks.id; }).length;
      return base + ' · KSMN: ' + inc + ' incidents, ' + cm + ' comms, ' + bx + ' map boxes';
    }
    return base + ' · ' + (c.incidents || []).length + ' incidents, ' + (c.comms || []).length + ' comms, ' + (c.boxes || []).length + ' map boxes';
  }
  function renderStatus() {
    var st = statusInfo();
    document.querySelectorAll('.sbstatus').forEach(function (el) { el.textContent = st.txt; el.className = 'syncpill sbstatus ' + st.cls; });
  }
  function publicBlock(inModal) {
    var c = cache(); var st = statusInfo();
    return '<div class="sbpub"><div class="sbrow">' + (inModal ? '<span class="syncpill sbstatus ' + st.cls + '">' + st.txt + '</span>' : '') + '<button type="button" class="btn small sbsyncnow">Sync Now</button></div>' +
      '<div class="muted small sbcounts">' + (c ? esc(counts(c)) + ' · updated ' + esc(stamp(c.fetchedAt)) : 'Nationwide helibase data not downloaded yet.') + (pub.lastError && pub.status !== 'live' ? ' · last try failed (' + esc(pub.lastError) + ')' : '') + '</div>' +
      '<div class="muted small">Public helibase, incident, comms and map data is read-only and works signed out. Your private cockpit frequency edits are never overwritten by cloud sync.</div></div>';
  }
  function renderPublicSummary() { renderCards(); }
  function acctLabel() {
    var s = session();
    if (!s) return 'Sign In';
    var lp = localProfile();
    if (lp.handle) return lp.handle;
    var e = s.user && s.user.email ? s.user.email.split('@')[0] : 'Account';
    return e.length > 12 ? e.slice(0, 11) + '…' : e;
  }
  function tierLabel() { var lp = localProfile(); return TIER[lp.tier] || (lp.role ? TIER.free_core : 'FREE CORE'); }
  function renderCards() {
    var s = session(); var lp = localProfile(); var qn = queue().length;
    ['sbBackupCard', 'sbHmgbCard'].forEach(function (id) {
      var c = $(id); if (!c) return;
      c.innerHTML = '<div class="hmaphead sbcardhead"><h3 class="cardtitle">Account &amp; Cloud Sync</h3><span class="syncpill sbstatus"></span></div>' +
        '<p class="muted small">' + (s ? 'Signed in as <b>' + esc(s.user && s.user.email || 'account') + '</b> · ' + esc(tierLabel()) + (lp.companyName ? ' · ' + esc(lp.companyName) : '') : 'Not signed in — Fire Bug works fully offline without an account.') + (qn ? ' · ' + qn + ' change(s) queued' : '') + '</p>' +
        publicBlock() +
        '<button type="button" class="btn block sbopen">' + (s ? 'Account &amp; Onboarding' : 'Sign In / Create Account') + '</button>';
    });
    renderStatus();
    var ab = $('sbAcctBtn'); if (ab) { ab.textContent = acctLabel(); ab.classList.toggle('signedin', !!s); }
  }
  var msg = '', msgErr = false, mode = 'signin';
  function setMsg(m, err) { msg = m || ''; msgErr = !!err; var el = $('sbMsg'); if (el) { el.textContent = msg; el.className = 'sbmsg' + (msgErr ? ' err' : ''); } }
  // Update status/tier text in an open modal without rebuilding it (keeps whatever the user is typing).
  function refreshModalStatus() {
    renderStatus();
    var t = tierLabel();
    ['sbTier', 'sbTierInline'].forEach(function (id) { if ($(id)) $(id).textContent = t; });
    var c = cache(); var cc = $('sbModal').querySelector('.sbcounts');
    if (cc) cc.textContent = c ? counts(c) + ' · updated ' + stamp(c.fetchedAt) : 'Nationwide helibase data not downloaded yet.';
  }
  function renderModal() {
    var body = $('sbBody'); if (!body) return;
    var s = session(); var lp = localProfile(); var h = '';
    h += '<div class="sbmsg' + (msgErr ? ' err' : '') + '" id="sbMsg" role="status">' + esc(msg) + '</div>';
    if (!s) {
      h += '<div class="sbmodes" role="tablist"><button type="button" class="sbtab' + (mode === 'signin' ? ' on' : '') + '" data-sbmode="signin">Sign In</button><button type="button" class="sbtab' + (mode === 'signup' ? ' on' : '') + '" data-sbmode="signup">Create Account</button><button type="button" class="sbtab' + (mode === 'magic' ? ' on' : '') + '" data-sbmode="magic">Magic Link</button></div>';
      h += '<form id="sbAuthForm" autocomplete="on" novalidate>';
      h += '<label class="field"><span>Email</span><input type="email" id="sbEmail" data-no-upper="1" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="email" inputmode="email" placeholder="you@example.com"></label>';
      if (mode !== 'magic') h += '<label class="field"><span>Password</span><input type="password" id="sbPassword" data-no-upper="1" autocapitalize="off" autocomplete="' + (mode === 'signup' ? 'new-password' : 'current-password') + '"></label>';
      h += '<button type="submit" class="btn primary block" id="sbAuthSubmit">' + (mode === 'signup' ? 'Create Account' : mode === 'magic' ? 'Email Me a Magic Link' : 'Sign In') + '</button></form>';
      // v37.0: Hide inactive Google/Apple OAuth buttons until live in Supabase
    } else {
      h += '<div class="sbacctline"><div><b>' + esc(s.user && s.user.email || 'Signed in') + '</b><div class="muted small">' + (queue().length ? queue().length + ' change(s) queued for cloud sync' : 'Cloud account connected') + '</div></div><span class="syncpill sbtier" id="sbTier">' + esc(tierLabel()) + '</span></div>';
      h += '<button type="button" class="btn block" id="sbSignOutBtn">Sign Out</button>';
    }
    // Onboarding is available signed in or offline (saved locally, queued for the cloud).
    h += '<div class="sbonb" id="sbOnboarding"><h3 class="cardtitle">Who are you? / What company do you work for?</h3>';
    h += '<div class="sbroles" id="sbRoles">' + ROLES.map(function (r) { return '<button type="button" class="sbrole' + (lp.role === r[0] ? ' on' : '') + '" data-role="' + r[0] + '" aria-pressed="' + (lp.role === r[0] ? 'true' : 'false') + '">' + esc(r[1]) + '</button>'; }).join('') + '</div>';
    h += '<div class="sbgrid2"><label class="field"><span>Tail # (optional)</span><input type="text" id="sbTail" maxlength="10" autocapitalize="characters" value="' + esc(lp.tail || '') + '" placeholder="N123FB"></label>';
    h += '<label class="field"><span>Handle (optional)</span><input type="text" id="sbHandle" maxlength="80" autocapitalize="characters" value="' + esc(lp.handle || '') + '" placeholder="N123FB | SIC"></label></div>';
    h += '<label class="field"><span>Company Invite Code (optional)</span><input type="text" id="sbCompanyCode" maxlength="12" autocapitalize="characters" value="' + esc(lp.pendingCode || '') + '" placeholder="From your company"></label>';
    h += '<div class="sbgpstip"><strong>\ud83d\udce1 GPS &amp; Off-Grid Tip:</strong> Keep Location set to <b>While Using App</b>. GPS works 100% off-grid with zero cell service and only fires 1-shot bursts on Takeoff, Land, P-POS, Dips &amp; Drops so it will not drain your battery.</div>';
    h += '<label class="htoggle" style="margin:8px 0"><input type="checkbox" id="sbConsentChk"' + (lp.consentAck !== false ? ' checked' : '') + '><span>I Read &amp; Understand: Base contact info is shared only while live on an incident and is wiped on release.</span></label>';
    h += '<p class="muted small" style="margin:4px 0 8px">Local-First &amp; Encrypted &mdash; You Own Your Hours.</p>';
    h += '<div class="sbrow"><span class="muted small">Plan</span><span class="syncpill sbtier" id="sbTierInline">' + esc(tierLabel()) + '</span>' + (lp.companyName ? '<span class="muted small">' + esc(lp.companyName) + '</span>' : '') + '</div>';
    h += '<button type="button" class="btn primary block" id="sbSaveOnb">Save</button>';
    h += '<button type="button" class="btn block" id="openDevSimBtn" style="margin-top:8px">Dev / Demo Simulator</button></div>';
    h += '<div class="sbpubwrap">' + publicBlock(true) + '</div>';
    body.innerHTML = h;
    renderStatus();
  }
  function renderAll() { renderCards(); if ($('sbModal') && !$('sbModal').classList.contains('hidden')) refreshModalStatus(); var ab = $('sbAcctBtn'); if (ab) { ab.textContent = acctLabel(); ab.classList.toggle('signedin', !!session()); } }
  function openModal() { renderModal(); $('sbModal').classList.remove('hidden'); document.body.classList.add('sbopen'); if (session() && online()) fetchProfile().then(renderAll, function () {}); }
  function closeModal() { $('sbModal').classList.add('hidden'); document.body.classList.remove('sbopen'); msg = ''; }

  function validEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }
  function wireUi() {
    document.addEventListener('click', function (ev) {
      var t = ev.target.closest ? ev.target.closest('button') : null; if (!t) return;
      if (t.classList.contains('sbsyncnow')) { syncNow(); return; }
      if (t.classList.contains('sbopen')) { openModal(); return; }
      if (t.dataset && t.dataset.sbmode) { mode = t.dataset.sbmode; msg = ''; renderModal(); return; }
      if (t.classList.contains('sboauth')) { oauth(t.dataset.provider); return; }
      if (t.id === 'sbSignOutBtn') { signOut(); return; }
      if (t.classList.contains('sbrole')) {
        var lp = localProfile(); lp.role = t.dataset.role; save(K_PROFILE, lp);
        document.querySelectorAll('#sbRoles .sbrole').forEach(function (b) { var on = b === t; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
        return;
      }
      if (t.id === 'sbSaveOnb') {
        var lp2 = localProfile();
        if (!lp2.role) { setMsg('Pick who you are first.', true); return; }
        var tail = ($('sbTail').value || '').trim().toUpperCase();
        if (tail && !/^[A-Z0-9-]{2,10}$/.test(tail)) { setMsg('Tail # must be 2–10 letters, numbers or dashes.', true); return; }
        var handle = ($('sbHandle').value || '').trim().slice(0, 80);
        var code = ($('sbCompanyCode').value || '').trim().toUpperCase();
        if (code && !/^[A-Z0-9]{4,12}$/.test(code)) { setMsg('Company invite code is 4–12 letters or numbers.', true); return; }
        var ack = $('sbConsentChk') ? !!$('sbConsentChk').checked : true;
        lp2.consentAck = ack; save(K_PROFILE, lp2);
        if (window.FireBugCrew && typeof window.FireBugCrew.applyRoleAdaptiveNav === 'function') window.FireBugCrew.applyRoleAdaptiveNav();
        if (code && !session()) { submitOnboarding({ role: lp2.role, tail: tail, handle: handle, consentAck: ack }, code).then(function () { setMsg('Saved on this device. Sign in to join your company with that code.'); }); return; }
        submitOnboarding({ role: lp2.role, tail: tail, handle: handle, consentAck: ack }, code);
      }
    });
    document.addEventListener('submit', function (ev) {
      if (!ev.target || ev.target.id !== 'sbAuthForm') return;
      ev.preventDefault();
      var email = ($('sbEmail').value || '').trim();
      var pw = $('sbPassword') ? $('sbPassword').value : '';
      if (!validEmail(email)) { setMsg('Enter a valid email address.', true); return; }
      if (mode !== 'magic' && pw.length < 6) { setMsg('Password must be at least 6 characters.', true); return; }
      if (!online()) { setMsg('You are offline. Sign-in needs a connection — Fire Bug keeps working offline without it.', true); return; }
      setMsg(mode === 'magic' ? 'Sending magic link…' : 'Working…');
      var p = mode === 'signup' ? signUp(email, pw) : mode === 'magic' ? magicLink(email) : signInPassword(email, pw);
      p.then(function (r) {
        if (!r.ok) { setMsg(r.msg, true); return; }
        if (session()) { setMsg('Signed in.'); renderAll(); afterSignIn(); }
        else setMsg(r.msg || 'Done.');
      }, function () { setMsg('Could not reach the cloud. Check your connection and try again.', true); });
    });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && $('sbModal') && !$('sbModal').classList.contains('hidden')) closeModal(); });
  }
  function afterSignIn() {
    return fetchProfile().catch(function () {}).then(function () { return flushQueue(); }).then(function () {
      renderAll();
      var lp = localProfile();
      if (!lp.done) setMsg('Signed in. Tell us who you are below.');
    });
  }
  function syncNow() {
    var jobs = [pullPublic()];
    if (session()) jobs.push(ensureFresh().then(function () { return flushQueue(); }).then(function () { return fetchProfile().catch(function () {}); }));
    return Promise.all(jobs).then(function () { renderAll(); if (pub.status === 'live') toast('Cloud sync complete'); else toast(cache() ? 'Offline — showing cached helibase data' : 'Cloud not reachable'); });
  }

  function boot() {
    injectUi(); wireUi();
    var c = cache();
    pub.status = c ? (online() ? 'syncing' : 'cache') : 'idle';
    if (c) hydrate(c);
    renderAll();
    captureRedirect().then(function () {
      if (pendingOpen) { openModal(); if (pendingMsg) setMsg(pendingMsg, true); else if (session()) setMsg('Signed in.'); pendingMsg = ''; pendingOpen = false; }
      if (session()) return ensureFresh().then(function () { return session() && online() ? afterSignIn() : null; });
    }).then(function () { return pullPublic(); }).then(function () { renderAll(); }, function () { renderAll(); });
    window.addEventListener('online', function () { syncNow(); });
    window.addEventListener('offline', function () { pub.status = cache() ? 'cache' : 'offline'; renderAll(); });
    // Refresh tokens ahead of expiry while the app stays open.
    setInterval(function () { if (session() && online()) ensureFresh(); }, 5 * 60 * 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  window.FBCloud = {
    syncNow: syncNow, pullPublic: pullPublic, cache: cache, session: session, queue: queue, profile: localProfile, status: function () { return statusInfo().txt; },
    open: openModal, signOut: signOut, url: SB_URL
  };
})();
