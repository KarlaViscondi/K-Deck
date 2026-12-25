import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/utils/supabase/server';
import {
  GUEST_COOKIE_NAME,
  GUEST_USER_ID,
  getDemoCardExpenses,
  getDemoCardInvoiceStatus,
  getDemoCardOwnerHints,
  getDemoDebitTransactions,
  getDemoFamilyMembers,
  getDemoFamilyPayments,
  getDemoHouseholdBills,
  getDemoIncomeOverrides,
  getDemoSavingsBoxes,
  getDemoSavingsTransactions,
  getDemoSettings,
  getDemoShoppingFrequentItems,
  getDemoShoppingItems,
  getDemoVaExpenses,
} from './demo-data';
import { addMonths, getCurrentMonthRef } from './months';
import {
  buildCardOwnerHintKey,
  normalizeImportKeyText,
  stripInstallmentSuffix,
  type CardOwnerHint,
} from './statement-import';
import type {
  CreditCardExpense,
  CreditCardInvoiceStatus,
  DebitTransaction,
  FamilyMember,
  FamilyPayment,
  HouseholdBill,
  MonthlyIncomeOverride,
  SavingsBox,
  SavingsTransaction,
  ShoppingFrequentItem,
  ShoppingItem,
  ShoppingSection,
  ShoppingUnit,
  UserSettings,
  VaExpense,
} from './types';

export const requireAuth = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  const userId = data?.claims?.sub;
  if (!error && userId) {
    const email = typeof data?.claims?.email === 'string' ? data.claims.email : '';
    return { supabase, userId, email, isGuest: false as const };
  }

  const cookieStore = await cookies();
  if (cookieStore.get(GUEST_COOKIE_NAME)?.value === '1') {
    return {
      supabase,
      userId: GUEST_USER_ID,
      email: 'visitante@kdeck.demo',
      isGuest: true as const,
    };
  }

  redirect('/login');
});

function normalizeSettings(row: Record<string, unknown>, userId: string): UserSettings {
  return {
    user_id: String(row.user_id ?? userId),
    monthly_salary: Number(row.monthly_salary ?? 0),
    monthly_va_credit: Number(row.monthly_va_credit ?? 0),
    va_initial_balance: Number(row.va_initial_balance ?? 0),
    va_start_month: String(row.va_start_month ?? getCurrentMonthRef()),
    pix_key: String(row.pix_key ?? ''),
    self_color: String(row.self_color ?? '#38bdf8'),
    card_closing_day: Number(row.card_closing_day ?? 10),
    card_due_day: Number(row.card_due_day ?? 17),
    cdi_annual_rate: Number(row.cdi_annual_rate ?? 14.15),
    hide_savings_values: Boolean(row.hide_savings_values ?? false),
  };
}

/**
 * Busca user_settings ou cria automaticamente no primeiro acesso pós-cadastro,
 * garantindo que o Dashboard e as demais páginas nunca quebrem antes do usuário salvar.
 */
export const getOrCreateUserSettings = cache(
  async (
    supabase: Awaited<ReturnType<typeof createClient>>,
    userId: string
  ): Promise<UserSettings> => {
  if (userId === GUEST_USER_ID) {
    return getDemoSettings(getCurrentMonthRef());
  }
  const { data: existing } = await supabase
    .from('user_settings')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (existing) {
    return normalizeSettings(existing, userId);
  }

  const defaultRow = {
    user_id: userId,
    monthly_salary: 0,
    monthly_va_credit: 0,
    va_initial_balance: 0,
    va_start_month: getCurrentMonthRef(),
    pix_key: '',
    self_color: '#38bdf8',
    card_closing_day: 10,
    card_due_day: 17,
    cdi_annual_rate: 14.15,
    hide_savings_values: false,
  };

  const { data: created } = await supabase
    .from('user_settings')
    .upsert(defaultRow, { onConflict: 'user_id', ignoreDuplicates: true })
    .select('*')
    .maybeSingle();

  return normalizeSettings(created ?? defaultRow, userId);
});

