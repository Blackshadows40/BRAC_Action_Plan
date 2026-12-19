import assert from 'node:assert/strict';
import { bnDigits, cleanNid, cleanPhone, matchVdo, parseRegisterSheet, membersFromSheets, ageGroup, monthlyReport, calcAge, isYouth, parseDob, normWealth, normType, validNid, validMobile, normalizeMembers, attendanceStats, MEMBER_HEADERS } from './workspace.js';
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
const rows = normalizeMembers([MEMBER_HEADERS, ['Hatbati VDO', 'Salma Begum', '1234567890', '2000-03-15', '01711111111', 'Yes', 'Youth', 'Karim', '9876543210', '01822222222', 'PRA-7', 'HH-9', 'Ultra Poor', 'VDO Leader']]);
assert.equal(rows[0].guardian_nid, '9876543210'); assert.equal(rows[0].nid, '1234567890'); assert.equal(rows[0].guardian_phone, '01822222222'); assert.equal(rows[0].phone, '01711111111');
assert.equal(rows[0].pra_number, 'PRA-7'); assert.equal(rows[0].household_number, 'HH-9'); assert.equal(rows[0].member_type, 'VDO Leader'); assert.equal(rows[0].problem, '');   // export file re-imports cleanly
// only member name + NID are mandatory
const mk = (o) => { const r = Array(MEMBER_HEADERS.length).fill(''); Object.entries(o).forEach(([k, v]) => r[MEMBER_HEADERS.indexOf(k)] = v); return r; };
const imp = normalizeMembers([MEMBER_HEADERS, mk({ 'Member Name': 'A', 'Member NID': '1234567890' }), mk({ 'Member Name': 'B' }), mk({ 'Member NID': '1234567891' }), mk({ 'Member Name': 'C', 'Member NID': '1234567890' }), mk({ 'Member Name': 'D', 'Member NID': '1234567892', 'Sachchalatar Dhoron': 'rich', 'Mobile Number': '123' })]);
assert.deepEqual(imp.map(r => r.action + ':' + r.problem), ['new:', 'skip:Missing NID', 'skip:Missing name', 'skip:Duplicate NID in file', 'new:']);   // VDO, DOB, mobile etc. all optional
assert.match(imp[4].warn, /unknown Sachchalatar Dhoron ignored/); assert.match(imp[4].warn, /NID has 10 digits|mobile looks wrong/); assert.equal(imp[4].wealth_category, '');
assert.equal(imp[0].vdo, '');                                                                                          // no VDO is fine
const upd = normalizeMembers([MEMBER_HEADERS, mk({ 'Member Name': 'A', 'Member NID': '1234567890' })], [{ id: 'x1', nid: '1234567890' }]);
assert.equal(upd[0].action, 'update'); assert.equal(upd[0].existingId, 'x1');                                           // same NID -> update, not duplicate
assert.equal(bnDigits('০১৭১২৩'), '017123'); assert.equal(cleanNid(' ১২৩৪ 5678-90 '), '1234567890'); assert.equal(cleanNid(1234567890123), '1234567890123');
assert.equal(cleanPhone('01711-111111'), '01711111111'); assert.equal(cleanPhone('+8801711111111'), '01711111111'); assert.equal(cleanPhone('1711111111'), '01711111111'); assert.equal(cleanPhone(''), '');
assert.equal(matchVdo('Bunarabad Uttar Para', ['Gawghara Modha Para', 'Bunarabad Uttorpara']), 'Bunarabad Uttorpara');
assert.equal(matchVdo('Gaowghara Modha Para', ['Gawghara Modha Para']), 'Gawghara Modha Para');
assert.equal(matchVdo('Sukhdara Purba Para', ['Sukhadara Modhapara', 'Gaoghara Purba Para']), 'Sukhdara Purba Para');     // different VDOs are NOT merged
// BRAC VDO register sheet (Bangla headers, ticks for wealth, total row)
const sheet = [['ব্র্যাক'], ['গ্রাম উন্নয়ন সংগঠনের নাম: X'], [], [], [], ['ক্রমিক নং', 'সদস্যের নাম', 'পিতা/স্বামীর নাম', 'জাতীয় পরিচয় পত্র নম্বর', 'স্বচ্ছলতার অবস্থা (টিক দিন)', '', '', '', 'মোবাইল নম্বর', 'খানা নম্বর', 'পি আর এ নম্বর', 'স্বাক্ষর'],
  ['', '', '', '', 'নিঃস্ব/অতিদরিদ্র', 'গরীব', 'নিম্নবিত্ত', 'প্রতিবন্ধী ব্যক্তি', '', '', '', ''],
  ['1', 'অঞ্জনা শীল', 'শ্যামাপদ শীল', '১২৩৪৫৬৭৮৯০১২৩', '✓', '-', '-', '-', '01711-111111', 'H1', 'P1', ''], ['2', 'ভবানী দাস', 'নিতাই দাস', '1234567890', '-', '✓', '-', '-', '', '', '', ''],
  ['3', 'কমলা', 'প্রফুল্ল', '1234567891', '-', '-', '✓', '-', '', '', '', ''], ['4', 'সুমি', 'রতন', '1234567892', '-', '-', '-', '-', '', '', '', ''], ['মোট (Total)', '', '', '4', '1', '1', '1', '0', '', '', '', '']];
