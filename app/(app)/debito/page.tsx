import {
  requireAuth,
  getDebitTransactionsForMonth,
  getHouseholdBillsForMonth,
} from '@/lib/data';
import { addMonths, resolveMonthParam } from '@/lib/months';
import DebitoClient from './DebitoClient';

export default async function DebitoPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const params = await searchParams;
  const monthRef = resolveMonthParam(params.mes);
  const prevMonth = addMonths(monthRef, -1);
  const { supabase, userId } = await requireAuth();

  const [transactions, currentBills, prevBills] = await Promise.all([
    getDebitTransactionsForMonth(supabase, userId, monthRef),
    getHouseholdBillsForMonth(supabase, userId, monthRef),
    getHouseholdBillsForMonth(supabase, userId, prevMonth),
  ]);

  return (
    <DebitoClient
      monthRef={monthRef}
      transactions={transactions}
      householdBills={[...currentBills, ...prevBills]}
    />
  );
}
