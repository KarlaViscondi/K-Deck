import {
  getAllVaExpensesUpTo,
  getMonthlyIncomeOverrides,
  getOrCreateUserSettings,
  getShoppingFrequentItems,
  getShoppingItems,
  requireAuth,
} from '@/lib/data';
import { calculateVaMonth } from '@/lib/calculations';
import { getCurrentMonthRef, resolveMonthParam } from '@/lib/months';
import { MercadoClient } from './MercadoClient';

export default async function MercadoPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const { supabase, userId } = await requireAuth();
  const params = await searchParams;
  const monthRef = resolveMonthParam(params.mes) || getCurrentMonthRef();

  const [settings, allVaExpenses, shoppingItems, frequentItems, incomeOverrides] =
    await Promise.all([
      getOrCreateUserSettings(supabase, userId),
      getAllVaExpensesUpTo(supabase, userId, monthRef),
      getShoppingItems(supabase, userId),
      getShoppingFrequentItems(supabase, userId),
      getMonthlyIncomeOverrides(supabase, userId),
    ]);

  const vaSummary = calculateVaMonth(settings, allVaExpenses, monthRef, incomeOverrides);

  return (
    <MercadoClient
      monthRef={monthRef}
      initialItems={shoppingItems}
      initialFrequentItems={frequentItems}
      vaAvailableBalance={vaSummary.finalBalance}
    />
  );
}
