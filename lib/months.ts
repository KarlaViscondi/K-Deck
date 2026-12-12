const MONTH_SHORT_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
] as const;

const MONTH_LONG_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isValidMonthRef(value: string | undefined | null): value is string {
  return typeof value === 'string' && MONTH_REGEX.test(value);
}

export function getCurrentMonthRef(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

export function getTodayIsoBR(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function resolveMonthParam(raw?: string | string[]): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return isValidMonthRef(value) ? value : getCurrentMonthRef();
}

export function parseMonthRef(monthRef: string): { year: number; month: number } {
  const [y, m] = monthRef.split('-').map(Number);
  return { year: y, month: m };
}

export function addMonths(monthRef: string, delta: number): string {
  const { year, month } = parseMonthRef(monthRef);
  const total = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12;
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth + 1).padStart(2, '0')}`;
}

export function compareMonths(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function listMonthsBetween(startMonth: string, endMonth: string): string[] {
  if (compareMonths(startMonth, endMonth) > 0) {
    return [];
  }
  const result: string[] = [];
  let cursor = startMonth;
  let guard = 0;
  while (compareMonths(cursor, endMonth) <= 0 && guard < 240) {
    result.push(cursor);
    cursor = addMonths(cursor, 1);
    guard += 1;
  }
  return result;
}

export function formatMonthShort(monthRef: string): string {
  if (!isValidMonthRef(monthRef)) return monthRef;
  const { year, month } = parseMonthRef(monthRef);
  return `${MONTH_SHORT_PT[month - 1]}/${year}`;
}

export function formatMonthLong(monthRef: string): string {
  if (!isValidMonthRef(monthRef)) return monthRef;
  const { year, month } = parseMonthRef(monthRef);
  return `${MONTH_LONG_PT[month - 1]} de ${year}`;
}

export function getMonthShortLabel(monthNumber: number): string {
  return MONTH_SHORT_PT[monthNumber - 1] ?? '';
}

export function clampDayToMonth(monthRef: string, day: number): string {
  const { year, month } = parseMonthRef(monthRef);
  const lastDay = new Date(year, month, 0).getDate();
  const safeDay = Math.min(Math.max(1, day), lastDay);
  return `${monthRef}-${String(safeDay).padStart(2, '0')}`;
}

export function getYearFromMonthRef(monthRef: string): number {
  return parseMonthRef(monthRef).year;
}
