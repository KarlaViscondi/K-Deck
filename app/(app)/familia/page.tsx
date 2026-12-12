import {
  requireAuth,
  getOrCreateUserSettings,
  getFamilyMembers,
  getCardExpensesForMonth,
  getFamilyPaymentsForMonth,
  getCardInvoiceStatusForMonth,
} from '@/lib/data';
import { calculateFamilySettlement, calculateInvoiceCashflow } from '@/lib/calculations';
import { resolveMonthParam } from '@/lib/months';
import FamiliaClient from './FamiliaClient';

export default async function FamiliaPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const params = await searchParams;
  const monthRef = resolveMonthParam(params.mes);
  const { supabase, userId } = await requireAuth();

  const [settings, familyMembers, cardExpenses, familyPayments, invoiceStatus] = await Promise.all([
    getOrCreateUserSettings(supabase, userId),
    getFamilyMembers(supabase, userId),
    getCardExpensesForMonth(supabase, userId, monthRef),
    getFamilyPaymentsForMonth(supabase, userId, monthRef),
    getCardInvoiceStatusForMonth(supabase, userId, monthRef),
  ]);

  const settlements = calculateFamilySettlement(familyMembers, cardExpenses, familyPayments);
  const invoice = calculateInvoiceCashflow(
    cardExpenses,
    familyPayments,
    familyMembers,
    settings.self_color,
    invoiceStatus.my_part_paid,
    invoiceStatus.paid_date
  );

  return (
    <FamiliaClient
      monthRef={monthRef}
      settlements={settlements}
      invoice={invoice}
      pixKey={settings.pix_key}
    />
  );
}
