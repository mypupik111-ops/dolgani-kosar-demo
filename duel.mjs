export const STARTING_POINTS = 200;
export const MAX_OUTCOMES = 8;
const bankTotal = (stakes) => Object.values(stakes).reduce((sum, amount) => sum + amount, 0);

export function pools(duel) {
  const stakes = Object.fromEntries(Object.keys(duel.options).map((side) => [side, 0]));
  for (const bet of duel.bets) stakes[bet.side] += bet.amount;
  return stakes;
}

export function duelPayouts(duel) {
  if (!duel.winner) return new Map();
  const stakes = pools(duel);
  const winningBank = stakes[duel.winner] ?? 0;
  if (winningBank === 0) {
    return new Map(duel.bets.map(({ memberId, amount }) => [memberId, amount]));
  }
  const losingBank = bankTotal(stakes) - winningBank;
  const winners = duel.bets.filter(({ side }) => side === duel.winner).map(({ memberId, amount }) => ({
    memberId, amount,
    bonus: Math.floor(losingBank * amount / winningBank),
    remainder: losingBank * amount % winningBank,
  }));
  const remainder = losingBank - winners.reduce((part, winner) => part + winner.bonus, 0);
  [...winners].sort((a, b) => b.remainder - a.remainder)
    .slice(0, remainder).forEach((winner) => { winner.bonus += 1; });
  return new Map(winners.map(({ memberId, amount, bonus }) => [memberId, amount + bonus]));
}

export function pointsBalance(duels, memberId) {
  return duels.reduce((balance, duel) => {
    const stake = duel.bets.find((bet) => bet.memberId === memberId);
    if (!stake) return balance;
    return balance - stake.amount + (duelPayouts(duel).get(memberId) ?? 0);
  }, STARTING_POINTS);
}

export function updateDuel(duels, id, memberId, action) {
  const duel = duels.find((record) => record.id === id);
  if (!duel || duel.winner) throw new Error("Спор уже закрыт.");
  const ownBet = duel.bets.find((bet) => bet.memberId === memberId);
  const hasSide = Object.hasOwn(duel.options, action.side);
  switch (action.type) {
    case "bet":
      if (memberId === duel.judge || ownBet || !hasSide) {
        throw new Error("Сейчас нельзя поставить за эту сторону.");
      }
      if (!Number.isInteger(action.amount) || action.amount < 1 ||
          action.amount > pointsBalance(duels, memberId)) {
        throw new Error("Укажи целое число очков в пределах своего баланса.");
      }
      return { ...duel, bets: [...duel.bets, { memberId, side: action.side, amount: action.amount }] };
    case "withdraw":
      if (!ownBet) throw new Error("У тебя пока нет ставки на этот спор.");
      return { ...duel, bets: duel.bets.filter((bet) => bet !== ownBet) };
    case "resolve":
      if (memberId !== duel.judge || (!hasSide && action.side !== "void")) {
        throw new Error("Исход объявляет ведущий спора.");
      }
      return { ...duel, winner: action.side };
    default:
      throw new Error("Действие недоступно.");
  }
}

export function createDuel(id, values) {
  const title = values.title.trim();
  const outcomes = (values.outcomes ?? [values.left, values.right]).map((label) => label.trim());
  const rule = (values.rule ?? "").trim();
  if (!title || title.length > 96 || outcomes.length < 2 || outcomes.length > MAX_OUTCOMES ||
      outcomes.some((label) => !label || label.length > 48)) {
    throw new Error("Напиши, о чём спор, и укажи от 2 до " + MAX_OUTCOMES + " исходов.");
  }
  if (new Set(outcomes.map((label) => label.toLocaleLowerCase("ru-RU"))).size !== outcomes.length) {
    throw new Error("Для каждого исхода нужно своё название.");
  }
  if (!rule || rule.length > 180) {
    throw new Error("Запиши, как определить исход спора.");
  }
  const options = Object.fromEntries(outcomes.map((label, index) => [sides[index] ?? "extra-" + (index + 1), label]));
  return { id, title, options, rule, judge: values.judge, bets: [] };
}

export function toggleDuelPin(pins, memberId, duel) {
  if (duel.winner) return pins;
  const next = new Map(pins);
  if (next.get(memberId) === duel.id) next.delete(memberId);
  else next.set(memberId, duel.id);
  return next;
}

