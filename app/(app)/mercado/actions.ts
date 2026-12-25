'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { getOrCreateUserSettings, requireAuth } from '@/lib/data';
import { getDemoShoppingFrequentItems } from '@/lib/demo-data';
import { parseMoneyInput, roundMoney } from '@/lib/formatters';
import { suggestInvoiceMonth } from '@/lib/statement-import';
import {
  calculateShoppingTotals,
  detectShoppingSection,
  isValidShoppingSection,
  normalizeShoppingName,
} from '@/lib/shopping';
import { DEFAULT_SHOPPING_CATALOG } from '@/lib/shopping-catalog';
import {
  SHOPPING_UNITS,
  type ShoppingItem,
  type ShoppingPaymentTarget,
  type ShoppingSection,
  type ShoppingUnit,
} from '@/lib/types';

export type ShoppingActionResult = {
  ok: boolean;
  message?: string;
  error?: string;
  item?: ShoppingItem;
};

function sanitizeUnit(unit?: string): ShoppingUnit {
  return (SHOPPING_UNITS as readonly string[]).includes(unit ?? '')
    ? (unit as ShoppingUnit)
    : 'un';
}

function sanitizeSection(section: string | undefined, name: string): ShoppingSection {
  if (section && isValidShoppingSection(section)) {
    return section;
  }
  return detectShoppingSection(name);
}

function revalidateMarketRoutes(extraPaths: string[] = []) {
  revalidatePath('/mercado');
  for (const p of extraPaths) {
    revalidatePath(p);
  }
}

export async function addShoppingItemAction(input: {
  name: string;
  section?: string;
  quantity?: string | number;
  unit?: string;
  unit_price?: string | number;
  notes?: string;
}): Promise<ShoppingActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  const name = input.name.trim();
  if (!name) {
    return { ok: false, error: 'Informe o nome do item.' };
  }

  const quantity = Math.max(0.001, Number(input.quantity) || 1);
  const unitPrice = Math.max(0, parseMoneyInput(input.unit_price ?? 0));
  const section = sanitizeSection(input.section, name);
  const unit = sanitizeUnit(input.unit);

  if (isGuest) {
    const now = new Date().toISOString();
    return {
      ok: true,
      message: 'Modo visitante: item adicionado apenas visualmente.',
      item: {
        id: randomUUID(),
        user_id: userId,
        name,
        section,
        quantity,
        unit,
        unit_price: unitPrice,
        is_checked: false,
        notes: input.notes?.trim() || '',
        created_at: now,
        updated_at: now,
      },
    };
  }

  const { data, error } = await supabase
    .from('shopping_items')
    .insert({
      user_id: userId,
      name,
      section,
      quantity,
      unit,
      unit_price: unitPrice,
      is_checked: false,
      notes: (input.notes ?? '').trim(),
    })
    .select('*')
    .single();

  if (error || !data) {
    return { ok: false, error: `Erro ao adicionar item: ${error?.message ?? 'desconhecido'}` };
  }

  revalidateMarketRoutes();
  return {
    ok: true,
    message: `"${name}" adicionado à lista.`,
    item: {
      id: data.id,
      user_id: data.user_id,
      name: data.name,
      section: data.section as ShoppingSection,
      quantity: Number(data.quantity),
      unit: data.unit as ShoppingUnit,
      unit_price: Number(data.unit_price),
      is_checked: Boolean(data.is_checked),
      notes: data.notes ?? '',
      created_at: data.created_at,
      updated_at: data.updated_at,
    },
  };
}

