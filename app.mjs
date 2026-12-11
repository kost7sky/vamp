import { createLedger, addDonation, consumeFullMoon, ledgerSummary, applyDonationDecision } from './vamp.mjs';
import { projectName } from './config.mjs';

const $ = selector => document.querySelector(selector);
document.querySelectorAll('[data-project-name]').forEach(node => { node.textContent = projectName; });
document.title = `${projectName} — донорский клуб с вампирским замком`;
document.querySelector('meta[name="description"]').content = `${projectName} — авторский клуб донорских акций для взрослых. Игровой замок, реальные донорские акции и прозрачные правила.`;
const state = { ledger: createLedger(), applications: [], audit: [], events: [] };
const demoEvents = [
  { id: 'jaw-2026-12-27', kind: 'jaw', start: '2026-12-27', end: '2026-12-27', venue: 'ГКБ № 52', published: true },
  { id: 'season-2026', kind: 'season', start: '2026-12-28', end: '2027-01-10', venue: 'any', published: true },
  ...['02-02', '08-03', '08-06'].map(day => ({ id: `gold-${day}`, kind: 'gold', recurrence: 'annually', monthDay: day, venue: 'any', published: true })),
];
let demoActive = false;
let selectedChannel = null;

function renderLedger() {
  const summary = ledgerSummary(state.ledger);
  $('#stock-count').textContent = summary.stockBags;
  $('#stock-litres').textContent = `${summary.stockLitres.toFixed(1)} условных литров`;
  $('#empty-count').textContent = summary.emptyPackages;
  $('#donation-count').textContent = summary.donations;
  $('#bag-overflow').textContent = summary.emptyPackages;
  $('#room-count').textContent = `${state.ledger.rooms.length} ${state.ledger.rooms.length === 1 ? 'комната' : 'комнаты'}`;
  $('#rooms').innerHTML = state.ledger.rooms.map(room => `<article class="room"><h4>Холодильник ${room.id.replace('room-', '')}</h4><div class="fridge-grid">${room.bags.map(id => `<span class="slot ${id ? 'filled' : ''}" aria-label="${id ? 'Занятая ячейка' : 'Свободная ячейка'}"></span>`).join('')}</div></article>`).join('');
  const emptied = state.ledger.events.filter(event => event.type === 'full-moon-consumed');
  $('#basket-visual').innerHTML = emptied.length ? emptied.slice(-5).map(() => '<i class="empty-bag">⌁</i>').join('') : '<span>Корзина пока пуста</span>';
}

function loadDemo() {
  state.ledger = createLedger();
  state.events = demoEvents;
  // Fixture records are intentionally fictional and contain no names or real evidence.
  for (let i = 1; i <= 23; i += 1) {
    addDonation(state.ledger, { id: `demo-donation-${i}`, ownerId: `fictional-member-${i}`, ownerType: 'member', donatedAt: '2026-12-05', approvedAt: '2026-12-06T10:00:00.000Z', venue: 'Демо-площадка', kind: 'blood' }, { events: [] });
  }
  $('#demo-banner').hidden = false;
  $('#demo-toggle').textContent = 'Сбросить деморежим и показать реальные нули';
  demoActive = true;
  renderLedger();
}

$('#demo-toggle').addEventListener('click', () => {
  if (!demoActive) loadDemo();
  else {
    state.ledger = createLedger(); state.events = []; state.applications = []; state.audit = [];
    demoActive = false; $('#demo-banner').hidden = true; $('#demo-toggle').textContent = 'Включить деморежим с вымышленными данными';
    renderLedger();
  }
});

$('#moon-run').addEventListener('click', () => {
  if (!demoActive) { $('#moon-result').textContent = 'Сначала включите деморежим. Настоящее игровое событие здесь не запускается.'; return; }
  const date = $('#moon-date').value;
  if (!date) { $('#moon-result').textContent = 'Выберите дату.'; return; }
  const result = consumeFullMoon(state.ledger, date, 'Демо: ручная проверка даты администратором');
  $('#moon-result').textContent = result.consumed ? `Вымышленный мешочек перемещён в корзину. Слот холодильника ${result.slot.roomId.replace('room-', '')} · ${result.slot.index + 1} освободился.` : result.reason === 'already-processed' ? 'На эту дату расход уже записан; повторное списание не выполнено.' : 'Запаса нет: расход равен нулю. Дата отмечена как обработанная.';
  renderLedger();
});

$('#demo-submission').addEventListener('submit', event => {
  event.preventDefault();
  if (!demoActive) loadDemo();
  const form = new FormData(event.currentTarget);
  const id = `demo-application-${state.applications.length + 1}`;
  const application = { id, donationId: `demo-submission-${id}`, ownerId: 'fictional-current-user', status: 'pending', donatedAt: form.get('donatedAt'), venue: form.get('venue'), place: form.get('place'), kind: form.get('kind'), ...(form.get('saveChannel') && selectedChannel ? { acquisitionChannel: selectedChannel } : {}) };
  state.applications.push(application);
  const decision = applyDonationDecision(state, id, 'approved', 'Подтверждено в демонстрации организатором');
  $('#submission-result').textContent = decision.changed ? 'Вымышленная заявка создана и подтверждена демо-организатором. Мешочек поступил сейчас; прошлая дата расхода не пересчитывалась.' : 'Демо-заявка не обработана.';
  renderLedger();
});

const accountDialog = $('#account-dialog');
$('#account-open').addEventListener('click', () => accountDialog.showModal());
$('#account-open-2').addEventListener('click', () => accountDialog.showModal());

const invites = {
  neighbors: 'Соседи, привет! Собираем желающих присоединиться к донорским акциям. Участие полностью добровольное; медицинский допуск определяет центр. Можно просто посмотреть даты и решить позже.',
  work: 'Коллеги, делимся календарём донорских акций для тех, кому это интересно. Участие добровольное и никак не связано с работой; медицинские вопросы решает центр крови. Можно присоединиться или просто сохранить ссылку.',
  parents: 'Соседи-родители, взрослые могут поддержать другие семьи участием в донорских акциях. Детей мы не приглашаем к донорству; участие взрослых добровольное, а медицинский допуск определяет центр.'
};
document.querySelectorAll('[data-channel]').forEach(button => button.addEventListener('click', () => {
  selectedChannel = button.dataset.channel;
  document.querySelectorAll('[data-channel]').forEach(tab => tab.setAttribute('aria-selected', String(tab === button)));
  $('#invite-copy').textContent = invites[button.dataset.channel];
  const url = new URL(location.href); url.searchParams.set('channel', button.dataset.channel); url.hash = 'join'; history.replaceState(null, '', url);
}));
$('#copy-invite').addEventListener('click', async () => {
  try { const url = new URL(location.href); if (selectedChannel) url.searchParams.set('channel', selectedChannel); url.hash = 'join'; await navigator.clipboard.writeText(`${$('#invite-copy').textContent}\n${url}`); $('#copy-invite').textContent = 'Скопировано'; }
  catch { $('#copy-invite').textContent = 'Выделите текст, чтобы скопировать'; }
});

const incomingChannel = new URLSearchParams(location.search).get('channel');
const initialTab = incomingChannel && invites[incomingChannel] ? document.querySelector(`[data-channel="${incomingChannel}"]`) : null;
if (initialTab) initialTab.click();

renderLedger();
