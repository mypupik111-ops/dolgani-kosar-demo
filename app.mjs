import { changeFund, fundPhase, outstandingFundTotal, partAction, reservedAmount, returnAmounts } from "./fund.mjs?v=75a6130eb0d4";
import { setupDuels } from "./duel.mjs?v=8c1d9cabf24d";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const text = (selector, value, root = document) => { $(selector, root).textContent = value; };

const currency = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const starNumber = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
const moscow = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow", dateStyle: "short" });
const dates = new Intl.DateTimeFormat("ru-RU", { timeZone: "UTC", day: "numeric", month: "short" });
const exactDates = new Intl.DateTimeFormat("ru-RU", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
const countRules = new Intl.PluralRules("ru-RU");
const finished = new Set(["closed", "cancelled"]);
const outstanding = new Set(["active", "repayment"]);
const statuses = {
  open: "Ждёт ответа", agreed: "Ждёт перевода", active: "В процессе", repayment: "Ждёт сверки",
  closed: "Возвращён", cancelled: "Отменён", overdue: "Просрочен", expired: "Срок истёк",
};

const labels = {
  accept: "Одолжить", cancel: "Отменить заявку", receive: "Подтвердить получение",
  repay: "Отметить возврат", close: "Подтвердить возврат",
};

const actionStatuses = {
  accept: "agreed", cancel: "cancelled", receive: "active", repay: "repayment", close: "closed",
};

const money = (cents) => currency.format(cents / 100);
const platformFee = (cents) => Math.floor((cents + 500) / 1_000);
const rateText = (rate) => percent.format(rate / 100) + "%";
const today = () => moscow.format(new Date());
const utcDate = (value) => new Date(value + "T12:00:00Z");
const dateIn = (offset) => {
  const date = utcDate(today());
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

function counted(number, forms) {
  return number + " " + (forms[countRules.select(number)] ?? forms.many);
}

function decimal(value) {
  const match = /^(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(String(value).trim());
  if (!match) return NaN;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

function calculate(values) {
  const principal = decimal(values.amount);
  const rate = decimal(values.rate);
  if (!(principal >= 1 && principal <= 10_000_000) || !(rate >= 0 && rate <= 10_000)) return null;
  return { principal, rate, total: principal + Math.floor((principal * rate + 5_000) / 10_000) };
}

const demoUser = { id: "sasha", name: "Саша" };
const demoMembers = [
  demoUser, { id: "masha", name: "Маша" }, { id: "lena", name: "Лена" },
  { id: "anton", name: "Антон" }, { id: "ilya", name: "Илья" },
];
const demoRoom = { name: "Свои люди", memberCount: demoMembers.length };
const demoStorage = "dolgani-kosar-demo-v1";
const fundStorage = "dolgani-kosar-fund-demo-v1";
const cardStorage = "dolgani-kosar-card-demo-v1";
const fundLabels = { collecting: "Собираем", ready: "Собрали!", active: "В процессе", closed: "Возвращён", expired: "Срок вышел" };
const partLabels = { reserved: "Бронь", received: "Деньги получены", returning: "Возврат отправлен", closed: "Возврат подтверждён" };
const partButtons = { withdraw: "Снять бронь", receive: "Получил", return: "Отметить возврат", close: "Подтвердить возврат" };

function example(id, borrowerId, borrower, lenderId, lender, principal, rate, offset, note, status) {
  return {
    id, borrowerId, borrower, lenderId, lender, principal, rate, note, status,
    due: dateIn(offset), total: principal + Math.floor((principal * rate + 5_000) / 10_000),
    createdAt: new Date().toISOString(),
  };
}

function demoSnapshot() {
  let loans;
  try { loans = JSON.parse(localStorage.getItem(demoStorage)); } catch { /* storage is optional in demo */ }
  const sampleReturn = example("d6", "masha", "Маша", "sasha", "Саша", 100_000, 500, 5, "На ночной таксик", "repayment");
  const initial = [
    example("d1", "sasha", "Саша", "masha", "Маша", 500_000, 500, 6, "На билеты", "active"),
    example("d2", "anton", "Антон", "sasha", "Саша", 300_000, 400, 11, "На ремонт велосипеда", "active"),
    example("d3", "lena", "Лена", null, null, 120_000, 500, 14, "До зарплаты", "open"),
    example("d4", "sasha", "Саша", "ilya", "Илья", 100_000, 0, 18, "За настолку", "active"),
    example("d5", "sasha", "Саша", "anton", "Антон", 150_000, 0, -4, "На такси", "closed"),
  ];
  const records = Array.isArray(loans) ? loans : initial;
  return {
    user: demoUser, room: demoRoom, members: demoMembers,
    loans: records.some((loan) => loan.id === sampleReturn.id) ? records : [sampleReturn, ...records],
  };
}

function loadFunds() {
  try {
    const saved = JSON.parse(localStorage.getItem(fundStorage));
    if (Array.isArray(saved)) return saved;
  } catch { /* a demo can also run in memory */ }
  return [{
    id: "ticket-home", borrowerId: "lena", note: "На билет домой",
    principal: 300_000, rate: 500, total: 315_000, deadline: dateIn(3), due: dateIn(14),
    parts: [{ lenderId: "masha", amount: 120_000, status: "reserved" }],
  }];
}

let storedDemo = demoSnapshot();
const demoOnly = document.documentElement.hasAttribute("data-demo-only");
const demoMemberStorage = "dolgani-kosar-demo-member-v1";
const layoutStorage = (id, version = demoOnly ? 2 : 1) => `dolgani-kosar-room-layout-v${version}:${id}`;
const layouts = new Map();
try {
  storedDemo.user = demoMembers.find(({ id }) => id === localStorage.getItem(demoMemberStorage)) ?? demoUser;
} catch { /* storage is optional */ }
let demoFunds = loadFunds();
let demoCardLinked = false;
try { demoCardLinked = localStorage.getItem(cardStorage) === "linked"; } catch { /* storage is optional in demo */ }
let remote = null;
let sessionReady = demoOnly;
const routedViews = new Set(["cabinet", "duels", "loans", "history"]);
let view = routedViews.has(location.hash.slice(1)) ? location.hash.slice(1) : "overview";
let filter = "all";
let auth = "rooms";
let selectedId;
let selectedFundId;
let fundViewer = storedDemo.user.id;
let revision = 0;
let toastTimer;
let celebrationTimer;
let writing = false;
const current = () => remote ?? storedDemo;
const demoWalletKey = () => "dolgani-kosar-demo-wallet:" + storedDemo.user.id;

function demoWalletBalance() {
  try {
    const amount = Number(localStorage.getItem(demoWalletKey()));
    if (Number.isSafeInteger(amount) && amount >= 0) return amount;
  } catch { /* storage is optional */ }
  return 0;
}

function saveDemo() {
  try { localStorage.setItem(demoStorage, JSON.stringify(storedDemo.loans)); } catch { /* keep current demo in memory */ }
}

function roomLayout() {
  const id = current().user.id;
  if (!layouts.has(id)) {
    const defaults = demoOnly ? { loans: "wide" } : {};
    let saved = defaults;
    try {
      saved = JSON.parse(localStorage.getItem(layoutStorage(id))) ?? defaults;
      if (demoOnly && saved === defaults) {
        const previous = JSON.parse(localStorage.getItem(layoutStorage(id, 1)));
        saved = { ...defaults, ...previous };
      }
    } catch { /* storage is optional */ }
    const entries = Object.entries(saved).filter(([module, size]) =>
      ["loans", "duels"].includes(module) && ["compact", "wide"].includes(size));
    layouts.set(id, new Map(entries));
  }
  return layouts.get(id);
}

function changeModule(module, size) {
  const layout = roomLayout();
  if (size) layout.set(module, size);
  else layout.delete(module);
  try {
    localStorage.setItem(layoutStorage(current().user.id), JSON.stringify(Object.fromEntries(layout)));
  } catch { /* keep the current layout in memory */ }
  render();
}

function saveFunds() {
  try { localStorage.setItem(fundStorage, JSON.stringify(demoFunds)); } catch { /* keep the demo in memory */ }
}

async function request(path, body) {
  const options = body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  };
  const response = await fetch("/api/" + path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Запрос не удался. Попробуйте ещё раз.");
  return data.state;
}

async function refresh(first = false) {
  if (writing) return;
  const started = revision;
  try {
    const next = await request("session");
    if (writing || started !== revision) return;
    const wasLoading = !sessionReady;
    sessionReady = true;
    if (JSON.stringify(next) !== JSON.stringify(remote) || wasLoading || first) {
      if (remote && !next) notify("Сеанс завершился. Войдите в комнату ещё раз.");
      const returned = remote && next?.loans.find((loan) => loan.status === "closed" &&
        remote.loans.some((previous) => previous.id === loan.id && outstanding.has(previous.status)));
      remote = next;
      render();
      if ($("#detail-dialog").open) fillDetail();
      if (returned) celebrate(returned);
    }
  } catch {
    if (first) {
      sessionReady = true;
      render();
      notify("Сервер недоступен. Деморежим открыт.");
    }
  }
}

function notify(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4500);
}

function setSticker(element, id) {
  const demoIndex = demoMembers.findIndex((member) => member.id === id);
  element.dataset.sticker = demoIndex >= 0 ? demoIndex : (parseInt(id.slice(0, 8), 16) || 0) % 6;
}

function counterpart(loan, user) {
  return loan.borrowerId === user.id && loan.lenderId
    ? { id: loan.lenderId, name: loan.lender }
    : { id: loan.borrowerId, name: loan.borrower };
}

function celebrate(loan) {
  showCelebration(loan.total, counterpart(loan, current().user).id);
}

function showCelebration(total, avatarId) {
  const celebration = $("#celebration");
  setSticker($("#celebration-avatar"), avatarId);
  text("#celebration-message", "Возврат подтверждён · " + money(total));
  celebration.hidden = false;
  celebration.classList.remove("is-playing");
  void celebration.offsetWidth;
  celebration.classList.add("is-playing");
  clearTimeout(celebrationTimer);
  celebrationTimer = setTimeout(() => { celebration.hidden = true; }, 3600);
}

function profileFor(memberId) {
  const member = current().members?.find(({ id }) => id === memberId);
  if (!member || remote) return member;
  const completed = storedDemo.loans.filter((loan) => loan.status === "closed");
  const lent = completed.filter((loan) => loan.lenderId === memberId);
  const groupLoans = demoFunds.filter((fund) => fundPhase(fund, today()) === "closed");
  const ratings = new Map();
  for (const loan of lent) {
    if (Number.isInteger(loan.lenderReview) && !ratings.has(loan.borrowerId)) {
      ratings.set(loan.borrowerId, loan.lenderReview);
    }
  }
  return {
    ...member,
    lentClosed: lent.length + groupLoans.filter((fund) => fund.parts.some((part) => part.lenderId === memberId)).length,
    borrowedClosed: completed.filter((loan) => loan.borrowerId === memberId).length +
      groupLoans.filter((fund) => fund.borrowerId === memberId).length,
    ratingCount: ratings.size,
    ratingSum: [...ratings.values()].reduce((total, stars) => total + stars, 0),
  };
}

function profileRating(profile) {
  if (!profile.ratingCount) return "Пока без оценок";
  if (profile.ratingCount < 3) return "До рейтинга · " + profile.ratingCount + " из 3 заёмщиков";
  const average = starNumber.format(profile.ratingSum / profile.ratingCount);
  const count = counted(profile.ratingCount, { one: "заёмщик", few: "заёмщика", many: "заёмщиков" });
  return "★ " + average + " из 5 · " + count;
}

function openProfile(memberId) {
  const profile = profileFor(memberId);
  if (!profile) return;
  setSticker($("#profile-avatar"), memberId);
  text("#profile-name", profile.name);
  text("#profile-lent", counted(profile.lentClosed, { one: "раз выручил", few: "раза выручил", many: "раз выручил" }));
  text("#profile-borrowed", counted(profile.borrowedClosed, { one: "возврат", few: "возврата", many: "возвратов" }));
  text("#profile-rating", profileRating(profile));
  $("#profile-dialog").showModal();
}

function renderCrew(user, members) {
  const roster = document.createDocumentFragment();
  for (const member of members) {
    const item = document.createElement("li");
    item.className = "crew-member";
    const button = document.createElement("button");
    button.className = "crew-profile";
    button.type = "button";
    button.setAttribute("aria-label", "Профиль: " + member.name);
    button.addEventListener("click", () => openProfile(member.id));
    const portrait = document.createElement("span");
    portrait.className = "sticker crew-avatar";
    portrait.setAttribute("aria-hidden", "true");
    setSticker(portrait, member.id);
    const name = document.createElement("span");
    name.className = "crew-name";
    name.textContent = member.name;
    button.append(portrait, name);
    item.append(button);
    if (member.id === user.id) item.dataset.self = "true";
    roster.append(item);
  }
  $("#crew-list").replaceChildren(roster);
}

function fundName(fund) {
  return fund.note || "Совместный заём";
}

function fundProgress(fund) {
  return money(reservedAmount(fund)) + " из " + money(fund.principal);
}

function setMeter(meter, fund) {
  meter.max = fund.principal;
  meter.value = reservedAmount(fund);
}

function fundLoanCards(user, history) {
  const cards = document.createDocumentFragment();
  if (remote) return cards;
  for (const fund of demoFunds) {
    const phase = fundPhase(fund, today());
    const archived = phase === "closed" || phase === "expired";
    if (archived !== history ||
        (filter === "borrowed" && fund.borrowerId !== user.id) ||
        (filter === "lent" && !fund.parts.some((part) => part.lenderId === user.id))) continue;
    const borrower = demoMembers.find(({ id }) => id === fund.borrowerId);
    const template = $("#fund-card-template").content.cloneNode(true);
    setSticker($(".fund-avatar", template), borrower.id);
    text(".fund-card-owner", borrower.name + " · по частям · " + fundLabels[phase], template);
    text(".fund-card-title", fundName(fund), template);
    text(".fund-card-total", fundProgress(fund), template);
    const meter = $(".fund-meter", template);
    meter.setAttribute("aria-label", fundName(fund) + " · собрано");
    setMeter(meter, fund);
    const button = $(".fund-card-open", template);
    button.setAttribute("aria-label", "Посмотреть заём по частям · " + fundName(fund));
    button.addEventListener("click", () => openFund(fund.id));
    cards.append(template);
  }
  return cards;
}

function openFund(id) {
  if (remote) return;
  selectedFundId = id;
  fundViewer = storedDemo.user.id;
  $("#fund-viewer").value = fundViewer;
  $("#fund-pledge").reset();
  text("#fund-error", "");
  renderFundDialog();
  $("#fund-dialog").showModal();
}

function renderFundDialog() {
  const fund = demoFunds.find(({ id }) => id === selectedFundId);
  if (!fund) return;
  const phase = fundPhase(fund, today());
  const borrower = demoMembers.find(({ id }) => id === fund.borrowerId);
  const ready = phase === "ready" || phase === "active" || phase === "closed";
  setSticker($("#fund-avatar"), borrower.id);
  text("#fund-title", fundName(fund));
  text("#fund-owner", borrower.name + " · демосбор");
  text("#fund-total", fundProgress(fund));
  text("#fund-phase", fundLabels[phase]);
  $("#fund-phase").dataset.phase = phase;
  text("#fund-terms", rateText(fund.rate) + " за срок · к возврату " + money(fund.total) +
    " до " + exactDates.format(utcDate(fund.due)));
  setMeter($("#fund-meter"), fund);
  const totals = ready ? returnAmounts(fund) : new Map();
  const items = document.createDocumentFragment();
  for (const part of fund.parts) {
    const lender = demoMembers.find(({ id }) => id === part.lenderId);
    const template = $("#fund-part-template").content.cloneNode(true);
    setSticker($(".fund-part-avatar", template), lender.id);
    text(".fund-part-name", lender.name, template);
    text(".fund-part-note", phase === "expired" ? "Бронь снята" :
      partLabels[part.status] + (ready ? " · одолжил " + money(part.amount) : ""), template);
    text(".fund-part-amount", money(ready ? totals.get(lender.id) : part.amount), template);
    const button = $(".fund-part-action", template);
    const action = partAction(fund, part, fundViewer, phase);
    if (action) {
      button.hidden = false;
      button.textContent = partButtons[action];
      button.setAttribute("aria-label", partButtons[action] + " · " + lender.name);
      button.addEventListener("click", () => updateFund({ type: action, lenderId: lender.id }));
    }
    items.append(template);
  }
  $("#fund-parts").replaceChildren(items);
  const canReserve = phase === "collecting" && fundViewer !== fund.borrowerId &&
    !fund.parts.some((part) => fundViewer === part.lenderId);
  $("#fund-pledge").hidden = !canReserve;
  const messages = {
    collecting: "Осталось " + money(fund.principal - reservedAmount(fund)) + " · сбор до " +
      dates.format(utcDate(fund.deadline)) + " · переводы после полного сбора",
    ready: "Собрали всю сумму. В строках — сколько вернуть каждому. Заёмщик отмечает получение частей.",
    active: "В каждой строке указано, сколько вернуть. Кредитор подтверждает свою часть.",
    closed: "Все участники подтвердили возврат.",
    expired: "Срок сбора закончился. Брони сняты.",
  };
  text("#fund-hint", messages[phase]);
}

function updateFund(action) {
  if (remote) return;
  const index = demoFunds.findIndex(({ id }) => id === selectedFundId);
  if (index < 0) return;
  text("#fund-error", "");
  try {
    const updated = changeFund(demoFunds[index], today(), fundViewer, action);
    demoFunds[index] = updated;
    saveFunds();
    $("#fund-pledge").reset();
    render();
    renderFundDialog();
    if (fundPhase(updated, today()) === "closed") {
      $("#fund-dialog").close();
      showCelebration(updated.total, updated.borrowerId);
    }
  } catch (error) {
    text("#fund-error", error.message);
  }
}

const viewerSelect = $("#fund-viewer");
for (const member of demoMembers) {
  viewerSelect.append(new Option(member.name, member.id));
}
viewerSelect.addEventListener("change", () => {
  fundViewer = viewerSelect.value;
  $("#fund-pledge").reset();
  text("#fund-error", "");
  renderFundDialog();
});
$("#fund-pledge").addEventListener("submit", (event) => {
  event.preventDefault();
  const value = new FormData(event.currentTarget).get("amount");
  updateFund({ type: "reserve", amount: decimal(value) });
});

function renderCanvas(home, showDuels) {
  const layout = roomLayout();
  const grid = $("#canvas-grid");
  const modules = $$("[data-module]");
  const allowed = showDuels ? ["loans", "duels"] : ["loans"];
  for (const item of modules) {
    const module = item.dataset.module;
    const size = layout.get(module);
    item.hidden = !size || !allowed.includes(module);
    item.dataset.size = size ?? "compact";
    for (const button of item.querySelectorAll("[data-module-size]")) {
      button.setAttribute("aria-pressed", String(button.dataset.moduleSize === size));
    }
  }
  const order = [...layout.keys()].filter((module) => allowed.includes(module));
  const shown = modules.filter((item) => !item.hidden);
  if (order.some((module, index) => module !== shown[index].dataset.module)) {
    for (const module of order) grid.append(modules.find((item) => item.dataset.module === module));
  }
  for (const button of $$("[data-toggle-module]")) {
    const module = button.dataset.toggleModule;
    const added = layout.has(module);
    button.hidden = !allowed.includes(module);
    button.setAttribute("aria-pressed", String(added));
    text(".canvas-option-icon", added ? "×" : "+", button);
  }
  $("#room-canvas").hidden = !home;

  const loansHost = home && layout.has("loans") ? $("#canvas-loans-body") : $("#room-board");
  const loansPanel = $("#loans-panel");
  if (loansPanel.parentElement !== loansHost) loansHost.append(loansPanel);
  return { loans: layout.has("loans"), duels: showDuels && layout.has("duels") };
}

function render() {
  if (view === "duels" && remote) {
    selectView("overview");
    return;
  }
  const { user, room, members, loans } = current();
  const history = view === "history";
  const cabinet = view === "cabinet";
  const disputes = view === "duels";
  const home = view === "overview";
  const loanBoard = view === "loans" || history;
  const showDuels = sessionReady && !remote;
  $("#workspace").dataset.view = view;
  text("#room-info", remote ? "Закрытая комната" : "Демо-комната");
  text("#user-name", user.name);
  setSticker($("#user-avatar"), user.id);
  text("#room-action", remote ? "Пригласить друзей" : "Создать комнату");
  text("#account-action", remote ? "Выйти" : "Войти по коду");
  $(".room-hero").hidden = cabinet || disputes;
  $("#room-board").hidden = !loanBoard;
  $("#room-note").hidden = !home && !loanBoard;
  $("#cabinet").hidden = !cabinet;
  $("#crew").hidden = !home;
  $("#summary").hidden = !home;
  $("#action-duel").hidden = !showDuels;
  $('.nav-button[data-view="duels"]').hidden = !showDuels;
  const modules = renderCanvas(home, showDuels);
  duels.render({ enabled: showDuels && (home || disputes || loanBoard),
    board: showDuels && disputes, featured: showDuels && home, widget: home && modules.duels });
  text("#page-title", home ? room.name : history ? "История займов" : "Займы и заявки");
  $("#page-description").hidden = view === "loans";
  text("#page-description", history ? "Возвращённые займы и отменённые заявки." : "Залетай, если нужно до пятницы.");
  $("#loans-title").hidden = view === "loans" || home;
  $("#loans-panel").setAttribute("aria-labelledby", home ? "canvas-loans-title" : view === "loans" ? "page-title" : "loans-title");
  text("#loans-title", history ? "Завершённые" : "Займы и заявки");
  for (const button of $$(".nav-button[data-view]")) {
    if (button.dataset.view === view) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  if (cabinet) {
    renderCabinet(user, room, activeBalances(user, loans));
    return;
  }
  if (home) {
    renderCrew(user, members ?? [user]);
    renderSummary(user, loans);
  }
  if (!loanBoard && !(home && modules.loans)) return;
  for (const button of $$("[data-filter]")) {
    const active = button.dataset.filter === filter;
    button.classList.toggle("tab-active", active);
    button.setAttribute("aria-pressed", active);
  }
  renderLoans(user, loans, history);
}

function activeBalances(user, loans) {
  const owed = { count: 0, total: 0 };
  const lent = { count: 0, total: 0 };
  for (const loan of loans) {
    if (!outstanding.has(loan.status)) continue;
    const side = loan.borrowerId === user.id ? owed : loan.lenderId === user.id ? lent : null;
    if (side) {
      side.count += 1;
      side.total += loan.total;
    }
  }
  if (!remote) {
    const date = today();
    for (const fund of demoFunds) {
      const total = outstandingFundTotal(fund, user.id, date);
      if (total > 0) {
        const side = fund.borrowerId === user.id ? owed : lent;
        side.count += 1;
        side.total += total;
      }
    }
  }
  return { owed, lent };
}

function renderCabinet(user, room, { owed, lent }) {
  setSticker($("#cabinet-avatar"), user.id);
  text("#cabinet-user", user.name);
  text("#cabinet-room", room.name + " · " + (remote ? "закрытая комната" : "деморежим"));
  text("#cabinet-owed", money(owed.total));
  text("#cabinet-lent", money(lent.total));
  const demo = sessionReady && !remote;
  $("#cabinet-demo-badge").hidden = !demo;
  $("#demo-card-area").hidden = !demo;
  $("#demo-wallet").hidden = !demo;
  $("#cabinet-payment-state").hidden = demo;
  $("#cabinet-payment-copy").hidden = !remote;
  if (demo) {
    renderDemoCard();
    text("#demo-wallet-balance", money(demoWalletBalance()));
  }
  else text("#cabinet-payment-status", remote ? "Платёжный сервис пока не подключён" : "Открываем кабинет…");
}

function renderDemoCard() {
  $("#demo-card-art").dataset.linked = String(demoCardLinked);
  text("#demo-card-mask", demoCardLinked ? "•••• 4242" : "•••• ••••");
  text("#demo-card-status", demoCardLinked ? "Демо-карта привязана" : "Можно привязать в демо");
  text("#demo-card-action", demoCardLinked ? "Отвязать демо-карту" : "Привязать демо-карту");
}

function renderSummary(user, loans) {
  const { owed, lent } = activeBalances(user, loans);
  const caption = (count) => count
    ? counted(count, { one: "активный заём", few: "активных займа", many: "активных займов" })
    : "Нет активных займов";
  text("#owed", money(owed.total));
  text("#lent", money(lent.total));
  text("#owed-caption", caption(owed.count));
  text("#lent-caption", caption(lent.count));
  const date = today();
  const waiting = loans.filter((loan) => loan.status === "open" && loan.due >= date);
  if (!remote) waiting.push(...demoFunds.filter((fund) => fundPhase(fund, date) === "collecting"));
  text("#requests", waiting.length);
  const others = waiting.filter((loan) => loan.borrowerId !== user.id).length;
  text("#requests-caption", others ? "От друзей · " + others : "Открытые заявки");
}

function visibleStatus(loan) {
  if (loan.due < today()) {
    if (loan.status === "active") return "overdue";
    if (loan.status === "open") return "expired";
  }
  return loan.status;
}

function renderLoans(user, loans, history) {
  const shown = loans.filter((loan) => finished.has(loan.status) === history &&
    (filter === "all" || (filter === "borrowed" ? loan.borrowerId === user.id : loan.lenderId === user.id)));
  const rows = fundLoanCards(user, history);
  const template = $("#loan-row-template");
  for (const loan of shown) {
    const fragment = template.content.cloneNode(true);
    const mine = loan.borrowerId === user.id;
    const person = counterpart(loan, user);
    const description = mine ? (loan.lender ? "Мне одолжили" : "Моя заявка")
      : loan.lenderId === user.id ? "Я одолжил" : "Просит в долг";
    const avatar = $(".loan-avatar", fragment);
    setSticker(avatar, person.id);
    text(".loan-title", loan.note || person.name, fragment);
    text(".loan-caption", loan.note ? person.name + " · " + description : description, fragment);
    const date = utcDate(loan.due);
    text(".loan-due", dates.format(date), fragment);
    $(".loan-due", fragment).title = exactDates.format(date);
    const status = visibleStatus(loan);
    const tag = $(".loan-status", fragment);
    tag.textContent = statuses[status];
    tag.dataset.status = status;
    text(".loan-amount", money(loan.total), fragment);
    text(".loan-rate", rateText(loan.rate) + " за срок", fragment);
    const open = $(".row-action", fragment);
    open.setAttribute("aria-label", "Открыть: " + (loan.note || person.name) + ", " + money(loan.total));
    open.addEventListener("click", () => openDetail(loan.id));
    rows.append(fragment);
  }
  $("#empty").hidden = rows.childElementCount > 0;
  $("#loan-list").replaceChildren(rows);
  text("#empty-title", history ? "История пока пуста" : "Тут пока пусто");
  text("#empty-message", history ? "Завершённые записи появятся здесь." :
    filter === "all" ? "Новые заявки появятся здесь." : "По этому фильтру пока нет займов.");
}

function availableAction(loan, user) {
  const borrower = loan.borrowerId === user.id;
  const lender = loan.lenderId === user.id;
  switch (loan.status) {
    case "open": return borrower ? "cancel" : loan.due >= today() ? "accept" : null;
    case "agreed": return borrower ? "receive" : null;
    case "active": return borrower ? "repay" : null;
    case "repayment": return lender ? "close" : null;
    default: return null;
  }
}

function openDetail(id) {
  selectedId = id;
  $("#lender-review").reset();
  $("#loan-receipt").open = false;
  text("#detail-error", "");
  fillDetail();
  $("#detail-dialog").showModal();
}

function fillReceipt(loan) {
  $("#loan-receipt").hidden = !loan?.lender;
  const sample = remote ? "" : "ДЕМО-ОБРАЗЕЦ\n\n";
  $("#receipt-text").value = !loan?.lender ? "" : sample + [
    "РАСПИСКА О ПОЛУЧЕНИИ ДЕНЕГ В ЗАЁМ",
    "Место составления ____________________",
    "Дата составления ____________________",
    "",
    "Я, ____________________ (ФИО и данные заёмщика), фактически получил(а) от",
    "____________________ (ФИО и данные займодавца) " + money(loan.principal) + " в заём.",
    "Дата и способ передачи денег ____________________",
    "Процент за весь срок займа " + rateText(loan.rate) + ".",
    "Обязуюсь вернуть " + money(loan.total) + " не позднее " + exactDates.format(utcDate(loan.due)),
    "Способ возврата, согласованный сторонами ____________________",
    "",
    "Подпись и расшифровка подписи заёмщика ____________________",
  ].join("\n");
  text("#receipt-notice", remote
    ? "Заполните данные сторон и подпишите расписку после фактического получения займа. Подписание происходит отдельно от приложения."
    : "Учебный пример. В демо передачи денег нет.");
}

function fillDetail() {
  const { loans, user } = current();
  const loan = loans.find(({ id }) => id === selectedId);
  const actionButton = $("#detail-action");
  const portrait = $("#detail-avatar");
  const reviewForm = $("#lender-review");
  const reviewSaved = $("#review-saved");
  const profileLine = $("#detail-profile");
  fillReceipt(loan);
  if (!loan) {
    portrait.hidden = true;
    text("#detail-title", "Запись недоступна");
    text("#detail-parties", "");
    $("#detail-terms").replaceChildren();
    text("#detail-instruction", "Возможно, заявку уже принял другой участник.");
    actionButton.hidden = true;
    reviewForm.hidden = true;
    reviewSaved.hidden = true;
    profileLine.hidden = true;
    return;
  }
  portrait.hidden = false;
  const person = counterpart(loan, user);
  setSticker(portrait, person.id);
  const profile = person.id !== user.id && profileFor(person.id);
  profileLine.hidden = !profile;
  if (profile) {
    const summary = loan.borrowerId === user.id
      ? profileRating(profile)
      : counted(profile.borrowedClosed, { one: "подтверждённый возврат", few: "подтверждённых возврата", many: "подтверждённых возвратов" });
    profileLine.textContent = profile.name + " · " + summary;
  }
  const canReview = loan.status === "closed" && loan.borrowerId === user.id && Boolean(loan.lenderId);
  reviewForm.hidden = !canReview || Boolean(loan.lenderReview);
  reviewSaved.hidden = !canReview || !loan.lenderReview;
  if (canReview && loan.lenderReview) reviewSaved.textContent = "Твоя оценка · " + loan.lenderReview + " из 5";
  text("#detail-title", loan.note || "Заявка на заём");
  text("#detail-parties", loan.lender ? loan.borrower + " занял у " + loan.lender : "Просит в долг · " + loan.borrower);
  const terms = [
    ["Сумма займа", money(loan.principal)], ["Процент за весь срок", rateText(loan.rate)],
    ["К возврату", money(loan.total)], ["Дата возврата", exactDates.format(utcDate(loan.due))],
    ["Статус", statuses[visibleStatus(loan)]],
  ];
  $("#detail-terms").replaceChildren(...terms.flatMap(([label, value]) => {
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = label;
    dd.textContent = value;
    return [dt, dd];
  }));
  const action = availableAction(loan, user);
  const instructions = {
    accept: "Согласитесь на указанные условия. Перевод можно сделать отдельно после согласия.",
    cancel: "Отмена уберёт заявку из списка открытых.",
    receive: "Подтвердите, когда деньги поступят.",
    repay: "Отметьте возврат после перевода всей суммы.",
    close: "Подтвердите, когда получите всю сумму.",
  };
  text("#detail-instruction", instructions[action] ?? (loan.status === "agreed"
    ? "Заёмщик отметит получение денег после перевода."
    : loan.status === "repayment" ? "Возврат ждёт подтверждения того, кто одолжил." : ""));
  actionButton.hidden = !action;
  actionButton.dataset.action = action ?? "";
  actionButton.textContent = labels[action] ?? "";
}

async function mutate(button, error, work) {
  if (writing) return;
  writing = true;
  revision += 1;
  button.disabled = true;
  if (error) error.textContent = "";
  try { await work(); }
  catch (reason) {
    const message = reason instanceof Error ? reason.message : "Не удалось выполнить действие.";
    if (error?.closest("dialog")?.open) error.textContent = message;
    else notify(message);
  } finally {
    button.disabled = false;
    writing = false;
  }
}

const loanForm = $("#loan-form");

function updatePreview() {
  const terms = calculate(Object.fromEntries(new FormData(loanForm)));
  text("#calculated", terms ? money(terms.total) : "—");
  $("#loan-fee-preview").hidden = !terms;
  if (terms) text("#loan-fee-preview", "Демо-тариф 0,1% · выдача " + money(platformFee(terms.principal)) +
    ", возврат " + money(platformFee(terms.total)) + ". Сейчас комиссия по займам не списывается.");
}

$("#new-loan").addEventListener("click", () => {
  actionMenu.close(true);
  loanForm.reset();
  loanForm.elements.due.min = today();
  loanForm.elements.due.value = dateIn(14);
  $("#loan-group-option").hidden = Boolean(remote);
  $("#loan-group").disabled = Boolean(remote);
  text("#loan-error", "");
  updatePreview();
  $("#loan-dialog").showModal();
});

loanForm.addEventListener("input", updatePreview);
loanForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(loanForm));
  const terms = calculate(values);
  if (!terms) {
    text("#loan-error", "Укажите сумму от 0,01 до 100 000 ₽ и процент от 0 до 100. Допустимо до двух знаков после запятой.");
    return;
  }
  mutate(event.submitter, $("#loan-error"), async () => {
    if (!remote && values.group) {
      const id = globalThis.crypto?.randomUUID?.() ?? String(Date.now());
      const cutoff = dateIn(3);
      demoFunds.unshift({
        ...terms, id, borrowerId: storedDemo.user.id, note: values.note.trim(), due: values.due,
        deadline: values.due < cutoff ? values.due : cutoff, parts: [],
      });
      saveFunds();
      $("#loan-dialog").close();
      selectView("loans");
      openFund(id);
      return;
    }
    if (remote) {
      remote = await request("loans", values);
    } else {
      storedDemo.loans.unshift({
        ...terms, id: globalThis.crypto?.randomUUID?.() ?? String(Date.now()), borrowerId: storedDemo.user.id,
        borrower: storedDemo.user.name, lenderId: null, lender: null, status: "open", due: values.due,
        note: values.note.trim(), createdAt: new Date().toISOString(),
      });
      saveDemo();
    }
    $("#loan-dialog").close();
    selectView("loans");
    notify(remote ? "Заявка опубликована." : "Заявка добавлена в демо.");
  });
});

$("#lender-review").addEventListener("submit", (event) => {
  event.preventDefault();
  const loan = current().loans.find(({ id }) => id === selectedId);
  if (!loan || loan.status !== "closed" || loan.borrowerId !== current().user.id ||
      !loan.lenderId || loan.lenderReview) return;
  const stars = Number(new FormData(event.currentTarget).get("stars"));
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return;
  mutate(event.submitter, $("#detail-error"), async () => {
    if (remote) remote = await request("loans/" + loan.id + "/lender-review", { stars });
    else {
      loan.lenderReview = stars;
      saveDemo();
    }
    render();
    fillDetail();
    $("#detail-dialog").querySelector(".close-dialog").focus();
  });
});

$("#detail-action").addEventListener("click", (event) => {
  const button = event.currentTarget;
  const action = button.dataset.action;
  const loan = current().loans.find(({ id }) => id === selectedId);
  if (!loan || availableAction(loan, current().user) !== action) return;
  mutate(button, $("#detail-error"), async () => {
    if (remote) remote = await request("loans/" + loan.id + "/action", { action });
    else {
      if (action === "accept") {
        loan.lenderId = storedDemo.user.id;
        loan.lender = storedDemo.user.name;
      }
      loan.status = actionStatuses[action];
      saveDemo();
    }
    render();
    $("#detail-dialog").close();
    if (action === "close") celebrate(loan);
    else notify("Статус обновлён.");
  });
});

$("#receipt-download").addEventListener("click", () => {
  const contents = $("#receipt-text").value;
  if (!contents) return;
  const url = URL.createObjectURL(new Blob([contents], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "raspiska-chernovik.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
});

const topupForm = $("#demo-topup-form");
function previewTopup() {
  const amount = decimal(topupForm.elements.amount.value);
  const valid = amount >= 1 && amount <= 10_000_000;
  const fee = platformFee(amount);
  text("#topup-net", valid ? money(amount) : "—");
  text("#topup-fee", valid ? money(fee) : "—");
  text("#topup-total", valid ? money(amount + fee) : "—");
  return valid ? amount : 0;
}
$("#demo-topup-open").addEventListener("click", () => {
  if (remote || !sessionReady) return;
  topupForm.reset();
  topupForm.elements.amount.value = "1000";
  text("#topup-error", "");
  previewTopup();
  $("#demo-topup-dialog").showModal();
});
topupForm.addEventListener("input", () => {
  text("#topup-error", "");
  previewTopup();
});
for (const button of $$("[data-topup]")) {
  button.addEventListener("click", () => {
    topupForm.elements.amount.value = button.dataset.topup;
    text("#topup-error", "");
    previewTopup();
  });
}
topupForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (remote || !sessionReady) return;
  const amount = previewTopup();
  if (!amount) {
    text("#topup-error", "Укажите сумму от 0,01 до 100 000 ₽.");
    return;
  }
  try {
    const balance = demoWalletBalance() + amount;
    if (!Number.isSafeInteger(balance)) throw new Error();
    localStorage.setItem(demoWalletKey(), String(balance));
    text("#demo-wallet-balance", money(balance));
    $("#demo-topup-dialog").close();
    notify("В демо зачислено " + money(amount) + ".");
  } catch {
    text("#topup-error", "Браузер не сохранил баланс. Пополнение не прошло.");
  }
});

const accountForm = $("#account-form");
const authLabels = { rooms: "Создать комнату", join: "Вступить в комнату", login: "Войти в комнату" };

function selectAuth(mode) {
  auth = mode;
  for (const tab of $$("[data-auth]")) {
    tab.setAttribute("aria-pressed", tab.dataset.auth === mode);
  }
  const creating = mode === "rooms";
  $("#room-field").hidden = !creating;
  $("#invite-field").hidden = creating;
  accountForm.elements.room.disabled = !creating;
  accountForm.elements.room.required = creating;
  accountForm.elements.invite.disabled = creating;
  accountForm.elements.invite.required = !creating;
  accountForm.elements.password.autocomplete = mode === "login" ? "current-password" : "new-password";
  text("#account-submit", authLabels[mode]);
  text("#account-error", "");
}

function openAccount(mode) {
  accountForm.reset();
  selectAuth(mode);
  $("#account-dialog").showModal();
  (mode === "rooms" ? accountForm.elements.room : accountForm.elements.invite).focus();
}

function openInvite() {
  if (!remote) return;
  $("#invite-code").value = remote.room.invite;
  text("#invite-error", "");
  $("#invite-dialog").showModal();
}

$("#room-action").addEventListener("click", () => remote ? openInvite() : openAccount("rooms"));
$("#account-action").addEventListener("click", (event) => {
  if (!remote) { openAccount("join"); return; }
  mutate(event.currentTarget, null, async () => {
    remote = await request("logout", {});
    selectView(view === "cabinet" ? "cabinet" : "overview");
    notify("Вы вышли из комнаты.");
  });
});

$$("[data-auth]").forEach((tab) => tab.addEventListener("click", () => selectAuth(tab.dataset.auth)));
accountForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const mode = auth;
  const values = Object.fromEntries(new FormData(accountForm));
  mutate(event.submitter, $("#account-error"), async () => {
    remote = await request(mode, values);
    selectView(view === "cabinet" ? "cabinet" : "overview");
    $("#account-dialog").close();
    if (mode === "rooms") openInvite();
    else notify("Вы в комнате «" + remote.room.name + "».");
  });
});

