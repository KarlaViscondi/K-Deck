'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requireAuth } from '@/lib/data';
import { parseMoneyInput, roundMoney } from '@/lib/formatters';
import { addMonths, isValidMonthRef } from '@/lib/months';
import {
  buildCardImportFingerprint,
  filterNewImportItems,
  normalizeImportKeyText,
} from '@/lib/statement-import';
import type { CardExpenseType, CardOwnerType } from '@/lib/types';

export type ActionResult = {
  ok: boolean;
  message?: string;
  error?: string;
};

function revalidateCardRoutes() {
  revalidatePath('/');
  revalidatePath('/cartao');
  revalidatePath('/familia');
}

async function getClosedInvoiceMonths(
  supabase: Awaited<ReturnType<typeof requireAuth>>['supabase'],
  userId: string,
  invoiceMonths: string[]
): Promise<string[]> {
  const uniqueMonths = Array.from(new Set(invoiceMonths.filter(Boolean)));
  if (uniqueMonths.length === 0) return [];

  const { data } = await supabase
    .from('credit_card_invoice_status')
    .select('invoice_month')
    .eq('user_id', userId)
    .eq('is_closed', true)
    .in('invoice_month', uniqueMonths);

  return (data ?? []).map((r) => r.invoice_month).sort();
}

