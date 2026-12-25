import {
  requireAuth,
  getOrCreateUserSettings,
  getFamilyMembers,
  getMonthlyIncomeOverrides,
} from '@/lib/data';
import { resolveMonthParam } from '@/lib/months';
import ConfiguracoesClient from './ConfiguracoesClient';

export default async function ConfiguracoesPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const params = await searchParams;
  const monthRef = resolveMonthParam(params.mes);
  const { supabase, userId, isGuest } = await requireAuth();

  if (isGuest) {
    const [settings, familyMembers, incomeOverrides] = await Promise.all([
      getOrCreateUserSettings(supabase, userId),
      getFamilyMembers(supabase, userId),
      getMonthlyIncomeOverrides(supabase, userId),
    ]);
    return (
      <ConfiguracoesClient
        monthRef={monthRef}
        settings={settings}
        familyMembers={familyMembers}
        incomeOverrides={incomeOverrides}
        hasSampleData={false}
      />
    );
  }

  const [settings, familyMembers, incomeOverrides, sampleBills, sampleCard, sampleVa] =
    await Promise.all([
      getOrCreateUserSettings(supabase, userId),
      getFamilyMembers(supabase, userId),
      getMonthlyIncomeOverrides(supabase, userId),
      supabase
        .from('household_bills')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('is_sample', true),
      supabase
        .from('credit_card_expenses')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('is_sample', true),
      supabase
        .from('va_expenses')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('is_sample', true),
    ]);

  const hasSampleData =
    (sampleBills.count ?? 0) > 0 ||
    (sampleCard.count ?? 0) > 0 ||
    (sampleVa.count ?? 0) > 0 ||
    familyMembers.some((m) => m.is_sample);

  return (
    <ConfiguracoesClient
      monthRef={monthRef}
      settings={settings}
      familyMembers={familyMembers}
      incomeOverrides={incomeOverrides}
      hasSampleData={hasSampleData}
    />
  );
}
