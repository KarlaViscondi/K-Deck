'use server';

import { revalidatePath } from 'next/cache';
import { requireAuth } from '@/lib/data';
import { parseMoneyInput } from '@/lib/formatters';
import { addMonths, clampDayToMonth, isValidMonthRef } from '@/lib/months';
import type { BillStatus, BillType } from '@/lib/types';

export type ActionResult = {
  ok: boolean;
  message?: string;
  error?: string;
};

function revalidateFinanceRoutes() {
  revalidatePath('/');
  revalidatePath('/contas');
}

export async function saveHouseholdBillAction(input: {
  id?: string;
  month_ref: string;
  due_date: string;
  description: string;
  category: string;
  bill_type: BillType;
  amount: string | number;
  status: BillStatus;
}): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const description = input.description.trim();
  const category = input.category.trim();
  const amount = parseMoneyInput(input.amount);

  if (!isValidMonthRef(input.month_ref)) {
    return { ok: false, error: 'Mês de referência inválido.' };
  }
  if (!input.due_date || !/^\d{4}-\d{2}-\d{2}$/.test(input.due_date)) {
    return { ok: false, error: 'Informe uma data de vencimento válida.' };
  }
  if (!description) {
    return { ok: false, error: 'Informe a descrição da conta.' };
  }
  if (!category) {
    return { ok: false, error: 'Informe a categoria.' };
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Informe um valor maior que zero.' };
  }

  const payload = {
    user_id: userId,
    month_ref: input.month_ref,
    due_date: input.due_date,
    description,
    category,
    bill_type: input.bill_type === 'fixed' ? 'fixed' : 'variable',
    amount,
    status: input.status === 'paid' ? 'paid' : 'pending',
  };

  if (input.id) {
    const { error } = await supabase
      .from('household_bills')
      .update(payload)
      .eq('id', input.id)
      .eq('user_id', userId);

    if (error) {
      return { ok: false, error: `Erro ao atualizar conta: ${error.message}` };
    }
    revalidateFinanceRoutes();
    return { ok: true, message: 'Conta atualizada com sucesso.' };
  }

  const { error } = await supabase.from('household_bills').insert(payload);
  if (error) {
    return { ok: false, error: `Erro ao criar conta: ${error.message}` };
  }

  revalidateFinanceRoutes();
  return { ok: true, message: 'Conta adicionada com sucesso.' };
}

export async function toggleBillStatusAction(
  id: string,
  nextStatus: BillStatus
): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const { error } = await supabase
    .from('household_bills')
    .update({ status: nextStatus })
    .eq('id', id)
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao alterar status: ${error.message}` };
  }

  revalidateFinanceRoutes();
  return { ok: true };
}

export async function deleteHouseholdBillAction(id: string): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const { error } = await supabase
    .from('household_bills')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao excluir conta: ${error.message}` };
  }

  revalidateFinanceRoutes();
  return { ok: true, message: 'Conta excluída.' };
}

export async function duplicatePreviousFixedBillsAction(
  targetMonth: string
): Promise<ActionResult> {
  if (!isValidMonthRef(targetMonth)) {
    return { ok: false, error: 'Mês de destino inválido.' };
  }

  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }
  const prevMonth = addMonths(targetMonth, -1);

  const [{ data: prevFixed, error: prevErr }, { data: existingCurrent, error: curErr }] =
    await Promise.all([
      supabase
        .from('household_bills')
        .select('*')
        .eq('user_id', userId)
        .eq('month_ref', prevMonth)
        .eq('bill_type', 'fixed'),
      supabase
        .from('household_bills')
        .select('description, category, bill_type')
        .eq('user_id', userId)
        .eq('month_ref', targetMonth),
    ]);

  if (prevErr || curErr) {
    return { ok: false, error: 'Erro ao consultar contas para duplicação.' };
  }

  if (!prevFixed || prevFixed.length === 0) {
    return {
      ok: false,
      error: `Nenhuma conta fixa encontrada no mês anterior (${prevMonth}).`,
    };
  }

  const existingKeys = new Set(
    (existingCurrent ?? []).map(
      (b) => `${b.description.trim().toLowerCase()}|${b.category.trim().toLowerCase()}`
    )
  );

  const toInsert = prevFixed
    .filter((b) => {
      const key = `${b.description.trim().toLowerCase()}|${b.category.trim().toLowerCase()}`;
      return !existingKeys.has(key);
    })
    .map((b) => {
      const day = Number(String(b.due_date).slice(8, 10)) || 10;
      return {
        user_id: userId,
        month_ref: targetMonth,
        due_date: clampDayToMonth(targetMonth, day),
        description: b.description,
        category: b.category,
        bill_type: 'fixed' as const,
        amount: Number(b.amount),
        status: 'pending' as const,
        is_sample: false,
      };
    });

  if (toInsert.length === 0) {
    return {
      ok: true,
      message: 'Todas as contas fixas do mês anterior já existem neste mês.',
    };
  }

  const { error: insertErr } = await supabase.from('household_bills').insert(toInsert);
  if (insertErr) {
    return { ok: false, error: `Erro ao duplicar contas: ${insertErr.message}` };
  }

  revalidateFinanceRoutes();
  return {
    ok: true,
    message: `${toInsert.length} conta(s) fixa(s) duplicada(s) do mês anterior.`,
  };
}

export async function bulkDeleteHouseholdBillsAction(ids: string[]): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }
  const cleanIds = Array.from(new Set(ids.filter(Boolean)));
  if (cleanIds.length === 0) {
    return { ok: false, error: 'Selecione ao menos uma conta para excluir.' };
  }

  const { error } = await supabase
    .from('household_bills')
    .delete()
    .eq('user_id', userId)
    .in('id', cleanIds);

  if (error) {
    return { ok: false, error: `Erro ao excluir contas: ${error.message}` };
  }

  revalidateFinanceRoutes();
  return {
    ok: true,
    message: `${cleanIds.length} conta(s) da casa excluída(s).`,
  };
}

export async function bulkMarkHouseholdBillsPaidAction(ids: string[]): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }
  const cleanIds = Array.from(new Set(ids.filter(Boolean)));
  if (cleanIds.length === 0) {
    return { ok: false, error: 'Selecione ao menos uma conta para marcar como paga.' };
  }

  const { error } = await supabase
    .from('household_bills')
    .update({ status: 'paid' })
    .eq('user_id', userId)
    .in('id', cleanIds);

  if (error) {
    return { ok: false, error: `Erro ao marcar contas como pagas: ${error.message}` };
  }

  revalidateFinanceRoutes();
  return {
    ok: true,
    message: `${cleanIds.length} conta(s) marcada(s) como paga(s)!`,
  };
}
