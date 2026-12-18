import assert from 'node:assert/strict';
import { nthWeekday, expandRule, resolveInheritance, assignToTimeline } from './cadenceflow.js';
// August 2026: Aug 1 is a Saturday, so Mondays are 3,10,17,24,31
assert.equal(nthWeekday(2026, 8, 1, 1), '2026-08-03');
assert.equal(nthWeekday(2026, 8, 1, 'last'), '2026-08-31');
assert.equal(nthWeekday(2026, 8, 1, 5), '2026-08-31');                                    // 5th Monday exists in Aug 2026
assert.deepEqual(expandRule({ mode: 'weekday', weekday: 1, ordinals: [1, 3] }, 2026, 8), ['2026-08-03', '2026-08-17']);
assert.deepEqual(expandRule({ mode: 'weekday', weekday: 3 }, 2026, 8), ['2026-08-05', '2026-08-12', '2026-08-19', '2026-08-26']);
assert.deepEqual(expandRule({ mode: 'weekday', weekday: 2, ordinals: ['last', 1] }, 2026, 8), ['2026-08-04', '2026-08-25']);
assert.deepEqual(expandRule({ mode: 'day', every: 10, anchor: '2026-08-01' }, 2026, 8), ['2026-08-01', '2026-08-11', '2026-08-21', '2026-08-31']);
assert.deepEqual(expandRule({ mode: 'day', every: 10, anchor: '2026-07-25' }, 2026, 8), ['2026-08-04', '2026-08-14', '2026-08-24']);  // anchor in a previous month
// field-day counting skips Fri/Sat: every 3 field days from Sun Aug 2 -> Aug 2, 5(Wed), 10(Mon: Thu6,Sun9,Mon10)
assert.deepEqual(expandRule({ mode: 'day', every: 3, anchor: '2026-08-02', count: 'field' }, 2026, 8).slice(0, 3), ['2026-08-02', '2026-08-05', '2026-08-10']);
assert.deepEqual(expandRule({ mode: 'day', every: 0, anchor: '2026-08-01' }, 2026, 8), []);                                          // invalid interval
const acts = [{ id: 'a', vdo: 'V1', component: 'AFS', spot: null }, { id: 'b', vdo: 'V1', component: 'AFS', spot: 'Hatbati Mosque' },
              { id: 'c', vdo: 'V1', component: 'AFS', spot: '' }, { id: 'd', vdo: 'V2', component: 'AFS', spot: null }, { id: 'e', vdo: 'V1', component: 'AFS', spot: 'School' }];
const r = resolveInheritance(acts, 'spot').map(x => `${x.id}:${x.spotSource}:${x.spotEffective}`);
assert.deepEqual(r, ['a:unset:null', 'b:overridden:Hatbati Mosque', 'c:inherited:Hatbati Mosque', 'd:unset:null', 'e:overridden:School']);
acts[1].spot = null;                                                                            // reset to default -> downstream becomes unset again
assert.equal(resolveInheritance(acts, 'spot')[2].spotSource, 'unset');
const t = assignToTimeline([{ t: 'A' }, { t: 'B' }, { t: 'C' }], ['2026-08-03', '2026-08-17']);
assert.deepEqual(t.map(x => x.date), ['2026-08-03', '2026-08-17', null]); assert.equal(t[2].scheduled, false);
console.log('CadenceFlow: all unit tests passed');
