'use server';

import { revalidatePath } from 'next/cache';
import { requireAuth } from '@/lib/data';
import { parseMoneyInput } from '@/lib/formatters';
import { isValidMonthRef } from '@/lib/months';
import {
  buildDebitImportFingerprint,
  filterNewImportItems,
} from '@/lib/statement-import';
import type { DebitTxType } from '@/lib/types';

export type ActionResult = {
  ok: boolean;
  message?: string;
  error?: string;
  importedMonth?: string;
};

function revalidateDebitRoutes() {
  revalidatePath('/');
  revalidatePath('/debito');
  revalidatePath('/contas');
}

export type DebitHouseholdMode = 'none' | 'create_paid' | 'mark_paid';

export async function saveDebitTransactionAction(input: {
  id?: string;
  transaction_date: string;
  month_ref: string;
  description: string;
  category: string;
  tx_type: DebitTxType;
  amount: string | number;
  notes: string;
  household_mode?: DebitHouseholdMode;
  existing_bill_id?: string;
  bill_type?: 'fixed' | 'variable';
}): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const householdMode: DebitHouseholdMode = input.household_mode ?? 'none';

  if (!input.id && householdMode === 'mark_paid') {
    if (!input.existing_bill_id) {
      return { ok: false, error: 'Selecione a conta da casa que foi paga.' };
    }
    const { error } = await supabase
      .from('household_bills')
      .update({ status: 'paid' })
      .eq('id', input.existing_bill_id)
      .eq('user_id', userId);

    if (error) {
      return { ok: false, error: `Erro ao dar baixa na conta da casa: ${error.message}` };
    }
    revalidateDebitRoutes();
    return {
      ok: true,
      message: 'Conta da casa marcada como Paga (sem duplicar no débito)!',
    };
  }

  const description = input.description.trim();
  const category = input.category.trim();
  const amount = parseMoneyInput(input.amount);

  if (!input.transaction_date || !/^\d{4}-\d{2}-\d{2}$/.test(input.transaction_date)) {
    return { ok: false, error: 'Informe uma data válida.' };
  }
  if (!isValidMonthRef(input.month_ref)) {
    return { ok: false, error: 'Mês de referência inválido.' };
  }
  if (!description) {
    return { ok: false, error: 'Informe a descrição do lançamento.' };
  }
  if (!category) {
    return { ok: false, error: 'Informe a categoria.' };
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Informe um valor maior que zero.' };
  }

  if (!input.id && householdMode === 'create_paid') {
    const { error } = await supabase.from('household_bills').insert({
      user_id: userId,
      month_ref: input.month_ref,
      due_date: input.transaction_date,
      description,
      category,
      bill_type: input.bill_type === 'fixed' ? 'fixed' : 'variable',
      amount,
      status: 'paid',
      is_sample: false,
    });

    if (error) {
      return { ok: false, error: `Erro ao cadastrar conta da casa: ${error.message}` };
    }
    revalidateDebitRoutes();
    return {
      ok: true,
      message: 'Cadastrado em Contas da Casa já com status Pago!',
    };
  }

  const payload = {
    user_id: userId,
    transaction_date: input.transaction_date,
    month_ref: input.month_ref,
    description,
    category,
    tx_type: input.tx_type === 'income' ? 'income' : 'expense',
    amount,
    notes: input.notes.trim(),
  };

  if (input.id) {
    const { error } = await supabase
      .from('debit_transactions')
      .update(payload)
      .eq('id', input.id)
      .eq('user_id', userId);

    if (error) {
      return { ok: false, error: `Erro ao atualizar lançamento: ${error.message}` };
    }
    revalidateDebitRoutes();
    return { ok: true, message: 'Lançamento atualizado.' };
  }

  const { error } = await supabase.from('debit_transactions').insert({
    ...payload,
    is_sample: false,
  });

  if (error) {
    return { ok: false, error: `Erro ao salvar no débito: ${error.message}` };
  }

  revalidateDebitRoutes();
  return { ok: true, message: 'Lançamento registrado no débito.' };
}

