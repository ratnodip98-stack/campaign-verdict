const assert = require('assert');
const E = require('./engine.js');

const base = { name: 't', days: 14, spend: 1000, other: 0, impressions: 100000, clicks: 2000, leads: 400, qualified: '', sales: 100, revenue: 4000, margin: 40 };
const run = (o, s) => E.analyse(Object.assign({}, base, o), s, null);
let n = 0;
const t = (label, fn) => { fn(); n++; console.log('ok  ' + label); };

t('Scale: proven and well above break-even', () => {
  const r = run({});
  assert.strictEqual(r.verdict, 'Scale');
  assert.ok(Math.abs(r.metrics.breakEvenRoas - 2.5) < 1e-9);
  assert.strictEqual(r.confidence, 'High');
});
t('Continue: proven but thin', () => {
  const r = run({ sales: 200, revenue: 3000 });
  assert.strictEqual(r.verdict, 'Continue');
});
t('Hold: band straddles break-even, and says how many more sales', () => {
  const r = run({ spend: 500, sales: 12, revenue: 2400 });
  assert.strictEqual(r.verdict, 'Hold');
  assert.ok(r.needMore && r.needMore.sales >= 1);
  assert.ok(/leaning profitable/.test(r.headline));
});
t('Fix: proven loss but above kill ratio', () => {
  const r = run({ sales: 60, revenue: 1500 });
  assert.strictEqual(r.verdict, 'Fix');
});
t('Kill: proven loss far below break-even', () => {
  const r = run({ sales: 80, revenue: 1000 });
  assert.strictEqual(r.verdict, 'Kill');
});
t('Hold: too early overrides everything', () => {
  const r = run({ days: 3 });
  assert.strictEqual(r.verdict, 'Hold');
  assert.ok(/Too early/.test(r.headline));
});
t('Fix: clicks but no leads', () => {
  const r = run({ sales: 0, revenue: 0, leads: 0, clicks: 200 });
  assert.strictEqual(r.verdict, 'Fix');
});
t('Fix: leads but none qualified', () => {
  const r = run({ sales: 0, revenue: 0, leads: 40, qualified: 0 });
  assert.strictEqual(r.verdict, 'Fix');
});
t('Hold: zero sales but pipeline exists', () => {
  const r = run({ sales: 0, revenue: 0, leads: 5 });
  assert.strictEqual(r.verdict, 'Hold');
});
t('Kill: stop-loss with zero sales', () => {
  const r = run({ sales: 0, revenue: 0, leads: 5 }, { stopLoss: 800 });
  assert.strictEqual(r.verdict, 'Kill');
});
t('Incomplete: missing margin', () => {
  assert.strictEqual(run({ margin: '' }).verdict, 'Incomplete');
  assert.strictEqual(run({ margin: 120 }).verdict, 'Incomplete');
});
t('Other costs lower all-in ROAS', () => {
  const a = run({}), b = run({ other: 500 });
  assert.ok(b.metrics.roas < a.metrics.roas);
});
t('Too close to call near break-even', () => {
  const r = run({ sales: 100, revenue: 2500 }); // roas 2.5 = break-even exactly
  assert.strictEqual(r.verdict, 'Hold');
  assert.ok(/Too close/.test(r.headline));
});
t('Band logic is consistent with needed-sales maths', () => {
  const r = run({ spend: 500, sales: 12, revenue: 2400 });
  const target = 12 + r.needMore.sales;
  const roas = r.metrics.roas, be = r.metrics.breakEvenRoas;
  const low = roas * (1 - 1.96 / Math.sqrt(target));
  assert.ok(low >= be - 1e-9, 'at the needed sample the low end clears break-even');
});
t('Funnel leak finder flags the worst stage vs own median', () => {
  const mk = (name, leads) => Object.assign({}, base, { name, leads, sales: 100, revenue: 4000 });
  const all = [mk('a', 400), mk('b', 420), mk('c', 390), mk('leaky', 80)];
  const out = E.analyseAll(all, {});
  const leaky = out.results[3];
  assert.ok(leaky.leaks.length > 0);
  assert.strictEqual(leaky.leaks[0].key, 'c2l');
  assert.strictEqual(out.results[0].leaks.length, 0);
});
t('No benchmark with fewer than 3 campaigns', () => {
  const out = E.analyseAll([base, base], {});
  assert.ok(Object.values(out.bench).every(v => v === null));
});
t('CSV import maps common export headers', () => {
  const csv = 'Campaign name,Amount spent (USD),Impressions,Link clicks,Conversations started,Purchases,Purchase value\nPromo A,1200,50000,900,150,30,5400\n"Promo, B",800,40000,700,90,12,2000';
  const p = E.parseCSV(csv);
  assert.strictEqual(p.rows.length, 2);
  assert.strictEqual(p.rows[0].spend, '1200');
  assert.strictEqual(p.rows[0].leads, '150');
  assert.strictEqual(p.rows[1].name, 'Promo, B');
  assert.strictEqual(p.rows[1].revenue, '2000');
});
console.log('\n' + n + ' tests passed');
t('Blank days asks for days instead of judging', () => {
  const r = run({ days: '' });
  assert.strictEqual(r.verdict, 'Hold');
  assert.ok(/days/.test(r.headline));
});
console.log('(extra) blank-days test passed');
