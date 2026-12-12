const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export function formatBRL(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return brlFormatter.format(safe);
}

export function formatPercent(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe.toFixed(1).replace('.', ',')}%`;
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function parseMoneyInput(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? roundMoney(raw) : NaN;
  }
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/R\$/gi, '')
    .replace(/\s+/g, '');

  if (!cleaned) return NaN;

  // Aceita formatos pt-BR (1.234,56) e padrão (1234.56)
  const normalized = cleaned.includes(',')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned;

  const num = Number(normalized);
  return Number.isFinite(num) ? roundMoney(num) : NaN;
}

export function splitAmountEqually(total: number, count: number): number[] {
  if (count <= 0 || !Number.isFinite(total) || total <= 0) return [];
  const totalCents = Math.round(total * 100);
  const baseCents = Math.floor(totalCents / count);
  const remainder = totalCents % count;
  return Array.from({ length: count }, (_, idx) =>
    roundMoney((baseCents + (idx < remainder ? 1 : 0)) / 100)
  );
}

/**
 * Recalcula automaticamente os demais participantes não editados manualmente
 * quando o usuário altera o valor de uma das pessoas na divisão.
 */
export function recalculateSplitAmounts(params: {
  totalAmount: number;
  orderedCheckedKeys: string[];
  currentAmounts: Record<string, string>;
  editedKey: string;
  editedText: string;
  manualKeys: Set<string>;
}): { nextAmounts: Record<string, string>; nextManualKeys: Set<string> } {
  const {
    totalAmount,
    orderedCheckedKeys,
    currentAmounts,
    editedKey,
    editedText,
    manualKeys,
  } = params;

  const nextAmounts: Record<string, string> = {
    ...currentAmounts,
    [editedKey]: editedText,
  };
  const nextManualKeys = new Set(manualKeys);
  nextManualKeys.add(editedKey);

  const autoKeys = orderedCheckedKeys.filter((k) => !nextManualKeys.has(k));
  if (autoKeys.length === 0 || !Number.isFinite(totalAmount) || totalAmount <= 0) {
    return { nextAmounts, nextManualKeys };
  }

  let manualSum = 0;
  for (const key of orderedCheckedKeys) {
    if (!nextManualKeys.has(key)) continue;
    const val = parseMoneyInput(nextAmounts[key]);
    if (Number.isFinite(val) && val > 0) {
      manualSum += val;
    }
  }

  const remaining = roundMoney(Math.max(0, totalAmount - manualSum));
  const parts =
    remaining > 0
      ? splitAmountEqually(remaining, autoKeys.length)
      : autoKeys.map(() => 0);

  autoKeys.forEach((key, idx) => {
    nextAmounts[key] = String(parts[idx].toFixed(2)).replace('.', ',');
  });

  return { nextAmounts, nextManualKeys };
}
