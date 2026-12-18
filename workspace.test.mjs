import assert from 'node:assert/strict';
import { calcAge, isYouth, parseDob, normWealth, normType, validNid, validMobile, normalizeMembers, attendanceStats, MEMBER_HEADERS } from './workspace.js';
const T = new Date(2026, 11, 18);                                                    // 18 Dec 2026
assert.equal(calcAge('2000-12-18', T), 26); assert.equal(calcAge('2000-12-19', T), 25);   // birthday not yet reached
assert.equal(calcAge('2999-01-01', T), null);
assert.equal(isYouth('2008-12-18', T), true);  assert.equal(isYouth('2008-12-19', T), false);  // exactly 18 -> youth, 17y364d -> not
assert.equal(isYouth('1991-12-19', T), true);  assert.equal(isYouth('1991-12-18', T), false);  // 34 -> youth, exactly 35 -> not
assert.equal(isYouth('', T), false);
assert.equal(parseDob('15/03/2000'), '2000-03-15'); assert.equal(parseDob('2000-3-5'), '2000-03-05'); assert.equal(parseDob(36526), '2000-01-01'); assert.equal(parseDob('garbage'), '');
assert.equal(normWealth('ultra poor'), 'Ultra Poor'); assert.equal(normWealth('POOR'), 'Poor'); assert.equal(normWealth('sufficient'), 'Sufficient'); assert.equal(normWealth(''), ''); assert.equal(normWealth('rich'), null);
assert.equal(normType(''), 'General'); assert.equal(normType('vdo leader'), 'VDO Leader'); assert.equal(normType('VDO Secretary'), 'VDO Secretary');
assert.equal(normType('vdo sadasya sachib'), 'VDO Sadasya Sachib'); assert.equal(normType('VDO Accountant'), 'VDO Accountant'); assert.equal(normType('boss'), null);
assert.ok(validNid('1234567890') && validNid('1234567890123') && validNid('12345678901234567') && validNid('') && !validNid('12345'));
assert.ok(validMobile('01712345678') && validMobile('+8801712345678') && !validMobile('0212345678'));
const rows = normalizeMembers([MEMBER_HEADERS, ['Hatbati VDO', 'Salma Begum', '1234567890', '2000-03-15', '01711111111', 'Yes', 'Karim', '9876543210', '01822222222', 'PRA-7', 'HH-9', 'Ultra Poor', 'VDO Leader']]);
assert.equal(rows[0].guardian_nid, '9876543210'); assert.equal(rows[0].nid, '1234567890'); assert.equal(rows[0].guardian_phone, '01822222222'); assert.equal(rows[0].phone, '01711111111');
assert.equal(rows[0].pra_number, 'PRA-7'); assert.equal(rows[0].household_number, 'HH-9'); assert.equal(rows[0].member_type, 'VDO Leader'); assert.equal(rows[0].problem, '');   // export file re-imports cleanly
const both = normalizeMembers([MEMBER_HEADERS, ['V', 'A', '', '', '', '', '', '', '', '', '', '', ''], ['V', 'A', '', '', '', '', '', '', '', '', '', '', '']]); assert.equal(both[1].problem, 'Duplicate');
assert.equal(normalizeMembers([['VDO', 'Member Name', 'Sachchalatar Dhoron'], ['V', 'B', 'rich']])[0].problem, 'Unknown Sachchalatar Dhoron');
const att = [{ activity_id: 'a', member_id: 'm1', session_date: '2026-08-03', status: 'present' }, { activity_id: 'a', member_id: 'm2', session_date: '2026-08-03', status: 'absent' },
  { activity_id: 'a', member_id: 'm1', session_date: '2026-08-17', status: 'present' }, { activity_id: 'b', member_id: 'm1', session_date: '2026-08-04', status: 'present' }];
assert.deepEqual(attendanceStats(att, 'a'), { held: 2, per: { m1: 2 } });
console.log('Workspace unit tests passed');
