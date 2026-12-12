import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import {
  getOrCreateUserSettings,
  getHouseholdBillsForMonth,
  getCardExpensesForMonth,
  getDebitTransactionsForMonth,
} from '@/lib/data';
import { calculateRealBudget } from '@/lib/calculations';
import { roundMoney } from '@/lib/formatters';
import { resolveMonthParam } from '@/lib/months';

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  if (error || !userId) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }

  const monthRef = resolveMonthParam(request.nextUrl.searchParams.get('mes') ?? undefined);

  const [settings, bills, cardExpenses, debitTransactions] = await Promise.all([
    getOrCreateUserSettings(supabase, userId),
    getHouseholdBillsForMonth(supabase, userId, monthRef),
    getCardExpensesForMonth(supabase, userId, monthRef),
    getDebitTransactionsForMonth(supabase, userId, monthRef),
  ]);

  const hasAnyActivity =
    bills.length > 0 || cardExpenses.length > 0 || debitTransactions.length > 0;
  const effectiveSalary = hasAnyActivity ? settings.monthly_salary : 0;

  const budget = calculateRealBudget(effectiveSalary, bills, cardExpenses);
  const debitExpensesTotal = debitTransactions
    .filter((t) => t.tx_type === 'expense')
    .reduce((acc, t) => acc + t.amount, 0);
  const debitIncomeTotal = debitTransactions
    .filter((t) => t.tx_type === 'income')
    .reduce((acc, t) => acc + t.amount, 0);

  const balance = roundMoney(budget.freeBalance + debitIncomeTotal - debitExpensesTotal);

  return NextResponse.json({ monthRef, balance });
}
