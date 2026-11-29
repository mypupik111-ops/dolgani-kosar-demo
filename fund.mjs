export function reservedAmount(fund) {
  return fund.parts.reduce((amount, part) => amount + part.amount, 0);
}

export function fundPhase(fund, date) {
  if (reservedAmount(fund) < fund.principal) {
    return fund.deadline < date ? "expired" : "collecting";
  }
  if (fund.parts.every((part) => part.status === "closed")) return "closed";
  return fund.parts.some((part) => part.status !== "reserved") ? "active" : "ready";
}

export function returnAmounts(fund) {
  if (reservedAmount(fund) !== fund.principal) {
    throw new Error("Суммы возврата по частям появятся после полного сбора.");
  }
  const shares = fund.parts.map((part) => {
    const scaledInterest = part.amount * fund.rate;
    return {
      lenderId: part.lenderId,
      total: part.amount + Math.floor(scaledInterest / 10_000),
      remainder: scaledInterest % 10_000,
    };
  });
  const allocated = shares.reduce((sum, share) => sum + share.total, 0);
  const target = fund.total - allocated;
  const remainderOrder = [...shares].sort((a, b) => b.remainder - a.remainder);
  remainderOrder.slice(0, target).forEach((share) => { share.total += 1; });
  return new Map(shares.map(({ lenderId, total }) => [lenderId, total]));
}

export function outstandingFundTotal(fund, memberId, date) {
  if (fundPhase(fund, date) !== "active") return 0;
  const totals = returnAmounts(fund);
  return fund.parts.reduce((total, part) => {
    const outstanding = part.status === "received" || part.status === "returning";
    return outstanding && (memberId === part.lenderId || memberId === fund.borrowerId)
      ? total + totals.get(part.lenderId)
      : total;
  }, 0);
}

export function partAction(fund, part, viewer, phase) {
  if (phase === "collecting" && viewer === part.lenderId) return "withdraw";
  if (phase !== "ready" && phase !== "active") return null;
  if (viewer === fund.borrowerId) {
    if (part.status === "reserved") return "receive";
    if (part.status === "received") return "return";
  }
  if (viewer === part.lenderId && part.status === "returning") return "close";
  return null;
}

export function changeFund(fund, date, viewer, action) {
  const phase = fundPhase(fund, date);
  if (action.type === "reserve") {
    if (phase !== "collecting" || viewer === fund.borrowerId ||
        fund.parts.some((part) => viewer === part.lenderId)) {
      throw new Error("Сейчас нельзя забронировать ещё одну часть.");
    }
    const remaining = fund.principal - reservedAmount(fund);
    if (!Number.isInteger(action.amount) || action.amount < 1 || action.amount > remaining) {
      throw new Error("Укажите положительную сумму в пределах остатка, до двух знаков после запятой.");
    }
    return { ...fund, parts: [...fund.parts, { lenderId: viewer, amount: action.amount, status: "reserved" }] };
  }
  const part = fund.parts.find((item) => item.lenderId === action.lenderId);
  if (!part || partAction(fund, part, viewer, phase) !== action.type) {
    throw new Error("Это действие сейчас недоступно.");
  }
  if (action.type === "withdraw") {
    return { ...fund, parts: fund.parts.filter((item) => item !== part) };
  }
  const status = { receive: "received", return: "returning", close: "closed" }[action.type];
  return { ...fund, parts: fund.parts.map((item) => item === part ? { ...item, status } : item) };
}