const storageKey = "dolgani-kosar-duel-demo-v1";
const sides = ["left", "right"];
const number = new Intl.NumberFormat("ru-RU");
const points = (value) => number.format(value) + " оч.";
const seedDuel = {
  id: "football-demo", title: "Кто победит в матче?", options: { left: "Спартак", right: "ЦСКА" }, judge: "ilya",
  rule: "Смотрим официальный результат матча. При ничьей возвращаем все ставки.",
  bets: [
    { memberId: "lena", side: "left", amount: 40 },
    { memberId: "masha", side: "left", amount: 20 },
    { memberId: "anton", side: "right", amount: 60 },
  ],
};

export function restoreDuels(saved, names) {
  const records = Array.isArray(saved) ? saved.map(({ left, right, ...record }) => ({
    ...record,
    options: record.options ?? { left: names.get(left) ?? left, right: names.get(right) ?? right },
  })) : [];
  if (records.some(({ id }) => id === seedDuel.id)) {
    return records.map((record) => record.id === seedDuel.id ? { rule: seedDuel.rule, ...record } : record);
  }
  return records.length ? [{ ...seedDuel, bets: [] }, ...records] : [seedDuel];
}

function outcomeMark(label) {
  return label.split(/\s+/u).slice(0, 2).map((word) => [...word][0]).join("").toLocaleUpperCase("ru-RU");
}

function outcomeText(duel) {
  return duel.winner === "void" ? "Очки возвращены" : "Победа · " + duel.options[duel.winner];
}

