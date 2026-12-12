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
import CartaoClient from './CartaoClient';

export default async function CartaoPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const params = await searchParams;
  const monthRef = resolveMonthParam(params.mes);
  const { supabase, userId } = await requireAuth();

  const [settings, familyMembers, expenses, familyPayments, invoiceStatus] = await Promise.all([
    getOrCreateUserSettings(supabase, userId),
    getFamilyMembers(supabase, userId),
    getCardExpensesForMonth(supabase, userId, monthRef),
    getFamilyPaymentsForMonth(supabase, userId, monthRef),
    getCardInvoiceStatusForMonth(supabase, userId, monthRef),
  ]);

  const invoiceCashflow = calculateInvoiceCashflow(
    expenses,
    familyPayments,
    familyMembers,
    settings.self_color,
    invoiceStatus.my_part_paid,
    invoiceStatus.paid_date
  );
  const familySettlements = calculateFamilySettlement(familyMembers, expenses, familyPayments);

  return (
    <CartaoClient
      monthRef={monthRef}
      expenses={expenses}
      familyMembers={familyMembers}
      invoiceCashflow={invoiceCashflow}
      familySettlements={familySettlements}
      selfColor={settings.self_color}
      closingDay={settings.card_closing_day}
      dueDay={settings.card_due_day}
    />
  );
}