export async function toggleShoppingItemAction(input: {
  id: string;
  is_checked: boolean;
}): Promise<ShoppingActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const { error } = await supabase
    .from('shopping_items')
    .update({ is_checked: input.is_checked })
    .eq('id', input.id)
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao atualizar item: ${error.message}` };
  }

  revalidateMarketRoutes();
  return { ok: true };
}

export async function updateShoppingItemAction(input: {
  id: string;
  name?: string;
  section?: string;
  quantity?: string | number;
  unit?: string;
  unit_price?: string | number;
  notes?: string;
}): Promise<ShoppingActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) {
    const trimmed = input.name.trim();
    if (!trimmed) return { ok: false, error: 'Nome do item não pode ficar vazio.' };
    patch.name = trimmed;
  }
  if (input.section !== undefined && isValidShoppingSection(input.section)) {
    patch.section = input.section;
  }
  if (input.quantity !== undefined) {
    const qty = Number(input.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      return { ok: false, error: 'Quantidade deve ser maior que zero.' };
    }
    patch.quantity = qty;
  }
  if (input.unit !== undefined) {
    patch.unit = sanitizeUnit(input.unit);
  }
  if (input.unit_price !== undefined) {
    const price = parseMoneyInput(input.unit_price);
    if (!Number.isFinite(price) || price < 0) {
      return { ok: false, error: 'Preço unitário inválido.' };
    }
    patch.unit_price = price;
  }
  if (input.notes !== undefined) {
    patch.notes = input.notes.trim();
  }

  if (Object.keys(patch).length === 0) {
    return { ok: true };
  }

  const { error } = await supabase
    .from('shopping_items')
    .update(patch)
    .eq('id', input.id)
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao atualizar item: ${error.message}` };
  }

  revalidateMarketRoutes();
  return { ok: true };
}

export async function deleteShoppingItemAction(id: string): Promise<ShoppingActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const { error } = await supabase
    .from('shopping_items')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao excluir item: ${error.message}` };
  }

  revalidateMarketRoutes();
  return { ok: true };
}

export async function addFromFrequentAction(frequentId: string): Promise<ShoppingActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    const freq = getDemoShoppingFrequentItems().find((f) => f.id === frequentId);
    const now = new Date().toISOString();
    return {
      ok: true,
      message: 'Modo visitante: item adicionado apenas visualmente.',
      item: freq
        ? {
            id: randomUUID(),
            user_id: userId,
            name: freq.name,
            section: freq.section,
            quantity: 1,
            unit: freq.default_unit,
            unit_price: freq.last_price,
            is_checked: false,
            notes: '',
            created_at: now,
            updated_at: now,
          }
        : undefined,
    };
  }

  const { data: freq, error: freqErr } = await supabase
    .from('shopping_frequent_items')
    .select('*')
    .eq('id', frequentId)
    .eq('user_id', userId)
    .single();

  if (freqErr || !freq) {
    return { ok: false, error: 'Item frequente não encontrado.' };
  }

  const { data: inserted, error } = await supabase
    .from('shopping_items')
    .insert({
      user_id: userId,
      name: freq.name,
      section: freq.section,
      quantity: 1,
      unit: freq.default_unit,
      unit_price: Number(freq.last_price ?? 0),
      is_checked: false,
      notes: '',
    })
    .select('*')
    .single();

  if (error || !inserted) {
    return { ok: false, error: `Erro ao adicionar item frequente: ${error?.message ?? ''}` };
  }

  revalidateMarketRoutes();
  return {
    ok: true,
    message: `"${freq.name}" adicionado à lista.`,
    item: {
      id: inserted.id,
      user_id: inserted.user_id,
      name: inserted.name,
      section: inserted.section as ShoppingSection,
      quantity: Number(inserted.quantity),
      unit: inserted.unit as ShoppingUnit,
      unit_price: Number(inserted.unit_price),
      is_checked: Boolean(inserted.is_checked),
      notes: inserted.notes ?? '',
      created_at: inserted.created_at,
      updated_at: inserted.updated_at,
    },
  };
}

export async function saveFrequentItemAction(input: {
  name: string;
  section?: string;
  default_unit?: string;
  last_price?: string | number;
}): Promise<ShoppingActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }
  const name = input.name.trim();
  const normalizedName = normalizeShoppingName(name);
  if (!name || !normalizedName) {
    return { ok: false, error: 'Informe o nome do item frequente.' };
  }

  const section = sanitizeSection(input.section, name);
  const unit = sanitizeUnit(input.default_unit);
  const lastPrice = Math.max(0, parseMoneyInput(input.last_price ?? 0));

  const { error } = await supabase.from('shopping_frequent_items').upsert(
    {
      user_id: userId,
      name,
      normalized_name: normalizedName,
      section,
      default_unit: unit,
      last_price: lastPrice,
    },
    { onConflict: 'user_id,normalized_name' }
  );

  if (error) {
    return { ok: false, error: `Erro ao salvar item frequente: ${error.message}` };
  }

  revalidateMarketRoutes();
  return { ok: true, message: `"${name}" salvo nos itens frequentes.` };
}

export async function deleteFrequentItemAction(id: string): Promise<ShoppingActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const { error } = await supabase
    .from('shopping_frequent_items')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao remover item frequente: ${error.message}` };
  }

  revalidateMarketRoutes();
  return { ok: true };
}

