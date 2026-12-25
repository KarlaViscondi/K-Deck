'use server';

import { revalidatePath } from 'next/cache';
import { requireAuth } from '@/lib/data';
import { formatBRL, parseMoneyInput, roundMoney } from '@/lib/formatters';
import { isValidMonthRef } from '@/lib/months';

export type ActionResult = {
  ok: boolean;
  message?: string;
  error?: string;
};

function revalidateFamilyRoutes() {
  revalidatePath('/');
  revalidatePath('/familia');
}

export async function addFamilyPaymentAction(input: {
  family_member_id: string;
  invoice_month: string;
  payment_date: string;
  amount: string | number;
  notes: string;
}): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const amount = parseMoneyInput(input.amount);

  if (!input.family_member_id) {
    return { ok: false, error: 'Familiar inválido.' };
  }
  if (!isValidMonthRef(input.invoice_month)) {
    return { ok: false, error: 'Mês da fatura inválido.' };
  }
  if (!input.payment_date || !/^\d{4}-\d{2}-\d{2}$/.test(input.payment_date)) {
    return { ok: false, error: 'Informe uma data de pagamento válida.' };
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Informe um valor recebido maior que zero.' };
  }

  const [{ data: memberExpenses }, { data: memberPayments }] = await Promise.all([
    supabase
      .from('credit_card_expenses')
      .select('amount')
      .eq('user_id', userId)
      .eq('invoice_month', input.invoice_month)
      .eq('owner_type', 'family')
      .eq('family_member_id', input.family_member_id),
    supabase
      .from('family_payments')
      .select('amount')
      .eq('user_id', userId)
      .eq('invoice_month', input.invoice_month)
      .eq('family_member_id', input.family_member_id),
  ]);

  const totalSpent = roundMoney(
    (memberExpenses ?? []).reduce((acc, r) => acc + Number(r.amount), 0)
  );
  const totalPaid = roundMoney(
    (memberPayments ?? []).reduce((acc, r) => acc + Number(r.amount), 0)
  );
  const pending = roundMoney(Math.max(0, totalSpent - totalPaid));

  if (pending <= 0.009) {
    return { ok: false, error: 'Este familiar já está quitado neste mês.' };
  }
  if (amount > pending + 0.009) {
    return {
      ok: false,
      error: `O valor informado (${formatBRL(amount)}) excede o saldo pendente de ${formatBRL(pending)}.`,
    };
  }

  const { error } = await supabase.from('family_payments').insert({
    user_id: userId,
    family_member_id: input.family_member_id,
    invoice_month: input.invoice_month,
    payment_date: input.payment_date,
    amount,
    notes: input.notes.trim(),
    is_sample: false,
  });

  if (error) {
    return { ok: false, error: `Erro ao registrar pagamento: ${error.message}` };
  }

  revalidateFamilyRoutes();
  return { ok: true, message: 'Pagamento registrado com sucesso.' };
}

export async function deleteFamilyPaymentAction(id: string): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const { error } = await supabase
    .from('family_payments')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao excluir pagamento: ${error.message}` };
  }

  revalidateFamilyRoutes();
  return { ok: true, message: 'Pagamento removido.' };
}
