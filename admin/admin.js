// Filmroom owner dashboard. Everything here is display only: the data and the access check live in the Worker (server/src/index.js, /admin/*).
(function () {
  'use strict';
  var IS_LOCAL = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  var API = IS_LOCAL ? 'http://localhost:8787' : 'https://filmroom-api.siddharth-simharaju.workers.dev';
  var CLIENT_ID = '215546086872-dttuivggji3jcaif5tglc3uq2ndru0vk.apps.googleusercontent.com';
  var TKEY = 'filmroom_admin_token';
  var $ = function (id) { return document.getElementById(id); };
  var token = null, people = [], sortKey = 'joined', sortDir = -1;

  try { token = localStorage.getItem(TKEY); } catch (e) { /* private mode */ }
  var store = function (t) { token = t; try { if (t) localStorage.setItem(TKEY, t); else localStorage.removeItem(TKEY); } catch (e) { /* ignore */ } };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var nf = new Intl.NumberFormat('en-IN');
  var num = function (n) { return nf.format(Math.round(n || 0)); };
  var inr = function (n) { return '₹' + nf.format(Math.round(n || 0)); };
  var fmtDate = function (ms) { return ms ? new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
  var fmtAgo = function (ms) {
    if (!ms) return ''; var m = Math.max(0, (Date.now() - ms) / 60000);
    if (m < 60) return Math.round(m) + ' min ago'; if (m < 1440) return Math.round(m / 60) + ' h ago'; return Math.round(m / 1440) + ' d ago';
  };
  var shortDay = function (d) { var p = d.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); };

  function api(path, opts) {
    opts = opts || {};
    return fetch(API + path, { method: opts.method || 'GET', headers: Object.assign({}, token ? { authorization: 'Bearer ' + token } : {}, opts.json ? { 'content-type': 'application/json' } : {}), body: opts.json ? JSON.stringify(opts.json) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { if (r.status === 401 && token) { store(null); showLogin('Your session ended. Please sign in again.'); } if (!r.ok) { var e = new Error(b.message || 'Request failed'); e.status = r.status; throw e; } return b; }); });
  }

  // ---------- sign in ----------
  function loadGsi() {
    return new Promise(function (res, rej) {
      if (window.google && google.accounts && google.accounts.id) return res();
      var s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
  }
  function showLogin(msg) {
    $('app').hidden = true; $('login').hidden = false; $('loginmsg').textContent = msg || '';
    loadGsi().then(function () {
      google.accounts.id.initialize({
        client_id: CLIENT_ID, callback: function (r) {
          $('loginmsg').textContent = 'Checking…';
          api('/admin/auth', { method: 'POST', json: { credential: r.credential } }).then(function (b) { store(b.token); start(true); })
            .catch(function (e) { $('loginmsg').textContent = e.status === 403 ? 'That Google account is not approved. Choose the owner account.' : (e.message || 'Sign-in failed.'); });
        },
      });
      $('gbtn').textContent = ''; google.accounts.id.renderButton($('gbtn'), { theme: 'filled_black', size: 'large', shape: 'rectangular', text: 'signin_with', logo_alignment: 'left', width: 260 });
    }).catch(function () { $('loginmsg').textContent = 'Could not load Google sign-in. Check your connection.'; });
  }

  // ---------- small SVG charts ----------
  function niceMax(v) { var t = Math.max(1, v / 4), p = Math.pow(10, Math.floor(Math.log10(t))), n = t / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p * 4; }
  function chart(series, key, opt) {
    opt = opt || {}; var W = Math.max(220, opt.w || 340), H = 118, L = 24, R = 6, T = 6, B = 18, n = series.length;
    if (!n) return '<p class="empty">No data yet.</p>';
    var max = niceMax(Math.max.apply(null, series.map(function (d) { return d[key] || 0; })) || 1), iw = W - L - R, ih = H - T - B;
    var x = function (i) { return L + (n === 1 ? iw / 2 : (i * iw) / (n - 1)); }, y = function (v) { return T + ih - (v / max) * ih; };
    var out = '<svg class="chart" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opt.label || key) + '">';
    for (var g = 0; g <= 4; g++) { var gv = (max / 4) * g, gy = y(gv); out += '<line class="grid-line" x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '"/><text x="' + (L - 6) + '" y="' + (gy + 4) + '" text-anchor="end">' + (gv >= 1000 ? num(gv) : Math.round(gv * 10) / 10) + '</text>'; }
    var color = opt.color || '#7c88ff';
    if (opt.bars) {
      var bw = Math.max(2, Math.min(24, iw / n - 3));
      series.forEach(function (d, i) { var v = d[key] || 0, h = (v / max) * ih; out += '<rect x="' + (L + (i + 0.5) * (iw / n) - bw / 2) + '" y="' + (T + ih - h) + '" width="' + bw + '" height="' + h + '" rx="2" fill="' + color + '"><title>' + esc(shortDay(d.day)) + ': ' + v + '</title></rect>'; });
    } else {
      var pts = series.map(function (d, i) { return x(i) + ',' + y(d[key] || 0); }).join(' ');
      out += '<polygon points="' + x(0) + ',' + (T + ih) + ' ' + pts + ' ' + x(n - 1) + ',' + (T + ih) + '" fill="' + color + '" opacity=".16"/><polyline points="' + pts + '" fill="none" stroke="' + color + '" stroke-width="1.8" stroke-linejoin="round"/>';
      if (n <= 14) series.forEach(function (d, i) { out += '<circle cx="' + x(i) + '" cy="' + y(d[key] || 0) + '" r="2.6" fill="' + color + '"><title>' + esc(shortDay(d.day)) + ': ' + num(d[key]) + '</title></circle>'; });
    }
    var step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(W / 85))));
    series.forEach(function (d, i) { if ((i % step === 0 && (n - 1 - i >= step * 0.7 || i === n - 1)) || i === n - 1) out += '<text x="' + (opt.bars ? L + (i + 0.5) * (iw / n) : x(i)) + '" y="' + (H - 4) + '" text-anchor="' + (i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle') + '">' + esc(shortDay(d.day)) + '</text>'; });
    return out + '</svg>';
  }
  function bars(rows, opt) {       // [{label, value, note?}]
    opt = opt || {}; if (!rows.length) return '<p class="empty">Nothing yet.</p>';
    var max = Math.max.apply(null, rows.map(function (r) { return r.value; })) || 1;
    return rows.map(function (r) {
      return '<div class="row"><span>' + esc(r.label) + '</span><span class="bar"><i data-w="' + Math.max(r.value ? 2 : 0, (r.value / (opt.base || max)) * 100) + '"></i></span><span class="n">' + num(r.value) + (r.note ? ' · ' + esc(r.note) : '') + '</span></div>';
    }).join('');
  }
  function paintBars(root) { Array.prototype.forEach.call(root.querySelectorAll('i[data-w]'), function (el) { el.style.width = Math.min(100, +el.getAttribute('data-w')) + '%'; }); }   // widths via CSSOM: the page's CSP forbids style attributes

  // ---------- render ----------
  function tile(k, v, s, cls) { return '<div class="tile"><div class="k">' + esc(k) + '</div><div class="v">' + v + '</div><div class="s ' + (cls || '') + '">' + (s || '&nbsp;') + '</div></div>'; }
  var last = null; var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (last && !$('app').hidden) render(last); }, 150); });
  function show(id, on) { $(id).hidden = !on; }
  function render(d) {
    last = d;
    var t = d.totals, ga = d.ga || {}, gt = ga.totals, live = d.mode === 'live_mode';
    $('mode').textContent = live ? 'Live payments' : 'Test mode'; $('mode').className = 'pill ' + (live ? 'live' : 'test');
    $('who').textContent = d.signedInAs || ''; $('updated').textContent = 'Updated ' + new Date(d.generatedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    var b = $('banner'); b.className = 'banner';
    b.hidden = true;
    var wow = t.weekOverWeekPct, wowTxt = wow == null ? 'first week of data' : (wow >= 0 ? '▲ ' : '▼ ') + Math.abs(wow) + '% vs last week';
    $('tiles').innerHTML =
      tile('People signed up', num(t.users), num(t.newToday) + ' today') +
      tile('New this week', num(t.new7), wowTxt, wow == null ? '' : wow >= 0 ? 'up' : 'down') +
      tile('New in 30 days', num(t.new30), num(t.active7) + ' back in 7 days') +
      tile('Paying customers', num(t.paying), t.conversionPct + '% of sign-ups') +
      tile('Monthly recurring', inr(t.mrr), live ? 'Monthly + Yearly plans' : 'test subscriptions') +
      tile('Total paid', inr(t.revenue), live ? 'all plans, incl. GST' : 'test payments') +
      (gt ? tile('Visitors', num(gt.visitors), num(gt.newVisitors) + ' new visitors') : '') +
      (gt ? tile('Engagement', gt.engagementPct + '%', Math.floor(gt.avgSessionSec / 60) + 'm ' + (gt.avgSessionSec % 60) + 's avg visit') : '');
    $('c-signups').innerHTML = chart(d.series, 'signups', { bars: true, color: '#4fd1a5', label: 'Sign-ups per day', w: $('c-signups').clientWidth });
    $('c-total').innerHTML = chart(d.series, 'total', { label: 'Total users', w: $('c-total').clientWidth });
    var p = d.plans, total = p.free + p.monthly + p.yearly + p.lifetime;
    $('c-plans').innerHTML = bars([{ label: 'Free', value: p.free }, { label: 'Pro Monthly', value: p.monthly }, { label: 'Pro Yearly', value: p.yearly }, { label: 'Lifetime', value: p.lifetime }].map(function (r) { r.note = total ? Math.round((r.value / total) * 100) + '%' : ''; return r; }), { base: total || 1 });

    var on = !!ga.series; show('gagrid', on); show('gaconnect', !on);
    if (!on && ga.error) $('gaconnect').querySelector('p').innerHTML = '<b>Google Analytics could not be read.</b> ' + esc(ga.error);
    if (on) {
      $('c-visitors').innerHTML = chart(ga.series, 'visitors', { label: 'Visitors per day', color: '#f5b04c', w: $('c-visitors').clientWidth });
      var top = ga.funnel[0].people || 1, prev = null;
      $('c-funnel').innerHTML = bars(ga.funnel.map(function (f, i) { var note = i && prev ? Math.round((f.people / prev) * 100) + '%' : ''; prev = f.people; return { label: f.label, value: f.people, note: note }; }), { base: top });
      var e = ga.events || {}; $('c-funnel').innerHTML += '<p class="sub">% = share of the step before. Also: ' + num(e.sign_up) + ' sign-ups, ' + num(e.subscription_started) + ' new subs, ' + num(e.subscription_renewed) + ' renewals, ' + num(e.subscription_churned) + ' churned, ' + num(e.refund) + ' refunds.</p>';
      $('c-channels').innerHTML = bars(ga.channels.map(function (c) { return { label: c.name, value: c.visitors, note: num(c.sessions) + ' sessions' }; }));
      $('c-geo').innerHTML = bars(ga.countries.map(function (c) { return { label: c.name, value: c.visitors }; })) + '<p class="sub">Devices</p>' + bars(ga.devices.map(function (c) { return { label: c.name, value: c.visitors }; }));
    }
    paintBars(document);
  }

  // ---------- people table ----------
  function drawPeople() {
    var q = $('q').value.trim().toLowerCase();
    var rows = people.filter(function (u) { return !q || u.email.toLowerCase().indexOf(q) >= 0 || u.name.toLowerCase().indexOf(q) >= 0; });
    rows.sort(function (a, b) { var x = a[sortKey], y = b[sortKey]; if (typeof x === 'string') { x = x.toLowerCase(); y = String(y).toLowerCase(); } return (x > y ? 1 : x < y ? -1 : 0) * sortDir; });
    $('pcount').textContent = '(' + rows.length + (rows.length !== people.length ? ' of ' + people.length : '') + ')';
    Array.prototype.forEach.call(document.querySelectorAll('#ptable th'), function (th) { var on = th.getAttribute('data-k') === sortKey; th.classList.toggle('sorted', on); th.setAttribute('data-arrow', sortDir > 0 ? '▲' : '▼'); th.setAttribute('aria-sort', on ? (sortDir > 0 ? 'ascending' : 'descending') : 'none'); });
    $('ptable').tBodies[0].innerHTML = rows.map(function (u) {
      return '<tr><td title="' + esc(u.email) + '">' + esc(u.email) + '</td><td class="hide-s">' + esc(u.name) + '</td><td>' + fmtDate(u.joined) + '</td><td class="dim hide-s" title="' + esc(fmtDate(u.lastSignIn)) + '">' + fmtAgo(u.lastSignIn) + '</td><td><span class="tag ' + (u.plan !== 'free' ? 'paid' : '') + '">' + esc(u.plan) + '</span></td><td class="r">' + (u.paid ? num(u.paid) : '') + '</td></tr>';
    }).join('') || '<tr><td colspan="6" class="dim">' + (q ? 'No one matches that search.' : 'Nobody yet.') + '</td></tr>';
  }
  function csvCell(v) { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }     // a name like =HYPERLINK() must not run as a formula in Excel
  function downloadCsv() {
    var head = ['email', 'name', 'signed_up', 'last_seen', 'plan', 'status', 'paid_inr'];
    var lines = [head.join(',')].concat(people.map(function (u) { return [u.email, u.name, u.joined ? new Date(u.joined).toISOString() : '', u.lastSignIn ? new Date(u.lastSignIn).toISOString() : '', u.plan, u.status, u.paid].map(csvCell).join(','); }));
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/csv' })); a.download = 'filmroom-users-' + new Date().toISOString().slice(0, 10) + '.csv'; document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- load ----------
  function load() {
    $('refresh').disabled = true; $('refresh').textContent = 'Refreshing…';
    return Promise.all([api('/admin/overview?days=' + $('days').value), api('/admin/users')]).then(function (r) { render(r[0]); people = r[1].users; drawPeople(); })
      .catch(function (e) { if (e.status !== 401) { var b = $('banner'); b.hidden = false; b.className = 'banner bad'; b.textContent = 'Could not load the numbers: ' + e.message; } })
      .then(function () { $('refresh').disabled = false; $('refresh').textContent = 'Refresh'; });
  }
  // Accounts that signed in before the registry existed are found through their session index. The list can lag by up to a minute, so reload once after.
  function backfill(cursor, checked) {
    return api('/admin/backfill', { method: 'POST', json: { cursor: cursor || undefined } }).then(function (r) { checked += r.added; return r.done ? checked : backfill(r.cursor, checked); });
  }
  function sync(manual) {
    $('bfmsg').textContent = 'Checking…';
    return backfill(null, 0).then(function (n) {
      $('bfmsg').textContent = n ? n + ' account' + (n === 1 ? '' : 's') + ' checked. New names can take up to a minute to show.' : 'Nothing new to add.';
      return load().then(function () { if (n) setTimeout(load, 65000); });
    }).catch(function (e) { $('bfmsg').textContent = manual ? e.message : ''; });
  }
  function start(fresh) { $('login').hidden = true; $('app').hidden = false; load().then(function () { if (fresh) sync(false); }); }

  $('days').onchange = load; $('refresh').onclick = load; $('q').oninput = drawPeople; $('csv').onclick = downloadCsv;
  $('signout').onclick = function () { api('/admin/signout', { method: 'POST' }).catch(function () {}).then(function () { store(null); if (window.google && google.accounts) google.accounts.id.disableAutoSelect(); showLogin(''); }); };
  $('backfill').onclick = function () { sync(true); };
  Array.prototype.forEach.call(document.querySelectorAll('#ptable th'), function (th) {
    th.onclick = function () { var k = th.getAttribute('data-k'); sortDir = k === sortKey ? -sortDir : (k === 'email' || k === 'name' || k === 'plan' ? 1 : -1); sortKey = k; drawPeople(); };
  });

  if (token) start(false); else showLogin('');
})();
