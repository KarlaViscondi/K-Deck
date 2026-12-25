import {
  requireAuth,
  getOrCreateUserSettings,
  getAllVaExpensesUpTo,
  getMonthlyIncomeOverrides,
} from '@/lib/data';
import { calculateVaMonth, calculateVaYearEvolution } from '@/lib/calculations';
import { getYearFromMonthRef, resolveMonthParam } from '@/lib/months';
import VaClient from './VaClient';

export default async function VaPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const params = await searchParams;
  const monthRef = resolveMonthParam(params.mes);
  const year = getYearFromMonthRef(monthRef);
  const endOfYear = `${String(year).padStart(4, '0')}-12`;
  const maxFetchMonth = monthRef > endOfYear ? monthRef : endOfYear;

  const { supabase, userId } = await requireAuth();
  const [settings, allVaExpenses, incomeOverrides] = await Promise.all([
    getOrCreateUserSettings(supabase, userId),
    getAllVaExpensesUpTo(supabase, userId, maxFetchMonth),
    getMonthlyIncomeOverrides(supabase, userId),
  ]);

  const summary = calculateVaMonth(settings, allVaExpenses, monthRef, incomeOverrides);
  const yearEvolution = calculateVaYearEvolution(settings, allVaExpenses, year, incomeOverrides);
  const monthExpenses = allVaExpenses.filter((e) => e.month_ref === monthRef);

  return (
    <VaClient
      monthRef={monthRef}
      year={year}
      vaStartMonth={settings.va_start_month}
      summary={summary}
      monthExpenses={monthExpenses}
      yearEvolution={yearEvolution}
    />
  );
}