const reg = parseRegisterSheet(sheet); assert.equal(reg.length, 4);                                                    // total row skipped
assert.deepEqual(reg.map(r => r.wealth_category), ['Ultra Poor', 'Poor', 'Sufficient', '']);
const fromReg = membersFromSheets([{ name: 'Gaowghara Modha Para', matrix: sheet }, { name: 'Summary', matrix: [['x']] }], [], ['Gawghara Modha Para']);
assert.equal(fromReg.length, 4); assert.equal(fromReg[0].vdo, 'Gawghara Modha Para'); assert.equal(fromReg[0].nid, '1234567890123'); assert.equal(fromReg[0].phone, '01711111111'); assert.equal(fromReg[0].guardian_name, 'শ্যামাপদ শীল'); assert.equal(fromReg[0].household_number, 'H1');
assert.ok(fromReg.every(r => r.action === 'new'));
const att = [{ activity_id: 'a', member_id: 'm1', session_date: '2026-08-03', status: 'present' }, { activity_id: 'a', member_id: 'm2', session_date: '2026-08-03', status: 'absent' },
  { activity_id: 'a', member_id: 'm1', session_date: '2026-08-17', status: 'present' }, { activity_id: 'b', member_id: 'm1', session_date: '2026-08-04', status: 'present' }];
assert.deepEqual(attendanceStats(att, 'a'), { held: 2, per: { m1: 2 } });
// age groups: Youth 18-34, Middle age 35-41, Older 42+
assert.equal(ageGroup('2009-12-18', T), 'Under 18');  assert.equal(ageGroup('2008-12-18', T), 'Youth');  assert.equal(ageGroup('1992-12-18', T), 'Youth');   // 34
assert.equal(ageGroup('1991-12-18', T), 'Middle age'); assert.equal(ageGroup('1985-12-18', T), 'Middle age');                                          // 35 and 41
assert.equal(ageGroup('1984-12-18', T), 'Older (42+)'); assert.equal(ageGroup('', T), 'Unknown');
// monthly report with totals
const mem = [{ id: 'm1', vdo: 'V1', dob: '2000-03-15', wealth_category: 'Poor', member_type: 'General' }, { id: 'm2', vdo: 'V1', dob: '1988-01-01', wealth_category: 'Poor', member_type: 'VDO Leader' }, { id: 'm3', vdo: 'V2', dob: '1970-01-01', wealth_category: 'Sufficient', member_type: 'General' }];
const acts = [{ id: 'a', component: 'AFS' }, { id: 'b', component: 'UPG' }];
const R = (activity_id, member_id, session_date, status) => ({ activity_id, member_id, session_date, status });
const recs = [R('a', 'm1', '2026-08-03', 'present'), R('a', 'm2', '2026-08-03', 'present'), R('a', 'm3', '2026-08-03', 'absent'), R('b', 'm1', '2026-08-10', 'present'), R('b', 'm3', '2026-08-10', 'present'), R('a', 'm1', '2026-09-01', 'present')];
const rep = monthlyReport(recs, mem, acts, '2026-08', 'age');
assert.deepEqual(rep.rows.map(r => r.key), ['Youth', 'Middle age', 'Older (42+)']);                  // fixed category order, September record excluded
assert.deepEqual(rep.rows[0], { key: 'Youth', members: 1, sessions: 2, present: 2, absent: 0, total: 2, pct: 100 });
assert.deepEqual(rep.rows[2], { key: 'Older (42+)', members: 1, sessions: 2, present: 1, absent: 1, total: 2, pct: 50 });
assert.deepEqual(rep.total, { key: 'Total', members: 3, sessions: 2, present: 4, absent: 1, total: 5, pct: 80 });   // members/sessions are distinct, not summed
assert.equal(rep.rows.reduce((n, r) => n + r.total, 0), rep.total.total);
assert.deepEqual(monthlyReport(recs, mem, acts, '2026-08', 'wealth').rows.map(r => r.key + ':' + r.total), ['Poor:3', 'Sufficient:2']);
assert.deepEqual(monthlyReport(recs, mem, acts, '2026-08', 'component').rows.map(r => r.key + ':' + r.total), ['AFS:3', 'UPG:2']);
assert.deepEqual(monthlyReport(recs, mem, acts, '2026-08', 'vdo', { component: 'AFS' }).rows.map(r => r.key + ':' + r.pct), ['V1:100', 'V2:0']);
assert.equal(monthlyReport(recs, mem, acts, '2026-07', 'age').rows.length, 0);
console.log('Workspace unit tests passed');