export const getFamilyMembers = cache(
  async (
    supabase: Awaited<ReturnType<typeof createClient>>,
    userId: string
  ): Promise<FamilyMember[]> => {
    if (userId === GUEST_USER_ID) {
      return getDemoFamilyMembers();
    }
    const { data } = await supabase
      .from('family_members')
      .select('*')
      .eq('user_id', userId)
      .order('is_active', { ascending: false })
      .order('name', { ascending: true });

    return (data ?? []).map((row) => ({
      id: row.id,
      user_id: row.user_id,
      name: row.name,
      color: row.color,
      is_active: Boolean(row.is_active),
      is_sample: Boolean(row.is_sample),
    }));
  }
);

export const getHouseholdBillsForMonth = cache(
  async (
    supabase: Awaited<ReturnType<typeof createClient>>,
    userId: string,
    monthRef: string
  ): Promise<HouseholdBill[]> => {
    if (userId === GUEST_USER_ID) {
      return getDemoHouseholdBills(monthRef);
    }
    const { data } = await supabase
      .from('household_bills')
      .select('*')
      .eq('user_id', userId)
      .eq('month_ref', monthRef)
      .order('due_date', { ascending: true })
      .order('created_at', { ascending: true });

    return (data ?? []).map((row) => ({
      id: row.id,
      user_id: row.user_id,
      month_ref: row.month_ref,
      due_date: row.due_date,
      description: row.description,
      category: row.category,
      bill_type: row.bill_type,
      amount: Number(row.amount),
      status: row.status,
      is_sample: Boolean(row.is_sample),
    }));
  }
);

export const getCardExpensesForMonth = cache(
  async (
    supabase: Awaited<ReturnType<typeof createClient>>,
    userId: string,
    monthRef: string
  ): Promise<CreditCardExpense[]> => {
    if (userId === GUEST_USER_ID) {
      return getDemoCardExpenses(monthRef);
    }
    const { data } = await supabase
      .from('credit_card_expenses')
      .select('*')
      .eq('user_id', userId)
      .eq('invoice_month', monthRef)
      .order('purchase_date', { ascending: false })
      .order('created_at', { ascending: false });

    return (data ?? []).map((row) => ({
      id: row.id,
      user_id: row.user_id,
      purchase_date: row.purchase_date,
      invoice_month: row.invoice_month,
      description: row.description,
      category: row.category,
      owner_type: row.owner_type,
      family_member_id: row.family_member_id,
      expense_type: row.expense_type,
      installment_group_id: row.installment_group_id,
      installment_current: Number(row.installment_current),
      installment_total: Number(row.installment_total),
      amount: Number(row.amount),
      is_paid: Boolean(row.is_paid ?? false),
      paid_date: row.paid_date ?? null,
      is_sample: Boolean(row.is_sample),
    }));
  }
);

export const getCardInvoiceStatusForMonth = cache(
  async (
    supabase: Awaited<ReturnType<typeof createClient>>,
    userId: string,
    monthRef: string
  ): Promise<CreditCardInvoiceStatus> => {
    if (userId === GUEST_USER_ID) {
      return getDemoCardInvoiceStatus(monthRef);
    }
    const { data } = await supabase
      .from('credit_card_invoice_status')
      .select('*')
      .eq('user_id', userId)
      .eq('invoice_month', monthRef)
      .maybeSingle();

    if (!data) {
      return {
        user_id: userId,
        invoice_month: monthRef,
        my_part_paid: false,
        paid_date: null,
        is_closed: false,
        closed_at: null,
      };
    }

    return {
      id: data.id,
      user_id: data.user_id,
      invoice_month: data.invoice_month,
      my_part_paid: Boolean(data.my_part_paid),
      paid_date: data.paid_date ?? null,
      is_closed: Boolean(data.is_closed),
      closed_at: data.closed_at ?? null,
    };
  }
);

