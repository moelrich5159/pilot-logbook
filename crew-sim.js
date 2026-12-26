/* Fire Bug v37.0 — Hitch/Rotation Tracker, PIC My Crew + Proxy Duty Entry,
 * Crew -> PIC -> HMGB Auto-Rollup, HMGB 14-Day Visual Crew & Hitch Timeline,
 * End-of-Hitch Summary Card, Company Fleet & Go Pro Gating, Role-Adaptive Navigation,
 * Prior Experience Carry-Forward, and Owner / Developer Role-Switcher & Full Fake Crew Simulator. */
(function () {
  'use strict';
  var IS_DEMO = new URLSearchParams(location.search).get('demo') === '1';
  function lsKey(k) { return IS_DEMO ? 'demo.' + k : k; }
  function load(k, fb) { try { var v = localStorage.getItem(lsKey(k)); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } }
  function save(k, v) { try { localStorage.setItem(lsKey(k), JSON.stringify(v)); return true; } catch (e) { return false; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function uid(p) { return (p || 'c') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6); }
  function toast(m) { var t = $('toast'), tm = $('toastMsg'); if (!t || !tm) return; tm.textContent = m; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 2800); }
  function copyText(t, msg) {
    function fb() { var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} document.body.removeChild(ta); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).catch(fb); else fb();
    toast(msg || 'Copied');
  }
  function isoDay(offsetDays) {
    var d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + (offsetDays || 0));
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function shortDay(iso) {
    if (!iso) return '';
    var p = iso.split('-');
    return p.length === 3 ? (parseInt(p[1], 10) + '/' + parseInt(p[2], 10)) : iso;
  }

  var CREW_LS = 'hlog.crew.v37';
  var SIM_LS = 'hlog.devsim.v37';
  var HITCH_HIST_LS = 'hlog.hitchhist.v37';
  var PRIOR_LS = 'hlog.prior.v37';

  // ---------------- Company Fleet Catalog (Item 20) ----------------
  var COMPANY_FLEET = [
    { tail: 'N273PL', type: 'UH-60 / S-70', variant: 'UH-60L', reserveLbs: 450, lastHobbs: 1420.4, company: 'Fire Bug Heli' },
    { tail: 'N601FB', type: 'UH-60 / S-70', variant: 'UH-60A+', reserveLbs: 450, lastHobbs: 3185.2, company: 'Fire Bug Heli' },
    { tail: 'N701SI', type: 'UH-60 / S-70', variant: 'S-70i',   reserveLbs: 450, lastHobbs: 892.6,  company: 'Fire Bug Heli' },
    { tail: 'N60M44', type: 'UH-60 / S-70', variant: 'UH-60M',  reserveLbs: 400, lastHobbs: 610.0,  company: 'Fire Bug Heli' },
    { tail: 'N47CH',  type: 'CH-47 Chinook', variant: 'CH-47D', reserveLbs: 800, lastHobbs: 4102.8, company: 'Columbia Basin' },
    { tail: 'N64SC',  type: 'S-64 Skycrane', variant: 'S-64F',  reserveLbs: 700, lastHobbs: 5310.5, company: 'Erickson Air' }
  ];

  // ---------------- Sim & Tier State ----------------
  function simState() {
    var s = load(SIM_LS, null);
    if (!s) s = { active: false, personaId: null, role: 'PIC', tier: 'pro', realRoleBackup: 'PIC', baseId: 'KSMN', shipTail: 'N273PL' };
    return s;
  }
  function saveSim(s) { save(SIM_LS, s); }
  function isPro() { return simState().tier !== 'free'; }
  function activeRole() {
    var s = simState();
    if (s.active && s.role) return s.role;
    var prof = load('hlog.sb.profile.v1', {});
    return prof.role || 'PIC';
  }
  function activePersona() {
    var s = simState();
    var crew = crewStore();
    if (s.active && s.personaId) {
      for (var i = 0; i < crew.members.length; i++) if (crew.members[i].id === s.personaId) return crew.members[i];
    }
    return null;
  }
  function activePersonaLabel() {
    var p = activePersona();
    if (p) return p.name + ' · ' + p.role + (p.ship ? ' (' + p.ship + ')' : '');
    var prof = load('hlog.sb.profile.v1', {});
    return (prof.handle || 'Matt Oelrich') + ' · ' + activeRole();
  }

  // ---------------- Crew & Hitch Store ----------------
  function crewStore() {
    var c = load(CREW_LS, null);
    if (!c) {
      c = {
        hitch: { active: false, schedule: '12/2', customDays: 12, startDate: isoDay(0), incident: 'Salmon Helibase (KSMN)', tail: 'N273PL' },
        members: []
      };
    }
    return c;
  }
  function saveCrew(c) { save(CREW_LS, c); }

  function dayNumberOfHitch(startIso, maxDays) {
    if (!startIso) return 1;
    var st = new Date(startIso + 'T12:00:00');
    var now = new Date(); now.setHours(12, 0, 0, 0);
    var diff = Math.floor((now - st) / 86400000) + 1;
    if (diff < 1) diff = 1;
    return diff;
  }
  function rollOffDate(startIso, hitchLen) {
    if (!startIso) return '';
    var d = new Date(startIso + 'T12:00:00');
    d.setDate(d.getDate() + (hitchLen || 12));
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  // ---------------- 1-Tap Full Demo Crew Seed (Item 50) ----------------
  function buildDayLog(daysWorked, includeToday) {
    var log = {};
    for (var i = daysWorked - 1; i >= (includeToday ? 0 : 1); i--) {
      log[isoDay(-i)] = { status: 'duty', hours: 10.5, start: '07:00', end: '17:30', loggedBy: 'self' };
    }
    return log;
  }

  function loadFullDemoCrew() {
    var c = crewStore();
    // Remove any old demo members first
    c.members = (c.members || []).filter(function (m) { return !m.isDemo; });
    var demoMembers = [
      {
        id: 'demo-pic', isDemo: true, ship: 'N273PL', variant: 'UH-60L', base: 'KSMN',
        role: 'PIC', name: 'Matt Oelrich (Demo PIC)', phone: '307-555-0101', email: 'pic@firebugheli.com',
        schedule: '12/2', hitchLen: 12, hitchStart: isoDay(-5),
        replacement: 'T. Callahan', replacementDate: isoDay(7),
        dayLog: buildDayLog(6, true)
      },
      {
        id: 'demo-sic', isDemo: true, ship: 'N273PL', variant: 'UH-60L', base: 'KSMN',
        role: 'SIC', name: 'Alex Vance', phone: '208-555-0142', email: 'avance@firebugheli.com',
        schedule: '12/2', hitchLen: 12, hitchStart: isoDay(-9),
        replacement: 'R. Kowalski', replacementDate: isoDay(3),
        dayLog: buildDayLog(10, true)
      },
      {
        id: 'demo-cc', isDemo: true, ship: 'N273PL', variant: 'UH-60L', base: 'KSMN',
        role: 'Crew Chief', name: 'Jake Miller', phone: '406-555-0188', email: 'jmiller@firebugheli.com',
        schedule: '12/2', hitchLen: 12, hitchStart: isoDay(-11),
        replacement: 'Sam Ortiz', replacementDate: isoDay(1),
        dayLog: buildDayLog(12, true)
      },
      {
        id: 'demo-m2', isDemo: true, ship: 'N273PL', variant: 'UH-60L', base: 'KSMN',
        role: 'Mechanic 2', name: 'Devon Brooks', phone: '541-555-0163', email: 'dbrooks@firebugheli.com',
        schedule: '12/12', hitchLen: 12, hitchStart: isoDay(-3),
        replacement: 'K. Patel', replacementDate: isoDay(9),
        dayLog: buildDayLog(4, true)
      },
      {
        id: 'demo-fuel', isDemo: true, ship: 'N273PL', variant: 'UH-60L', base: 'KSMN',
        role: 'Fueler', name: 'Chris Diaz', phone: '509-555-0194', email: 'cdiaz@firebugheli.com',
        schedule: '12/2', hitchLen: 12, hitchStart: isoDay(-7),
        replacement: 'M. Jenkins', replacementDate: isoDay(5),
        dayLog: buildDayLog(7, false) // today NOT logged yet so Matt can log today as Fueler and see it roll up!
      },
      {
        id: 'demo-hmgb', isDemo: true, ship: 'BASE', variant: 'KSMN', base: 'KSMN',
        role: 'HMGB', name: 'Dana Reyes', phone: '208-555-0110', email: 'dreyes@usfs.demo',
        schedule: '12/2', hitchLen: 12, hitchStart: isoDay(-6),
        replacement: 'L. Morales', replacementDate: isoDay(6),
        dayLog: buildDayLog(7, true)
      }
    ];
    c.members = demoMembers.concat(c.members);
    c.hitch = { active: true, schedule: '12/2', customDays: 12, startDate: isoDay(-5), incident: 'Salmon Helibase (KSMN)', tail: 'N273PL', isDemo: true };
    saveCrew(c);

    var s = simState();
    s.active = true;
    s.personaId = 'demo-pic';
    s.role = 'PIC';
    s.tier = 'pro';
    saveSim(s);

    applyRoleAdaptiveNav();
    renderSimBar();
    refreshAllCrewViews();
    toast('Full Demo Crew loaded at Salmon Helibase (KSMN)');
  }

  function clearDemoData() {
    var c = crewStore();
    c.members = (c.members || []).filter(function (m) { return !m.isDemo; });
    if (c.hitch && c.hitch.isDemo) c.hitch = { active: false, schedule: '12/2', customDays: 12, startDate: isoDay(0), incident: '', tail: '' };
    saveCrew(c);
    var s = simState();
    s.active = false;
    s.personaId = null;
    s.role = s.realRoleBackup || 'PIC';
    saveSim(s);
    applyRoleAdaptiveNav();
    renderSimBar();
    refreshAllCrewViews();
    toast('Demo crew cleared — real profile & logbook untouched');
  }

  function switchPersona(personaId) {
    var c = crewStore();
    var m = null;
    for (var i = 0; i < c.members.length; i++) if (c.members[i].id === personaId) { m = c.members[i]; break; }
    if (!m) return;
    var s = simState();
    s.active = true;
    s.personaId = m.id;
    s.role = m.role;
    saveSim(s);
    applyRoleAdaptiveNav();
    renderSimBar();
    refreshAllCrewViews();
    // Auto-route to the natural home tab for HMGB or Mechanic/Fueler
    if (window.HLog && typeof window.HLog.showView === 'function') {
      if (m.role === 'HMGB') window.HLog.showView('hmgb');
      else if (m.role === 'Fueler' || m.role === 'Crew Chief' || m.role === 'Mechanic 2' || m.role === 'Mechanic') window.HLog.showView('duty');
    }
    toast('Switched to ' + m.name + ' (' + m.role + ')');
  }

  function logMemberDutyDay(memberId, dateIso, status, hours, loggedBy) {
    var c = crewStore();
    var target = null;
    c.members.forEach(function (m) {
      if (m.id === memberId) {
        m.dayLog = m.dayLog || {};
        m.dayLog[dateIso || isoDay(0)] = {
          status: status || 'duty',
          hours: hours != null ? +hours : 10.0,
          loggedBy: loggedBy || activePersonaLabel(),
          updatedAt: new Date().toISOString()
        };
        target = m;
      }
    });
    saveCrew(c);
    refreshAllCrewViews();
    return target;
  }

  // ---------------- Role-Adaptive Navigation (Item 47) ----------------
  function applyRoleAdaptiveNav() {
    var role = activeRole();
    var tabs = document.querySelectorAll('nav.tabs .tab');
    var isMgr = (role === 'HMGB' || role === 'HEBM' || role === 'ATGS');
    var isCrew = (role === 'Mechanic' || role === 'Crew Chief' || role === 'Mechanic 2' || role === 'Fueler');
    tabs.forEach(function (btn) {
      var v = btn.dataset.view;
      if (isMgr) {
        // HMGB: Base, Duty, Limits, Backup (hide pilot-only Log, Cockpit, Flight Ops, Logbook, Totals)
        var showMgr = (v === 'hmgb' || v === 'duty' || v === 'backup');
        btn.classList.toggle('hidden', !showMgr);
      } else if (isCrew) {
        // Mechanic / Fueler: Duty / Hitch, Base, Backup
        var showCrew = (v === 'duty' || v === 'hmgb' || v === 'backup');
        btn.classList.toggle('hidden', !showCrew);
      } else {
        // PIC / SIC: full pilot suite
        btn.classList.remove('hidden');
      }
    });
    document.body.dataset.activeRole = role;
    document.body.dataset.tier = simState().tier || 'pro';
  }

  // ---------------- Persistent Owner / Dev Simulator Strip (when active) ----------------
  function renderSimBar() {
    var bar = $('devSimBar');
    var s = simState();
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'devSimBar';
      bar.className = 'devsimbar hidden';
      var hdr = document.querySelector('header.top');
      if (hdr && hdr.parentNode) hdr.parentNode.insertBefore(bar, hdr.nextSibling);
    }
    if (!s.active) {
      bar.classList.add('hidden');
      return;
    }
    var c = crewStore();
    var demos = (c.members || []).filter(function (m) { return m.isDemo; });
    bar.classList.remove('hidden');
    bar.innerHTML = '<div class="devsim-inner">' +
      '<span class="devsim-tag">DEV SIM</span>' +
      '<div class="devsim-pills">' +
        demos.map(function (m) {
          var on = s.personaId === m.id;
          return '<button type="button" class="devsim-pill' + (on ? ' on' : '') + '" data-sim-persona="' + esc(m.id) + '">' + esc(m.role) + '</button>';
        }).join('') +
      '</div>' +
      '<button type="button" class="devsim-tier' + (s.tier === 'pro' ? ' pro' : '') + '" id="devSimTierBtn">' + (s.tier === 'pro' ? 'PRO' : 'FREE') + '</button>' +
      '<button type="button" class="devsim-clear" id="devSimClearBtn">Exit / Clear</button>' +
    '</div>';
  }

  // ---------------- Render Hitch Tracker + PIC My Crew (on Duty Tab) ----------------
  function renderDutyCrewSection() {
    var host = $('dutyCrewSlot');
    if (!host) return;
    var c = crewStore();
    var role = activeRole();
    var p = activePersona();
    var today = isoDay(0);
    var h = '';

    // 1. Hitch / Rotation Tracker Card (Item 9 & 37)
    var hitch = c.hitch || { active: false, schedule: '12/2', customDays: 12, startDate: today };
    var hitchLen = hitch.schedule === 'custom' ? (+hitch.customDays || 12) : 12;
    var curDay = hitch.active ? dayNumberOfHitch(hitch.startDate, hitchLen) : 0;
    var roDate = hitch.active ? rollOffDate(hitch.startDate, hitchLen) : '';

    h += '<div class="card dutycard" id="hitchTrackerCard">' +
      '<div class="hitch-head"><h3 class="cardtitle" style="margin:0">Hitch &amp; Rotation Tracker</h3>' +
      (hitch.active ? '<span class="hitch-badge">Day ' + curDay + ' of ' + hitchLen + ' &middot; ' + esc(hitch.schedule) + '</span>' : '<span class="muted small">No active hitch</span>') +
      '</div>';

    if (!hitch.active) {
      h += '<div class="grid2" style="margin-top:8px">' +
        '<label class="field"><span>Rotation Schedule</span><select id="hitchSchedSel">' +
          '<option value="12/2">12 on / 2 off (incl. 12/2/12)</option>' +
          '<option value="12/12">12 on / 12 off</option>' +
          '<option value="custom">Short / Custom Relief</option>' +
        '</select></label>' +
        '<label class="field"><span>Hitch Start Date</span><input type="date" id="hitchStartIn" value="' + esc(today) + '"></label>' +
      '</div>' +
      '<div class="btnrow" style="margin-top:8px">' +
        '<button type="button" class="btn primary" id="startHitchBtn">Start Hitch</button>' +
      '</div>';
    } else {
      h += '<p class="muted small" style="margin:6px 0">Started <b>' + esc(shortDay(hitch.startDate)) + '</b> &middot; Roll-off: <b>' + esc(shortDay(roDate)) + '</b> &middot; 2-off-in-14 tracked automatically.</p>' +
        '<div class="btnrow">' +
          '<button type="button" class="btn" id="hitchLogTodayBtn">' + (p ? 'Log Today\'s Duty (' + esc(p.role) + ')' : 'Log Today\'s Duty') + '</button>' +
          '<button type="button" class="btn warn" id="endHitchBtn">End Hitch &amp; Summary</button>' +
        '</div>';
    }
    h += '</div>';

    // Quick Duty Log Banner for active non-PIC demo persona (e.g. Fueler / Crew Chief / Mechanic 2)
    if (p && (p.role === 'Fueler' || p.role === 'Crew Chief' || p.role === 'Mechanic 2' || p.role === 'SIC')) {
      var loggedToday = p.dayLog && p.dayLog[today];
      h += '<div class="card dutycard crew-self-card">' +
        '<h3 class="cardtitle">' + esc(p.name) + ' (' + esc(p.role) + ') &mdash; Ship ' + esc(p.ship) + '</h3>' +
        '<p class="muted small">Today (' + esc(shortDay(today)) + '): <b>' + (loggedToday ? (loggedToday.status.toUpperCase() + ' (' + loggedToday.hours + 'h)') : 'NOT LOGGED YET') + '</b>. Logging here automatically rolls up to PIC My Crew and the HMGB 14-Day Timeline.</p>' +
        '<div class="btnrow">' +
          '<button type="button" class="btn primary" id="selfLogDutyBtn" data-mid="' + esc(p.id) + '">Log Today On Duty (10.5h)</button>' +
          '<button type="button" class="btn" id="selfLogOffBtn" data-mid="' + esc(p.id) + '">Mark Today Off Duty</button>' +
        '</div>' +
      '</div>';
    }

    // 2. PIC "My Crew / Personnel" Card + Proxy Duty Entry (Items 10 & 13)
    var shipCrew = (c.members || []).filter(function (m) { return m.role !== 'HMGB'; });
    h += '<div class="card dutycard" id="picCrewCard">' +
      '<div class="hitch-head"><h3 class="cardtitle" style="margin:0">My Ship Crew / Personnel</h3>' +
      (!isPro() ? '<span class="probadge">GO PRO &middot; Auto-Rollup</span>' : '<span class="syncbadge">LIVE ROLLUP</span>') +
      '</div>' +
      '<p class="muted small">Auto-synced from Crew Chief, Mechanics &amp; Fueler. PIC can also proxy-log duty days if a crew member forgets.</p>';

    if (shipCrew.length) {
      h += '<div class="crewlist">';
      shipCrew.forEach(function (m) {
        var dNum = dayNumberOfHitch(m.hitchStart, m.hitchLen || 12);
        var ro = rollOffDate(m.hitchStart, m.hitchLen || 12);
        var td = m.dayLog && m.dayLog[today];
        h += '<div class="crewrow">' +
          '<div class="crewrow-main">' +
            '<strong>' + esc(m.name) + '</strong> <span class="crewrole">' + esc(m.role) + '</span>' +
            '<div class="muted small">Day ' + dNum + ' of ' + (m.hitchLen || 12) + ' (' + esc(m.schedule || '12/2') + ') &middot; Roll-off ' + esc(shortDay(ro)) +
            (m.replacement ? ' &middot; Repl: <b>' + esc(m.replacement) + '</b> (' + esc(shortDay(m.replacementDate)) + ')' : '') + '</div>' +
            '<div class="muted small">' + (m.phone ? esc(m.phone) : '') + (m.email ? ' &middot; ' + esc(m.email) : '') + '</div>' +
          '</div>' +
          '<div class="crewrow-acts">' +
            '<span class="crewdaypill ' + (td ? td.status : 'pending') + '">' + (td ? td.status.toUpperCase() : 'NO ENTRY') + '</span>' +
            (role === 'PIC' || role === 'HMGB' ? '<button type="button" class="btn small proxy-duty-btn" data-mid="' + esc(m.id) + '">Proxy Duty</button>' : '') +
          '</div>' +
        '</div>';
      });
      h += '</div>';
    } else {
      h += '<p class="muted small">No ship crew added yet. Add crew manually below or load the Demo Crew in Dev Simulator.</p>';
    }

    // Add Person inline form
    h += '<details class="crewadd-det" style="margin-top:10px"><summary class="btn small">+ Add Person to Crew</summary>' +
      '<div class="crewadd-form">' +
        '<div class="grid2">' +
          '<label class="field"><span>Role</span><select id="crewAddRole"><option>PIC</option><option>SIC</option><option>Crew Chief</option><option>Mechanic 2</option><option>Fueler</option></select></label>' +
          '<label class="field"><span>Name</span><input type="text" id="crewAddName" placeholder="Full name"></label>' +
        '</div>' +
        '<div class="grid2">' +
          '<label class="field"><span>Phone</span><input type="tel" id="crewAddPhone" placeholder="555-0100"></label>' +
          '<label class="field"><span>Email</span><input type="email" id="crewAddEmail" placeholder="crew@company.com"></label>' +
        '</div>' +
        '<div class="grid2">' +
          '<label class="field"><span>Hitch Start</span><input type="date" id="crewAddStart" value="' + esc(today) + '"></label>' +
          '<label class="field"><span>Replacement Name</span><input type="text" id="crewAddRepl" placeholder="Incoming relief"></label>' +
        '</div>' +
        '<button type="button" class="btn small primary" id="crewAddSaveBtn">Save Person</button>' +
      '</div></details>';
    h += '</div>';

    // End-of-Hitch Summary History (if any)
    var hHist = load(HITCH_HIST_LS, []);
    if (hHist.length) {
      var lastH = hHist[0];
      h += '<div class="card dutycard" id="hitchSummaryCard">' +
        '<h3 class="cardtitle">Latest End-of-Hitch Summary</h3>' +
        '<div class="hitchsum-grid">' +
          '<div><span>Base / Incident</span><strong>' + esc(lastH.incident) + '</strong></div>' +
          '<div><span>Dates</span><strong>' + esc(lastH.startDate) + ' &rarr; ' + esc(lastH.endDate) + ' (' + lastH.daysWorked + 'd)</strong></div>' +
          '<div><span>Total Hours</span><strong>' + lastH.totalHrs.toFixed(1) + ' hr</strong></div>' +
          '<div><span>PIC / SIC</span><strong>' + lastH.picHrs.toFixed(1) + ' / ' + lastH.sicHrs.toFixed(1) + '</strong></div>' +
          '<div><span>Bucket / Tanked</span><strong>' + lastH.bucketHrs.toFixed(1) + ' / ' + lastH.tankedHrs.toFixed(1) + '</strong></div>' +
          '<div><span>Dips / Drops</span><strong>' + lastH.dips + ' / ' + lastH.drops + '</strong></div>' +
        '</div>' +
        '<button type="button" class="btn small primary" id="copyHitchSumBtn" style="margin-top:8px">Copy / Share Hitch Summary</button>' +
      '</div>';
    }

    host.innerHTML = h;
  }

  // ---------------- HMGB 14-Day Visual Crew & Hitch Timeline (Item 12) ----------------
  function renderHmgbTimeline(container) {
    if (!container) return;
    var c = crewStore();
    var days = [];
    for (var i = -11; i <= 2; i++) days.push(isoDay(i));
    var today = isoDay(0);

    var h = '<div class="card hcard" id="hmgbTimelineCard">';
    h += '<div class="hitch-head"><h3 class="cardtitle" style="margin:0">14-Day Visual Crew &amp; Hitch Timeline</h3>' +
      (!isPro() ? '<span class="probadge">GO PRO</span>' : '<span class="syncbadge">AUTO-ROLLUP LIVE</span>') + '</div>';
    h += '<p class="muted small">Live duty entries from PIC, SIC, Crew Chief, Mechanics &amp; Fuelers roll up automatically. Highlights roll-off dates &amp; incoming replacements.</p>';

    if (!c.members || !c.members.length) {
      h += '<p class="muted small">No crew profiles loaded yet. Open <b>Account / Settings &rarr; Dev / Demo Simulator</b> and tap <b>Load Full Demo Crew</b> to see the full 14-day crew board in action.</p>';
      h += '</div>';
      container.innerHTML = h;
      return;
    }

    // Group by Ship
    var ships = {};
    c.members.forEach(function (m) {
      var k = m.ship || 'UNASSIGNED';
      ships[k] = ships[k] || [];
      ships[k].push(m);
    });

    Object.keys(ships).forEach(function (shipKey) {
      h += '<div class="tl-shiphead">Ship / Group: <strong>' + esc(shipKey) + '</strong></div>';
      h += '<div class="tl-wrap"><table class="tl-table"><thead><tr><th>Crew Member</th>';
      days.forEach(function (d) {
        h += '<th class="' + (d === today ? 'today' : '') + '">' + esc(shortDay(d)) + '</th>';
      });
      h += '<th>Roll-Off / Relief</th></tr></thead><tbody>';

      ships[shipKey].forEach(function (m) {
        var dNum = dayNumberOfHitch(m.hitchStart, m.hitchLen || 12);
        var ro = rollOffDate(m.hitchStart, m.hitchLen || 12);
        var warn = dNum >= (m.hitchLen || 12);
        h += '<tr data-tl-member="' + esc(m.id) + '">' +
          '<td class="tl-who"><strong>' + esc(m.name) + '</strong><small>' + esc(m.role) + ' &middot; Day ' + dNum + '/' + (m.hitchLen || 12) + '</small></td>';
        days.forEach(function (d) {
          var rec = m.dayLog && m.dayLog[d];
          var cls = rec ? (rec.status === 'off' ? 'off' : 'duty') : (d === ro ? 'rolloff' : 'empty');
          var lbl = rec ? (rec.status === 'off' ? 'OFF' : 'ON') : (d === ro ? 'R/O' : '\u00b7');
          h += '<td class="tl-cell ' + cls + (d === today ? ' today' : '') + '" title="' + esc(m.name + ' ' + d + ': ' + lbl) + '">' + lbl + '</td>';
        });
        h += '<td class="tl-relief' + (warn ? ' warn' : '') + '">' + esc(shortDay(ro)) +
          (m.replacement ? '<small>Repl: ' + esc(m.replacement) + '</small>' : '') + '</td></tr>';
      });
      h += '</tbody></table></div>';
    });

    h += '</div>';
    container.innerHTML = h;
  }

  // ---------------- End Hitch Summary Generator (Item 37) ----------------
  function generateHitchSummary() {
    var c = crewStore();
    var hitch = c.hitch || {};
    var start = hitch.startDate || isoDay(-11);
    var end = isoDay(0);
    var entries = load('hlog.entries.v1', []);
    var inRange = entries.filter(function (e) { return e.date >= start && e.date <= end; });
    var sum = {
      id: uid('hsum'),
      incident: hitch.incident || 'Salmon Helibase (KSMN)',
      startDate: start,
      endDate: end,
      daysWorked: dayNumberOfHitch(start, 12),
      totalHrs: 0, picHrs: 0, sicHrs: 0, bucketHrs: 0, tankedHrs: 0, mtnHrs: 0,
      dips: 0, drops: 0, gallons: 0, sorties: inRange.length, tails: []
    };
    inRange.forEach(function (e) {
      sum.totalHrs += +e.total || 0;
      sum.picHrs += +e.pic || 0;
      sum.sicHrs += +e.sic || 0;
      if (e.bucket) sum.bucketHrs += +e.total || 0;
      if (e.tanked) sum.tankedHrs += +e.total || 0;
      sum.mtnHrs += +e.mountainHrs || 0;
      sum.dips += +e.hooks || 0;
      sum.drops += +e.drops || 0;
      sum.gallons += (+e.drops || 0) * 660;
      if (e.tail && sum.tails.indexOf(e.tail) < 0) sum.tails.push(e.tail);
    });
    var hist = load(HITCH_HIST_LS, []);
    hist.unshift(sum);
    save(HITCH_HIST_LS, hist.slice(0, 20));
    c.hitch.active = false;
    saveCrew(c);
    renderDutyCrewSection();
    toast('Hitch ended — End-of-Hitch Summary generated');
  }

  // ---------------- Dev Simulator Modal (Item 50) ----------------
  function openDevSimModal() {
    var m = $('devSimModal');
    if (!m) {
      m = document.createElement('div');
      m.id = 'devSimModal';
      m.className = 'modal';
      m.setAttribute('role', 'dialog');
      m.setAttribute('aria-modal', 'true');
      document.body.appendChild(m);
    }
    var s = simState();
    var c = crewStore();
    var demos = (c.members || []).filter(function (x) { return x.isDemo; });
    m.classList.remove('hidden');
    m.innerHTML = '<div class="modalcard devsim-modal">' +
      '<div class="icaohead"><h3>Owner / Dev Crew Simulator</h3><button type="button" class="fdclose" id="devSimCloseBtn">&times;</button></div>' +
      '<p class="muted small">Test the entire multi-role workflow (PIC, SIC, Crew Chief, Mechanic 2, Fueler, HMGB) and Free vs. Pro gating without touching your real logbook or locked career totals.</p>' +
      '<div class="btnrow" style="margin:10px 0">' +
        '<button type="button" class="btn primary" id="devLoadDemoBtn">Load Full Demo Crew (KSMN)</button>' +
        '<button type="button" class="btn danger" id="devClearDemoBtn">Clear Demo Data</button>' +
      '</div>' +
      '<div class="card" style="margin:10px 0"><h4 class="cardtitle" style="margin:0 0 8px">Subscription Tier Preview</h4>' +
        '<div class="btnrow">' +
          '<button type="button" class="btn small' + (s.tier === 'pro' ? ' primary' : '') + '" data-sim-tier="pro">Pro Tier (All Unlocked)</button>' +
          '<button type="button" class="btn small' + (s.tier === 'free' ? ' primary' : '') + '" data-sim-tier="free">Free Tier (Go Pro Gates)</button>' +
        '</div>' +
      '</div>' +
      (demos.length ? (
        '<div class="card" style="margin:10px 0"><h4 class="cardtitle" style="margin:0 0 8px">1-Tap Persona Switcher (Salmon Helibase · N273PL)</h4>' +
        '<div class="devsim-grid">' +
        demos.map(function (d) {
          var on = s.active && s.personaId === d.id;
          return '<button type="button" class="btn small' + (on ? ' primary' : '') + '" data-sim-persona="' + esc(d.id) + '">' +
            '<b>' + esc(d.role) + '</b><br><small>' + esc(d.name) + '</small></button>';
        }).join('') +
        '</div></div>'
      ) : '<p class="muted small">Tap <b>Load Full Demo Crew</b> above to spawn all 6 crew profiles.</p>') +
    '</div>';
  }

  // ---------------- Prior Experience / Carry-Forward (Item 40) ----------------
  function priorStore() {
    return load(PRIOR_LS, { hours: 0, pic: 0, sic: 0, hoist: 0, dips: 0, drops: 0, gallons: 0, notes: '' });
  }
  function renderPriorPanel() {
    var slot = $('priorCarrySlot');
    if (!slot) return;
    var p = priorStore();
    slot.innerHTML = '<div class="card"><div class="hitch-head"><h3 class="cardtitle" style="margin:0">Prior Experience / Carry-Forward</h3>' +
      '<span class="muted small">Editable &middot; separate from locked seed</span></div>' +
      '<div class="grid3" style="margin-top:8px">' +
        '<label class="field"><span>Prior Hours</span><input type="number" step="0.1" id="priorHrsIn" value="' + esc(p.hours) + '"></label>' +
        '<label class="field"><span>Prior Dips</span><input type="number" step="1" id="priorDipsIn" value="' + esc(p.dips) + '"></label>' +
        '<label class="field"><span>Prior Drops</span><input type="number" step="1" id="priorDropsIn" value="' + esc(p.drops) + '"></label>' +
        '<label class="field"><span>Prior Gallons</span><input type="number" step="100" id="priorGalIn" value="' + esc(p.gallons) + '"></label>' +
        '<label class="field"><span>Prior Hoists</span><input type="number" step="1" id="priorHoistIn" value="' + esc(p.hoist) + '"></label>' +
      '</div>' +
      '<button type="button" class="btn small primary" id="savePriorBtn" style="margin-top:8px">Save Prior Carry-Forward</button>' +
    '</div>';
  }

  function refreshAllCrewViews() {
    renderDutyCrewSection();
    var tlSlot = $('baseTimelineSlot');
    if (tlSlot) renderHmgbTimeline(tlSlot);
    renderPriorPanel();
  }

  // ---------------- Init & Events ----------------
  function init() {
    applyRoleAdaptiveNav();
    renderSimBar();
    refreshAllCrewViews();

    // Triple-tap on top brand badge opens Dev / Demo Simulator
    var brand = document.querySelector('header.top .brand');
    if (brand) {
      var taps = 0, tapTimer = null;
      brand.addEventListener('click', function () {
        taps++;
        clearTimeout(tapTimer);
        if (taps >= 3) { taps = 0; openDevSimModal(); }
        else tapTimer = setTimeout(function () { taps = 0; }, 600);
      });
    }

    document.addEventListener('click', function (ev) {
      var t = ev.target.closest ? ev.target.closest('button') : null;
      if (!t) return;
      if (t.id === 'openDevSimBtn') { openDevSimModal(); return; }
      if (t.id === 'devSimCloseBtn') { var m = $('devSimModal'); if (m) m.classList.add('hidden'); return; }
      if (t.id === 'devLoadDemoBtn') { loadFullDemoCrew(); openDevSimModal(); return; }
      if (t.id === 'devClearDemoBtn' || t.id === 'devSimClearBtn') { clearDemoData(); var m2 = $('devSimModal'); if (m2) m2.classList.add('hidden'); return; }
      if (t.id === 'devSimTierBtn') {
        var s = simState(); s.tier = s.tier === 'pro' ? 'free' : 'pro'; saveSim(s);
        applyRoleAdaptiveNav(); renderSimBar(); refreshAllCrewViews();
        toast('Preview tier: ' + s.tier.toUpperCase());
        return;
      }
      if (t.dataset && t.dataset.simTier) {
        var s2 = simState(); s2.tier = t.dataset.simTier; saveSim(s2);
        applyRoleAdaptiveNav(); renderSimBar(); refreshAllCrewViews(); openDevSimModal();
        return;
      }
      if (t.dataset && t.dataset.simPersona) {
        switchPersona(t.dataset.simPersona);
        var m3 = $('devSimModal'); if (m3 && !m3.classList.contains('hidden')) openDevSimModal();
        return;
      }
      if (t.id === 'startHitchBtn') {
        var c = crewStore();
        c.hitch = {
          active: true,
          schedule: ($('hitchSchedSel') && $('hitchSchedSel').value) || '12/2',
          customDays: 12,
          startDate: ($('hitchStartIn') && $('hitchStartIn').value) || isoDay(0),
          incident: ($('dutyHitch') && $('dutyHitch').value.trim()) || 'Active Helibase',
          tail: ($('dutyAircraft') && $('dutyAircraft').value.trim()) || ''
        };
        saveCrew(c);
        renderDutyCrewSection();
        toast('Hitch started');
        return;
      }
      if (t.id === 'hitchLogTodayBtn') {
        var p = activePersona();
        if (p) { logMemberDutyDay(p.id, isoDay(0), 'duty', 10.5, p.name); toast('Logged today\'s duty for ' + p.name); }
        else toast('Duty day tracked for today');
        return;
      }
      if (t.id === 'endHitchBtn') { generateHitchSummary(); return; }
      if (t.id === 'copyHitchSumBtn') {
        var hh = load(HITCH_HIST_LS, []);
        if (hh.length) {
          var x = hh[0];
          var txt = 'FIRE BUG HITCH SUMMARY\nBase/Incident: ' + x.incident + '\nDates: ' + x.startDate + ' to ' + x.endDate + ' (' + x.daysWorked + ' days)\nTotal Flight: ' + x.totalHrs.toFixed(1) + ' hr (PIC ' + x.picHrs.toFixed(1) + ' / SIC ' + x.sicHrs.toFixed(1) + ')\nBucket: ' + x.bucketHrs.toFixed(1) + ' hr · Tanked: ' + x.tankedHrs.toFixed(1) + ' hr · Mtn: ' + x.mtnHrs.toFixed(1) + ' hr\nDips: ' + x.dips + ' · Drops: ' + x.drops + ' (' + x.gallons.toLocaleString() + ' gal)\nTails: ' + (x.tails.join(', ') || 'N/A');
          copyText(txt, 'Hitch summary copied');
        }
        return;
      }
      if (t.id === 'selfLogDutyBtn' && t.dataset.mid) {
        var m4 = logMemberDutyDay(t.dataset.mid, isoDay(0), 'duty', 10.5, activePersonaLabel());
        if (m4) toast('Duty logged for ' + m4.name + ' — rolled up to PIC & HMGB');
        return;
      }
      if (t.id === 'selfLogOffBtn' && t.dataset.mid) {
        var m5 = logMemberDutyDay(t.dataset.mid, isoDay(0), 'off', 0, activePersonaLabel());
        if (m5) toast('Marked off duty for ' + m5.name);
        return;
      }
      if (t.classList.contains('proxy-duty-btn') && t.dataset.mid) {
        var m6 = logMemberDutyDay(t.dataset.mid, isoDay(0), 'duty', 10.0, 'PIC Proxy');
        if (m6) toast('Proxy duty logged for ' + m6.name);
        return;
      }
      if (t.id === 'crewAddSaveBtn') {
        var nm = ($('crewAddName') && $('crewAddName').value.trim()) || '';
        if (!nm) { toast('Enter crew member name'); return; }
        var c2 = crewStore();
        c2.members.push({
          id: uid('mem'), isDemo: false, ship: 'N273PL', base: 'KSMN',
          role: ($('crewAddRole') && $('crewAddRole').value) || 'Crew Chief',
          name: nm,
          phone: ($('crewAddPhone') && $('crewAddPhone').value.trim()) || '',
          email: ($('crewAddEmail') && $('crewAddEmail').value.trim()) || '',
          schedule: '12/2', hitchLen: 12,
          hitchStart: ($('crewAddStart') && $('crewAddStart').value) || isoDay(0),
          replacement: ($('crewAddRepl') && $('crewAddRepl').value.trim()) || '',
          replacementDate: rollOffDate(($('crewAddStart') && $('crewAddStart').value) || isoDay(0), 12),
          dayLog: {}
        });
        saveCrew(c2);
        refreshAllCrewViews();
        toast(nm + ' added to My Crew');
        return;
      }
      if (t.id === 'savePriorBtn') {
        save(PRIOR_LS, {
          hours: parseFloat($('priorHrsIn').value) || 0,
          dips: parseInt($('priorDipsIn').value, 10) || 0,
          drops: parseInt($('priorDropsIn').value, 10) || 0,
          gallons: parseInt($('priorGalIn').value, 10) || 0,
          hoist: parseInt($('priorHoistIn').value, 10) || 0
        });
        toast('Prior carry-forward saved');
        return;
      }
    });
  }

  window.FireBugCrew = {
    COMPANY_FLEET: COMPANY_FLEET,
    activeRole: activeRole,
    activePersona: activePersona,
    activePersonaLabel: activePersonaLabel,
    isPro: isPro,
    loadFullDemoCrew: loadFullDemoCrew,
    clearDemoData: clearDemoData,
    switchPersona: switchPersona,
    logMemberDutyDay: logMemberDutyDay,
    openDevSimModal: openDevSimModal,
    renderDutyCrewSection: renderDutyCrewSection,
    renderHmgbTimeline: renderHmgbTimeline,
    renderPriorPanel: renderPriorPanel,
    applyRoleAdaptiveNav: applyRoleAdaptiveNav,
    refreshAll: refreshAllCrewViews
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
