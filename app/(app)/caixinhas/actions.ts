'use server';

import { revalidatePath } from 'next/cache';
import {
  requireAuth,
  getOrCreateUserSettings,
  getSavingsBoxes,
  getSavingsTransactions,
} from '@/lib/data';
import { calculateSavingsBoxSummary } from '@/lib/calculations';
import { formatBRL, parseMoneyInput, roundMoney } from '@/lib/formatters';
import { getTodayIsoBR } from '@/lib/months';
import type { SavingsTxType } from '@/lib/types';

export type ActionResult = {
  ok: boolean;
  message?: string;
  error?: string;
  rate?: number;
};

function revalidateSavingsRoutes() {
  revalidatePath('/');
  revalidatePath('/caixinhas');
  revalidatePath('/configuracoes');
}

export async function setHideSavingsValuesAction(hidden: boolean): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const { error } = await supabase
    .from('user_settings')
    .update({ hide_savings_values: hidden })
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao salvar preferência: ${error.message}` };
  }

  revalidateSavingsRoutes();
  return { ok: true };
}

export async function saveCdiRateAction(rateInput: string | number): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }
  const rate = parseMoneyInput(rateInput);

  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    return { ok: false, error: 'Informe uma taxa CDI anual válida (entre 0% e 100%).' };
  }

  const { error } = await supabase
    .from('user_settings')
    .update({ cdi_annual_rate: rate })
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao atualizar taxa CDI: ${error.message}` };
  }

  revalidateSavingsRoutes();
  return {
    ok: true,
    rate,
    message: `Taxa CDI anual atualizada para ${rate.toFixed(2).replace('.', ',')}% a.a.`,
  };
}

export async function fetchLatestBcbCdiAction(): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  try {
    // Série SGS 4389 do Banco Central do Brasil: Taxa CDI anualizada (% a.a.)
    const res = await fetch(
      'https://api.bcb.gov.br/dados/serie/bcdata.sgs.4389/dados/ultimos/1?formato=json',
      { cache: 'no-store', signal: AbortSignal.timeout(8000) }
    );

    if (!res.ok) {
      return {
        ok: false,
        error: 'Não foi possível consultar o Banco Central agora. Você pode informar a taxa manualmente.',
      };
    }

    const json = (await res.json()) as Array<{ data?: string; valor?: string }>;
    const rawVal = json?.[0]?.valor;
    const rate = parseMoneyInput(rawVal);

    if (!Number.isFinite(rate) || rate <= 0) {
      return {
        ok: false,
        error: 'Resposta inesperada do Banco Central. Informe a taxa manualmente.',
      };
    }

    const rounded = roundMoney(rate);
    const { error } = await supabase
      .from('user_settings')
      .update({ cdi_annual_rate: rounded })
      .eq('user_id', userId);

    if (error) {
      return { ok: false, error: `Erro ao salvar taxa consultada: ${error.message}` };
    }

    revalidateSavingsRoutes();
    return {
      ok: true,
      rate: rounded,
      message: `CDI atualizado pelo Banco Central (${json?.[0]?.data ?? 'recente'}): ${rounded.toFixed(2).replace('.', ',')}% a.a.`,
    };
  } catch {
    return {
      ok: false,
      error: 'Sem conexão com a API do Banco Central no momento. Informe a taxa manualmente.',
    };
  }
}

