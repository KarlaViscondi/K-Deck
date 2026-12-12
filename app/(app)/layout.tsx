import type { ReactNode } from 'react';
import {
  requireAuth,
  getOrCreateUserSettings,
  getHouseholdBillsForMonth,
  getCardExpensesForMonth,
  getDebitTransactionsForMonth,
} from '@/lib/data';
import { calculateRealBudget } from '@/lib/calculations';
import { roundMoney } from '@/lib/formatters';
import { getCurrentMonthRef } from '@/lib/months';
import { AppShell } from '@/components/layout/AppShell';

export default async function ProtectedAppLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { supabase, userId, email } = await requireAuth();
  const currentMonth = getCurrentMonthRef();

  const [settings, bills, cardExpenses, debitTransactions] = await Promise.all([
    getOrCreateUserSettings(supabase, userId),
    getHouseholdBillsForMonth(supabase, userId, currentMonth),
    getCardExpensesForMonth(supabase, userId, currentMonth),
    getDebitTransactionsForMonth(supabase, userId, currentMonth),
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
  const initialAccountBalance = roundMoney(
    budget.freeBalance + debitIncomeTotal - debitExpensesTotal
  );

  return (
    <AppShell
      userEmail={email}
      initialHideSavings={settings.hide_savings_values}
      initialAccountBalance={initialAccountBalance}
    >
      {children}
    </AppShell>
  );
}
