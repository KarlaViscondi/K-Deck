'use server';

import { revalidatePath } from 'next/cache';
import { requireAuth } from '@/lib/data';
import { parseMoneyInput } from '@/lib/formatters';
import { isValidMonthRef } from '@/lib/months';

export type ActionResult = {
  ok: boolean;
  message?: string;
  error?: string;
};

function revalidateVaRoutes() {
  revalidatePath('/');
  revalidatePath('/va');
}

export async function saveVaExpenseAction(input: {
  id?: string;
  expense_date: string;
  month_ref: string;
  merchant: string;
  category: string;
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

  const merchant = input.merchant.trim();
  const category = input.category.trim();
  const amount = parseMoneyInput(input.amount);

  if (!input.expense_date || !/^\d{4}-\d{2}-\d{2}$/.test(input.expense_date)) {
    return { ok: false, error: 'Informe uma data válida.' };
  }
  if (!isValidMonthRef(input.month_ref)) {
    return { ok: false, error: 'Mês de referência inválido.' };
  }
  if (!merchant) {
    return { ok: false, error: 'Informe o estabelecimento.' };
  }
  if (!category) {
    return { ok: false, error: 'Informe a categoria.' };
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Informe um valor maior que zero.' };
  }

  const payload = {
    user_id: userId,
    expense_date: input.expense_date,
    month_ref: input.month_ref,
    merchant,
    category,
    amount,
    notes: input.notes.trim(),
  };

  if (input.id) {
    const { error } = await supabase
      .from('va_expenses')
      .update(payload)
      .eq('id', input.id)
      .eq('user_id', userId);

    if (error) {
      return { ok: false, error: `Erro ao atualizar gasto no VA: ${error.message}` };
    }
    revalidateVaRoutes();
    return { ok: true, message: 'Gasto no VA atualizado.' };
  }

  const { error } = await supabase.from('va_expenses').insert({
    ...payload,
    is_sample: false,
  });

  if (error) {
    return { ok: false, error: `Erro ao lançar gasto no VA: ${error.message}` };
  }

  revalidateVaRoutes();
  return { ok: true, message: 'Gasto no VA registrado com sucesso.' };
}

export async function deleteVaExpenseAction(id: string): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const { error } = await supabase
    .from('va_expenses')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao excluir gasto no VA: ${error.message}` };
  }

  revalidateVaRoutes();
  return { ok: true, message: 'Gasto removido.' };
}

export async function bulkDeleteVaExpensesAction(ids: string[]): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }
  const cleanIds = Array.from(new Set(ids.filter(Boolean)));
  if (cleanIds.length === 0) {
    return { ok: false, error: 'Selecione ao menos um gasto para excluir.' };
  }

  const { error } = await supabase
    .from('va_expenses')
    .delete()
    .eq('user_id', userId)
    .in('id', cleanIds);

  if (error) {
    return { ok: false, error: `Erro ao excluir gastos do VA: ${error.message}` };
  }

  revalidateVaRoutes();
  return {
    ok: true,
    message: `${cleanIds.length} gasto(s) do VA excluído(s).`,
  };
}
