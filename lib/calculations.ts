import { roundMoney, formatBRL, formatDateBR } from './formatters';
import { compareMonths, formatMonthLong, listMonthsBetween } from './months';
import type {
  CreditCardExpense,
  FamilyMember,
  FamilyPayment,
  HouseholdBill,
  MonthlyIncomeOverride,
  SavingsBox,
  SavingsTransaction,
  UserSettings,
  VaExpense,
} from './types';

/**
 * Resolve salário e crédito VA vigentes para um determinado mês (YYYY-MM),
 * aplicando em ordem cronológica os reajustes com effective_month <= monthRef.
 */
export function resolveMonthlyIncome(
  settings: Pick<UserSettings, 'monthly_salary' | 'monthly_va_credit'>,
  overrides: Pick<
    MonthlyIncomeOverride,
    'effective_month' | 'monthly_salary' | 'monthly_va_credit'
  >[],
  monthRef: string
): { salary: number; vaCredit: number } {
  let salary = roundMoney(Number(settings.monthly_salary) || 0);
  let vaCredit = roundMoney(Number(settings.monthly_va_credit) || 0);

  if (overrides.length === 0) {
    return { salary, vaCredit };
  }

  const sorted = [...overrides].sort((a, b) =>
    compareMonths(a.effective_month, b.effective_month)
  );

  for (const item of sorted) {
    if (compareMonths(item.effective_month, monthRef) > 0) break;
    if (item.monthly_salary !== null && item.monthly_salary !== undefined) {
      salary = roundMoney(Number(item.monthly_salary) || 0);
    }
    if (item.monthly_va_credit !== null && item.monthly_va_credit !== undefined) {
      vaCredit = roundMoney(Number(item.monthly_va_credit) || 0);
    }
  }

  return { salary, vaCredit };
}

export interface RealBudgetSummary {
  salary: number;
  householdTotal: number;
  householdFixed: number;
  householdVariable: number;
  householdPaid: number;
  householdPending: number;
  myCardTotal: number;
  myCardFixed: number;
  myCardVariable: number;
  totalMyExpenses: number;
  freeBalance: number;
  committedPercent: number;
  status: 'positive' | 'warning' | 'danger';
}

export interface InvoicePersonShare {
  key: string;
  label: string;
  color: string;
  amount: number;
  percent: number;
  isSelf: boolean;
}

export type InvoiceOverallStatus =
  | 'settled'
  | 'my_part_paid_waiting_family'
  | 'family_paid_waiting_me'
  | 'open';

export interface InvoiceCashflowSummary {
  invoiceTotal: number;
  myPart: number;
  myPartPaid: boolean;
  paidDate: string | null;
  myPartPaidAmount: number;
  myPartRemaining: number;
  familyPart: number;
  familyReceived: number;
  familyPending: number;
  familyOverpaid: number;
  totalRemainingToClose: number;
  status: 'ready' | 'waiting_family';
  statusLabel: string;
  overallStatus: InvoiceOverallStatus;
  overallStatusLabel: string;
  shares: InvoicePersonShare[];
}

export type FamilySettlementStatus = 'paid' | 'partial' | 'pending' | 'none';

export interface FamilyMemberSettlement {
  member: FamilyMember;
  expenses: CreditCardExpense[];
  payments: FamilyPayment[];
  totalSpent: number;
  totalPaid: number;
  pendingBalance: number;
  overpaidAmount: number;
  status: FamilySettlementStatus;
  statusLabel: string;
}

export type VaStatus = 'healthy' | 'warning' | 'exceeded' | 'before_start';

export interface VaMonthSummary {
  monthRef: string;
  previousBalance: number;
  monthlyCredit: number;
  totalAvailable: number;
  spentInMonth: number;
  finalBalance: number;
  usedPercent: number;
  status: VaStatus;
  statusLabel: string;
  isBeforeStart: boolean;
}

/**
 * 1. Meu Orçamento Real
 * NUNCA inclui gastos de familiares no cartão (owner_type = 'family') nem gastos no VA.
 */