export async function saveSavingsBoxAction(input: {
  id?: string;
  name: string;
  institution: string;
  cdi_percentage: string | number;
  target_amount: string | number | null;
  color: string;
  initial_deposit?: string | number;
  initial_date?: string;
}): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const name = input.name.trim();
  const institution = input.institution.trim();
  const cdiPercentage = parseMoneyInput(input.cdi_percentage);
  const targetAmountRaw =
    input.target_amount !== null && String(input.target_amount).trim() !== ''
      ? parseMoneyInput(input.target_amount)
      : null;
  const color = input.color.trim();

  if (!name) {
    return { ok: false, error: 'Informe o nome da caixinha.' };
  }
  if (!Number.isFinite(cdiPercentage) || cdiPercentage < 0 || cdiPercentage > 500) {
    return { ok: false, error: 'Informe um % do CDI válido (ex.: 100).' };
  }
  if (targetAmountRaw !== null && (!Number.isFinite(targetAmountRaw) || targetAmountRaw <= 0)) {
    return { ok: false, error: 'A meta deve ser maior que zero (ou deixe em branco).' };
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
    return { ok: false, error: 'Escolha uma cor válida.' };
  }

  if (input.id) {
    const { error } = await supabase
      .from('savings_boxes')
      .update({
        name,
        institution,
        cdi_percentage: cdiPercentage,
        target_amount: targetAmountRaw,
        color,
      })
      .eq('id', input.id)
      .eq('user_id', userId);

    if (error) {
      return { ok: false, error: `Erro ao atualizar caixinha: ${error.message}` };
    }

    revalidateSavingsRoutes();
    return { ok: true, message: 'Caixinha atualizada com sucesso.' };
  }

  const { data: created, error } = await supabase
    .from('savings_boxes')
    .insert({
      user_id: userId,
      name,
      institution,
      cdi_percentage: cdiPercentage,
      target_amount: targetAmountRaw,
      color,
      is_sample: false,
    })
    .select('id')
    .single();

  if (error || !created) {
    return { ok: false, error: `Erro ao criar caixinha: ${error?.message ?? 'desconhecido'}` };
  }

  // Se o usuário já informou um valor guardado inicial na criação, registra o 1º aporte
  const initialVal = input.initial_deposit ? parseMoneyInput(input.initial_deposit) : 0;
  if (Number.isFinite(initialVal) && initialVal > 0) {
    const txDate =
      input.initial_date && /^\d{4}-\d{2}-\d{2}$/.test(input.initial_date)
        ? input.initial_date
        : new Date().toISOString().slice(0, 10);

    const { error: txErr } = await supabase.from('savings_transactions').insert({
      user_id: userId,
      box_id: created.id,
      transaction_date: txDate,
      tx_type: 'deposit',
      amount: initialVal,
      notes: 'Saldo inicial guardado',
      is_sample: false,
    });

    if (txErr) {
      return {
        ok: false,
        error: `Caixinha criada, mas erro ao registrar saldo inicial: ${txErr.message}`,
      };
    }
  }

  revalidateSavingsRoutes();
  return { ok: true, message: 'Caixinha criada com sucesso!' };
}

export async function deleteSavingsBoxAction(id: string): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const { error } = await supabase
    .from('savings_boxes')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao excluir caixinha: ${error.message}` };
  }

  revalidateSavingsRoutes();
  return { ok: true, message: 'Caixinha excluída.' };
}

export async function addSavingsTransactionAction(input: {
  box_id: string;
  transaction_date: string;
  tx_type: SavingsTxType;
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
  if (!input.box_id) {
    return { ok: false, error: 'Caixinha inválida.' };
  }
  if (!input.transaction_date || !/^\d{4}-\d{2}-\d{2}$/.test(input.transaction_date)) {
    return { ok: false, error: 'Informe uma data válida.' };
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Informe um valor maior que zero.' };
  }

  const txType: SavingsTxType =
    input.tx_type === 'withdrawal' ? 'withdrawal' : 'deposit';

  if (txType === 'withdrawal') {
    const [settings, boxes, allTxs] = await Promise.all([
      getOrCreateUserSettings(supabase, userId),
      getSavingsBoxes(supabase, userId),
      getSavingsTransactions(supabase, userId),
    ]);
    const targetBox = boxes.find((b) => b.id === input.box_id);
    if (!targetBox) {
      return { ok: false, error: 'Caixinha não encontrada.' };
    }
    const boxTxs = allTxs.filter((t) => t.box_id === input.box_id);
    const refDate =
      input.transaction_date > getTodayIsoBR() ? input.transaction_date : getTodayIsoBR();
    const summary = calculateSavingsBoxSummary(
      targetBox,
      boxTxs,
      settings.cdi_annual_rate,
      refDate
    );

    if (amount > summary.currentBalance + 0.009) {
      return {
        ok: false,
        error: `Saldo insuficiente nesta caixinha. Disponível para resgate: ${formatBRL(summary.currentBalance)}.`,
      };
    }
  }

  const { error } = await supabase.from('savings_transactions').insert({
    user_id: userId,
    box_id: input.box_id,
    transaction_date: input.transaction_date,
    tx_type: txType,
    amount,
    notes: input.notes.trim(),
    is_sample: false,
  });

  if (error) {
    return { ok: false, error: `Erro ao registrar movimentação: ${error.message}` };
  }

  revalidateSavingsRoutes();
  return {
    ok: true,
    message:
      input.tx_type === 'withdrawal'
        ? 'Resgate registrado com sucesso.'
        : 'Valor adicionado na caixinha!',
  };
}

export async function deleteSavingsTransactionAction(id: string): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const { error } = await supabase
    .from('savings_transactions')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao excluir movimentação: ${error.message}` };
  }

  revalidateSavingsRoutes();
  return { ok: true, message: 'Movimentação removida.' };
}