$("#copy-invite").addEventListener("click", async () => {
  const code = $("#invite-code");
  try {
    await navigator.clipboard.writeText(code.value);
    text("#invite-error", "Код скопирован.");
  } catch {
    code.select();
    text("#invite-error", "Код выделен. Скопируйте его вручную.");
  }
});

$$("[data-dismiss]").forEach((button) => button.addEventListener("click", () => button.closest("dialog").close()));

function setupDisclosure(root, trigger, options, onToggle) {
  function setOpen(open, focus = false) {
    root.dataset.open = String(open);
    trigger.setAttribute("aria-expanded", String(open));
    options.hidden = !open;
    onToggle?.(open);
    if (focus) trigger.focus();
  }
  trigger.addEventListener("click", () => setOpen(options.hidden));
  document.addEventListener("click", (event) => {
    if (!options.hidden && !root.contains(event.target)) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || options.hidden) return;
    event.preventDefault();
    setOpen(false, true);
  });
  return { close: (focus) => setOpen(false, focus) };
}

const actionMenu = setupDisclosure($("#action-hub"), $("#action-trigger"), $("#action-options"));
const canvasMenu = setupDisclosure($("#canvas-picker"), $("#canvas-add"), $("#canvas-options"), (open) => {
  const trigger = $("#canvas-add");
  const label = open ? "Закрыть меню модулей" : "Добавить модуль";
  trigger.setAttribute("aria-label", label);
  trigger.title = label;
});

