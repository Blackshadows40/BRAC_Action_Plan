/**
 * CadenceFlow™ — Smart VDO & Component Scheduling Engine. Pure functions, no DOM, no network.
 * @typedef {{mode:'weekday', weekday:number, ordinals?:(1|2|3|4|'last')[]}} WeekdayRule  weekday 0=Sun..6=Sat; no ordinals = every such weekday
 * @typedef {{mode:'day', every:number, anchor:string, count?:'calendar'|'field', fieldDays?:number[]}} DayRule  anchor 'YYYY-MM-DD'
 * @typedef {{id:string, vdo?:string, component?:string, spot?:string|null, schedule?:WeekdayRule|DayRule|null}} Activity
 */
export const COMPONENTS = ['GE&WE', 'AFS', 'UPG', 'Education', 'SDP', 'Health', 'WASH'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const utc = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** All dates in a month (month 1-12) falling on `weekday`. */
export function weekdayDates(year, month, weekday) {
  const out = [];
  for (let d = 1; d <= daysIn(year, month); d++) if (new Date(Date.UTC(year, month - 1, d)).getUTCDay() === weekday) out.push(`${year}-${pad(month)}-${pad(d)}`);
  return out;
}
/** nth (1-4) or 'last' weekday of a month, e.g. 3rd Wednesday. Null if it does not exist. */
export function nthWeekday(year, month, weekday, nth) {
  const l = weekdayDates(year, month, weekday);
  return nth === 'last' ? l.at(-1) ?? null : l[nth - 1] ?? null;
}
/** Expand a repeat rule into the sorted dates it hits inside one month. */
export function expandRule(rule, year, month) {
  if (!rule) return [];
  const first = `${year}-${pad(month)}-01`, last = `${year}-${pad(month)}-${pad(daysIn(year, month))}`;
  if (rule.mode === 'weekday') {
    const all = weekdayDates(year, month, rule.weekday);
    return rule.ordinals?.length ? [...new Set(rule.ordinals.map(o => nthWeekday(year, month, rule.weekday, o)).filter(Boolean))].sort() : all;
  }
  if (rule.mode === 'day') {
    const n = Math.floor(rule.every);
    if (!(n >= 1) || !rule.anchor) return [];
    const field = rule.count === 'field', fd = new Set(rule.fieldDays ?? [0, 1, 2, 3, 4]);
    const out = []; let cur = utc(rule.anchor), seen = 0;
    if (field) while (!fd.has(cur.getUTCDay())) cur.setUTCDate(cur.getUTCDate() + 1);   // anchor must itself be a field day
    for (let guard = 0; guard < 4000 && iso(cur) <= last; guard++) {
      if (iso(cur) >= first) out.push(iso(cur));
      if (!field) cur.setUTCDate(cur.getUTCDate() + n);
      else { let step = 0; while (step < n) { cur.setUTCDate(cur.getUTCDate() + 1); if (fd.has(cur.getUTCDay())) step++; } }
    }
    return out;
  }
  return [];
}
/**
 * Inheritance: for each (vdo, component) group in order, an unset field takes the nearest previous value.
 * Returns each activity with its effective value and source: 'overridden' (own value) | 'inherited' | 'unset'.
 * "Reset to CadenceFlow default" = set the field back to null/undefined, then resolve again.
 */
export function resolveInheritance(activities, field = 'spot') {
  const last = new Map();
  return activities.map(a => {
    const key = `${a.vdo ?? ''}|${a.component ?? ''}`, own = a[field], has = own !== null && own !== undefined && own !== '';
    if (has) { last.set(key, own); return { ...a, [`${field}Effective`]: own, [`${field}Source`]: 'overridden' }; }
    return last.has(key) ? { ...a, [`${field}Effective`]: last.get(key), [`${field}Source`]: 'inherited' }
                         : { ...a, [`${field}Effective`]: null, [`${field}Source`]: 'unset' };
  });
}
/** Spread rows (topics/sessions) over cadence dates, in order. Rows beyond the last date stay unscheduled. */
export function assignToTimeline(rows, dates) {
  return rows.map((r, i) => ({ ...r, date: dates[i] ?? null, scheduled: i < dates.length }));
}
if (typeof window !== 'undefined') window.CadenceFlow = { COMPONENTS, WEEKDAYS, weekdayDates, nthWeekday, expandRule, resolveInheritance, assignToTimeline };