export async function saveCardExpenseAction(input: {
  id?: string;
  purchase_date: string;
  invoice_month: string;
  description: string;
  category: string;
  owner_type: CardOwnerType;
  family_member_id: string | null;
  expense_type: CardExpenseType;
  installment_current: number;
  installment_total: number;
  amount: string | number;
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
  const current = Math.floor(Number(input.installment_current) || 1);
  const total = Math.floor(Number(input.installment_total) || 1);

  if (!input.purchase_date || !/^\d{4}-\d{2}-\d{2}$/.test(input.purchase_date)) {
    return { ok: false, error: 'Informe uma data de compra válida.' };
  }
  if (!isValidMonthRef(input.invoice_month)) {
    return { ok: false, error: 'Mês da fatura inválido.' };
  }
  if (!description) {
    return { ok: false, error: 'Informe a descrição da compra.' };
  }
  if (!category) {
    return { ok: false, error: 'Informe a categoria.' };
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Informe um valor de parcela maior que zero.' };
  }
  if (current < 1 || total < 1) {
    return { ok: false, error: 'O número da parcela deve ser no mínimo 1.' };
  }
  if (current > total) {
    return {
      ok: false,
      error: `Parcela atual (${current}) não pode ser maior que o total de parcelas (${total}).`,
    };
  }
  if (total > 60) {
    return { ok: false, error: 'O número máximo de parcelas permitido é 60.' };
  }

  const ownerType: CardOwnerType = input.owner_type === 'family' ? 'family' : 'self';
  const familyMemberId = ownerType === 'family' ? input.family_member_id : null;

  if (ownerType === 'family' && !familyMemberId) {
    return { ok: false, error: 'Selecione o familiar responsável por esta compra.' };
  }

  // Garante coerência: se for de familiar, o tipo é 'third_party'
  const expenseType: CardExpenseType =
    ownerType === 'family'
      ? 'third_party'
      : input.expense_type === 'fixed_card'
        ? 'fixed_card'
        : 'variable';

  // Edição de um lançamento específico
  if (input.id) {
    const { data: existingRow } = await supabase
      .from('credit_card_expenses')
      .select('invoice_month')
      .eq('id', input.id)
      .eq('user_id', userId)
      .maybeSingle();

    const closedMonths = await getClosedInvoiceMonths(supabase, userId, [
      input.invoice_month,
      existingRow?.invoice_month ?? '',
    ]);
    if (closedMonths.length > 0) {
      return {
        ok: false,
        error: `A fatura de ${closedMonths.join(', ')} está fechada. Reabra a fatura para editar.`,
      };
    }

    const { error } = await supabase
      .from('credit_card_expenses')
      .update({
        purchase_date: input.purchase_date,
        invoice_month: input.invoice_month,
        description,
        category,
        owner_type: ownerType,
        family_member_id: familyMemberId,
        expense_type: expenseType,
        installment_current: current,
        installment_total: total,
        amount,
      })
      .eq('id', input.id)
      .eq('user_id', userId);

    if (error) {
      return { ok: false, error: `Erro ao atualizar lançamento: ${error.message}` };
    }

    revalidateCardRoutes();
    return { ok: true, message: 'Lançamento atualizado com sucesso.' };
  }

  const targetInsertMonths = [];
  for (let parcel = current; parcel <= total; parcel += 1) {
    targetInsertMonths.push(addMonths(input.invoice_month, parcel - current));
  }
  const closedMonths = await getClosedInvoiceMonths(supabase, userId, targetInsertMonths);
  if (closedMonths.length > 0) {
    return {
      ok: false,
      error: `A fatura de ${closedMonths.join(', ')} está fechada. Reabra a fatura para lançar.`,
    };
  }

  // Criação: se total > 1, gera automaticamente todas as parcelas de `current` até `total`
  const groupId = total > 1 ? randomUUID() : null;
  const rowsToInsert = [];

  for (let parcel = current; parcel <= total; parcel += 1) {
    const monthOffset = parcel - current;
    rowsToInsert.push({
      user_id: userId,
      purchase_date: input.purchase_date,
      invoice_month: addMonths(input.invoice_month, monthOffset),
      description,
      category,
      owner_type: ownerType,
      family_member_id: familyMemberId,
      expense_type: expenseType,
      installment_group_id: groupId,
      installment_current: parcel,
      installment_total: total,
      amount,
      is_sample: false,
    });
  }

  const { error } = await supabase.from('credit_card_expenses').insert(rowsToInsert);
  if (error) {
    return { ok: false, error: `Erro ao salvar compra no cartão: ${error.message}` };
  }

  revalidateCardRoutes();
  const count = rowsToInsert.length;
  return {
    ok: true,
    message:
      count > 1
        ? `Compra parcelada lançada: ${count} parcelas criadas automaticamente nos meses seguintes.`
        : 'Compra lançada com sucesso.',
  };
}

export async function deleteCardExpenseAction(params: {
  id: string;
  installment_group_id: string | null;
  mode: 'single' | 'group';
}): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  if (params.mode === 'group' && params.installment_group_id) {
    const { data: groupRows } = await supabase
      .from('credit_card_expenses')
      .select('invoice_month')
      .eq('installment_group_id', params.installment_group_id)
      .eq('user_id', userId);

    const closedMonths = await getClosedInvoiceMonths(
      supabase,
      userId,
      (groupRows ?? []).map((r) => r.invoice_month)
    );
    if (closedMonths.length > 0) {
      return {
        ok: false,
        error: `A fatura de ${closedMonths.join(', ')} está fechada. Reabra-a antes de excluir o parcelamento.`,
      };
    }

    const { error } = await supabase
      .from('credit_card_expenses')
      .delete()
      .eq('installment_group_id', params.installment_group_id)
      .eq('user_id', userId);

    if (error) {
      return { ok: false, error: `Erro ao excluir parcelamento: ${error.message}` };
    }

    revalidateCardRoutes();
    return { ok: true, message: 'Todo o parcelamento foi excluído.' };
  }

  const { data: singleRow } = await supabase
    .from('credit_card_expenses')
    .select('invoice_month')
    .eq('id', params.id)
    .eq('user_id', userId)
    .maybeSingle();

  if (singleRow) {
    const closedMonths = await getClosedInvoiceMonths(supabase, userId, [singleRow.invoice_month]);
    if (closedMonths.length > 0) {
      return {
        ok: false,
        error: `A fatura de ${closedMonths[0]} está fechada. Reabra a fatura para excluir.`,
      };
    }
  }

  const { error } = await supabase
    .from('credit_card_expenses')
    .delete()
    .eq('id', params.id)
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao excluir lançamento: ${error.message}` };
  }

  revalidateCardRoutes();
  return { ok: true, message: 'Parcela excluída com sucesso.' };
}

export interface ImportCardItemInput {
  purchase_date: string;
  invoice_month?: string;
  description: string;
  category: string;
  owner_type: CardOwnerType;
  family_member_id: string | null;
  expense_type: CardExpenseType;
  installment_current: number;
  installment_total: number;
  amount: number;
}

export async function importCardExpensesAction(params: {
  invoice_month: string;
  items: ImportCardItemInput[];
}): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  if (!isValidMonthRef(params.invoice_month)) {
    return { ok: false, error: 'Mês da fatura inválido.' };
  }

  if (!Array.isArray(params.items) || params.items.length === 0) {
    return { ok: false, error: 'Selecione ao menos um lançamento para importar.' };
  }

  const rowsToInsert = [];
  for (const item of params.items) {
    const description = item.description.trim();
    const category = item.category.trim() || 'Outros';
    const amount = parseMoneyInput(item.amount);
    const current = Math.max(1, Math.floor(Number(item.installment_current) || 1));
    const total = Math.max(current, Math.floor(Number(item.installment_total) || 1));

    if (!item.purchase_date || !/^\d{4}-\d{2}-\d{2}$/.test(item.purchase_date)) {
      return { ok: false, error: `Data inválida no item "${description || 'sem descrição'}".` };
    }
    if (!description) {
      return { ok: false, error: 'Todos os lançamentos selecionados precisam de descrição.' };
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: `Valor inválido no item "${description}".` };
    }

    const ownerType: CardOwnerType = item.owner_type === 'family' ? 'family' : 'self';
    const familyMemberId = ownerType === 'family' ? item.family_member_id : null;
    if (ownerType === 'family' && !familyMemberId) {
      return { ok: false, error: `Selecione o familiar responsável por "${description}".` };
    }

    const expenseType: CardExpenseType =
      ownerType === 'family'
        ? 'third_party'
        : item.expense_type === 'fixed_card'
          ? 'fixed_card'
          : 'variable';

    const baseInvoiceMonth =
      item.invoice_month && isValidMonthRef(item.invoice_month)
        ? item.invoice_month
        : params.invoice_month;

    const groupId = total > current ? randomUUID() : null;
    for (let parcel = current; parcel <= total; parcel += 1) {
      const monthOffset = parcel - current;
      rowsToInsert.push({
        user_id: userId,
        purchase_date: item.purchase_date,
        invoice_month: addMonths(baseInvoiceMonth, monthOffset),
        description,
        category,
        owner_type: ownerType,
        family_member_id: familyMemberId,
        expense_type: expenseType,
        installment_group_id: groupId,
        installment_current: parcel,
        installment_total: Math.min(60, total),
        amount,
        is_sample: false,
      });
    }
  }

  const targetMonths = Array.from(new Set(rowsToInsert.map((r) => r.invoice_month)));

  const closedMonths = await getClosedInvoiceMonths(supabase, userId, targetMonths);
  if (closedMonths.length > 0) {
    return {
      ok: false,
      error: `A fatura de ${closedMonths.join(', ')} está fechada e travada contra novos lançamentos. Reabra ou desmarque itens desse mês.`,
    };
  }

  // Busca lançamentos já existentes nos meses afetados para evitar duplicidades ao reimportar
  const { data: existingRows, error: fetchErr } = await supabase
    .from('credit_card_expenses')
    .select('invoice_month, purchase_date, description, amount, installment_current, installment_total')
    .eq('user_id', userId)
    .in('invoice_month', targetMonths);

  if (fetchErr) {
    return { ok: false, error: `Erro ao verificar lançamentos existentes: ${fetchErr.message}` };
  }

  const existingFingerprints = (existingRows ?? []).map(
    (r) =>
      `${r.invoice_month}|` +
      buildCardImportFingerprint({
        purchase_date: r.purchase_date,
        description: r.description,
        amount: Number(r.amount),
        installment_current: Number(r.installment_current),
        installment_total: Number(r.installment_total),
      })
  );

  // Soma por (mês + data + descrição) caso uma compra já tenha sido dividida entre pessoas
  const existingSumByDateDesc = new Map<string, number>();
  for (const r of existingRows ?? []) {
    const key = `${r.invoice_month}|${r.purchase_date}|${normalizeImportKeyText(r.description)}`;
    existingSumByDateDesc.set(
      key,
      roundMoney((existingSumByDateDesc.get(key) ?? 0) + Number(r.amount))
    );
  }

  const { toInsert, skippedCount } = filterNewImportItems(
    rowsToInsert,
    (item) => `${item.invoice_month}|${buildCardImportFingerprint(item)}`,
    existingFingerprints,
    (item) => {
      const key = `${item.invoice_month}|${item.purchase_date}|${normalizeImportKeyText(item.description)}`;
      const existingSum = existingSumByDateDesc.get(key);
      return (
        existingSum !== undefined && Math.abs(existingSum - Number(item.amount)) <= 0.01
      );
    }
  );

  if (toInsert.length === 0) {
    return {
      ok: true,
      message: `Nenhum lançamento novo encontrado — todos os ${skippedCount} item(ns) já estavam cadastrados nesta fatura.`,
    };
  }

  const { error } = await supabase.from('credit_card_expenses').insert(toInsert);
  if (error) {
    return { ok: false, error: `Erro ao importar fatura: ${error.message}` };
  }

  const insertedMonths = Array.from(new Set(toInsert.map((r) => r.invoice_month))).sort();
  const monthsText =
    insertedMonths.length > 1 ? insertedMonths.join(', ') : (insertedMonths[0] ?? params.invoice_month);

  revalidateCardRoutes();
  return {
    ok: true,
    message:
      skippedCount > 0
        ? `${toInsert.length} lançamento(s) novo(s) importado(s) para ${monthsText}. ${skippedCount} já existente(s) foram ignorado(s).`
        : `${toInsert.length} lançamento(s) importado(s) para ${monthsText}!`,
  };
}

export interface SplitShareInput {
  owner_type: CardOwnerType;
  family_member_id: string | null;
  amount: string | number;
}

export async function saveSplitCardExpenseAction(input: {
  purchase_date: string;
  invoice_month: string;
  description: string;
  category: string;
  installment_current: number;
  installment_total: number;
  total_amount: string | number;
  shares: SplitShareInput[];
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
  const totalAmount = parseMoneyInput(input.total_amount);
  const current = Math.max(1, Math.floor(Number(input.installment_current) || 1));
  const total = Math.max(current, Math.floor(Number(input.installment_total) || 1));

  if (!input.purchase_date || !/^\d{4}-\d{2}-\d{2}$/.test(input.purchase_date)) {
    return { ok: false, error: 'Informe uma data de compra válida.' };
  }
  if (!isValidMonthRef(input.invoice_month)) {
    return { ok: false, error: 'Mês da fatura inválido.' };
  }
  if (!description) {
    return { ok: false, error: 'Informe a descrição da compra.' };
  }
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    return { ok: false, error: 'Informe um valor total maior que zero.' };
  }

  const splitMonths = [];
  for (let parcel = current; parcel <= total; parcel += 1) {
    splitMonths.push(addMonths(input.invoice_month, parcel - current));
  }
  const closedSplitMonths = await getClosedInvoiceMonths(supabase, userId, splitMonths);
  if (closedSplitMonths.length > 0) {
    return {
      ok: false,
      error: `A fatura de ${closedSplitMonths.join(', ')} está fechada. Reabra a fatura para lançar.`,
    };
  }
  if (total > 60) {
    return { ok: false, error: 'O número máximo de parcelas permitido é 60.' };
  }

  const validShares = input.shares
    .map((s) => ({
      owner_type: (s.owner_type === 'family' ? 'family' : 'self') as CardOwnerType,
      family_member_id: s.owner_type === 'family' ? s.family_member_id : null,
      amount: parseMoneyInput(s.amount),
    }))
    .filter((s) => Number.isFinite(s.amount) && s.amount > 0);

  if (validShares.length < 2) {
    return {
      ok: false,
      error: 'Informe valores maiores que zero para pelo menos 2 pessoas na divisão.',
    };
  }

  const sharesSum = roundMoney(validShares.reduce((acc, s) => acc + s.amount, 0));
  if (Math.abs(sharesSum - totalAmount) > 0.01) {
    return {
      ok: false,
      error: `A soma das partes (${sharesSum.toFixed(2).replace('.', ',')}) deve ser igual ao valor da parcela (${totalAmount.toFixed(2).replace('.', ',')}).`,
    };
  }

  const rowsToInsert = [];
  for (const share of validShares) {
    if (share.owner_type === 'family' && !share.family_member_id) {
      return { ok: false, error: 'Familiar inválido na divisão.' };
    }

    const groupId = total > 1 ? randomUUID() : null;
    for (let parcel = current; parcel <= total; parcel += 1) {
      const monthOffset = parcel - current;
      rowsToInsert.push({
        user_id: userId,
        purchase_date: input.purchase_date,
        invoice_month: addMonths(input.invoice_month, monthOffset),
        description,
        category: category || 'Outros',
        owner_type: share.owner_type,
        family_member_id: share.family_member_id,
        expense_type: share.owner_type === 'family' ? 'third_party' : 'variable',
        installment_group_id: groupId,
        installment_current: parcel,
        installment_total: total,
        amount: share.amount,
        is_sample: false,
      });
    }
  }

  const { error } = await supabase.from('credit_card_expenses').insert(rowsToInsert);
  if (error) {
    return { ok: false, error: `Erro ao salvar compra dividida: ${error.message}` };
  }

  revalidateCardRoutes();
  return {
    ok: true,
    message: `Compra dividida entre ${validShares.length} pessoas e lançada com sucesso!`,
  };
}

export async function splitExistingCardExpenseAction(input: {
  expense_id: string;
  shares: SplitShareInput[];
  description?: string;
  category?: string;
  purchase_date?: string;
  invoice_month?: string;
  total_amount?: string | number;
}): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const { data: original, error: fetchErr } = await supabase
    .from('credit_card_expenses')
    .select('*')
    .eq('id', input.expense_id)
    .eq('user_id', userId)
    .maybeSingle();

  if (fetchErr || !original) {
    return { ok: false, error: 'Lançamento original não encontrado.' };
  }

  const closedSplitMonths = await getClosedInvoiceMonths(supabase, userId, [
    original.invoice_month,
    input.invoice_month ?? original.invoice_month,
  ]);
  if (closedSplitMonths.length > 0) {
    return {
      ok: false,
      error: `A fatura de ${closedSplitMonths.join(', ')} está fechada. Reabra a fatura para dividir.`,
    };
  }

  const parsedCustomTotal =
    input.total_amount !== undefined ? parseMoneyInput(input.total_amount) : NaN;
  const originalAmount =
    Number.isFinite(parsedCustomTotal) && parsedCustomTotal > 0
      ? parsedCustomTotal
      : roundMoney(Number(original.amount));
  const validShares = input.shares
    .map((s) => ({
      owner_type: (s.owner_type === 'family' ? 'family' : 'self') as CardOwnerType,
      family_member_id: s.owner_type === 'family' ? s.family_member_id : null,
      amount: parseMoneyInput(s.amount),
    }))
    .filter((s) => Number.isFinite(s.amount) && s.amount > 0);

  if (validShares.length < 2) {
    return {
      ok: false,
      error: 'Informe valores maiores que zero para pelo menos 2 pessoas na divisão.',
    };
  }

  const sharesSum = roundMoney(validShares.reduce((acc, s) => acc + s.amount, 0));
  if (Math.abs(sharesSum - originalAmount) > 0.01) {
    return {
      ok: false,
      error: `A soma das partes (R$ ${sharesSum.toFixed(2).replace('.', ',')}) deve ser igual ao valor original (R$ ${originalAmount.toFixed(2).replace('.', ',')}).`,
    };
  }

  const finalDescription = input.description?.trim() || original.description;
  const finalCategory = input.category?.trim() || original.category;
  const finalDate =
    input.purchase_date && /^\d{4}-\d{2}-\d{2}$/.test(input.purchase_date)
      ? input.purchase_date
      : original.purchase_date;
  const finalInvoiceMonth =
    input.invoice_month && isValidMonthRef(input.invoice_month)
      ? input.invoice_month
      : original.invoice_month;

  const rowsToInsert = validShares.map((share) => ({
    user_id: userId,
    purchase_date: finalDate,
    invoice_month: finalInvoiceMonth,
    description: finalDescription,
    category: finalCategory,
    owner_type: share.owner_type,
    family_member_id: share.family_member_id,
    expense_type: share.owner_type === 'family' ? 'third_party' : 'variable',
    installment_group_id: null,
    installment_current: original.installment_current,
    installment_total: original.installment_total,
    amount: share.amount,
    is_sample: Boolean(original.is_sample),
  }));

  const { error: insertErr } = await supabase
    .from('credit_card_expenses')
    .insert(rowsToInsert);

  if (insertErr) {
    return { ok: false, error: `Erro ao criar divisão: ${insertErr.message}` };
  }

  const { error: delErr } = await supabase
    .from('credit_card_expenses')
    .delete()
    .eq('id', original.id)
    .eq('user_id', userId);

  if (delErr) {
    return { ok: false, error: `Partes criadas, mas houve erro ao remover original: ${delErr.message}` };
  }

  revalidateCardRoutes();
  return {
    ok: true,
    message: `"${original.description}" dividido entre ${validShares.length} pessoas!`,
  };
}

export async function toggleMyCardInvoicePaidAction(input: {
  invoice_month: string;
  paid: boolean;
  paid_date?: string | null;
}): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  if (!isValidMonthRef(input.invoice_month)) {
    return { ok: false, error: 'Mês da fatura inválido.' };
  }

  const paidDate = input.paid
    ? input.paid_date && /^\d{4}-\d{2}-\d{2}$/.test(input.paid_date)
      ? input.paid_date
      : new Date().toISOString().slice(0, 10)
    : null;

  if (input.paid) {
    // Marca apenas compras próprias ainda em aberto (preserva datas de compras já pagas antes)
    const { error: expErr } = await supabase
      .from('credit_card_expenses')
      .update({ is_paid: true, paid_date: paidDate })
      .eq('user_id', userId)
      .eq('invoice_month', input.invoice_month)
      .eq('owner_type', 'self')
      .eq('is_paid', false);

    if (expErr) {
      return { ok: false, error: `Erro ao marcar compras como pagas: ${expErr.message}` };
    }
  } else {
    const { error: expErr } = await supabase
      .from('credit_card_expenses')
      .update({ is_paid: false, paid_date: null })
      .eq('user_id', userId)
      .eq('invoice_month', input.invoice_month)
      .eq('owner_type', 'self');

    if (expErr) {
      return { ok: false, error: `Erro ao reabrir compras do mês: ${expErr.message}` };
    }
  }

  const { error } = await supabase.from('credit_card_invoice_status').upsert(
    {
      user_id: userId,
      invoice_month: input.invoice_month,
      my_part_paid: input.paid,
      paid_date: paidDate,
    },
    { onConflict: 'user_id,invoice_month' }
  );

  if (error) {
    return { ok: false, error: `Erro ao atualizar pagamento da fatura: ${error.message}` };
  }

  revalidateCardRoutes();
  return {
    ok: true,
    message: input.paid
      ? 'Pagamento da sua parte confirmado! As suas compras foram marcadas como pagas.'
      : 'Confirmação de pagamento desfeita.',
  };
}

export async function toggleCardInvoiceClosedAction(input: {
  invoice_month: string;
  closed: boolean;
}): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  if (!isValidMonthRef(input.invoice_month)) {
    return { ok: false, error: 'Mês da fatura inválido.' };
  }

  const { error } = await supabase.from('credit_card_invoice_status').upsert(
    {
      user_id: userId,
      invoice_month: input.invoice_month,
      is_closed: input.closed,
      closed_at: input.closed ? new Date().toISOString() : null,
    },
    { onConflict: 'user_id,invoice_month' }
  );

  if (error) {
    return { ok: false, error: `Erro ao atualizar status da fatura: ${error.message}` };
  }

  revalidateCardRoutes();
  return {
    ok: true,
    message: input.closed
      ? `Fatura de ${input.invoice_month} fechada! Novos lançamentos e exclusões estão bloqueados.`
      : `Fatura de ${input.invoice_month} reaberta para alterações.`,
  };
}

export async function bulkDeleteCardExpensesAction(ids: string[]): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }
  const cleanIds = Array.from(new Set(ids.filter(Boolean)));
  if (cleanIds.length === 0) {
    return { ok: false, error: 'Selecione ao menos um lançamento para excluir.' };
  }

  const { data: targetRows, error: fetchErr } = await supabase
    .from('credit_card_expenses')
    .select('id, invoice_month')
    .eq('user_id', userId)
    .in('id', cleanIds);

  if (fetchErr) {
    return { ok: false, error: `Erro ao verificar lançamentos: ${fetchErr.message}` };
  }

  const closedMonths = await getClosedInvoiceMonths(
    supabase,
    userId,
    (targetRows ?? []).map((r) => r.invoice_month)
  );
  if (closedMonths.length > 0) {
    return {
      ok: false,
      error: `A fatura de ${closedMonths.join(', ')} está fechada. Reabra a fatura para excluir.`,
    };
  }

  const { error } = await supabase
    .from('credit_card_expenses')
    .delete()
    .eq('user_id', userId)
    .in('id', cleanIds);

  if (error) {
    return { ok: false, error: `Erro ao excluir lançamentos: ${error.message}` };
  }

  revalidateCardRoutes();
  return {
    ok: true,
    message: `${cleanIds.length} lançamento(s) excluído(s) do cartão.`,
  };
}

async function syncInvoicePaidSummary(
  supabase: Awaited<ReturnType<typeof requireAuth>>['supabase'],
  userId: string,
  invoiceMonth: string,
  fallbackDate: string | null
) {
  const { data: selfRows } = await supabase
    .from('credit_card_expenses')
    .select('is_paid, paid_date')
    .eq('user_id', userId)
    .eq('invoice_month', invoiceMonth)
    .eq('owner_type', 'self');

  const rows = selfRows ?? [];
  const allPaid = rows.length > 0 && rows.every((r) => Boolean(r.is_paid));
  const latestPaidDate =
    rows
      .map((r) => r.paid_date)
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop() ?? fallbackDate;

  await supabase.from('credit_card_invoice_status').upsert(
    {
      user_id: userId,
      invoice_month: invoiceMonth,
      my_part_paid: allPaid,
      paid_date: allPaid ? latestPaidDate : null,
    },
    { onConflict: 'user_id,invoice_month' }
  );
}

export async function toggleSingleCardExpensePaidAction(input: {
  id: string;
  paid: boolean;
  paid_date?: string | null;
}): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('credit_card_expenses')
    .select('id, invoice_month, owner_type')
    .eq('id', input.id)
    .eq('user_id', userId)
    .maybeSingle();

  if (fetchErr || !existing) {
    return { ok: false, error: 'Lançamento não encontrado.' };
  }
  if (existing.owner_type !== 'self') {
    return {
      ok: false,
      error: 'Compras de familiares são quitadas pela aba Acerto Família.',
    };
  }

  const closedMonths = await getClosedInvoiceMonths(supabase, userId, [existing.invoice_month]);
  if (closedMonths.length > 0) {
    return {
      ok: false,
      error: `A fatura de ${closedMonths[0]} está fechada. Reabra para alterar.`,
    };
  }

  const paidDate = input.paid
    ? input.paid_date && /^\d{4}-\d{2}-\d{2}$/.test(input.paid_date)
      ? input.paid_date
      : new Date().toISOString().slice(0, 10)
    : null;

  const { error } = await supabase
    .from('credit_card_expenses')
    .update({ is_paid: input.paid, paid_date: paidDate })
    .eq('id', input.id)
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao atualizar pagamento: ${error.message}` };
  }

  await syncInvoicePaidSummary(supabase, userId, existing.invoice_month, paidDate);
  revalidateCardRoutes();
  return {
    ok: true,
    message: input.paid ? 'Compra marcada como paga.' : 'Compra reaberta (A pagar).',
  };
}