for (const item of $$("[data-module]")) {
  $(".canvas-module-header", item).append($("#canvas-controls").content.cloneNode(true));
  const module = item.dataset.module;
  for (const button of item.querySelectorAll("[data-module-size]")) {
    button.addEventListener("click", () => changeModule(module, button.dataset.moduleSize));
  }
  $(".canvas-remove", item).addEventListener("click", () => {
    changeModule(module);
    $("#canvas-add").focus();
  });
}
for (const button of $$("[data-toggle-module]")) {
  button.addEventListener("click", () => {
    const module = button.dataset.toggleModule;
    changeModule(module, roomLayout().has(module) ? undefined : "compact");
  });
}

function selectView(nextView, role = "all") {
  const changed = view !== nextView;
  actionMenu.close();
  canvasMenu.close();
  view = nextView;
  filter = role;
  if (routedViews.has(view)) window.history.replaceState(null, "", "#" + view);
  else if (routedViews.has(location.hash.slice(1))) window.history.replaceState(null, "", location.pathname + location.search);
  render();
  if (changed) window.scrollTo({ top: 0 });
}

$$(".nav-button[data-view]").forEach((button) => button.addEventListener("click", () => selectView(button.dataset.view)));
$("#account-cabinet").addEventListener("click", () => selectView("cabinet"));
$("#cabinet-profile").addEventListener("click", () => openProfile(current().user.id));
$("#cabinet-history").addEventListener("click", () => selectView("history"));
$$("[data-cabinet-filter]").forEach((button) => button.addEventListener("click", () => {
  selectView("loans", button.dataset.cabinetFilter);
  $("#page-title").focus();
}));
$("#demo-card-action").addEventListener("click", () => {
  if (remote || !sessionReady) return;
  demoCardLinked = !demoCardLinked;
  try {
    if (demoCardLinked) localStorage.setItem(cardStorage, "linked");
    else localStorage.removeItem(cardStorage);
  } catch { /* keep the current demo state in memory */ }
  renderDemoCard();
});
window.addEventListener("hashchange", () => {
  const requested = location.hash.slice(1);
  if (routedViews.has(requested) && view !== requested) selectView(requested);
  else if (requested === "" && routedViews.has(view)) selectView("overview");
});
$$("[data-filter]").forEach((button) => button.addEventListener("click", () => {
  filter = button.dataset.filter;
  render();
}));

const duels = setupDuels(demoMembers, storedDemo.user.id, setSticker, {
  pinExample: demoOnly,
  onMemberChange(id) {
    storedDemo.user = demoMembers.find((member) => member.id === id);
    try { localStorage.setItem(demoMemberStorage, id); } catch { /* keep the current member in memory */ }
    render();
  },
});
$("#action-duel").addEventListener("click", () => {
  actionMenu.close(true);
  duels.openCreate();
});
render();
if (demoOnly) {
  $("#room-action").hidden = true;
  $("#account-action").hidden = true;
  text("#room-note-copy", "Демо. Изменения сохраняются в этом браузере.");
} else {
  refresh(true);
  setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 15_000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refresh();
  });
}