export function setupDuels(members, defaultMember, setSticker, { onMemberChange, pinExample }) {
  const element = (id) => document.getElementById(id);
  const setText = (id, value) => { element(id).textContent = value; };
  const names = new Map(members.map(({ id, name }) => [id, name]));
  const arena = element("duel-arena");
  const detail = element("duel-dialog");
  const createDialog = element("duel-create-dialog");
  const pageViewer = element("duel-page-viewer");
  const activeList = element("duel-active");
  const widgetList = element("canvas-duels");
  const viewer = element("duel-viewer");
  const pledge = element("duel-pledge");
  const createForm = element("duel-create");
  const outcomeFields = element("duel-outcome-fields");
  const addOutcome = element("duel-add-outcome");
  const error = element("duel-error");
  let saved;
  try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch { /* storage is optional in demo */ }
  let duels = restoreDuels(saved?.duels ?? saved, names);
  let pins = new Map(Object.entries(saved?.pins ?? {}));
  if (pinExample && !saved?.pinDefaultsApplied && duels.some(({ id, winner }) => id === seedDuel.id && !winner)) {
    for (const { id } of members) if (!pins.has(id)) pins.set(id, seedDuel.id);
  }
  let member = defaultMember;
  let selectedId;
  let display = { enabled: false };

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ duels, pins: Object.fromEntries(pins), pinDefaultsApplied: pinExample }));
    } catch { /* keep current demo in memory */ }
  }

  function pinnedDuel() {
    return duels.find((duel) => duel.id === pins.get(member) && !duel.winner);
  }

  function drawArena(duel) {
    const stakes = pools(duel);
    for (const side of sides) {
      const prefix = "duel-" + side;
      const label = duel.options[side];
      setText(prefix + "-mark", outcomeMark(label));
      setText(prefix + "-name", label);
      setText(prefix + "-stake", points(stakes[side]));
      drawSupporters(element(prefix + "-bettors"), duel, side);
    }
    const extra = Object.entries(duel.options).slice(sides.length);
    const more = element("duel-arena-more");
    more.hidden = !extra.length;
    more.replaceChildren(...extra.map(([side, label]) => {
      const preview = document.createElement("div");
      preview.className = "duel-more-outcome";
      const name = document.createElement("strong");
      name.textContent = label;
      const total = document.createElement("span");
      total.className = "duel-side-stake";
      total.textContent = points(stakes[side]);
      const row = document.createElement("div");
      row.className = "duel-supporters";
      row.setAttribute("role", "group");
      drawSupporters(row, duel, side);
      preview.append(name, total, row);
      return preview;
    }));
    setText("duel-title", duel.title);
    setText("duel-banner-status", "В банке " + points(bankTotal(stakes)));
  }

  function drawSupporters(row, duel, side) {
    const supporters = duel.bets.filter((bet) => bet.side === side);
    row.hidden = supporters.length === 0;
    row.setAttribute("aria-label", "Поставили · " + supporters.map(({ memberId }) => names.get(memberId)).join(", "));
    row.replaceChildren(...supporters.map(({ memberId }) => {
      const sticker = document.createElement("span");
      sticker.className = "sticker duel-supporter";
      sticker.setAttribute("aria-hidden", "true");
      sticker.title = names.get(memberId);
      setSticker(sticker, memberId);
      return sticker;
    }));
  }

  function changePin(duel) {
    pins = toggleDuelPin(pins, member, duel);
    save();
    drawBoard();
    if (display.board) {
      const row = [...activeList.children].find((item) => item.dataset.duelId === duel.id);
      row?.querySelector(".duel-compact-pin").focus();
    } else {
      document.querySelector('[data-view="duels"]').focus();
    }
  }

  function duelRow(duel, allowPin = false) {
    const row = element("duel-list-template").content.cloneNode(true);
    row.firstElementChild.dataset.duelId = duel.id;
    row.querySelector(".duel-compact-title").textContent = duel.title;
    row.querySelector(".duel-compact-options").textContent = Object.values(duel.options).join(" · ");
    const stakes = pools(duel);
    row.querySelector(".duel-compact-state").textContent = duel.winner
      ? outcomeText(duel)
      : "Банк " + points(bankTotal(stakes));
    const open = row.querySelector(".duel-compact-open");
    open.textContent = duel.winner ? "Итоги спора" : "Посмотреть спор";
    open.setAttribute("aria-label", open.textContent + " · " + duel.title);
    open.addEventListener("click", () => openDetail(duel.id));
    const pin = row.querySelector(".duel-compact-pin");
    pin.hidden = !allowPin;
    if (allowPin) {
      const isPinned = duel.id === pins.get(member);
      pin.textContent = isPinned ? "Открепить" : "Закрепить";
      pin.setAttribute("aria-label", pin.textContent + " · " + duel.title);
      pin.dataset.pinned = String(isPinned);
      pin.addEventListener("click", () => changePin(duel));
    }
    return row;
  }

  function drawBoard() {
    const pinned = display.featured && pinnedDuel();
    arena.hidden = !pinned;
    if (pinned) drawArena(pinned);
    if (!display.board && !display.widget) return;
    const active = duels.filter((duel) => !duel.winner);
    if (display.board) {
      pageViewer.value = member;
      setText("duel-page-balance", points(pointsBalance(duels, member)));
      const results = duels.filter((duel) => duel.winner);
      element("duel-pin-hint").hidden = Boolean(pinnedDuel()) || !active.length;
      element("duel-empty").hidden = Boolean(active.length);
      element("duel-results-group").hidden = !results.length;
      activeList.replaceChildren(...active.map((duel) => duelRow(duel, true)));
      element("duel-results").replaceChildren(...results.map((duel) => duelRow(duel)));
    }
    if (display.widget) {
      widgetList.replaceChildren(...active.map((duel) => duelRow(duel)));
      element("canvas-duels-empty").hidden = Boolean(active.length);
    }
  }

  function openDetail(id) {
    selectedId = id;
    viewer.value = member;
    pledge.reset();
    error.textContent = "";
    drawDetail();
    detail.showModal();
  }

  function selectMember(id) {
    member = id;
    viewer.value = id;
    pledge.reset();
    error.textContent = "";
    onMemberChange(id);
    if (detail.open) drawDetail();
  }

  function drawDetail() {
    const duel = duels.find(({ id }) => id === selectedId);
    const balance = pointsBalance(duels, viewer.value);
    const stakes = pools(duel);
    const payouts = duelPayouts(duel);
    const judge = viewer.value === duel.judge;
    const ownBet = duel.bets.some(({ memberId }) => memberId === viewer.value);
    setText("duel-detail-title", duel.title);
    setText("duel-host", "Ведущий · " + names.get(duel.judge) + " · демо");
    setText("duel-rule-text", duel.rule ?? "Ведущий объявляет согласованный исход спора.");
    setText("duel-balance", points(balance));
    setText("duel-bank", "Банк спора · " + points(bankTotal(stakes)));
    const outcomes = Object.entries(duel.options);
    element("duel-picks").replaceChildren(...outcomes.map(([side, label]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn duel-part-action";
      button.textContent = "Победа · " + label;
      button.addEventListener("click", () => act({ type: "resolve", side }));
      return button;
    }));

    const bets = document.createDocumentFragment();
    const template = element("duel-bet-template");
    for (const bet of duel.bets) {
      const row = template.content.cloneNode(true);
      setSticker(row.querySelector(".duel-bet-avatar"), bet.memberId);
      row.querySelector(".duel-bet-name").textContent = names.get(bet.memberId);
      row.querySelector(".duel-bet-side").textContent = duel.options[bet.side];
      row.querySelector(".duel-bet-value").textContent = duel.winner
        ? points(bet.amount) + " → " + points(payouts.get(bet.memberId) ?? 0)
        : points(bet.amount);
      bets.append(row);
    }
    element("duel-bets").replaceChildren(bets);

    pledge.hidden = Boolean(duel.winner) || judge || ownBet || balance === 0;
    pledge.elements.points.max = String(balance);
    pledge.elements.side.replaceChildren(...outcomes.map(([side, label]) => new Option(label, side)));
    element("duel-withdraw").hidden = Boolean(duel.winner) || !ownBet;
    element("duel-judge").hidden = Boolean(duel.winner) || !judge;
    element("duel-settlement").hidden = !duel.winner;
    if (duel.winner) {
      setText("duel-winner", outcomeText(duel));
      const note = duel.winner === "void"
        ? "Ничья или отмена. Ставки вернулись на баланс участников."
        : stakes[duel.winner] === 0
          ? "На победивший исход ставок не было. Очки возвращены."
          : "Победившие получили свои ставки и поделили очки проигравших пропорционально вкладу.";
      setText("duel-payout-note", note);
    }
  }

  function act(action) {
    if (!display.enabled) return;
    error.textContent = "";
    try {
      const updated = updateDuel(duels, selectedId, viewer.value, action);
      duels = duels.map((duel) => duel.id === selectedId ? updated : duel);
      if (updated.winner) {
        for (const [memberId, pinnedId] of pins) {
          if (pinnedId === updated.id) pins.delete(memberId);
        }
      }
      save();
      pledge.reset();
      drawBoard();
      drawDetail();
    } catch (reason) {
      error.textContent = reason.message;
    }
  }

  for (const select of [pageViewer, viewer, createForm.elements.judge]) {
    select.append(...members.map(({ id, name }) => new Option(name, id)));
  }
  element("duel-open").addEventListener("click", () => {
    const duel = pinnedDuel();
    if (duel) openDetail(duel.id);
  });
  element("duel-unpin").addEventListener("click", () => {
    const duel = pinnedDuel();
    if (duel) changePin(duel);
  });
  viewer.addEventListener("change", () => selectMember(viewer.value));
  pageViewer.addEventListener("change", () => selectMember(pageViewer.value));
  pledge.addEventListener("submit", (event) => {
    event.preventDefault();
    act({ type: "bet", side: pledge.elements.side.value, amount: pledge.elements.points.valueAsNumber });
  });
  element("duel-withdraw").addEventListener("click", () => act({ type: "withdraw" }));
  element("duel-pick-void").addEventListener("click", () => act({ type: "resolve", side: "void" }));

  function labelOutcomes() {
    const extra = [...outcomeFields.querySelectorAll(".duel-extra-field")];
    extra.forEach((field, index) => {
      field.querySelector("label span").textContent = "Исход " + (index + 3);
      field.querySelector("button").setAttribute("aria-label", "Удалить исход " + (index + 3));
    });
    addOutcome.disabled = outcomeFields.children.length >= MAX_OUTCOMES;
  }

  addOutcome.addEventListener("click", () => {
    const field = element("duel-extra-template").content.cloneNode(true);
    const input = field.querySelector("input");
    field.querySelector("button").addEventListener("click", (event) => {
      event.currentTarget.closest(".duel-extra-field").remove();
      labelOutcomes();
      addOutcome.focus();
    });
    outcomeFields.append(field);
    labelOutcomes();
    input.focus();
  });

  function openCreate() {
    if (!display.enabled) return;
    outcomeFields.querySelectorAll(".duel-extra-field").forEach((field) => field.remove());
    labelOutcomes();
    createForm.reset();
    createForm.elements.judge.value = seedDuel.judge;
    setText("duel-create-error", "");
    createDialog.showModal();
  }
  element("duel-new").addEventListener("click", openCreate);
  createForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!display.enabled) return;
    try {
      const id = globalThis.crypto?.randomUUID?.() ?? String(Date.now());
      const form = new FormData(createForm);
      const created = createDuel(id, { ...Object.fromEntries(form), outcomes: form.getAll("outcome") });
      duels.unshift(created);
      save();
      drawBoard();
      createDialog.close();
      if (display.board) activeList.querySelector(".duel-compact-open").focus();
      else openDetail(id);
    } catch (reason) {
      setText("duel-create-error", reason.message);
    }
  });

  return {
    openCreate,
    render(nextDisplay) {
      display = nextDisplay;
      element("duel-section").hidden = !display.board;
      drawBoard();
      if (!display.enabled) {
        if (detail.open) detail.close();
        if (createDialog.open) createDialog.close();
      }
    },
  };
}