export async function bulkMarkCardExpensesPaidAction(input: {
  ids: string[];
  paid_date?: string | null;
}): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }
  const cleanIds = Array.from(new Set(input.ids.filter(Boolean)));
  if (cleanIds.length === 0) {
    return { ok: false, error: 'Selecione ao menos um lançamento seu para marcar como pago.' };
  }

  const { data: targetRows, error: fetchErr } = await supabase
    .from('credit_card_expenses')
    .select('id, invoice_month, owner_type')
    .eq('user_id', userId)
    .in('id', cleanIds);

  if (fetchErr) {
    return { ok: false, error: `Erro ao consultar lançamentos: ${fetchErr.message}` };
  }

  const selfRows = (targetRows ?? []).filter((r) => r.owner_type === 'self');
  if (selfRows.length === 0) {
    return {
      ok: false,
      error: 'Apenas lançamentos seus ("Eu") podem ser marcados como pagos aqui; familiares usam o Acerto Família.',
    };
  }

  const affectedMonths = Array.from(new Set(selfRows.map((r) => r.invoice_month)));
  const closedMonths = await getClosedInvoiceMonths(supabase, userId, affectedMonths);
  if (closedMonths.length > 0) {
    return {
      ok: false,
      error: `A fatura de ${closedMonths.join(', ')} está fechada. Reabra para alterar.`,
    };
  }

  const paidDate =
    input.paid_date && /^\d{4}-\d{2}-\d{2}$/.test(input.paid_date)
      ? input.paid_date
      : new Date().toISOString().slice(0, 10);

  const selfIds = selfRows.map((r) => r.id);
  const { error } = await supabase
    .from('credit_card_expenses')
    .update({ is_paid: true, paid_date: paidDate })
    .eq('user_id', userId)
    .in('id', selfIds);

  if (error) {
    return { ok: false, error: `Erro ao marcar compras como pagas: ${error.message}` };
  }

  await Promise.all(
    affectedMonths.map((month) => syncInvoicePaidSummary(supabase, userId, month, paidDate))
  );

  revalidateCardRoutes();
  return {
    ok: true,
    message: `${selfIds.length} compra(s) marcada(s) como paga(s)!`,
  };
}