export async function seedShoppingCatalogAction(): Promise<ShoppingActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const rows = DEFAULT_SHOPPING_CATALOG.map((item) => ({
    user_id: userId,
    name: item.name,
    normalized_name: normalizeShoppingName(item.name),
    section: item.section,
    default_unit: item.default_unit,
    last_price: 0,
    times_bought: 0,
  }));

  const { error } = await supabase
    .from('shopping_frequent_items')
    .upsert(rows, { onConflict: 'user_id,normalized_name', ignoreDuplicates: true });

  if (error) {
    return { ok: false, error: `Erro ao popular catálogo: ${error.message}` };
  }

  revalidateMarketRoutes();
  return {
    ok: true,
    message: `Catálogo com ${rows.length} itens comuns carregado para autocompletar!`,
  };
}

export async function finalizeShoppingPurchaseAction(input: {
  purchase_date: string;
  merchant: string;
  payment_target: ShoppingPaymentTarget;
  total_amount?: string | number;
}): Promise<ShoppingActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.purchase_date)) {
    return { ok: false, error: 'Data da compra inválida.' };
  }

  const { data: checkedRows, error: fetchErr } = await supabase
    .from('shopping_items')
    .select('*')
    .eq('user_id', userId)
    .eq('is_checked', true);

  if (fetchErr) {
    return { ok: false, error: `Erro ao ler itens do carrinho: ${fetchErr.message}` };
  }

  if (!checkedRows || checkedRows.length === 0) {
    return { ok: false, error: 'Marque ao menos 1 item no carrinho para finalizar.' };
  }

  const checkedItems: ShoppingItem[] = checkedRows.map((row) => ({
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    section: row.section as ShoppingSection,
    quantity: Number(row.quantity ?? 1),
    unit: row.unit as ShoppingUnit,
    unit_price: Number(row.unit_price ?? 0),
    is_checked: true,
    notes: row.notes ?? '',
  }));

  const { cartTotal } = calculateShoppingTotals(checkedItems);
  const overrideAmount =
    input.total_amount !== undefined ? parseMoneyInput(input.total_amount) : cartTotal;
  const finalAmount = roundMoney(overrideAmount > 0 ? overrideAmount : cartTotal);

  const isFinancialLaunch = input.payment_target !== 'clear_only';
  const merchant = input.merchant.trim();

  if (isFinancialLaunch) {
    if (!merchant) {
      return { ok: false, error: 'Informe o estabelecimento (ex: Supermercado).' };
    }
    if (!Number.isFinite(finalAmount) || finalAmount <= 0) {
      return {
        ok: false,
        error: 'O valor total da compra deve ser maior que R$ 0,00 para lançar no financeiro.',
      };
    }
  }

  const monthRef = input.purchase_date.slice(0, 7);
  const notesSummary = `Lista de Mercado (${checkedItems.length} ${
    checkedItems.length === 1 ? 'item' : 'itens'
  })`;

  if (input.payment_target === 'va') {
    const { error: vaErr } = await supabase.from('va_expenses').insert({
      user_id: userId,
      expense_date: input.purchase_date,
      month_ref: monthRef,
      merchant,
      category: 'Supermercado',
      amount: finalAmount,
      notes: notesSummary,
      is_sample: false,
    });
    if (vaErr) {
      return { ok: false, error: `Erro ao lançar no Vale Alimentação: ${vaErr.message}` };
    }
  } else if (input.payment_target === 'debit') {
    const { error: debErr } = await supabase.from('debit_transactions').insert({
      user_id: userId,
      transaction_date: input.purchase_date,
      month_ref: monthRef,
      description: merchant,
      category: 'Alimentação',
      tx_type: 'expense',
      amount: finalAmount,
      notes: notesSummary,
      is_sample: false,
    });
    if (debErr) {
      return { ok: false, error: `Erro ao lançar em Conta / Débito: ${debErr.message}` };
    }
  } else if (input.payment_target === 'credit') {
    const settings = await getOrCreateUserSettings(supabase, userId);
    const invoiceMonth =
      suggestInvoiceMonth([input.purchase_date], settings.card_closing_day) ?? monthRef;

    const { data: closedStatus } = await supabase
      .from('credit_card_invoice_status')
      .select('is_closed')
      .eq('user_id', userId)
      .eq('invoice_month', invoiceMonth)
      .maybeSingle();

    if (closedStatus?.is_closed) {
      return {
        ok: false,
        error: `A fatura de ${invoiceMonth} está fechada no Cartão de Crédito. Reabra a fatura para lançar.`,
      };
    }

    const { error: cardErr } = await supabase.from('credit_card_expenses').insert({
      user_id: userId,
      purchase_date: input.purchase_date,
      invoice_month: invoiceMonth,
      description: merchant,
      category: 'Alimentação',
      owner_type: 'self',
      family_member_id: null,
      expense_type: 'variable',
      installment_group_id: null,
      installment_current: 1,
      installment_total: 1,
      amount: finalAmount,
      is_paid: false,
      paid_date: null,
      is_sample: false,
    });
    if (cardErr) {
      return { ok: false, error: `Erro ao lançar no Cartão de Crédito: ${cardErr.message}` };
    }
  }

  // Atualiza catálogo de itens frequentes (last_price e times_bought)
  const { data: existingFreqs } = await supabase
    .from('shopping_frequent_items')
    .select('normalized_name, last_price, times_bought')
    .eq('user_id', userId);

  const freqMap = new Map(
    (existingFreqs ?? []).map((f) => [
      f.normalized_name,
      { last_price: Number(f.last_price ?? 0), times_bought: Number(f.times_bought ?? 0) },
    ])
  );

  // Agrega itens marcados pelo mesmo nome normalizado para não contar 2x no mesmo upsert
  const uniqueChecked = new Map<string, ShoppingItem>();
  for (const item of checkedItems) {
    const norm = normalizeShoppingName(item.name);
    if (norm) uniqueChecked.set(norm, item);
  }

  const upsertPayload = Array.from(uniqueChecked.entries()).map(([norm, item]) => {
    const prev = freqMap.get(norm);
    return {
      user_id: userId,
      name: item.name,
      normalized_name: norm,
      section: item.section,
      default_unit: item.unit,
      last_price: item.unit_price > 0 ? item.unit_price : (prev?.last_price ?? 0),
      times_bought: (prev?.times_bought ?? 0) + 1,
    };
  });

  if (upsertPayload.length > 0) {
    await supabase
      .from('shopping_frequent_items')
      .upsert(upsertPayload, { onConflict: 'user_id,normalized_name' });
  }

  // Limpa apenas os itens marcados da lista atual
  const checkedIds = checkedItems.map((i) => i.id);
  const { error: delErr } = await supabase
    .from('shopping_items')
    .delete()
    .eq('user_id', userId)
    .in('id', checkedIds);

  if (delErr) {
    return {
      ok: false,
      error: `Compra registrada, mas houve erro ao limpar itens marcados: ${delErr.message}`,
    };
  }

  revalidateMarketRoutes(['/', '/va', '/debito', '/cartao']);

  const targetLabel =
    input.payment_target === 'va'
      ? 'lançada no Vale Alimentação'
      : input.payment_target === 'debit'
        ? 'lançada em Conta / Débito'
        : input.payment_target === 'credit'
          ? 'lançada no Cartão de Crédito'
          : 'finalizada (itens marcados limpos sem lançamento financeiro)';

  return {
    ok: true,
    message: `Compra ${targetLabel} e ${checkedItems.length} item(ns) atualizado(s) nos frequentes!`,
  };
}