export async function deleteDebitTransactionAction(id: string): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const { error } = await supabase
    .from('debit_transactions')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao excluir lançamento: ${error.message}` };
  }

  revalidateDebitRoutes();
  return { ok: true, message: 'Lançamento removido.' };
}

export interface ImportDebitItemInput {
  transaction_date: string;
  description: string;
  category: string;
  tx_type: DebitTxType;
  amount: number;
  household_mode?: DebitHouseholdMode;
  existing_bill_id?: string;
  bill_type?: 'fixed' | 'variable';
}

export async function importDebitTransactionsAction(params: {
  items: ImportDebitItemInput[];
}): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  if (!Array.isArray(params.items) || params.items.length === 0) {
    return { ok: false, error: 'Selecione ao menos um item para importar.' };
  }

  const debitRows = [];
  const newBillsToCreate = [];
  const billIdsToMarkPaid = new Set<string>();

  for (const item of params.items) {
    const mode: DebitHouseholdMode = item.household_mode ?? 'none';

    if (mode === 'mark_paid') {
      if (!item.existing_bill_id) {
        return {
          ok: false,
          error: `Selecione qual conta já cadastrada corresponde a "${item.description}".`,
        };
      }
      billIdsToMarkPaid.add(item.existing_bill_id);
      continue;
    }

    const description = item.description.trim();
    const amount = parseMoneyInput(item.amount);
    if (!item.transaction_date || !/^\d{4}-\d{2}-\d{2}$/.test(item.transaction_date)) {
      return { ok: false, error: `Data inválida em "${description || 'item'}".` };
    }
    if (!description) {
      return { ok: false, error: 'Todos os itens precisam de descrição.' };
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: `Valor inválido em "${description}".` };
    }

    if (mode === 'create_paid') {
      newBillsToCreate.push({
        user_id: userId,
        month_ref: item.transaction_date.slice(0, 7),
        due_date: item.transaction_date,
        description,
        category: item.category.trim() || 'Outros',
        bill_type: item.bill_type === 'fixed' ? ('fixed' as const) : ('variable' as const),
        amount,
        status: 'paid' as const,
        is_sample: false,
      });
      continue;
    }

    debitRows.push({
      user_id: userId,
      transaction_date: item.transaction_date,
      month_ref: item.transaction_date.slice(0, 7),
      description,
      category: item.category.trim() || 'Outros',
      tx_type: (item.tx_type === 'income' ? 'income' : 'expense') as DebitTxType,
      amount,
      notes: 'Importado via OFX/CSV',
      is_sample: false,
    });
  }

  const allMonths = Array.from(
    new Set([
      ...debitRows.map((r) => r.month_ref),
      ...newBillsToCreate.map((b) => b.month_ref),
    ])
  ).sort();

  let insertedDebitCount = 0;
  let skippedDebitCount = 0;

  if (debitRows.length > 0) {
    const debitMonths = Array.from(new Set(debitRows.map((r) => r.month_ref)));
    const { data: existingRows, error: fetchErr } = await supabase
      .from('debit_transactions')
      .select('transaction_date, tx_type, description, amount')
      .eq('user_id', userId)
      .in('month_ref', debitMonths);

    if (fetchErr) {
      return {
        ok: false,
        error: `Erro ao verificar movimentações existentes: ${fetchErr.message}`,
      };
    }

    const existingFingerprints = (existingRows ?? []).map((r) =>
      buildDebitImportFingerprint({
        transaction_date: r.transaction_date,
        tx_type: r.tx_type as DebitTxType,
        description: r.description,
        amount: Number(r.amount),
      })
    );

    const { toInsert, skippedCount } = filterNewImportItems(
      debitRows,
      (item) => buildDebitImportFingerprint(item),
      existingFingerprints
    );

    skippedDebitCount = skippedCount;
    if (toInsert.length > 0) {
      const { error } = await supabase.from('debit_transactions').insert(toInsert);
      if (error) {
        return { ok: false, error: `Erro ao importar extrato: ${error.message}` };
      }
      insertedDebitCount = toInsert.length;
    }
  }

  let createdBillsCount = 0;
  let skippedBillsCount = 0;

  if (newBillsToCreate.length > 0) {
    const billMonths = Array.from(new Set(newBillsToCreate.map((b) => b.month_ref)));
    const { data: existingBills } = await supabase
      .from('household_bills')
      .select('due_date, description, amount')
      .eq('user_id', userId)
      .in('month_ref', billMonths);

    const existingBillFps = (existingBills ?? []).map((b) =>
      buildDebitImportFingerprint({
        transaction_date: b.due_date,
        tx_type: 'expense',
        description: b.description,
        amount: Number(b.amount),
      })
    );

    const { toInsert: billsToInsert, skippedCount: skippedBills } = filterNewImportItems(
      newBillsToCreate,
      (b) =>
        buildDebitImportFingerprint({
          transaction_date: b.due_date,
          tx_type: 'expense',
          description: b.description,
          amount: b.amount,
        }),
      existingBillFps
    );

    skippedBillsCount = skippedBills;
    if (billsToInsert.length > 0) {
      const { error: billErr } = await supabase.from('household_bills').insert(billsToInsert);
      if (billErr) {
        return {
          ok: false,
          error: `Erro ao cadastrar contas da casa: ${billErr.message}`,
        };
      }
      createdBillsCount = billsToInsert.length;
    }
  }

  let markedPaidCount = 0;
  if (billIdsToMarkPaid.size > 0) {
    const { error: updErr } = await supabase
      .from('household_bills')
      .update({ status: 'paid' })
      .eq('user_id', userId)
      .in('id', Array.from(billIdsToMarkPaid));

    if (updErr) {
      return { ok: false, error: `Erro ao dar baixa em contas da casa: ${updErr.message}` };
    }
    markedPaidCount = billIdsToMarkPaid.size;
  }

  const primaryMonth = allMonths[allMonths.length - 1];
  revalidateDebitRoutes();

  const parts: string[] = [];
  if (insertedDebitCount > 0) parts.push(`${insertedDebitCount} no Débito`);
  if (createdBillsCount > 0) parts.push(`${createdBillsCount} cadastrada(s) em Contas da Casa (Pago)`);
  if (markedPaidCount > 0) parts.push(`${markedPaidCount} conta(s) marcada(s) como Paga`);
  const totalSkipped = skippedDebitCount + skippedBillsCount;

  if (parts.length === 0) {
    return {
      ok: true,
      importedMonth: primaryMonth,
      message: `Nenhum lançamento novo — ${totalSkipped} item(ns) já estavam cadastrados.`,
    };
  }

  return {
    ok: true,
    importedMonth: primaryMonth,
    message:
      `Importação concluída: ${parts.join(', ')}.` +
      (totalSkipped > 0 ? ` ${totalSkipped} duplicado(s) ignorado(s).` : ''),
  };
}

export async function bulkDeleteDebitTransactionsAction(ids: string[]): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }
  const cleanIds = Array.from(new Set(ids.filter(Boolean)));
  if (cleanIds.length === 0) {
    return { ok: false, error: 'Selecione ao menos uma movimentação para excluir.' };
  }

  const { error } = await supabase
    .from('debit_transactions')
    .delete()
    .eq('user_id', userId)
    .in('id', cleanIds);

  if (error) {
    return { ok: false, error: `Erro ao excluir movimentações: ${error.message}` };
  }

  revalidateDebitRoutes();
  return {
    ok: true,
    message: `${cleanIds.length} movimentação(ões) excluída(s) do débito.`,
  };
}
