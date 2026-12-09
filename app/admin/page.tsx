'use client';

import Image from 'next/image';
import { DEPOSIT_TIERS } from '@/lib/deposit-tiers';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { previousReportingDay, reportingDay } from '@/lib/admin-day';
import type { AdminDashboardData, AdminEntry } from '@/lib/admin-types';

const money = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR', maximumFractionDigits: 0 });
const number = new Intl.NumberFormat('en-ZA');
const dateTime = new Intl.DateTimeFormat('en-ZA', {
  timeZone: 'Africa/Johannesburg',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const dateTimeDate = new Intl.DateTimeFormat('en-ZA', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', year: 'numeric' });
const dashboardViews = [
  { id: 'overview', number: '01', label: 'Overview' },
  { id: 'traffic', number: '02', label: 'Foot traffic' },
  { id: 'inventory', number: '03', label: 'Deposit tiers' },
  { id: 'stores', number: '04', label: 'Store performance' },
  { id: 'entries', number: '05', label: 'Entries' },
] as const;
type AdminView = typeof dashboardViews[number]['id'];

function MetricCard({ label, value, detail, accent = 'dark' }: {
  label: string;
  value: string;
  detail: string;
  accent?: 'dark' | 'red' | 'green';
}) {
  return <article className={`admin-metric metric-${accent}`}><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}

function statusLabel(entry: AdminEntry) {
  if (entry.purchaseAmount === 0) return 'VISIT ONLY';
  if (entry.status === 'claimed') return 'CLAIMED';
  if (entry.status === 'revealed') return 'REVEALED';
  if (entry.status === 'selected') return 'SELECTED';
  return 'ENTERED';
}

export default function AdminPage() {
  const [day, setDay] = useState('');
  const [loadedDay, setLoadedDay] = useState('');
  const requestSequence = useRef(0);
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [storeFilter, setStoreFilter] = useState('all');
  const [tierFilter, setTierFilter] = useState('all');
  const [activeView, setActiveView] = useState<AdminView>('overview');
  const [trafficStoreFilter, setTrafficStoreFilter] = useState('all');

  const loadDashboard = useCallback(async (quiet = false) => {
    const sequence = ++requestSequence.current;
    if (!quiet) setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/dashboard' + (day ? '?date=' + encodeURIComponent(day) : ''), { cache: 'no-store' });
      const body = await response.json() as { dashboard?: AdminDashboardData; error?: string };
      if (sequence !== requestSequence.current) return;
      if (response.status === 401) {
        setNeedsLogin(true);
        setData(null);
        return;
      }
      if (!response.ok || !body.dashboard) throw new Error(body.error || 'Dashboard data could not be loaded.');
      setLoadedDay(day);
      setData(body.dashboard);
      setNeedsLogin(false);
    } catch (caught) {
      if (sequence === requestSequence.current) setError(caught instanceof Error ? caught.message : 'Dashboard data could not be loaded.');
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, [day]);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void loadDashboard(), 0);
    const timer = window.setInterval(() => void loadDashboard(true), 60_000);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(timer);
    };
  }, [loadDashboard]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSigningIn(true);
    setError('');
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error || 'Sign-in failed.');
      setPassword('');
      await loadDashboard();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Sign-in failed.');
    } finally {
      setSigningIn(false);
    }
  }

  function chooseDay(value: string) {
    if (value === day) return;
    requestSequence.current++;
    setLoading(true);
    setError('');
    setDay(value);
  }

  async function logout() {
    requestSequence.current++;
    await fetch('/api/admin/logout', { method: 'POST' });
    setData(null);
    setNeedsLogin(true);
  }

  const filteredEntries = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (data?.recentEntries || []).filter((entry) => {
      const matchesSearch = !query || [entry.firstName, entry.lastName, entry.mobile, entry.email || '', entry.claimCode || '']
        .some((value) => value.toLowerCase().includes(query));
      const matchesStore = storeFilter === 'all' || entry.store === storeFilter;
      const matchesTier = tierFilter === 'all' || entry.prizeTier === tierFilter;
      return matchesSearch && matchesStore && matchesTier;
    });
  }, [data, search, storeFilter, tierFilter]);

  if (needsLogin) {
    return (
      <main className="admin-login-shell">
        <section className="admin-login-card">
          <div className="login-brand"><Image src="/sunbet-logo.svg" alt="Sunbet" width={124} height={64} priority /></div>
          <p className="admin-kicker">CAMPAIGN CONTROL</p>
          <h1>ADMIN<br /><em>DASHBOARD.</em></h1>
          <p className="login-copy">Secure reporting for the Sunbet Scratch &amp; Win campaign.</p>
          <form onSubmit={login}>
            <label htmlFor="admin-password">ADMIN PASSWORD</label>
            <input id="admin-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required minLength={12} placeholder="Enter your password" />
            {error && <p className="admin-error" role="alert">{error}</p>}
            <button type="submit" disabled={signingIn}>{signingIn ? 'SIGNING IN…' : 'OPEN DASHBOARD'} <span>→</span></button>
          </form>
          <small>Authorised campaign staff only. Sessions expire after 8 hours.</small>
        </section>
      </main>
    );
  }

  if (loading && !data) return <main className="admin-loading"><span>Sunbet</span><p>Loading campaign intelligence…</p></main>;

  if (!data) {
    return <main className="admin-login-shell"><section className="admin-login-card"><h1>CAN&apos;T LOAD.</h1><p className="admin-error">{error}</p><button onClick={() => void loadDashboard()} type="button">TRY AGAIN <span>→</span></button></section></main>;
  }

  const today = reportingDay();
  const yesterday = previousReportingDay(today);
  const matchesDay = loadedDay === day;
  const dateLabel = day ? dateTimeDate.format(new Date(day + 'T12:00:00Z')) : 'All dates';
  const chartPeriod = day ? dateLabel : 'LAST 14 DAYS';
  const exportHref = '/api/admin/export' + (day ? '?date=' + encodeURIComponent(day) : '');

  const maxDaily = Math.max(1, ...data.dailyEntries.map((day) => day.entries));
  const trafficStores = data.footTraffic || [];
  const selectedTrafficStore = trafficStores.find((store) => store.name === trafficStoreFilter);
  const trafficDays = selectedTrafficStore?.dailyEntries || data.dailyEntries;
  const maxTrafficDaily = Math.max(1, ...trafficDays.map((day) => day.entries));
  const leadingTrafficStore = trafficStores[0];
  const averageStoreTraffic = trafficStores.length
    ? data.summary.totalEntries / trafficStores.length
    : 0;

  return (
    <main className="admin-shell">
      <aside className="admin-sidebar">
        <Image src="/sunbet-logo.svg" alt="Sunbet" width={124} height={64} priority />
        <div className="admin-side-title"><span>SCRATCH &amp; WIN</span><b>CAMPAIGN<br />CONTROL</b></div>
        <nav aria-label="Dashboard tabs">
          {dashboardViews.map((view) => <button type="button" key={view.id} onClick={() => setActiveView(view.id)} className={matchesDay && activeView === view.id ? 'active' : ''}><i>{view.number}</i> {view.label}</button>)}
        </nav>
        <div className="admin-sidebar-foot"><span className={`campaign-status status-${data.campaign.status}`}>{data.campaign.status}</span><small>Live data · refreshes every minute</small></div>
      </aside>

      <div className="admin-content">
        <header className="admin-topbar">
          <div><p className="admin-kicker">Sunbet · IN-STORE PROMOTION</p><h1>{data.campaign.name}</h1><span>Campaign performance and deposit tiers</span></div>
          <div className="admin-actions"><button className="refresh-button" onClick={() => void loadDashboard()} disabled={loading} type="button">{loading ? 'REFRESHING…' : '↻ REFRESH'}</button>{matchesDay && <a className="export-button" href={exportHref}>EXPORT CSV ↓</a>}<button className="logout-button" onClick={logout} type="button">LOG OUT</button></div>
        </header>

        <nav className="admin-tab-strip" aria-label="Dashboard tabs">
          {dashboardViews.map((view) => <button type="button" key={view.id} onClick={() => setActiveView(view.id)} className={matchesDay && activeView === view.id ? 'active' : ''}>{view.label}</button>)}
        </nav>

        <div className="admin-date-filter">
          <div><strong>Reporting date</strong><small>South African time</small></div>
          <div className="admin-date-presets" role="group" aria-label="Reporting date shortcuts">
            {[[today, 'Today'], [yesterday, 'Yesterday'], ['', 'All dates']].map(([value, label]) =>
              <button key={label} type="button" aria-pressed={day === value} onClick={() => chooseDay(value)}>{label}</button>
            )}
          </div>
          <label htmlFor="reporting-day"><span>Choose date</span>
            <input id="reporting-day" type="date" value={day} max={today} onChange={(event) => chooseDay(event.target.value)} />
          </label>
        </div>
        {!matchesDay && loading && <p className="traffic-definition" role="status">Loading performance for {dateLabel}…</p>}

        {error && <p className="admin-banner-error" role="alert">{error}</p>}

        {matchesDay && activeView === 'overview' && <section className="admin-section" id="overview">
          <div className="section-heading"><div><p>01 / OVERVIEW</p><h2>CAMPAIGN AT A GLANCE</h2></div><span>Updated {dateTime.format(new Date(data.generatedAt))}</span></div>
          <div className="metric-grid">
            <MetricCard label="TOTAL ENTRIES" value={number.format(data.summary.totalEntries)} detail={day ? dateLabel : `${number.format(data.summary.entriesToday)} entered today`} accent="red" />
            <MetricCard label="UNIQUE CUSTOMERS" value={number.format(data.summary.uniqueCustomers)} detail={`${number.format(data.summary.revealed)} prizes revealed`} />
            <MetricCard label="DEPOSIT VALUE" value={money.format(data.summary.purchaseValue)} detail={`${money.format(data.summary.averagePurchase)} average deposit`} />
            <MetricCard label="PRIZES CLAIMED" value={number.format(data.summary.claimed)} detail={`${data.summary.claimRate}% of revealed prizes`} accent="green" />
          </div>
          <div className="overview-grid">
            <article className="admin-panel activity-panel">
              <div className="panel-title"><div><p>{chartPeriod}</p><h3>ENTRY ACTIVITY</h3></div><b>{number.format(data.summary.totalEntries)}</b></div>
              <div className="activity-chart" aria-label={day ? `Entries on ${dateLabel}` : "Entries over the last 14 days"}>
                {data.dailyEntries.map((day) => <div className="chart-day" key={day.date} title={`${day.date}: ${day.entries} entries`}><span style={{ height: `${Math.max(5, day.entries / maxDaily * 100)}%` }}><i>{day.entries || ''}</i></span><small>{new Date(`${day.date}T12:00:00`).toLocaleDateString('en-ZA', { day: '2-digit', month: 'short' })}</small></div>)}
              </div>
            </article>
            <article className="admin-panel funnel-panel">
              <div className="panel-title"><div><p>PLAY JOURNEY</p><h3>CONVERSION</h3></div></div>
              {[['Entries', data.summary.totalEntries], ['Cards picked', data.summary.selected], ['Prizes revealed', data.summary.revealed], ['Prizes claimed', data.summary.claimed]].map(([label, value], index) => {
                const amount = Number(value);
                const percentage = data.summary.totalEntries ? Math.round(amount / data.summary.totalEntries * 100) : 0;
                return <div className="funnel-row" key={String(label)}><span><i>0{index + 1}</i>{label}</span><b>{number.format(amount)}</b><div><em style={{ width: `${percentage}%` }} /></div><small>{percentage}%</small></div>;
              })}
            </article>
          </div>
        </section>}

        {matchesDay && activeView === 'traffic' && <section className="admin-section foot-traffic-section" id="traffic">
          <div className="section-heading"><div><p>02 / STORE VISITS</p><h2>FOOT TRAFFIC</h2></div><span>Captured through completed kiosk entries</span></div>
          <p className="traffic-definition"><b>MEASUREMENT NOTE</b> Foot traffic in this dashboard means customers who completed a valid kiosk entry. It does not include shoppers who entered the store without participating.</p>
          <div className="metric-grid traffic-metrics">
            <MetricCard label="CAPTURED VISITS" value={number.format(data.summary.totalEntries)} detail="Valid campaign entries" accent="red" />
            {!day && <MetricCard label="VISITS TODAY" value={number.format(data.summary.entriesToday)} detail="Johannesburg local time" />}
            <MetricCard label="LEADING STORE" value={leadingTrafficStore?.name || '—'} detail={leadingTrafficStore ? `${number.format(leadingTrafficStore.totalEntries)} captured visits` : 'No visits recorded'} />
            <MetricCard label="AVERAGE PER STORE" value={number.format(Math.round(averageStoreTraffic))} detail={`${trafficStores.length} participating stores`} accent="green" />
          </div>
          <div className="traffic-grid">
            <article className="admin-panel traffic-chart-panel">
              <div className="panel-title traffic-panel-title"><div><p>{chartPeriod}</p><h3>VISIT TREND</h3></div><label><span>STORE</span><select value={trafficStoreFilter} onChange={(event) => setTrafficStoreFilter(event.target.value)}><option value="all">All stores</option>{trafficStores.map((store) => <option key={store.name} value={store.name}>{store.name}</option>)}</select></label></div>
              <div className="traffic-chart" aria-label={`Captured visits for ${trafficStoreFilter === 'all' ? 'all stores' : trafficStoreFilter} · ${chartPeriod}`}>
                {trafficDays.map((day) => <div className="traffic-chart-day" key={day.date} title={`${day.date}: ${day.entries} captured visits`}><span style={{ height: `${Math.max(5, day.entries / maxTrafficDaily * 100)}%` }}><i>{day.entries || ''}</i></span><small>{new Date(`${day.date}T12:00:00`).toLocaleDateString('en-ZA', { day: '2-digit', month: 'short' })}</small></div>)}
              </div>
            </article>
            <article className="admin-panel traffic-share-panel">
              <div className="panel-title"><div><p>STORE MIX</p><h3>TRAFFIC SHARE</h3></div></div>
              <div className="traffic-share-list">
                {trafficStores.map((store, index) => <div className="traffic-share-row" key={store.name}><div><span><i>0{index + 1}</i>{store.name}</span><b>{store.trafficShare}%</b></div><div><em style={{ width: `${store.trafficShare}%` }} /></div><small>{number.format(store.totalEntries)} visits</small></div>)}
                {!trafficStores.length && <div className="empty-traffic">No store traffic has been recorded yet.</div>}
              </div>
            </article>
          </div>
          <article className="admin-panel table-panel traffic-table-panel">
            <table className="traffic-table"><thead><tr><th>STORE</th><th>TOTAL VISITS</th>{!day && <><th>TODAY</th><th>LAST 7 DAYS</th></>}<th>TRAFFIC SHARE</th><th>AVG. DEPOSIT</th><th>DEPOSIT VALUE</th></tr></thead><tbody>{trafficStores.map((store, index) => <tr key={store.name}><td><i>0{index + 1}</i><b>{store.name}</b></td><td><strong>{number.format(store.totalEntries)}</strong></td>{!day && <><td>{number.format(store.entriesToday)}</td><td>{number.format(store.entriesLast7Days)}</td></>}<td><span className="traffic-share-pill">{store.trafficShare}%</span></td><td>{money.format(store.averagePurchase)}</td><td>{money.format(store.purchaseValue)}</td></tr>)}</tbody></table>
            {!trafficStores.length && <div className="empty-traffic">No captured visits are available yet.</div>}
          </article>
        </section>}

        {matchesDay && activeView === 'inventory' && <section className="admin-section" id="inventory">
          <div className="section-heading"><div><p>03 / RESULTS</p><h2>DEPOSIT TIERS</h2></div></div>
          <div className="inventory-grid">
            {DEPOSIT_TIERS.map(({ tier, range, outcome }) => {
              const awarded = data.prizeTiers.find((result) => result.tier === tier)?.awardedQuantity ?? 0;
              return (
                <article className={`inventory-card tier-${tier}`} key={tier}>
                  <div className="inventory-head"><span>{tier} tier</span><b>{range}</b></div>
                  <h3>{outcome}</h3>
                  <div className="inventory-stat"><span>Cards assigned</span><b>{number.format(awarded)}</b></div>
                </article>
              );
            })}
          </div>
        </section>}

        {matchesDay && activeView === 'stores' && <section className="admin-section" id="stores">
          <div className="section-heading"><div><p>04 / LOCATIONS</p><h2>STORE PERFORMANCE</h2></div><span>{data.stores.filter((store) => store.active).length} participating stores</span></div>
          <article className="admin-panel table-panel">
            <table className="store-table"><thead><tr><th>STORE</th><th>ENTRIES</th><th>DEPOSIT VALUE</th><th>GOLD</th><th>SILVER</th><th>BRONZE</th><th>STATUS</th></tr></thead><tbody>{data.stores.map((store, index) => <tr key={store.name}><td><i>0{index + 1}</i><b>{store.name}</b></td><td>{number.format(store.entries)}</td><td>{money.format(store.purchaseValue)}</td><td><span className="tier-dot gold" />{store.gold}</td><td><span className="tier-dot silver" />{store.silver}</td><td><span className="tier-dot bronze" />{store.bronze}</td><td><span className={store.active ? 'store-live' : 'store-off'}>{store.active ? 'LIVE' : 'INACTIVE'}</span></td></tr>)}</tbody></table>
          </article>
        </section>}

        {matchesDay && activeView === 'entries' && <section className="admin-section entries-section" id="entries">
          <div className="section-heading"><div><p>05 / CUSTOMER REGISTER</p><h2>RECENT ENTRIES &amp; WINNERS</h2></div><span>Showing {filteredEntries.length} of {day ? data.summary.totalEntries : data.recentEntries.length} {day ? "entries on this date" : "recent entries"}</span></div>
          <div className="entry-tools"><label><span>SEARCH</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, mobile or claim code" /></label><label><span>STORE</span><select value={storeFilter} onChange={(event) => setStoreFilter(event.target.value)}><option value="all">All stores</option>{data.stores.map((store) => <option key={store.name}>{store.name}</option>)}</select></label><label><span>TIER</span><select value={tierFilter} onChange={(event) => setTierFilter(event.target.value)}><option value="all">All tiers</option><option value="gold">Gold</option><option value="silver">Silver</option><option value="bronze">Bronze</option></select></label></div>
          <article className="admin-panel table-panel entry-table-wrap">
            <table className="entry-table"><thead><tr><th>CUSTOMER</th><th>CONTACT</th><th>STORE</th><th>DEPOSIT</th><th>RESULT</th><th>CLAIM CODE</th><th>STATUS</th><th>ENTERED</th></tr></thead><tbody>{filteredEntries.map((entry) => <tr key={entry.id}><td><b>{entry.firstName} {entry.lastName}</b></td><td><span>{entry.mobile}</span><small>{entry.email || 'No email'}</small></td><td>{entry.store}</td><td>{money.format(entry.purchaseAmount)}</td><td><span className={`entry-tier tier-${entry.prizeTier || 'pending'}`}>{entry.prizeTier || (entry.purchaseAmount === 0 ? 'NO TIER' : 'PENDING')}</span><small>{entry.prizeName || (entry.purchaseAmount === 0 ? 'No prize' : 'Card not selected')}</small></td><td><code>{entry.claimCode || '—'}</code></td><td><span className={`entry-status status-${entry.status}`}>{statusLabel(entry)}</span></td><td>{dateTime.format(new Date(entry.createdAt))}</td></tr>)}</tbody></table>
            {!filteredEntries.length && <div className="empty-entries">No entries match the selected filters.</div>}
          </article>
          <p className="privacy-note"><span>●</span> Customer information is restricted to authorised campaign staff. Use the CSV export only for approved campaign reporting.</p>
        </section>}
      </div>
    </main>
  );
}
