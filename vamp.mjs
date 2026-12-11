export const BAG_CAPACITY = 20;
export const BAG_LITRES = 0.5;
export const PROJECT_TIME_ZONE = 'Europe/Moscow';
export const GOLD_DAYS = ['02-02', '08-03', '08-06'];

const isoDate = value => String(value).slice(0, 10);

export function validateEventConflicts(events, fromYear = 2026, toYear = 2035) {
  const issues = [];
  const active = events.filter(event => event.published !== false);
  const dated = active.filter(event => event.kind !== 'gold');
  const gold = active.filter(event => event.kind === 'gold');
  for (let i = 0; i < dated.length; i += 1) {
    for (let j = i + 1; j < dated.length; j += 1) {
      const a = dated[i], b = dated[j];
      if (isoDate(a.start) <= isoDate(b.end) && isoDate(b.start) <= isoDate(a.end)) {
        issues.push({ events: [a.id, b.id], date: [a.start, a.end, b.start, b.end] });
      }
    }
  }
  for (const event of dated) {
    for (let year = fromYear; year <= toYear; year += 1) {
      for (const md of GOLD_DAYS) {
        const day = `${year}-${md}`;
        if (isoDate(event.start) <= day && day <= isoDate(event.end)) {
          issues.push({ events: [event.id, `gold-${md}`], date: day });
        }
      }
    }
  }
  for (let i = 0; i < gold.length; i += 1) {
    for (let j = i + 1; j < gold.length; j += 1) {
      if (gold[i].monthDay === gold[j].monthDay) issues.push({ events: [gold[i].id, gold[j].id], date: `annually-${gold[i].monthDay}` });
    }
  }
  for (const event of gold) {
    if (event.recurrence !== 'annually') continue;
    for (const fixedDay of dated) {
      for (let year = fromYear; year <= toYear; year += 1) {
        const day = `${year}-${event.monthDay}`;
        if (isoDate(fixedDay.start) <= day && day <= isoDate(fixedDay.end)) issues.push({ events: [event.id, fixedDay.id], date: day });
      }
    }
  }
  return issues;
}

export function createLedger() {
  return { rooms: [{ id: 'room-1', bags: Array(BAG_CAPACITY).fill(null) }], events: [], donations: {}, awards: [] };
}

export function addDonation(ledger, donation, options = {}) {
  if (!donation.id || ledger.donations[donation.id]) return { added: false, reason: 'duplicate' };
  if (!['member', 'founder'].includes(donation.ownerType)) throw new Error('ownerType must be member or founder');
  const record = { ...donation, donatedAt: isoDate(donation.donatedAt), approvedAt: donation.approvedAt || new Date().toISOString() };
  ledger.donations[record.id] = record;
  const slot = placeBag(ledger, record.id);
  const awards = options.events || [];
  const event = awards.find(item => item.published !== false && (item.recurrence === 'annually' ? record.donatedAt.slice(5) === item.monthDay : isoDate(item.start) <= record.donatedAt && record.donatedAt <= isoDate(item.end)) && (!item.venue || item.venue === 'any' || item.venue === record.venue));
  if (event && event.kind !== 'season') {
    ledger.awards.push({ id: `${event.id}:${record.id}`, eventId: event.id, donationId: record.id, type: event.kind === 'gold' ? 'gold-jaw' : 'jaw', ownerId: record.ownerId });
  } else if (event?.kind === 'season' && record.ownerType === 'member') {
    ledger.awards.push({ id: `${event.id}:${record.id}`, eventId: event.id, donationId: record.id, type: 'castle-piece', ownerId: record.ownerId });
  }
  return { added: true, slot, award: ledger.awards.at(-1)?.donationId === record.id ? ledger.awards.at(-1) : null };
}

function placeBag(ledger, donationId) {
  for (const room of ledger.rooms) {
    const index = room.bags.findIndex(value => value === null);
    if (index !== -1) { room.bags[index] = donationId; return { roomId: room.id, index }; }
  }
  const id = `room-${ledger.rooms.length + 1}`;
  const room = { id, bags: Array(BAG_CAPACITY).fill(null) };
  ledger.rooms.push(room);
  room.bags[0] = donationId;
  return { roomId: id, index: 0 };
}

export function consumeFullMoon(ledger, date, source = 'Ручная активация администратора') {
  const day = isoDate(date);
  if (ledger.events.some(event => event.type === 'full-moon-consumed' && event.date === day)) return { consumed: false, reason: 'already-processed' };
  const room = ledger.rooms.find(item => item.bags.some(Boolean));
  const index = room ? room.bags.findIndex(Boolean) : -1;
  if (room && index >= 0) {
    const donationId = room.bags[index];
    room.bags[index] = null;
    ledger.events.push({ id: `moon:${day}`, type: 'full-moon-consumed', date: day, donationId, litres: BAG_LITRES, source, timeZone: PROJECT_TIME_ZONE });
    return { consumed: true, donationId, slot: { roomId: room.id, index } };
  }
  ledger.events.push({ id: `moon:${day}`, type: 'full-moon-empty', date: day, litres: 0, source, timeZone: PROJECT_TIME_ZONE });
  return { consumed: false, reason: 'empty' };
}

export function ledgerSummary(ledger) {
  const donations = Object.values(ledger.donations);
  const liveBags = ledger.rooms.flatMap(room => room.bags).filter(Boolean).length;
  return {
    stockBags: liveBags,
    stockLitres: liveBags * BAG_LITRES,
    emptyPackages: ledger.events.filter(event => event.type === 'full-moon-consumed').length,
    donations: donations.length,
    founderDonations: donations.filter(item => item.ownerType === 'founder').length,
    memberDonations: donations.filter(item => item.ownerType === 'member').length,
    awards: ledger.awards.length,
  };
}

export function applyDonationDecision(state, applicationId, decision, note = '') {
  const application = state.applications.find(item => item.id === applicationId);
  if (!application || application.status !== 'pending') return { changed: false, reason: 'not-pending' };
  if (!['approved', 'rejected'].includes(decision)) throw new Error('Invalid decision');
  application.status = decision;
  application.decisionNote = note;
  application.decidedAt = new Date().toISOString();
  state.audit.push({ id: `decision:${applicationId}:${application.decidedAt}`, applicationId, decision, note, at: application.decidedAt });
  if (decision === 'approved') {
    const result = addDonation(state.ledger, { id: application.donationId, ownerId: application.ownerId, ownerType: 'member', donatedAt: application.donatedAt, approvedAt: application.decidedAt, venue: application.venue, kind: application.kind }, { events: state.events });
    if (!result.added) { application.status = 'duplicate'; return { changed: false, reason: 'duplicate-donation' }; }
  }
  return { changed: true, application };
}