export const getFamilyPaymentsForMonth = cache(
  async (
    supabase: Awaited<ReturnType<typeof createClient>>,
    userId: string,
    monthRef: string
  ): Promise<FamilyPayment[]> => {
    if (userId === GUEST_USER_ID) {
      return getDemoFamilyPayments(monthRef);
    }
    const { data } = await supabase
      .from('family_payments')
      .select('*')
      .eq('user_id', userId)
      .eq('invoice_month', monthRef)
      .order('payment_date', { ascending: false })
      .order('created_at', { ascending: false });

    return (data ?? []).map((row) => ({
      id: row.id,
      user_id: row.user_id,
      family_member_id: row.family_member_id,
      invoice_month: row.invoice_month,
      payment_date: row.payment_date,
      amount: Number(row.amount),
      notes: row.notes ?? '',
      is_sample: Boolean(row.is_sample),
    }));
  }
);

export const getAllVaExpensesUpTo = cache(
  async (
    supabase: Awaited<ReturnType<typeof createClient>>,
    userId: string,
    maxMonthRef: string
  ): Promise<VaExpense[]> => {
    if (userId === GUEST_USER_ID) {
      const currentMonth = getCurrentMonthRef();
      const prevMonth = addMonths(currentMonth, -1);
      return [...getDemoVaExpenses(prevMonth), ...getDemoVaExpenses(currentMonth)].filter(
        (e) => e.month_ref <= maxMonthRef
      );
    }
    const { data } = await supabase
      .from('va_expenses')
      .select('*')
      .eq('user_id', userId)
      .lte('month_ref', maxMonthRef)
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false });

    return (data ?? []).map((row) => ({
      id: row.id,
      user_id: row.user_id,
      expense_date: row.expense_date,
      month_ref: row.month_ref,
      merchant: row.merchant,
      category: row.category,
      amount: Number(row.amount),
      notes: row.notes ?? '',
      is_sample: Boolean(row.is_sample),
    }));
  }
);

export const getSavingsBoxes = cache(
  async (
    supabase: Awaited<ReturnType<typeof createClient>>,
    userId: string
  ): Promise<SavingsBox[]> => {
    if (userId === GUEST_USER_ID) {
      return getDemoSavingsBoxes();
    }
    const { data } = await supabase
      .from('savings_boxes')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });

    return (data ?? []).map((row) => ({
      id: row.id,
      user_id: row.user_id,
      name: row.name,
      institution: row.institution ?? '',
      cdi_percentage: Number(row.cdi_percentage ?? 100),
      target_amount: row.target_amount !== null ? Number(row.target_amount) : null,
      color: row.color ?? '#10b981',
      is_sample: Boolean(row.is_sample),
    }));
  }
);

export const getSavingsTransactions = cache(
  async (
    supabase: Awaited<ReturnType<typeof createClient>>,
    userId: string
  ): Promise<SavingsTransaction[]> => {
    if (userId === GUEST_USER_ID) {
      return getDemoSavingsTransactions(getCurrentMonthRef());
    }
    const { data } = await supabase
      .from('savings_transactions')
      .select('*')
      .eq('user_id', userId)
      .order('transaction_date', { ascending: false })
      .order('created_at', { ascending: false });

    return (data ?? []).map((row) => ({
      id: row.id,
      user_id: row.user_id,
      box_id: row.box_id,
      transaction_date: row.transaction_date,
      tx_type: row.tx_type,
      amount: Number(row.amount),
      notes: row.notes ?? '',
      is_sample: Boolean(row.is_sample),
    }));
  }
);

export const getDebitTransactionsForMonth = cache(
  async (
    supabase: Awaited<ReturnType<typeof createClient>>,
    userId: string,
    monthRef: string
  ): Promise<DebitTransaction[]> => {
    if (userId === GUEST_USER_ID) {
      return getDemoDebitTransactions(monthRef);
    }
    const { data } = await supabase
      .from('debit_transactions')
      .select('*')
      .eq('user_id', userId)
      .eq('month_ref', monthRef)
      .order('transaction_date', { ascending: false })
      .order('created_at', { ascending: false });

    return (data ?? []).map((row) => ({
      id: row.id,
      user_id: row.user_id,
      transaction_date: row.transaction_date,
      month_ref: row.month_ref,
      description: row.description,
      category: row.category,
      tx_type: row.tx_type,
      amount: Number(row.amount),
      notes: row.notes ?? '',
      is_sample: Boolean(row.is_sample),
    }));
  }
);