export function calculateRealBudget(
  monthlySalary: number,
  householdBills: HouseholdBill[],
  cardExpenses: CreditCardExpense[]
): RealBudgetSummary {
  const salary = roundMoney(monthlySalary);

  let householdFixed = 0;
  let householdVariable = 0;
  let householdPaid = 0;
  let householdPending = 0;

  for (const bill of householdBills) {
    const val = Number(bill.amount) || 0;
    if (bill.bill_type === 'fixed') {
      householdFixed += val;
    } else {
      householdVariable += val;
    }
    if (bill.status === 'paid') {
      householdPaid += val;
    } else {
      householdPending += val;
    }
  }

  let myCardFixed = 0;
  let myCardVariable = 0;

  for (const expense of cardExpenses) {
    // Regra crítica: apenas a MINHA parte entra no orçamento real
    if (expense.owner_type !== 'self') continue;
    const val = Number(expense.amount) || 0;
    if (expense.expense_type === 'fixed_card') {
      myCardFixed += val;
    } else {
      myCardVariable += val;
    }
  }

  householdFixed = roundMoney(householdFixed);
  householdVariable = roundMoney(householdVariable);
  householdPaid = roundMoney(householdPaid);
  householdPending = roundMoney(householdPending);
  const householdTotal = roundMoney(householdFixed + householdVariable);

  myCardFixed = roundMoney(myCardFixed);
  myCardVariable = roundMoney(myCardVariable);
  const myCardTotal = roundMoney(myCardFixed + myCardVariable);

  const totalMyExpenses = roundMoney(householdTotal + myCardTotal);
  const freeBalance = roundMoney(salary - totalMyExpenses);
  const committedPercent =
    salary > 0 ? roundMoney((totalMyExpenses / salary) * 100) : totalMyExpenses > 0 ? 100 : 0;

  let status: RealBudgetSummary['status'] = 'positive';
  if (freeBalance < 0) {
    status = 'danger';
  } else if (committedPercent >= 80) {
    status = 'warning';
  }

  return {
    salary,
    householdTotal,
    householdFixed,
    householdVariable,
    householdPaid,
    householdPending,
    myCardTotal,
    myCardFixed,
    myCardVariable,
    totalMyExpenses,
    freeBalance,
    committedPercent,
    status,
  };
}

/**
 * 2. Fluxo de Caixa da Fatura do Cartão Compartilhado
 */
