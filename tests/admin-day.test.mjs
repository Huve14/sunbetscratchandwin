import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportingDay, previousReportingDay, validReportingDay, summarizeAdminDay } from '../lib/admin-day.ts';

const entry = (id, createdAt, store, mobile, times = {}) => ({ id,createdAt,store,mobile,purchaseAmount:100,...times });
const data = {
  generatedAt: '2026-12-09T07:00:00Z', summary:{totalEntries:4}, dailyEntries:[],
  stores:[{name:'Cornubia',active:true},{name:'Southgate Mall',active:true}], prizeTiers:[{tier:'bronze'}],
  recentEntries:[
    entry(1,'2026-12-09T22:00:00Z','Cornubia','001'),
    entry(2,'2026-12-09T21:59:59Z','Cornubia','001',{prizeTier:'bronze',selectedAt:'2026-12-10T00:00:00Z', revealedAt:'2026-12-10T00:00:01Z'}),
    entry(3,'2026-12-08T22:00:00Z','Southgate Mall','001'),
    entry(4,'2026-12-08T21:59:59Z','Southgate Mall','002'),
  ],
};

test('Johannesburg midnight, invalid dates and yesterday across a year boundary', () => {
  assert.equal(reportingDay('2026-12-08T22:00:00Z'),'2026-12-09');
  assert.equal(reportingDay('2026-12-08T21:59:59Z'),'2026-12-08');
  assert.equal(previousReportingDay('2027-01-01'),'2026-12-31');
  assert.equal(validReportingDay('2026-02-30'),false);
  assert.equal(validReportingDay('2026-12-09'),true);
});

test('totals, tiers, stores, traffic and CSV cohort agree on a selected date', () => {
  const out=summarizeAdminDay(data,'2026-12-09');
  assert.deepEqual(out.recentEntries.map(e=>e.id),[2,3]);
  assert.deepEqual(summarizeAdminDay(data,'2026-12-09',true).recentEntries,out.recentEntries);
  assert.equal(out.summary.totalEntries,2);
  assert.equal(out.summary.uniqueCustomers,1);
  assert.equal(out.summary.purchaseValue,200);
  assert.equal(out.summary.revealed,1);
  assert.equal(out.prizeTiers[0].awardedQuantity,1);
  assert.deepEqual(out.stores.map(s=>s.entries),[1,1]);
  assert.deepEqual(out.footTraffic.map(s=>s.trafficShare),[50,50]);
  assert.equal(out.dailyEntries[0].entries,2);
});

test('historical and empty dates return correct values, incomplete historical dates fail closed', () => {
  assert.equal(summarizeAdminDay(data,'2026-12-08').summary.entriesToday,0);
  assert.equal(summarizeAdminDay(data,'2026-12-07').summary.totalEntries,0);
  assert.throws(()=>summarizeAdminDay({...data, summary:{totalEntries:5001}},'2026-12-08'), /reporting window/);
  assert.equal(summarizeAdminDay({...data, summary:{totalEntries:5001}},'2026-12-09').summary.totalEntries,2);
});

test('dashboard entries may be capped but CSV uses the full daily cohort', () => {
  const recentEntries=Array.from({length:101},(_,i)=>entry(i,'2026-12-09T10:00:00Z','Cornubia',String(i)));
  const snapshot={...data,recentEntries,summary:{totalEntries:101}};
  assert.equal(summarizeAdminDay(snapshot,'2026-12-09').recentEntries.length,100);
  assert.equal(summarizeAdminDay(snapshot,'2026-12-09',true).recentEntries.length,101);
});
