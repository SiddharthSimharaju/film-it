// The growth funnels shown on the owner dashboard, built from the three sources: the Filmroom server (exact sign-ups), Dodo (exact payments) and
// Google Analytics (visitors and in-app behaviour, which only counts people who accepted analytics). Pure, unit-tested.

const P = (ga, name) => (ga && ga.events && ga.events[name] ? ga.events[name].people : 0);

/** @returns {{id:string,title:string,note:string,steps:{label:string,people:number,src:'ga'|'server'|'dodo'}[]}[]} */
export function buildFunnels({ ga, dodo, summary }) {
  const hasGa = !!(ga && ga.events), hasDodo = !!(dodo && dodo.totals);
  const signups = (summary.series || []).reduce((n, d) => n + d.signups, 0);
  const paid = hasDodo ? { label: 'Paid', people: dodo.totals.customersPeriod, src: 'dodo' } : { label: 'Paid', people: P(ga, 'purchase'), src: 'ga' };
  const out = [];
  const journey = [];
  if (hasGa) journey.push({ label: 'Visited', people: P(ga, 'page_view'), src: 'ga' }, { label: 'Added a photo', people: P(ga, 'photo_added'), src: 'ga' }, { label: 'Saved a photo', people: P(ga, 'photo_downloaded'), src: 'ga' });
  journey.push({ label: 'Signed up', people: signups, src: 'server' }, paid);
  out.push({ id: 'journey', title: 'Visitor to customer', note: 'Visited, used it and saved a photo come from analytics (people who accepted it); sign-ups and payments are exact, so they can be higher than the analytics steps.', steps: journey });
  if (hasGa) {
    out.push({ id: 'upgrade', title: 'Upgrade path', note: 'From hitting a limit to paying.', steps: [
      { label: 'Hit a limit', people: P(ga, 'paywall_shown'), src: 'ga' }, { label: 'Viewed plans', people: P(ga, 'view_item_list'), src: 'ga' }, { label: 'Picked a plan', people: P(ga, 'select_item'), src: 'ga' },
      { label: 'Started checkout', people: P(ga, 'begin_checkout'), src: 'ga' }, paid] });
    out.push({ id: 'install', title: 'Install as an app', note: 'Visitors who tapped Install app, then finished installing.', steps: [
      { label: 'Visited', people: P(ga, 'page_view'), src: 'ga' }, { label: 'Tapped Install app', people: P(ga, 'install_clicked'), src: 'ga' }, { label: 'Installed', people: P(ga, 'app_installed'), src: 'ga' }] });
  }
  if (hasDodo) {
    const t = dodo.totals;
    out.push({ id: 'subscribers', title: 'Customer lifecycle', note: 'Straight from Dodo.', steps: [
      { label: 'Ever paid', people: t.customers, src: 'dodo' }, { label: 'Active subscribers', people: t.activeSubs, src: 'dodo' }, { label: 'Renewed at least once', people: t.repeatCustomers, src: 'dodo' },
      { label: 'Set to cancel', people: t.cancelling, src: 'dodo' }, { label: 'Cancelled this period', people: t.churned, src: 'dodo' }] });
  }
  return out;
}

/** Share of the people who added a photo that used each feature. */
export function adoption(ga) {
  if (!ga || !ga.events) return null;
  const base = P(ga, 'photo_added'), defs = [['look_selected', 'Picked a film look'], ['adjustment_used', 'Used a slider'], ['crop_applied', 'Cropped or straightened'], ['compare_before_after', 'Compared before / after'], ['apply_look_to_all', 'Applied a look to all'], ['photo_downloaded', 'Saved a photo'], ['download_all', 'Downloaded all as ZIP']];
  return { base, items: defs.map(([n, label]) => ({ label, people: P(ga, n), pct: base ? Math.round((P(ga, n) / base) * 1000) / 10 : null })) };
}