export function calculateInvoiceCashflow(
  cardExpenses: CreditCardExpense[],
  familyPayments: FamilyPayment[],
  familyMembers: FamilyMember[],
  selfColor = '#38bdf8',
  myPartPaid = false,
  paidDate: string | null = null
): InvoiceCashflowSummary {
  const memberMap = new Map(familyMembers.map((m) => [m.id, m]));
  const shareByKey = new Map<
    string,
    { label: string; color: string; amount: number; isSelf: boolean }
  >();

  let myPart = 0;
  let myPartPaidAmount = 0;
  let myPartUnpaidCount = 0;
  let mySelfCount = 0;
  let latestSelfPaidDate: string | null = paidDate;
  let familyPart = 0;

  for (const exp of cardExpenses) {
    const val = Number(exp.amount) || 0;
    if (exp.owner_type === 'self') {
      myPart += val;
      mySelfCount += 1;
      if (exp.is_paid) {
        myPartPaidAmount += val;
        if (exp.paid_date && (!latestSelfPaidDate || exp.paid_date > latestSelfPaidDate)) {
          latestSelfPaidDate = exp.paid_date;
        }
      } else {
        myPartUnpaidCount += 1;
      }
      const existing = shareByKey.get('self') ?? {
        label: 'Eu',
        color: selfColor,
        amount: 0,
        isSelf: true,
      };
      existing.amount += val;
      shareByKey.set('self', existing);
    } else {
      familyPart += val;
      const memberId = exp.family_member_id ?? 'unknown';
      const member = memberMap.get(memberId);
      const existing = shareByKey.get(memberId) ?? {
        label: member?.name ?? 'Familiar',
        color: member?.color ?? '#818cf8',
        amount: 0,
        isSelf: false,
      };
      existing.amount += val;
      shareByKey.set(memberId, existing);
    }
  }

  let familyReceived = 0;
  for (const p of familyPayments) {
    familyReceived += Number(p.amount) || 0;
  }

  myPart = roundMoney(myPart);
  myPartPaidAmount = roundMoney(myPartPaidAmount);
  familyPart = roundMoney(familyPart);
  const invoiceTotal = roundMoney(myPart + familyPart);
  familyReceived = roundMoney(familyReceived);

  // Se houver compras 'self' com controle individual (is_paid definido),
  // considera quitada apenas quando todas estiverem pagas; se nenhuma tiver is_paid=true,
  // mantém compatibilidade com o parâmetro myPartPaid (ex.: testes/fatura sem pendências).
  const hasAnyIndividualPaid = myPartPaidAmount > 0;
  const effectiveMyPartPaid =
    mySelfCount > 0 && hasAnyIndividualPaid
      ? myPartUnpaidCount === 0
      : mySelfCount > 0 && myPartPaid
        ? true
        : myPartPaid;

  const effectivePaidAmount = effectiveMyPartPaid ? myPart : myPartPaidAmount;
  const myPartRemaining = roundMoney(Math.max(0, myPart - effectivePaidAmount));

  const rawDiff = roundMoney(familyPart - familyReceived);
  const familyPending = rawDiff > 0 ? rawDiff : 0;
  const familyOverpaid = rawDiff < 0 ? Math.abs(rawDiff) : 0;

  const isReady = familyPending <= 0.009;
  const status: InvoiceCashflowSummary['status'] = isReady ? 'ready' : 'waiting_family';
  const statusLabel = isReady ? 'Pronta para pagar' : 'Aguardando família';

  const totalRemainingToClose = roundMoney(myPartRemaining + familyPending);

  let overallStatus: InvoiceOverallStatus = 'open';
  let overallStatusLabel = 'Em aberto (sua parte + família)';

  if (invoiceTotal <= 0) {
    overallStatus = 'settled';
    overallStatusLabel = 'Sem lançamentos no mês';
  } else if (effectiveMyPartPaid && isReady) {
    overallStatus = 'settled';
    overallStatusLabel = 'Fatura quitada';
  } else if (effectiveMyPartPaid && !isReady) {
    overallStatus = 'my_part_paid_waiting_family';
    overallStatusLabel = 'Minha parte paga · Aguardando família';
  } else if (!effectiveMyPartPaid && hasAnyIndividualPaid && myPartRemaining > 0) {
    overallStatus = 'open';
    overallStatusLabel = 'Parcial · Novas compras a pagar';
  } else if (!effectiveMyPartPaid && isReady) {
    overallStatus = 'family_paid_waiting_me';
    overallStatusLabel = familyPart > 0 ? 'Família quitada · Falta sua parte' : 'Aguardando seu pagamento';
  }

  const shares: InvoicePersonShare[] = Array.from(shareByKey.entries())
    .map(([key, item]) => ({
      key,
      label: item.label,
      color: item.color,
      amount: roundMoney(item.amount),
      percent: invoiceTotal > 0 ? roundMoney((item.amount / invoiceTotal) * 100) : 0,
      isSelf: item.isSelf,
    }))
    .sort((a, b) => {
      if (a.isSelf) return -1;
      if (b.isSelf) return 1;
      return b.amount - a.amount;
    });

  return {
    invoiceTotal,
    myPart,
    myPartPaid: effectiveMyPartPaid,
    paidDate: latestSelfPaidDate,
    myPartPaidAmount: effectivePaidAmount,
    myPartRemaining,
    familyPart,
    familyReceived,
    familyPending,
    familyOverpaid,
    totalRemainingToClose,
    status,
    statusLabel,
    overallStatus,
    overallStatusLabel,
    shares,
  };
}

/**
 * Consolidação do Acerto Família por pessoa no mês selecionado.
 * Mantém familiares inativos caso tenham gastos ou pagamentos no mês (preserva histórico).
 */
