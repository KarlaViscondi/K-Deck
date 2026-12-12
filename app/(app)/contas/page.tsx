import { requireAuth, getHouseholdBillsForMonth } from '@/lib/data';
import { resolveMonthParam } from '@/lib/months';
import ContasClient from './ContasClient';

export default async function ContasPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const params = await searchParams;
  const monthRef = resolveMonthParam(params.mes);
  const { supabase, userId } = await requireAuth();
  const bills = await getHouseholdBillsForMonth(supabase, userId, monthRef);

  return <ContasClient monthRef={monthRef} bills={bills} />;
}
