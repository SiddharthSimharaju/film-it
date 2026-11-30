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
          api('/admin/auth', { method: 'POST', json: { credential: r.credential } }).then(function (b) { store(b.token); start(); })
            .catch(function (e) { $('loginmsg').textContent = e.status === 403 ? 'This Google account is not allowed to open the dashboard.' : (e.message || 'Sign-in failed.'); });
        },
      });
      $('gbtn').textContent = ''; google.accounts.id.renderButton($('gbtn'), { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with' });
    }).catch(function () { $('loginmsg').textContent = 'Could not load Google sign-in. Check your connection.'; });
  }

  // ---------- small SVG charts ----------
  function niceMax(v) { if (v <= 5) return 5; var p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }
  function chart(series, key, opt) {
    opt = opt || {}; var W = 720, H = 190, L = 34, R = 8, T = 10, B = 24, n = series.length;
    if (!n) return '<p class="empty">No data yet.</p>';
    var max = niceMax(Math.max.apply(null, series.map(function (d) { return d[key] || 0; })) || 1), iw = W - L - R, ih = H - T - B;
    var x = function (i) { return L + (n === 1 ? iw / 2 : (i * iw) / (n - 1)); }, y = function (v) { return T + ih - (v / max) * ih; };
    var out = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opt.label || key) + '">';
    for (var g = 0; g <= 4; g++) { var gv = (max / 4) * g, gy = y(gv); out += '<line class="grid-line" x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '"/><text x="' + (L - 6) + '" y="' + (gy + 4) + '" text-anchor="end">' + (gv >= 1000 ? num(gv) : Math.round(gv * 10) / 10) + '</text>'; }
    var color = opt.color || '#7c88ff';
    if (opt.bars) {
      var bw = Math.max(2, Math.min(24, iw / n - 3));
      series.forEach(function (d, i) { var v = d[key] || 0, h = (v / max) * ih; out += '<rect x="' + (L + (i + 0.5) * (iw / n) - bw / 2) + '" y="' + (T + ih - h) + '" width="' + bw + '" height="' + h + '" rx="2" fill="' + color + '"><title>' + esc(shortDay(d.day)) + ': ' + v + '</title></rect>'; });
    } else {
      var pts = series.map(function (d, i) { return x(i) + ',' + y(d[key] || 0); }).join(' ');
      out += '<polygon points="' + x(0) + ',' + (T + ih) + ' ' + pts + ' ' + x(n - 1) + ',' + (T + ih) + '" fill="' + color + '" opacity=".16"/><polyline points="' + pts + '" fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linejoin="round"/>';
      if (n <= 45) series.forEach(function (d, i) { out += '<circle cx="' + x(i) + '" cy="' + y(d[key] || 0) + '" r="2.6" fill="' + color + '"><title>' + esc(shortDay(d.day)) + ': ' + num(d[key]) + '</title></circle>'; });
    }
    var step = Math.max(1, Math.ceil(n / 7));
    series.forEach(function (d, i) { if (i % step === 0 || i === n - 1) out += '<text x="' + (opt.bars ? L + (i + 0.5) * (iw / n) : x(i)) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(shortDay(d.day)) + '</text>'; });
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
  function render(d) {
    var t = d.totals, ga = d.ga || {}, gt = ga.totals;
    $('mode').textContent = d.mode === 'live_mode' ? 'LIVE payments' : 'TEST mode'; $('mode').className = 'pill ' + (d.mode === 'live_mode' ? 'live' : 'test');
    var b = $('banner');
    if (d.mode !== 'live_mode') { b.hidden = false; b.textContent = 'Payments are in test mode: revenue and paid plans here come from test purchases.'; } else b.hidden = true;
    var wow = t.weekOverWeekPct, wowTxt = wow == null ? 'first week of data' : (wow >= 0 ? '▲ ' : '▼ ') + Math.abs(wow) + '% vs the week before';
    $('tiles').innerHTML =
      tile('People signed up', num(t.users), num(t.newToday) + ' today') +
      tile('New this week', num(t.new7), wowTxt, wow == null ? '' : wow >= 0 ? 'up' : 'down') +
      tile('New in 30 days', num(t.new30), '') +
      tile('Came back (7 days)', num(t.active7), num(t.active30) + ' in 30 days') +
      tile('Paying customers', num(t.paying), t.conversionPct + '% of sign-ups') +
      tile('Monthly recurring', inr(t.mrr), 'from Monthly and Yearly plans') +
      tile('Total paid so far', inr(t.revenue), 'all plans, incl. GST') +
      (gt ? tile('Visitors', num(gt.visitors), num(gt.newVisitors) + ' new · ' + num(gt.sessions) + ' sessions') : tile('Visitors', '—', ga.connected ? 'Google Analytics error' : 'Google Analytics not connected'));
    $('c-signups').innerHTML = chart(d.series, 'signups', { bars: true, color: '#4fd1a5', label: 'Sign-ups per day' });
    $('c-total').innerHTML = chart(d.series, 'total', { label: 'Total users' });
    $('c-visitors').innerHTML = ga.series ? chart(ga.series, 'visitors', { label: 'Visitors per day' }) : '<p class="empty">' + esc(ga.error || 'Connect Google Analytics to see visitors (see docs/ADMIN.md).') + '</p>';
    var p = d.plans, total = p.free + p.monthly + p.yearly + p.lifetime;
    $('c-plans').innerHTML = bars([{ label: 'Free', value: p.free }, { label: 'Pro Monthly', value: p.monthly }, { label: 'Pro Yearly', value: p.yearly }, { label: 'Lifetime', value: p.lifetime }].map(function (r) { r.note = total ? Math.round((r.value / total) * 100) + '%' : ''; return r; }), { base: total || 1 });
    if (ga.funnel) {
      var top = ga.funnel[0].people || 1, prev = null;
      $('c-funnel').innerHTML = bars(ga.funnel.map(function (f) { var note = f === ga.funnel[0] ? '' : (prev ? Math.round((f.people / prev) * 100) + '% of the step before' : ''); prev = f.people; return { label: f.label, value: f.people, note: note }; }), { base: top });
      var e = ga.events || {}; $('c-funnel').innerHTML += '<p class="sub">Also in this period: ' + num(e.sign_up) + ' sign-ups, ' + num(e.subscription_started) + ' new subscriptions, ' + num(e.subscription_renewed) + ' renewals, ' + num(e.subscription_churned) + ' churned, ' + num(e.refund) + ' refunds (people, analytics-consenting only).</p>';
    } else $('c-funnel').innerHTML = '<p class="empty">' + esc(ga.error || 'Needs Google Analytics.') + '</p>';
    $('c-channels').innerHTML = ga.channels ? bars(ga.channels.map(function (c) { return { label: c.name, value: c.visitors, note: num(c.sessions) + ' sessions' }; })) : '<p class="empty">Needs Google Analytics.</p>';
    $('c-geo').innerHTML = ga.countries ? bars(ga.countries.map(function (c) { return { label: c.name, value: c.visitors }; })) + '<p class="sub">Devices</p>' + bars(ga.devices.map(function (c) { return { label: c.name, value: c.visitors }; })) : '<p class="empty">Needs Google Analytics.</p>';
    paintBars(document);
  }

  // ---------- people table ----------
  function drawPeople() {
    var q = $('q').value.trim().toLowerCase();
    var rows = people.filter(function (u) { return !q || u.email.toLowerCase().indexOf(q) >= 0 || u.name.toLowerCase().indexOf(q) >= 0; });
    rows.sort(function (a, b) { var x = a[sortKey], y = b[sortKey]; if (typeof x === 'string') { x = x.toLowerCase(); y = String(y).toLowerCase(); } return (x > y ? 1 : x < y ? -1 : 0) * sortDir; });
    $('pcount').textContent = '(' + rows.length + (rows.length !== people.length ? ' of ' + people.length : '') + ')';
    $('ptable').tBodies[0].innerHTML = rows.map(function (u) {
      return '<tr><td>' + esc(u.email) + '</td><td>' + esc(u.name) + '</td><td>' + fmtDate(u.joined) + '</td><td class="dim" title="' + esc(fmtDate(u.lastSignIn)) + '">' + fmtAgo(u.lastSignIn) + '</td><td><span class="tag ' + (u.plan !== 'free' ? 'paid' : '') + '">' + esc(u.plan) + '</span></td><td class="r">' + (u.paid ? num(u.paid) : '') + '</td></tr>';
    }).join('') || '<tr><td colspan="6" class="dim">Nobody yet.</td></tr>';
  }
  function csvCell(v) { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }     // a name like =HYPERLINK() must not run as a formula in Excel
  function downloadCsv() {
    var head = ['email', 'name', 'signed_up', 'last_seen', 'plan', 'status', 'paid_inr'];
    var lines = [head.join(',')].concat(people.map(function (u) { return [u.email, u.name, u.joined ? new Date(u.joined).toISOString() : '', u.lastSignIn ? new Date(u.lastSignIn).toISOString() : '', u.plan, u.status, u.paid].map(csvCell).join(','); }));
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/csv' })); a.download = 'filmroom-users-' + new Date().toISOString().slice(0, 10) + '.csv'; document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- load ----------
  function load() {
    var days = $('days').value;
    $('refresh').disabled = true;
    return Promise.all([api('/admin/overview?days=' + days), api('/admin/users')]).then(function (r) { render(r[0]); people = r[1].users; drawPeople(); })
      .catch(function (e) { if (e.status !== 401) { $('banner').hidden = false; $('banner').textContent = 'Could not load: ' + e.message; } })
      .then(function () { $('refresh').disabled = false; });
  }
  function start() { $('login').hidden = true; $('app').hidden = false; load(); }

  function backfill(cursor, added) {
    return api('/admin/backfill', { method: 'POST', json: { cursor: cursor || undefined } }).then(function (r) {
      added += r.added; $('bfmsg').textContent = 'Working… ' + added + ' checked';
      return r.done ? added : backfill(r.cursor, added);
    });
  }

  $('days').onchange = load; $('refresh').onclick = load; $('q').oninput = drawPeople; $('csv').onclick = downloadCsv;
  $('signout').onclick = function () { api('/admin/signout', { method: 'POST' }).catch(function () {}).then(function () { store(null); if (window.google && google.accounts) google.accounts.id.disableAutoSelect(); showLogin(''); }); };
  $('backfill').onclick = function () { $('bfmsg').textContent = 'Working…'; backfill(null, 0).then(function (n) { $('bfmsg').textContent = 'Done: ' + n + ' accounts checked.'; return load(); }).catch(function (e) { $('bfmsg').textContent = e.message; }); };
  Array.prototype.forEach.call(document.querySelectorAll('#ptable th'), function (th) {
    th.onclick = function () { var k = th.getAttribute('data-k'); sortDir = k === sortKey ? -sortDir : (k === 'email' || k === 'name' || k === 'plan' ? 1 : -1); sortKey = k; drawPeople(); };
  });

  if (token) start(); else showLogin('');
})();