export function calculateFamilySettlement(
  familyMembers: FamilyMember[],
  cardExpenses: CreditCardExpense[],
  familyPayments: FamilyPayment[]
): FamilyMemberSettlement[] {
  const expensesByMember = new Map<string, CreditCardExpense[]>();
  const paymentsByMember = new Map<string, FamilyPayment[]>();

  for (const exp of cardExpenses) {
    if (exp.owner_type === 'family' && exp.family_member_id) {
      const list = expensesByMember.get(exp.family_member_id) ?? [];
      list.push(exp);
      expensesByMember.set(exp.family_member_id, list);
    }
  }

  for (const pay of familyPayments) {
    const list = paymentsByMember.get(pay.family_member_id) ?? [];
    list.push(pay);
    paymentsByMember.set(pay.family_member_id, list);
  }

  return familyMembers
    .filter((member) => {
      if (member.is_active) return true;
      const hasExp = (expensesByMember.get(member.id)?.length ?? 0) > 0;
      const hasPay = (paymentsByMember.get(member.id)?.length ?? 0) > 0;
      return hasExp || hasPay;
    })
    .map((member) => {
      const expenses = expensesByMember.get(member.id) ?? [];
      const payments = paymentsByMember.get(member.id) ?? [];

      const totalSpent = roundMoney(
        expenses.reduce((acc, item) => acc + (Number(item.amount) || 0), 0)
      );
      const totalPaid = roundMoney(
        payments.reduce((acc, item) => acc + (Number(item.amount) || 0), 0)
      );

      const rawDiff = roundMoney(totalSpent - totalPaid);
      const pendingBalance = rawDiff > 0 ? rawDiff : 0;
      const overpaidAmount = rawDiff < 0 ? Math.abs(rawDiff) : 0;

      let status: FamilySettlementStatus = 'none';
      let statusLabel = 'Sem gastos';

      if (totalSpent > 0) {
        if (pendingBalance <= 0.009) {
          status = 'paid';
          statusLabel = 'Quitado';
        } else if (totalPaid > 0) {
          status = 'partial';
          statusLabel = 'Parcial';
        } else {
          status = 'pending';
          statusLabel = 'Pendente';
        }
      } else if (totalPaid > 0) {
        status = 'paid';
        statusLabel = 'Quitado';
      }

      return {
        member,
        expenses,
        payments,
        totalSpent,
        totalPaid,
        pendingBalance,
        overpaidAmount,
        status,
        statusLabel,
      };
    });
}

/**
 * 3. Vale Alimentação (VA) — Rollover Acumulado Mês a Mês
 * Trata de forma segura meses anteriores ao va_start_month retornando saldo 0.
 */
export function calculateVaMonth(
  settings: Pick<UserSettings, 'monthly_va_credit' | 'va_initial_balance' | 'va_start_month'>,
  allVaExpenses: Pick<VaExpense, 'month_ref' | 'amount'>[],
  targetMonth: string,
  incomeOverrides: Pick<
    MonthlyIncomeOverride,
    'effective_month' | 'monthly_salary' | 'monthly_va_credit'
  >[] = []
): VaMonthSummary {
  const spentByMonth = new Map<string, number>();
  for (const exp of allVaExpenses) {
    const prev = spentByMonth.get(exp.month_ref) ?? 0;
    spentByMonth.set(exp.month_ref, roundMoney(prev + (Number(exp.amount) || 0)));
  }

  const spentInTarget = spentByMonth.get(targetMonth) ?? 0;

  if (compareMonths(targetMonth, settings.va_start_month) < 0) {
    return {
      monthRef: targetMonth,
      previousBalance: 0,
      monthlyCredit: 0,
      totalAvailable: 0,
      spentInMonth: spentInTarget,
      finalBalance: 0,
      usedPercent: 0,
      status: 'before_start',
      statusLabel: 'Anterior ao início',
      isBeforeStart: true,
    };
  }

  const timeline = listMonthsBetween(settings.va_start_month, targetMonth);
  let runningPrevious = roundMoney(Number(settings.va_initial_balance) || 0);

  let currentSummary: VaMonthSummary = {
    monthRef: targetMonth,
    previousBalance: 0,
    monthlyCredit: 0,
    totalAvailable: 0,
    spentInMonth: 0,
    finalBalance: 0,
    usedPercent: 0,
    status: 'healthy',
    statusLabel: 'Saudável',
    isBeforeStart: false,
  };

  for (const month of timeline) {
    const { vaCredit: monthlyCredit } = resolveMonthlyIncome(
      { monthly_salary: 0, monthly_va_credit: settings.monthly_va_credit },
      incomeOverrides,
      month
    );
    const spent = spentByMonth.get(month) ?? 0;
    const totalAvailable = roundMoney(runningPrevious + monthlyCredit);
    const finalBalance = roundMoney(totalAvailable - spent);
    const usedPercent =
      totalAvailable > 0 ? roundMoney((spent / totalAvailable) * 100) : spent > 0 ? 100 : 0;

    let status: VaStatus = 'healthy';
    let statusLabel = 'Saudável';
    if (finalBalance < 0) {
      status = 'exceeded';
      statusLabel = 'Excedido';
    } else if (usedPercent >= 85) {
      status = 'warning';
      statusLabel = 'Atenção';
    }

    currentSummary = {
      monthRef: month,
      previousBalance: runningPrevious,
      monthlyCredit,
      totalAvailable,
      spentInMonth: spent,
      finalBalance,
      usedPercent,
      status,
      statusLabel,
      isBeforeStart: false,
    };

    runningPrevious = finalBalance;
  }

  return currentSummary;
}