export async function getShoppingItems(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string
): Promise<ShoppingItem[]> {
  if (userId === GUEST_USER_ID) {
    return getDemoShoppingItems();
  }
  const { data } = await supabase
    .from('shopping_items')
    .select('*')
    .eq('user_id', userId)
    .order('is_checked', { ascending: true })
    .order('created_at', { ascending: false });

  return (data ?? []).map((row) => ({
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    section: (row.section ?? 'Outros') as ShoppingSection,
    quantity: Number(row.quantity ?? 1),
    unit: (row.unit ?? 'un') as ShoppingUnit,
    unit_price: Number(row.unit_price ?? 0),
    is_checked: Boolean(row.is_checked),
    notes: row.notes ?? '',
    created_at: row.created_at,
    updated_at: row.updated_at,
  }));
}

export async function getShoppingFrequentItems(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string
): Promise<ShoppingFrequentItem[]> {
  if (userId === GUEST_USER_ID) {
    return getDemoShoppingFrequentItems();
  }
  const { data } = await supabase
    .from('shopping_frequent_items')
    .select('*')
    .eq('user_id', userId)
    .order('times_bought', { ascending: false })
    .order('name', { ascending: true });

  return (data ?? []).map((row) => ({
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    normalized_name: row.normalized_name ?? row.name.toLowerCase().trim(),
    section: (row.section ?? 'Outros') as ShoppingSection,
    default_unit: (row.default_unit ?? 'un') as ShoppingUnit,
    last_price: Number(row.last_price ?? 0),
    times_bought: Number(row.times_bought ?? 0),
    created_at: row.created_at,
  }));
}

export const getMonthlyIncomeOverrides = cache(
  async (
    supabase: Awaited<ReturnType<typeof createClient>>,
    userId: string
  ): Promise<MonthlyIncomeOverride[]> => {
    if (userId === GUEST_USER_ID) {
      return getDemoIncomeOverrides();
    }
    const { data } = await supabase
      .from('monthly_income_overrides')
      .select('*')
      .eq('user_id', userId)
      .order('effective_month', { ascending: true });

    return (data ?? []).map((row) => ({
      id: row.id,
      user_id: row.user_id,
      effective_month: row.effective_month,
      monthly_salary: row.monthly_salary !== null ? Number(row.monthly_salary) : null,
      monthly_va_credit: row.monthly_va_credit !== null ? Number(row.monthly_va_credit) : null,
      notes: row.notes ?? '',
      created_at: row.created_at,
    }));
  }
);

export const getCardOwnerHints = cache(
  async (
    supabase: Awaited<ReturnType<typeof createClient>>,
    userId: string
  ): Promise<CardOwnerHint[]> => {
    if (userId === GUEST_USER_ID) {
      return getDemoCardOwnerHints();
    }
    const { data } = await supabase
      .from('credit_card_expenses')
      .select('description, owner_type, family_member_id, expense_type, category, installment_total')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(300);

    const seenKeys = new Set<string>();
    const hints: CardOwnerHint[] = [];

    for (const row of data ?? []) {
      const baseKey = normalizeImportKeyText(stripInstallmentSuffix(row.description ?? ''));
      if (!baseKey) continue;
      const key = buildCardOwnerHintKey(row.description ?? '', Number(row.installment_total ?? 1));
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      hints.push({
        key,
        baseKey,
        owner_type: row.owner_type === 'family' ? 'family' : 'self',
        family_member_id: row.family_member_id ?? null,
        expense_type: row.expense_type ?? 'variable',
        category: row.category ?? 'Outros',
      });
    }

    return hints;
  }
);
