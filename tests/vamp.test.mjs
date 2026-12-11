import test from 'node:test';
import assert from 'node:assert/strict';
import { addDonation, consumeFullMoon, createLedger, ledgerSummary, validateEventConflicts } from '../vamp.mjs';

const donation = (id, ownerType = 'member', donatedAt = '2026-12-28', venue = 'ГКБ № 52') => ({ id, ownerId: `${ownerType}-user`, ownerType, donatedAt, approvedAt: '2027-01-11T12:00:00.000Z', venue, kind: 'blood' });

test('холодильник имеет 20 ячеек и новая комната появляется после заполнения', () => {
  const ledger = createLedger();
  for (let i = 1; i <= 21; i += 1) addDonation(ledger, donation(`d${i}`));
  assert.equal(ledger.rooms.length, 2);
  assert.equal(ledger.rooms[0].bags.filter(Boolean).length, 20);
  assert.equal(ledger.rooms[1].bags[0], 'd21');
});

test('после расхода мешочек занимает освободившуюся ячейку', () => {
  const ledger = createLedger();
  addDonation(ledger, donation('first'));
  const consumed = consumeFullMoon(ledger, '2026-12-24');
  assert.equal(consumed.consumed, true);
  const next = addDonation(ledger, donation('second'));
  assert.deepEqual(next.slot, { roomId: 'room-1', index: 0 });
});

test('полнолуние списывает не более одного мешочка за дату и не уходит ниже нуля', () => {
  const ledger = createLedger();
  addDonation(ledger, donation('only'));
  assert.equal(consumeFullMoon(ledger, '2026-12-24').consumed, true);
  assert.equal(consumeFullMoon(ledger, '2026-12-24').reason, 'already-processed');
  assert.equal(consumeFullMoon(ledger, '2027-01-22').reason, 'empty');
  assert.equal(ledgerSummary(ledger).stockBags, 0);
  assert.equal(ledgerSummary(ledger).emptyPackages, 1);
});

test('позднее подтверждение ставит мешочек сейчас и не меняет прошлое полнолуние', () => {
  const ledger = createLedger();
  consumeFullMoon(ledger, '2026-12-24');
  addDonation(ledger, donation('late', 'member', '2026-12-01'));
  assert.equal(ledgerSummary(ledger).stockBags, 1);
  assert.equal(ledgerSummary(ledger).emptyPackages, 0);
  assert.equal(ledger.events[0].date, '2026-12-24');
});

test('сезон охоты включает оба края 28.12–10.01 и длится 14 дат', () => {
  const ledger = createLedger();
  const events = [{ id: 'season', kind: 'season', start: '2026-12-28', end: '2027-01-10', venue: 'any', published: true }];
  for (const [id, date] of [['before', '2026-12-27'], ['start', '2026-12-28'], ['end', '2027-01-10'], ['after', '2027-01-11']]) addDonation(ledger, donation(id, 'member', date), { events });
  assert.equal(ledger.awards.filter(item => item.type === 'castle-piece').length, 2);
  assert.equal((Date.parse('2027-01-10T00:00:00Z') - Date.parse('2026-12-28T00:00:00Z')) / 86400000 + 1, 14);
});

test('ежегодные золотые дни самостоятельны; основатель получает челюсть, но не часть замка', () => {
  const ledger = createLedger();
  const events = ['02-02', '08-03', '08-06'].map(day => ({ id: `gold-${day}`, kind: 'gold', recurrence: 'annually', monthDay: day, venue: 'any', published: true }));
  for (const day of ['2027-02-02', '2027-08-03', '2027-08-06']) addDonation(ledger, donation(day, 'founder', day, 'Площадка'), { events });
  assert.equal(ledger.awards.length, 3);
  assert.ok(ledger.awards.every(item => item.type === 'gold-jaw'));
  assert.equal(ledgerSummary(ledger).founderDonations, 3);
});

test('повторное начисление одной донации отклоняется; конфликтные акции выявляются', () => {
  const ledger = createLedger();
  assert.equal(addDonation(ledger, donation('same')).added, true);
  assert.deepEqual(addDonation(ledger, donation('same')), { added: false, reason: 'duplicate' });
  assert.equal(ledgerSummary(ledger).donations, 1);
  const issues = validateEventConflicts([
    { id: 'season', kind: 'season', start: '2027-02-01', end: '2027-02-05' },
    { id: 'jaw', kind: 'jaw', start: '2027-02-03', end: '2027-02-03' },
  ], 2027, 2027);
  assert.ok(issues.some(issue => issue.events.includes('jaw')));
  assert.ok(issues.some(issue => issue.events.includes('gold-02-02')));
});