/**
 * Evolução mensal do VA ao longo dos 12 meses de um ano específico.
 */
export function calculateVaYearEvolution(
  settings: Pick<UserSettings, 'monthly_va_credit' | 'va_initial_balance' | 'va_start_month'>,
  allVaExpenses: Pick<VaExpense, 'month_ref' | 'amount'>[],
  year: number,
  incomeOverrides: Pick<
    MonthlyIncomeOverride,
    'effective_month' | 'monthly_salary' | 'monthly_va_credit'
  >[] = []
): VaMonthSummary[] {
  const rows: VaMonthSummary[] = [];
  for (let m = 1; m <= 12; m += 1) {
    const monthRef = `${String(year).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
    rows.push(calculateVaMonth(settings, allVaExpenses, monthRef, incomeOverrides));
  }
  return rows;
}

/**
 * Gera texto formatado para colar no WhatsApp com resumo do familiar no mês.
 */
export function buildWhatsAppSummary(params: {
  memberName: string;
  monthRef: string;
  expenses: CreditCardExpense[];
  totalSpent: number;
  totalPaid: number;
  pendingBalance: number;
  pixKey: string;
}): string {
  const { memberName, monthRef, expenses, totalSpent, totalPaid, pendingBalance, pixKey } =
    params;

  const lines: string[] = [
    `Olá ${memberName}! Segue o resumo do cartão de *${formatMonthLong(monthRef)}*:`,
    '',
  ];

  if (expenses.length === 0) {
    lines.push('Nenhuma compra lançada neste mês.');
  } else {
    for (const exp of expenses) {
      const parcela =
        exp.installment_total > 1
          ? ` (${exp.installment_current}/${exp.installment_total})`
          : '';
      lines.push(
        `• ${formatDateBR(exp.purchase_date)} - ${exp.description}${parcela}: ${formatBRL(exp.amount)}`
      );
    }
  }

  lines.push('');
  lines.push(`*Total do mês:* ${formatBRL(totalSpent)}`);
  if (totalPaid > 0) {
    lines.push(`*Já pago:* ${formatBRL(totalPaid)}`);
  }
  lines.push(
    pendingBalance > 0
      ? `*Falta pagar:* ${formatBRL(pendingBalance)}`
      : `*Status:* Quitado!`
  );

  if (pendingBalance > 0 && pixKey.trim()) {
    lines.push('');
    lines.push(`*Chave Pix:* ${pixKey.trim()}`);
  }

  return lines.join('\n');
}

export interface SavingsBoxSummary {
  box: SavingsBox;
  transactions: SavingsTransaction[];
  totalDeposited: number;
  totalWithdrawn: number;
  netInvested: number;
  currentBalance: number;
  accumulatedYield: number;
  yieldPercent: number;
  dailyBusinessYield: number;
  projectedMonthlyYield: number;
  projectedAnnualYield: number;
  targetProgressPercent: number | null;
}

/**
 * Taxa diária por dia útil (base 252 dias úteis/ano — padrão B3 para CDI).
 */
export function calculateDailyCdiRate(
  cdiAnnualRatePercent: number,
  boxCdiPercentage = 100
): number {
  if (cdiAnnualRatePercent <= 0 || boxCdiPercentage <= 0) return 0;
  const effectiveAnnual = (cdiAnnualRatePercent / 100) * (boxCdiPercentage / 100);
  return Math.pow(1 + effectiveAnnual, 1 / 252) - 1;
}

function isBusinessDayUtc(date: Date): boolean {
  const day = date.getUTCDay();
  return day >= 1 && day <= 5;
}

function parseIsoDateUtc(isoDate: string): Date {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatUtcDateIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Calcula o saldo e rendimento acumulado (juros compostos por dia útil)
 * de uma caixinha até `referenceDateIso` (padrão: hoje no fuso de Brasília).
 */
export function calculateSavingsBoxSummary(
  box: SavingsBox,
  boxTransactions: SavingsTransaction[],
  cdiAnnualRatePercent: number,
  referenceDateIso: string
): SavingsBoxSummary {
  const upToDate = boxTransactions.filter(
    (tx) => tx.transaction_date <= referenceDateIso
  );
  const sorted = [...upToDate].sort((a, b) =>
    a.transaction_date.localeCompare(b.transaction_date)
  );

  let totalDeposited = 0;
  let totalWithdrawn = 0;
  const deltaByDate = new Map<string, number>();

  for (const tx of sorted) {
    const val = Number(tx.amount) || 0;
    if (tx.tx_type === 'deposit') {
      totalDeposited += val;
      deltaByDate.set(tx.transaction_date, (deltaByDate.get(tx.transaction_date) ?? 0) + val);
    } else {
      totalWithdrawn += val;
      deltaByDate.set(tx.transaction_date, (deltaByDate.get(tx.transaction_date) ?? 0) - val);
    }
  }

  totalDeposited = roundMoney(totalDeposited);
  totalWithdrawn = roundMoney(totalWithdrawn);
  const netInvested = roundMoney(totalDeposited - totalWithdrawn);

  const dailyRate = calculateDailyCdiRate(cdiAnnualRatePercent, box.cdi_percentage);

  if (sorted.length === 0) {
    return {
      box,
      transactions: [],
      totalDeposited: 0,
      totalWithdrawn: 0,
      netInvested: 0,
      currentBalance: 0,
      accumulatedYield: 0,
      yieldPercent: 0,
      dailyBusinessYield: 0,
      projectedMonthlyYield: 0,
      projectedAnnualYield: 0,
      targetProgressPercent: box.target_amount ? 0 : null,
    };
  }

  const startDateIso = sorted[0].transaction_date;
  const endDateIso =
    referenceDateIso >= startDateIso ? referenceDateIso : startDateIso;

  let balance = 0;
  const cursor = parseIsoDateUtc(startDateIso);
  const end = parseIsoDateUtc(endDateIso);

  // Limite de segurança de 30 anos para evitar loop infinito com datas inválidas
  let guard = 0;
  while (cursor <= end && guard < 11000) {
    const iso = formatUtcDateIso(cursor);
    if (isBusinessDayUtc(cursor) && balance > 0 && dailyRate > 0) {
      balance = balance * (1 + dailyRate);
    }
    const delta = deltaByDate.get(iso) ?? 0;
    if (delta !== 0) {
      balance = Math.max(0, balance + delta);
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard += 1;
  }

  const currentBalance = roundMoney(balance);
  const accumulatedYield = roundMoney(currentBalance - netInvested);
  const yieldPercent =
    netInvested > 0 ? roundMoney((accumulatedYield / netInvested) * 100) : 0;

  const dailyBusinessYield = roundMoney(currentBalance * dailyRate);
  const projectedMonthlyYield = roundMoney(
    currentBalance * (Math.pow(1 + dailyRate, 21) - 1)
  );
  const projectedAnnualYield = roundMoney(
    currentBalance * (Math.pow(1 + dailyRate, 252) - 1)
  );
  const targetProgressPercent =
    box.target_amount && box.target_amount > 0
      ? roundMoney((currentBalance / box.target_amount) * 100)
      : null;

  return {
    box,
    transactions: [...upToDate].sort((a, b) =>
      b.transaction_date.localeCompare(a.transaction_date)
    ),
    totalDeposited,
    totalWithdrawn,
    netInvested,
    currentBalance,
    accumulatedYield,
    yieldPercent,
    dailyBusinessYield,
    projectedMonthlyYield,
    projectedAnnualYield,
    targetProgressPercent,
  };
}
