// Filmroom owner dashboard. Display only: the data and the access check live in the Worker (server/src/index.js, /admin/*).
// Every refresh asks the Worker, which reads the Filmroom accounts, Dodo Payments and Google Analytics afresh.
(function () {
  'use strict';
  var IS_LOCAL = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  var API = IS_LOCAL ? 'http://localhost:8787' : 'https://filmroom-api.siddharth-simharaju.workers.dev';
  var CLIENT_ID = '215546086872-dttuivggji3jcaif5tglc3uq2ndru0vk.apps.googleusercontent.com';
  var DOCS = 'https://github.com/SiddharthSimharaju/film-it/blob/main/docs/ADMIN.md#connect-google-analytics';
  var TKEY = 'filmroom_admin_token';
  var $ = function (id) { return document.getElementById(id); };
  var token = null, people = [], sortKey = 'joined', sortDir = -1, last = null, reg = {}, loading = false;

  try { token = localStorage.getItem(TKEY); } catch (e) { /* private mode */ }
  var store = function (t) { token = t; try { if (t) localStorage.setItem(TKEY, t); else localStorage.removeItem(TKEY); } catch (e) { /* ignore */ } };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var nf = new Intl.NumberFormat('en-IN');
  var num = function (n) { return nf.format(Math.round(n || 0)); };
  var inr = function (n) { return '₹' + nf.format(Math.round(n || 0)); };
  var pct = function (a, b) { return b > 0 ? Math.round((a / b) * 1000) / 10 : null; };
  var pctTxt = function (a, b) { var p = pct(a, b); return p == null ? '–' : p + '%'; };
  var fmtDate = function (ms) { return ms ? new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
  var fmtAgo = function (ms) { if (!ms) return ''; var m = Math.max(0, (Date.now() - ms) / 60000); if (m < 60) return Math.round(m) + ' min ago'; if (m < 1440) return Math.round(m / 60) + ' h ago'; return Math.round(m / 1440) + ' d ago'; };
  var shortDay = function (d) { var p = d.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); };
  var dur = function (s) { return Math.floor(s / 60) + 'm ' + (s % 60) + 's'; };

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

  // ---------- charts (SVG, drawn at the card's real pixel width so text stays 9.5px) ----------
  function niceMax(v) { var t = Math.max(1, v / 4), p = Math.pow(10, Math.floor(Math.log10(t))), n = t / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p * 4; }
  function chart(series, defs, opt) {       // defs: [{key, color, label}]; opt: {w, bars, money, label}
    opt = opt || {}; var W = Math.max(220, opt.w || 340), H = 118, L = opt.money ? 34 : 24, R = 6, T = 6, B = 18, n = series.length;
    if (!n) return '<p class="empty">No data yet.</p>';
    var peak = 0; defs.forEach(function (d) { series.forEach(function (r) { peak = Math.max(peak, r[d.key] || 0); }); });
    var max = niceMax(peak || 1), iw = W - L - R, ih = H - T - B;
    var x = function (i) { return L + (n === 1 ? iw / 2 : (i * iw) / (n - 1)); }, y = function (v) { return T + ih - (v / max) * ih; };
    var out = defs.length > 1 ? '<div class="legend">' + defs.map(function (d) { return '<span><i class="dot" data-bg="' + d.color + '"></i>' + esc(d.label) + '</span>'; }).join('') + '</div>' : '';
    out += '<svg class="chart" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opt.label || defs[0].label) + '">';
    for (var g = 0; g <= 4; g++) { var gv = (max / 4) * g, gy = y(gv); out += '<line class="grid-line" x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '"/><text x="' + (L - 5) + '" y="' + (gy + 3) + '" text-anchor="end">' + (gv >= 1000 ? (gv / 1000) + 'k' : Math.round(gv * 10) / 10) + '</text>'; }
    if (opt.bars) {
      var bw = Math.max(2, Math.min(22, iw / n - 3)), c = defs[0];
      series.forEach(function (r, i) { var v = r[c.key] || 0, h = (v / max) * ih; out += '<rect x="' + (L + (i + 0.5) * (iw / n) - bw / 2) + '" y="' + (T + ih - h) + '" width="' + bw + '" height="' + h + '" rx="2" fill="' + c.color + '"><title>' + esc(shortDay(r.day)) + ': ' + (opt.money ? inr(v) : num(v)) + '</title></rect>'; });
    } else {
      defs.forEach(function (c, k) {
        var pts = series.map(function (r, i) { return x(i) + ',' + y(r[c.key] || 0); }).join(' ');
        if (k === 0) out += '<polygon points="' + x(0) + ',' + (T + ih) + ' ' + pts + ' ' + x(n - 1) + ',' + (T + ih) + '" fill="' + c.color + '" opacity=".14"/>';
        out += '<polyline points="' + pts + '" fill="none" stroke="' + c.color + '" stroke-width="1.8" stroke-linejoin="round"/>';
        if (n <= 14) series.forEach(function (r, i) { out += '<circle cx="' + x(i) + '" cy="' + y(r[c.key] || 0) + '" r="2.3" fill="' + c.color + '"><title>' + esc(shortDay(r.day)) + ' · ' + esc(c.label) + ': ' + num(r[c.key]) + '</title></circle>'; });
      });
    }
    var step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(W / 85))));
    series.forEach(function (r, i) { if ((i % step === 0 && (n - 1 - i >= step * 0.7 || i === n - 1)) || i === n - 1) out += '<text x="' + (opt.bars ? L + (i + 0.5) * (iw / n) : x(i)) + '" y="' + (H - 4) + '" text-anchor="' + (i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle') + '">' + esc(shortDay(r.day)) + '</text>'; });
    return out + '</svg>';
  }
  function holder(id) { return '<div class="cw" data-c="' + id + '"></div>'; }
  function paint() {
    Array.prototype.forEach.call(document.querySelectorAll('.cw'), function (el) { var f = reg[el.getAttribute('data-c')]; if (f) el.innerHTML = f(el.clientWidth); });
    Array.prototype.forEach.call(document.querySelectorAll('i[data-w]'), function (el) { el.style.width = Math.min(100, +el.getAttribute('data-w')) + '%'; });     // widths and colours via CSSOM: the page's CSP forbids style attributes
    Array.prototype.forEach.call(document.querySelectorAll('i[data-bg]'), function (el) { el.style.background = el.getAttribute('data-bg'); });
  }
  function bars(rows, opt) {            // [{label, value, note?}]
    opt = opt || {}; if (!rows.length) return '<p class="empty">Nothing yet.</p>';
    var max = opt.base || Math.max.apply(null, rows.map(function (r) { return r.value; })) || 1;
    return rows.map(function (r) { return '<div class="row"><span title="' + esc(r.label) + '">' + esc(r.label) + '</span><span class="bar"><i data-w="' + Math.max(r.value ? 2 : 0, (r.value / max) * 100) + '"></i></span><span class="n">' + (opt.fmt ? opt.fmt(r.value) : num(r.value)) + (r.note ? ' · ' + esc(r.note) : '') + '</span></div>'; }).join('');
  }
  var card = function (title, body, cls) { return '<article class="card ' + (cls || '') + '"><h3>' + title + '</h3>' + body + '</article>'; };
  var tile = function (k, v, s, cls) { return '<div class="tile"><div class="k" title="' + esc(k) + '">' + esc(k) + '</div><div class="v">' + v + '</div><div class="s ' + (cls || '') + '" title="' + esc(s) + '">' + (esc(s) || '&nbsp;') + '</div></div>'; };
  var head = function (title, sub) { return '<h2 class="sh">' + esc(title) + (sub ? ' <small>' + esc(sub) + '</small>' : '') + '</h2>'; };
  function notice(what, v, extra) {
    if (v && v.error) return '<p class="notice bad"><b>' + esc(what) + ' could not be read.</b> ' + esc(v.error) + '</p>';
    return '<p class="notice"><b>' + esc(what) + ' is not connected.</b> ' + (extra || '') + '</p>';
  }
  var gaOff = '<a href="' + DOCS + '" target="_blank" rel="noopener noreferrer">How to connect it</a> (one command, a minute).';

  // ---------- sections ----------
  function secOverview(d) {
    var t = d.totals, ga = d.ga, gt = ga && ga.totals, dd = d.dodo && d.dodo.totals, live = d.mode === 'live_mode', ev = ga && ga.events;
    var wow = t.weekOverWeekPct, tiles = '';
    var signedPeriod = d.series.reduce(function (n, r) { return n + r.signups; }, 0);
    if (gt) {
      tiles += tile('Visitors', num(gt.visitors), num(gt.newVisitors) + ' new');
      tiles += tile('Tried it (added a photo)', num(ev.photo_added.people), pctTxt(ev.photo_added.people, gt.visitors) + ' of visitors');
      tiles += tile('Saved a photo', num(ev.photo_downloaded.people), pctTxt(ev.photo_downloaded.people, ev.photo_added.people) + ' of those who tried');
    }
    tiles += tile('Signed up', num(signedPeriod), num(t.users) + ' in total · ' + num(t.newToday) + ' today');
    if (gt) tiles += tile('Visitor → sign-up', pctTxt(signedPeriod, gt.visitors), 'sign-ups ÷ visitors');
    tiles += tile('Paying now', num(t.paying), t.conversionPct + '% of all sign-ups' + (t.comped ? ' · ' + t.comped + ' complimentary' : ''));
    if (gt && dd) tiles += tile('Visitor → paid', pctTxt(dd.customersPeriod, gt.visitors), num(dd.customersPeriod) + ' paid this period');
    tiles += tile('Monthly recurring', inr(dd ? dd.mrr : t.mrr), live ? 'Monthly + Yearly plans' : 'test subscriptions');
    tiles += tile(dd ? 'Revenue (period)' : 'Total paid', inr(dd ? dd.revenue : t.revenue), live ? 'incl. GST' : 'test payments');
    tiles += tile('New this week', num(t.new7), wow == null ? 'first week of data' : (wow >= 0 ? '▲ ' : '▼ ') + Math.abs(wow) + '% vs last week', wow == null ? '' : wow >= 0 ? 'up' : 'down');
    if (ga && ga.aiReferrals) { var ai = ga.aiReferrals.reduce(function (n, r) { return n + r.sessions; }, 0); tiles += tile('From AI assistants', num(ai), ga.aiReferrals.length ? ga.aiReferrals.length + ' source' + (ga.aiReferrals.length === 1 ? '' : 's') + ' · ' + pctTxt(ai, gt.sessions) + ' of visits' : 'none yet'); }
    if (gt) tiles += tile('Daily / monthly users', pctTxt(gt.dau, gt.mau), num(gt.dau) + ' today · ' + num(gt.mau) + ' monthly');
    var p = d.plans, total = p.free + p.monthly + p.yearly + p.lifetime;
    reg.c1 = function (w) { return chart(d.series, [{ key: 'signups', color: '#4fd1a5', label: 'Sign-ups' }], { w: w, bars: true }); };
    reg.c2 = function (w) { return chart(d.series, [{ key: 'total', color: '#7c88ff', label: 'Total users' }], { w: w }); };
    var cards = card('New sign-ups per day', holder('c1')) + card('Total users', holder('c2'));
    if (ga && ga.series) { reg.c3 = function (w) { return chart(ga.series, [{ key: 'visitors', color: '#f5b04c', label: 'Visitors' }, { key: 'uploaders', color: '#7c88ff', label: 'Added a photo' }, { key: 'downloaders', color: '#4fd1a5', label: 'Saved a photo' }], { w: w }); }; cards += card('Visitors and people using it', holder('c3')); }
    cards += card('Plans', bars([{ label: 'Free', value: p.free }, { label: 'Pro Monthly', value: p.monthly }, { label: 'Pro Yearly', value: p.yearly }, { label: 'Lifetime', value: p.lifetime }].map(function (r) { r.note = total ? Math.round((r.value / total) * 100) + '%' : ''; return r; }), { base: total || 1 }));
    return head('Overview', 'last ' + d.days + ' days') + '<div class="tiles">' + tiles + '</div><div class="grid">' + cards + '</div>';
  }

  function funnelCard(f) {
    var first = f.steps[0].people || 1;
    var rows = f.steps.map(function (s, i) {
      var prev = i ? f.steps[i - 1].people : null, conv = i ? (prev > 0 && s.people <= prev ? Math.round((s.people / prev) * 100) + '%' : '–') : '';
      return '<div class="frow"><span title="' + esc(s.label) + '">' + esc(s.label) + '</span><span class="bar"><i data-w="' + Math.max(s.people ? 2 : 0, (s.people / first) * 100) + '"></i></span><span class="n">' + num(s.people) + '</span><span class="cv">' + conv + '</span><span class="src" title="' + (s.src === 'ga' ? 'From Google Analytics (people who accepted analytics)' : 'Exact') + '">' + (s.src === 'ga' ? '' : 'exact') + '</span></div>';
    }).join('');
    var a = f.steps[0].people, b = f.steps[f.steps.length - 1].people, overall = a > 0 && b <= a ? '<p class="sub">Overall: ' + pctTxt(b, a) + ' go from “' + esc(f.steps[0].label) + '” to “' + esc(f.steps[f.steps.length - 1].label) + '”.</p>' : '';
    return card(esc(f.title), rows + overall + '<p class="sub">' + esc(f.note) + '</p>');
  }
  function secFunnels(d) {
    var out = head('Funnels', 'how people move from visiting to paying') + '<div class="grid g2">' + d.funnels.map(funnelCard).join('');
    if (d.adoption) out += card('What people do once they add a photo', bars(d.adoption.items.map(function (i) { return { label: i.label, value: i.people, note: i.pct == null ? '' : i.pct + '%' }; }), { base: d.adoption.base || 1 }) + '<p class="sub">Share of the ' + num(d.adoption.base) + ' people who added a photo.</p>');
    out += '</div>';
    return out;
  }

  function secRevenue(d) {
    var dd = d.dodo, live = d.mode === 'live_mode';
    if (!dd || !dd.totals) return head('Revenue and subscriptions') + notice('Dodo Payments', dd, (dd && dd.note) || 'The server has no Dodo key.');
    var t = dd.totals, test = live ? '' : ' (test)';
    var tiles = tile('Revenue' + test, inr(t.revenue), num(t.payments) + ' payments') + tile('All-time revenue', inr(t.revenueAll), num(t.customers) + ' customers') + tile('Average order', inr(t.avgOrder), 'per successful payment') +
      tile('Payment success', t.successRatePct == null ? '–' : t.successRatePct + '%', num(t.failed) + ' failed', t.failed ? 'down' : '') + tile('Refunds', num(t.refunds), inr(t.refunded) + ' refunded', t.refunds ? 'down' : '') + tile('Disputes', num(t.disputes), 'in this period', t.disputes ? 'down' : '') +
      tile('Monthly recurring', inr(t.mrr), num(t.activeSubs) + ' active subscriptions') + tile('Due in 30 days', inr(t.upcoming), num(t.upcomingN) + ' renewals') + tile('New subscriptions', num(t.newSubs), 'this period') +
      tile('Cancelled', num(t.churned), num(t.cancelling) + ' set to cancel', t.churned ? 'down' : '') + tile('At risk', num(t.atRisk), 'on hold or past due', t.atRisk ? 'down' : '') + tile('Renewed customers', num(t.repeatCustomers), 'paid again on a renewal');
    reg.r1 = function (w) { return chart(dd.series, [{ key: 'revenue', color: '#4fd1a5', label: 'Revenue' }], { w: w, bars: true, money: true }); };
    var planName = { monthly: 'Pro Monthly', yearly: 'Pro Yearly', lifetime: 'Lifetime', other: 'Other' };
    var cards = card('Revenue per day' + test, holder('r1')) +
      card('Revenue by plan', bars(Object.keys(dd.byPlan).map(function (k) { return { label: planName[k] || k, value: dd.byPlan[k] }; }), { fmt: inr })) +
      card('What the payments were', bars([{ label: 'First purchase', value: dd.kinds.new }, { label: 'Renewal', value: dd.kinds.renewal }, { label: 'Plan change', value: dd.kinds.plan_change }, { label: 'Other', value: dd.kinds.other }])) +
      card('Subscriptions by status', bars(Object.keys(dd.statuses).map(function (k) { return { label: k.replace('_', ' '), value: dd.statuses[k] }; })));
    return head('Revenue and subscriptions', 'from Dodo Payments' + (live ? '' : ', test mode')) + (dd.truncated ? '<p class="notice">Dodo has more records than were read; the oldest are left out of the all-time figures.</p>' : '') + '<div class="tiles">' + tiles + '</div><div class="grid">' + cards + '</div>';
  }

  var EV_LABEL = { page_view: 'Page views', photo_added: 'Photos added', photo_downloaded: 'Photos saved', download_image: 'Download clicks', download_all: 'ZIP downloads', sign_up: 'Sign-ups', paywall_shown: 'Limit or lock shown', view_item_list: 'Plans viewed', select_item: 'Plan picked', begin_checkout: 'Checkout started', purchase: 'Purchases', look_selected: 'Film look picked', crop_applied: 'Crop applied', adjustment_used: 'Slider used', apply_look_to_all: 'Look applied to all', compare_before_after: 'Before / after compared', upload_rejected: 'Upload refused', install_clicked: 'Install tapped', app_installed: 'App installed', checkout_returned: 'Returned from checkout', plan_change: 'Plan switched', subscription_started: 'Subscription started', subscription_renewed: 'Subscription renewed', subscription_churned: 'Subscription ended', refund: 'Refunds' };
  var LOOKS = { ORIG: 'Original', PROV: 'Provia 100F', VELV: 'Velvia 50', REAL: 'Reala 100', S400: 'Superia 400', ACRS: 'Acros 100', P400: 'Portra 400', TRIX: 'Tri-X 400', EKTR: 'Ektar 100', P160: 'Portra 160', P800: 'Portra 800', KODA: 'Kodachrome 64', HP5: 'HP5 Plus 400', '400H': 'Pro 400H', EKTA: 'Ektachrome 100', TM4: 'T-Max 400', POLA: 'Polaroid 690', ASTI: 'Astia 100F', P4X: 'Provia 400X', XPRO: 'Superia XPRO', XTRA: 'X-Tra 800', TM1: 'T-Max 100', SENS: 'Sensia 100', FP: 'FP-100C', FPN: 'FP-100C Neg' };
  var FREE_LOOKS = ['ORIG', 'PROV', 'VELV', 'REAL', 'S400', 'ACRS'];
  function lookTable(ga) {
    var by = {}; (ga.looks || []).forEach(function (l) { by[l.id || l.name] = l; });
    var rows = Object.keys(LOOKS).map(function (id) { var l = by[id] || {}; return { id: id, name: LOOKS[id], picks: l.picks || 0, people: l.people || 0, saved: l.saved || 0 }; });
    (ga.looks || []).forEach(function (l) { var id = l.id || l.name; if (!LOOKS[id]) rows.push({ id: id, name: id, picks: l.picks, people: l.people, saved: l.saved || 0 }); });
    rows.sort(function (a, b) { return b.picks - a.picks || b.saved - a.saved || (a.name > b.name ? 1 : -1); });
    var max = rows[0] && rows[0].picks || 1, any = rows.some(function (r) { return r.picks || r.saved; });
    if (!any) return '<p class="empty">No film look picks in this period yet.</p><p class="sub">Picks come from the look_selected event; they need the “Look” custom dimension in Google Analytics (ga-setup.py registers it).</p>';
    return '<div class="scroll small tall"><table class="mini"><thead><tr><th class="r">#</th><th>Film look</th><th></th><th class="r">Picked</th><th class="r">People</th><th class="r">Saved</th><th class="usebar"></th></tr></thead><tbody>' + rows.map(function (r, i) {
      return '<tr' + (r.picks || r.saved ? '' : ' class="never"') + '><td class="r dim">' + (i + 1) + '</td><td>' + esc(r.name) + '</td><td><span class="tag ' + (FREE_LOOKS.indexOf(r.id) < 0 ? 'paid' : '') + '">' + (FREE_LOOKS.indexOf(r.id) < 0 ? 'Pro' : 'Free') + '</span></td><td class="r">' + num(r.picks) + '</td><td class="r">' + num(r.people) + '</td><td class="r">' + num(r.saved) + '</td><td class="usebar"><span class="bar"><i data-w="' + (r.picks ? Math.max(2, (r.picks / max) * 100) : 0) + '"></i></span></td></tr>';
    }).join('') + '</tbody></table></div><p class="sub">Most to least used. Picked = how often a look was chosen, People = who chose it, Saved = photos saved with it. Greyed rows were never used in this period.</p>';
  }
  function secUsage(d) {
    var ga = d.ga; if (!ga || !ga.events) return head('Product usage') + '<p class="empty">Needs Google Analytics: which film looks people pick, what they download and why they hit a limit.</p>';
    var u = ga.usage || {}, ex = u.photosAddedExact, rej = (u.rejects || []).reduce(function (n, r) { return n + r.count; }, 0), picks = (u.lockedPicks || 0) + (u.openPicks || 0), fmtTotal = (ga.formats || []).reduce(function (n, f) { return n + f.downloads; }, 0);
    var tiles = tile(ex ? 'Photos added' : 'Upload actions', num(ex ? u.photosAdded : u.uploadBatches), ex ? num(u.uploadBatches) + ' uploads' : 'photo count needs the Photos metric') +
      tile('People who added photos', num(u.uploaders), pctTxt(u.uploaders, ga.totals.visitors) + ' of visitors') +
      tile('Photos per session', u.photosPerSession != null ? String(u.photosPerSession) : (u.batchesPerSession != null ? u.batchesPerSession + ' uploads' : '–'), 'sessions where someone added photos') +
      tile('Photos per person', u.photosPerPerson != null ? String(u.photosPerPerson) : '–', u.photosPerBatch != null ? u.photosPerBatch + ' per upload' : 'needs the Photos metric') +
      tile('Photos saved', num(u.photosSaved), (u.savedPerPerson != null ? u.savedPerPerson + ' per person who saved' : '')) +
      tile('Saved ÷ added', ex ? pctTxt(u.photosSaved, u.photosAdded) : '–', ex ? 'share of added photos saved' : 'needs the Photos metric') +
      tile('Pro looks tried by Free', picks ? pctTxt(u.lockedPicks, picks) : '–', num(u.lockedPicks) + ' of ' + num(picks) + ' picks') +
      tile('Uploads refused', num(rej), 'too big, wrong type or over the photo limit', rej ? 'down' : '');
    var cards = card('Film looks, most to least used', lookTable(ga), 'span2') +
      card('Download format chosen', bars((ga.formats || []).map(function (f) { return { label: f.name, value: f.downloads, note: pctTxt(f.downloads, fmtTotal) }; })) + '<p class="sub">Out of ' + num(fmtTotal) + ' saved photos.</p>') +
      card('Why people hit a limit', bars((ga.paywallReasons || []).map(function (r) { return { label: r.name, value: r.shown, note: num(r.people) + ' people' }; })) + '<p class="sub">What triggered the upgrade prompt.</p>') +
      card('Why uploads were refused', bars((u.rejects || []).map(function (r) { return { label: r.name, value: r.count }; }))) +
      card('Sliders used', bars((u.controls || []).map(function (c) { return { label: c.name, value: c.uses, note: num(c.people) + ' people' }; })) + ((u.controls || []).length ? '' : '<p class="sub">Needs the “Adjustment control” dimension (ga-setup.py registers it).</p>')) +
      card('Every event, last ' + d.days + ' days', '<div class="scroll small"><table class="mini"><thead><tr><th>Event</th><th class="r">People</th><th class="r">Times</th></tr></thead><tbody>' +
        Object.keys(ga.events).filter(function (k) { return ga.events[k].count; }).sort(function (a, b) { return ga.events[b].count - ga.events[a].count; }).map(function (k) { return '<tr><td>' + esc(EV_LABEL[k] || k) + '</td><td class="r">' + num(ga.events[k].people) + '</td><td class="r">' + num(ga.events[k].count) + '</td></tr>'; }).join('') + '</tbody></table></div>');
    return head('Product usage', 'what people do in the app') + '<div class="tiles">' + tiles + '</div><div class="grid">' + cards + '</div>';
  }

  function secAcquisition(d) {
    var ga = d.ga; if (!ga || !ga.series) return head('Acquisition') + '<p class="empty">Needs Google Analytics: visitors per day, where they come from, new against returning, countries and devices.</p>';
    var gt = ga.totals;
    reg.a1 = function (w) { return chart(ga.series, [{ key: 'visitors', color: '#f5b04c', label: 'Visitors' }, { key: 'newVisitors', color: '#7c88ff', label: 'New visitors' }], { w: w }); };
    var vis = function (r) { return { label: r.name, value: r.visitors, note: r.sessions != null ? num(r.sessions) + ' sessions' : '' }; };
    var cards = card('Visitors per day', holder('a1')) +
      card('Active people', bars([{ label: 'Today', value: gt.dau }, { label: 'Last 7 days', value: gt.wau }, { label: 'Last 28 days', value: gt.mau }]) + '<p class="sub">Daily ÷ monthly: ' + pctTxt(gt.dau, gt.mau) + '. Engagement ' + gt.engagementPct + '%, average visit ' + dur(gt.avgSessionSec) + '.</p>') +
      card('New and returning', bars((ga.visitorType || []).map(vis)) + '<p class="sub">Returning visitors are the closest thing to retention.</p>') +
      card('From AI assistants', bars((ga.aiReferrals || []).map(vis)) + '<p class="sub">Visits whose source is ChatGPT, Perplexity, Claude, Gemini, Copilot and similar. It shows whether AI answers are sending people, which is the result of answer-engine work.</p>') +
      card('Channels', bars((ga.channels || []).map(vis))) + card('Sources', bars((ga.sources || []).map(vis))) + card('Countries', bars((ga.countries || []).map(vis))) + card('Devices', bars((ga.devices || []).map(vis)));
    return head('Acquisition', 'who comes and from where') + '<div class="grid">' + cards + '</div>';
  }

  function secSources(d) {
    var rows = d.sources.map(function (s) { return '<div class="srow"><span class="dot2 ' + s.status + '"></span><b>' + esc(s.name) + '</b><span class="dim">' + esc(s.note) + '</span><span class="dim r">' + s.ms + ' ms</span></div>'; }).join('');
    return head('Data sources', 'synced ' + new Date(d.generatedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' })) + '<div class="card">' + rows + '</div>';
  }

  function render(d) {
    last = d; reg = {};
    var live = d.mode === 'live_mode';
    $('mode').textContent = live ? 'Live' : 'Test mode'; $('mode').className = 'pill ' + (live ? 'live' : 'test'); $('mode').title = live ? 'Real payments' : 'Dodo test mode: payments are test payments';
    if (d.needsMigration && !migrating) migrate();
    $('who').textContent = d.signedInAs || ''; $('updated').textContent = 'Updated ' + new Date(d.generatedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    $('chips').innerHTML = d.sources.map(function (s) { return '<span class="chip" title="' + esc(s.name + ': ' + s.note) + '"><span class="dot2 ' + s.status + '"></span><span class="cl">' + esc(s.name.replace('Filmroom ', '').replace(' Payments', '').replace('Google ', '')) + '</span></span>'; }).join('');
    var gaBad = !(d.ga && d.ga.series), b = $('banner');
    if (gaBad) { b.className = 'banner' + (d.ga && d.ga.error ? ' bad' : ''); b.innerHTML = (d.ga && d.ga.error ? '<b>Google Analytics could not be read.</b> ' + esc(d.ga.error) + ' ' : '<b>Google Analytics is not connected.</b> Visitors, funnels from the first visit, product usage and acquisition stay empty until it is. ') + gaOff; b.hidden = false; } else b.hidden = true;
    $('overview').innerHTML = secOverview(d); $('funnels').innerHTML = secFunnels(d); $('revenue').innerHTML = secRevenue(d);
    $('usage').innerHTML = secUsage(d); $('acquisition').innerHTML = secAcquisition(d); $('sources').innerHTML = secSources(d);
    paint();
  }

  // ---------- people table ----------
  function drawPeople() {
    var q = $('q').value.trim().toLowerCase();
    var rows = people.filter(function (u) { return !q || u.email.toLowerCase().indexOf(q) >= 0 || u.name.toLowerCase().indexOf(q) >= 0; });
    rows.sort(function (a, b) { var x = a[sortKey], y = b[sortKey]; if (typeof x === 'string') { x = x.toLowerCase(); y = String(y).toLowerCase(); } return (x > y ? 1 : x < y ? -1 : 0) * sortDir; });
    $('pcount').textContent = '(' + rows.length + (rows.length !== people.length ? ' of ' + people.length : '') + ')';
    Array.prototype.forEach.call(document.querySelectorAll('#ptable th'), function (th) { var on = th.getAttribute('data-k') === sortKey; th.classList.toggle('sorted', on); th.setAttribute('data-arrow', sortDir > 0 ? '▲' : '▼'); th.setAttribute('aria-sort', on ? (sortDir > 0 ? 'ascending' : 'descending') : 'none'); });
    $('ptable').tBodies[0].innerHTML = rows.map(function (u) {
      return '<tr><td title="' + esc(u.email) + '">' + esc(u.email) + '</td><td class="hide-s">' + esc(u.name) + '</td><td>' + fmtDate(u.joined) + '</td><td class="dim hide-s" title="' + esc(fmtDate(u.lastSignIn)) + '">' + fmtAgo(u.lastSignIn) + '</td><td><span class="tag ' + (u.plan !== 'free' && !u.comp ? 'paid' : '') + '">' + esc(u.plan) + (u.comp ? ' (comp)' : '') + '</span></td><td class="r">' + (u.paid ? num(u.paid) : '') + '</td></tr>';
    }).join('') || '<tr><td colspan="6" class="dim">' + (q ? 'No one matches that search.' : 'Nobody yet.') + '</td></tr>';
  }
  function csvCell(v) { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }     // a name like =HYPERLINK() must not run as a formula in Excel
  function downloadCsv() {
    var cols = ['email', 'name', 'signed_up', 'last_seen', 'plan', 'status', 'paid_inr'];
    var lines = [cols.join(',')].concat(people.map(function (u) { return [u.email, u.name, u.joined ? new Date(u.joined).toISOString() : '', u.lastSignIn ? new Date(u.lastSignIn).toISOString() : '', u.plan, u.status, u.paid].map(csvCell).join(','); }));
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/csv' })); a.download = 'filmroom-users-' + new Date().toISOString().slice(0, 10) + '.csv'; document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- load ----------
  function load() {
    if (loading) return Promise.resolve(); loading = true;
    $('refresh').disabled = true; $('refresh').textContent = 'Syncing…';
    return Promise.all([api('/admin/overview?days=' + $('days').value), api('/admin/users')]).then(function (r) { render(r[0]); people = r[1].users; drawPeople(); })
      .catch(function (e) { if (e.status !== 401) { var b = $('banner'); b.hidden = false; b.className = 'banner bad'; b.textContent = 'Could not load the numbers: ' + e.message; } })
      .then(function () { loading = false; $('refresh').disabled = false; $('refresh').textContent = 'Refresh'; });
  }
  // Right after go-live: bring everyone who signed up during testing over to live (their emails, names and join dates; not their test plans or payments).
  var migrating = false;
  function migrate(cursor) {
    migrating = true;
    return api('/admin/migrate-test', { method: 'POST', json: { cursor: cursor || undefined } }).then(function (r) { if (!r.done) return migrate(r.cursor); migrating = false; setTimeout(load, 65000); })
      .catch(function () { migrating = false; });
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

  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (last && !$('app').hidden) render(last); }, 150); });
  setInterval(function () { if (token && !document.hidden && !$('app').hidden) load(); }, 300000);               // stays current while the tab is open

  $('days').onchange = load; $('refresh').onclick = load; $('q').oninput = drawPeople; $('csv').onclick = downloadCsv;
  $('signout').onclick = function () { api('/admin/signout', { method: 'POST' }).catch(function () {}).then(function () { store(null); if (window.google && google.accounts) google.accounts.id.disableAutoSelect(); showLogin(''); }); };
  $('backfill').onclick = function () { sync(true); };
  Array.prototype.forEach.call(document.querySelectorAll('#ptable th'), function (th) {
    th.onclick = function () { var k = th.getAttribute('data-k'); sortDir = k === sortKey ? -sortDir : (k === 'email' || k === 'name' || k === 'plan' ? 1 : -1); sortKey = k; drawPeople(); };
  });

  if (token) start(false); else showLogin('');
})();
