'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requireAuth, getOrCreateUserSettings } from '@/lib/data';
import { parseMoneyInput } from '@/lib/formatters';
import { addMonths, clampDayToMonth, isValidMonthRef } from '@/lib/months';
import { FAMILY_COLOR_PRESETS } from '@/lib/types';

export type ActionResult = {
  ok: boolean;
  message?: string;
  error?: string;
};

function revalidateAll() {
  revalidatePath('/', 'layout');
}

export async function saveSettingsAction(input: {
  monthly_salary: string | number;
  monthly_va_credit: string | number;
  va_initial_balance: string | number;
  va_start_month: string;
  pix_key: string;
  self_color: string;
  card_closing_day: number;
  card_due_day: number;
}): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const salary = parseMoneyInput(input.monthly_salary);
  const vaCredit = parseMoneyInput(input.monthly_va_credit);
  const vaInitial = parseMoneyInput(input.va_initial_balance);
  const closingDay = Math.floor(Number(input.card_closing_day));
  const dueDay = Math.floor(Number(input.card_due_day));
  const selfColor = input.self_color.trim();

  if (!Number.isFinite(salary) || salary < 0) {
    return { ok: false, error: 'Informe um salário mensal válido (zero ou positivo).' };
  }
  if (!Number.isFinite(vaCredit) || vaCredit < 0) {
    return { ok: false, error: 'Informe um crédito mensal de VA válido.' };
  }
  if (!Number.isFinite(vaInitial)) {
    return { ok: false, error: 'Informe um saldo inicial de VA válido.' };
  }
  if (!isValidMonthRef(input.va_start_month)) {
    return { ok: false, error: 'Mês de início do VA inválido.' };
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(selfColor)) {
    return { ok: false, error: 'Cor inválida para "Eu".' };
  }
  if (closingDay < 1 || closingDay > 31 || dueDay < 1 || dueDay > 31) {
    return { ok: false, error: 'Os dias de fechamento e vencimento devem estar entre 1 e 31.' };
  }

  const { error } = await supabase.from('user_settings').upsert(
    {
      user_id: userId,
      monthly_salary: salary,
      monthly_va_credit: vaCredit,
      va_initial_balance: vaInitial,
      va_start_month: input.va_start_month,
      pix_key: input.pix_key.trim(),
      self_color: selfColor,
      card_closing_day: closingDay,
      card_due_day: dueDay,
    },
    { onConflict: 'user_id' }
  );

  if (error) {
    return { ok: false, error: `Erro ao salvar configurações: ${error.message}` };
  }

  revalidateAll();
  return { ok: true, message: 'Configurações salvas com sucesso.' };
}

export async function saveFamilyMemberAction(input: {
  id?: string;
  name: string;
  color: string;
}): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const name = input.name.trim();
  const color = input.color.trim();

  if (!name) {
    return { ok: false, error: 'Informe o nome do familiar.' };
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
    return { ok: false, error: 'Escolha uma cor válida.' };
  }

  if (input.id) {
    const { error } = await supabase
      .from('family_members')
      .update({ name, color })
      .eq('id', input.id)
      .eq('user_id', userId);

    if (error) {
      if (error.code === '23505') {
        return { ok: false, error: 'Já existe um familiar cadastrado com este nome.' };
      }
      return { ok: false, error: `Erro ao atualizar familiar: ${error.message}` };
    }

    revalidateAll();
    return { ok: true, message: 'Familiar atualizado.' };
  }

  const { error } = await supabase.from('family_members').insert({
    user_id: userId,
    name,
    color,
    is_active: true,
    is_sample: false,
  });

  if (error) {
    if (error.code === '23505') {
      return { ok: false, error: 'Já existe um familiar cadastrado com este nome.' };
    }
    return { ok: false, error: `Erro ao cadastrar familiar: ${error.message}` };
  }

  revalidateAll();
  return { ok: true, message: 'Familiar cadastrado com sucesso.' };
}

export async function toggleFamilyMemberActiveAction(
  id: string,
  nextActive: boolean
): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const { error } = await supabase
    .from('family_members')
    .update({ is_active: nextActive })
    .eq('id', id)
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao alterar status: ${error.message}` };
  }

  revalidateAll();
  return {
    ok: true,
    message: nextActive
      ? 'Familiar reativado para novos lançamentos.'
      : 'Familiar desativado. O histórico de faturas anteriores foi preservado.',
  };
}

export async function deleteFamilyMemberAction(id: string): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const { error } = await supabase
    .from('family_members')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) {
    if (error.code === '23503') {
      return {
        ok: false,
        error:
          'Este familiar possui compras ou pagamentos no histórico e não pode ser excluído. Use "Desativar" para mantê-lo fora de novos lançamentos preservando faturas antigas.',
      };
    }
    return { ok: false, error: `Erro ao excluir familiar: ${error.message}` };
  }

  revalidateAll();
  return { ok: true, message: 'Familiar excluído definitivamente.' };
}

export async function loadSampleDataAction(monthRef: string): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  // Evita carregar dados de exemplo duplicados
  const { count: existingSample } = await supabase
    .from('household_bills')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('is_sample', true);

  if ((existingSample ?? 0) > 0) {
    return {
      ok: false,
      error: 'Os dados de exemplo já estão carregados. Limpe-os antes de carregar novamente.',
    };
  }

  const prevMonth = addMonths(monthRef, -1);
  const nextMonth = addMonths(monthRef, 1);
  const next2Month = addMonths(monthRef, 2);

  // Atualiza user_settings com valores realistas se ainda estiver zerado
  const currentSettings = await getOrCreateUserSettings(supabase, userId);
  if (currentSettings.monthly_salary === 0 && currentSettings.monthly_va_credit === 0) {
    await supabase
      .from('user_settings')
      .update({
        monthly_salary: 5800,
        monthly_va_credit: 850,
        va_initial_balance: 320,
        va_start_month: prevMonth,
        pix_key: 'exemplo@pix.com.br',
        card_closing_day: 10,
        card_due_day: 17,
      })
      .eq('user_id', userId);
  }

  // Cria familiares de exemplo evitando cores já utilizadas
  const { data: existingMembers } = await supabase
    .from('family_members')
    .select('color')
    .eq('user_id', userId);

  const usedColors = new Set(
    [
      currentSettings.self_color,
      ...(existingMembers ?? []).map((m) => m.color),
    ]
      .filter(Boolean)
      .map((c) => c.toLowerCase())
  );

  const fallbackPalette = [
    ...FAMILY_COLOR_PRESETS,
    '#60a5fa',
    '#f87171',
    '#34d399',
    '#c084fc',
  ];
  const availableColors = fallbackPalette.filter((c) => !usedColors.has(c.toLowerCase()));
  const maeColor = availableColors[0] ?? '#f472b6';
  const irmaoColor = availableColors[1] ?? '#f59e0b';

  const samplePeople = [
    { name: 'Mãe (Exemplo)', color: maeColor },
    { name: 'Irmão (Exemplo)', color: irmaoColor },
  ];

  const { data: insertedMembers, error: memberErr } = await supabase
    .from('family_members')
    .insert(
      samplePeople.map((p) => ({
        user_id: userId,
        name: p.name,
        color: p.color,
        is_active: true,
        is_sample: true,
      }))
    )
    .select('id, name');

  if (memberErr || !insertedMembers || insertedMembers.length < 2) {
    return {
      ok: false,
      error: `Erro ao criar familiares de exemplo: ${memberErr?.message ?? 'verifique nomes duplicados'}`,
    };
  }

  const maeId = insertedMembers[0].id;
  const irmaoId = insertedMembers[1].id;

  // Contas da casa (mês anterior + mês atual)
  const bills = [
    {
      user_id: userId,
      month_ref: prevMonth,
      due_date: clampDayToMonth(prevMonth, 5),
      description: 'Aluguel',
      category: 'Moradia',
      bill_type: 'fixed',
      amount: 1650,
      status: 'paid',
      is_sample: true,
    },
    {
      user_id: userId,
      month_ref: prevMonth,
      due_date: clampDayToMonth(prevMonth, 12),
      description: 'Internet Fibra',
      category: 'Internet / Telefone',
      bill_type: 'fixed',
      amount: 119.9,
      status: 'paid',
      is_sample: true,
    },
    {
      user_id: userId,
      month_ref: prevMonth,
      due_date: clampDayToMonth(prevMonth, 15),
      description: 'Energia Elétrica',
      category: 'Energia',
      bill_type: 'fixed',
      amount: 185.4,
      status: 'paid',
      is_sample: true,
    },
    {
      user_id: userId,
      month_ref: monthRef,
      due_date: clampDayToMonth(monthRef, 5),
      description: 'Aluguel',
      category: 'Moradia',
      bill_type: 'fixed',
      amount: 1650,
      status: 'paid',
      is_sample: true,
    },
    {
      user_id: userId,
      month_ref: monthRef,
      due_date: clampDayToMonth(monthRef, 12),
      description: 'Internet Fibra',
      category: 'Internet / Telefone',
      bill_type: 'fixed',
      amount: 119.9,
      status: 'paid',
      is_sample: true,
    },
    {
      user_id: userId,
      month_ref: monthRef,
      due_date: clampDayToMonth(monthRef, 15),
      description: 'Energia Elétrica',
      category: 'Energia',
      bill_type: 'fixed',
      amount: 198.5,
      status: 'pending',
      is_sample: true,
    },
    {
      user_id: userId,
      month_ref: monthRef,
      due_date: clampDayToMonth(monthRef, 20),
      description: 'Manutenção Chuveiro',
      category: 'Serviços',
      bill_type: 'variable',
      amount: 145,
      status: 'pending',
      is_sample: true,
    },
  ];

  // Cartão de crédito (minhas compras + família + parcelamento em 3x)
  // Usa dias dentro do fechamento para manter coerência com o mês da fatura
  const safeCardDay = (preferred: number) =>
    Math.min(preferred, Math.max(1, currentSettings.card_closing_day));
  const parcelGroupMe = randomUUID();
  const parcelGroupMae = randomUUID();

  const cardRows = [
    {
      user_id: userId,
      purchase_date: clampDayToMonth(monthRef, safeCardDay(1)),
      invoice_month: monthRef,
      description: 'Spotify + Streaming',
      category: 'Assinaturas',
      owner_type: 'self',
      family_member_id: null,
      expense_type: 'fixed_card',
      installment_group_id: null,
      installment_current: 1,
      installment_total: 1,
      amount: 79.8,
      is_sample: true,
    },
    {
      user_id: userId,
      purchase_date: clampDayToMonth(monthRef, safeCardDay(3)),
      invoice_month: monthRef,
      description: 'Uber / Transporte',
      category: 'Transporte',
      owner_type: 'self',
      family_member_id: null,
      expense_type: 'variable',
      installment_group_id: null,
      installment_current: 1,
      installment_total: 1,
      amount: 164.5,
      is_sample: true,
    },
    // Compra minha parcelada 3x
    ...[monthRef, nextMonth, next2Month].map((inv, idx) => ({
      user_id: userId,
      purchase_date: clampDayToMonth(monthRef, safeCardDay(2)),
      invoice_month: inv,
      description: 'Tênis de Corrida',
      category: 'Vestuário',
      owner_type: 'self',
      family_member_id: null,
      expense_type: 'variable',
      installment_group_id: parcelGroupMe,
      installment_current: idx + 1,
      installment_total: 3,
      amount: 199.9,
      is_sample: true,
    })),
    // Compras da Mãe (incluindo parcelada 3x)
    {
      user_id: userId,
      purchase_date: clampDayToMonth(monthRef, safeCardDay(2)),
      invoice_month: monthRef,
      description: 'Farmácia Drogasil',
      category: 'Saúde / Farmácia',
      owner_type: 'family',
      family_member_id: maeId,
      expense_type: 'third_party',
      installment_group_id: null,
      installment_current: 1,
      installment_total: 1,
      amount: 218.4,
      is_sample: true,
    },
    ...[monthRef, nextMonth, next2Month].map((inv, idx) => ({
      user_id: userId,
      purchase_date: clampDayToMonth(monthRef, safeCardDay(3)),
      invoice_month: inv,
      description: 'Air Fryer Philco',
      category: 'Casa',
      owner_type: 'family',
      family_member_id: maeId,
      expense_type: 'third_party',
      installment_group_id: parcelGroupMae,
      installment_current: idx + 1,
      installment_total: 3,
      amount: 240,
      is_sample: true,
    })),
    // Compra do Irmão (valor alto para ilustrar fatura compartilhada)
    {
      user_id: userId,
      purchase_date: clampDayToMonth(monthRef, safeCardDay(4)),
      invoice_month: monthRef,
      description: 'Monitor 27" Dell',
      category: 'Eletrônicos',
      owner_type: 'family',
      family_member_id: irmaoId,
      expense_type: 'third_party',
      installment_group_id: null,
      installment_current: 1,
      installment_total: 1,
      amount: 1290,
      is_sample: true,
    },
  ];

  // Pagamentos recebidos da família (Mãe quitada, Irmão parcial)
  const payments = [
    {
      user_id: userId,
      family_member_id: maeId,
      invoice_month: monthRef,
      payment_date: clampDayToMonth(monthRef, 11),
      amount: 458.4,
      notes: 'Pix integral recebido',
      is_sample: true,
    },
    {
      user_id: userId,
      family_member_id: irmaoId,
      invoice_month: monthRef,
      payment_date: clampDayToMonth(monthRef, 12),
      amount: 600,
      notes: 'Primeira parte via Pix',
      is_sample: true,
    },
  ];

  // Gastos no VA (mês anterior + mês atual para demonstrar rollover)
  const vaRows = [
    {
      user_id: userId,
      expense_date: clampDayToMonth(prevMonth, 8),
      month_ref: prevMonth,
      merchant: 'Assaí Atacadista',
      category: 'Atacadão',
      amount: 495.5,
      notes: 'Compra mensal',
      is_sample: true,
    },
    {
      user_id: userId,
      expense_date: clampDayToMonth(prevMonth, 19),
      month_ref: prevMonth,
      merchant: 'Hortifruti Bairro',
      category: 'Hortifruti',
      amount: 142.3,
      notes: 'Frutas e verduras',
      is_sample: true,
    },
    {
      user_id: userId,
      expense_date: clampDayToMonth(monthRef, 5),
      month_ref: monthRef,
      merchant: 'Carrefour',
      category: 'Supermercado',
      amount: 388.9,
      notes: 'Despensa e limpeza',
      is_sample: true,
    },
    {
      user_id: userId,
      expense_date: clampDayToMonth(monthRef, 10),
      month_ref: monthRef,
      merchant: 'Padaria Central',
      category: 'Padaria',
      amount: 64.2,
      notes: 'Café da manhã',
      is_sample: true,
    },
  ];

  const [bRes, cRes, pRes, vRes] = await Promise.all([
    supabase.from('household_bills').insert(bills),
    supabase.from('credit_card_expenses').insert(cardRows),
    supabase.from('family_payments').insert(payments),
    supabase.from('va_expenses').insert(vaRows),
  ]);

  const firstErr = bRes.error || cRes.error || pRes.error || vRes.error;
  if (firstErr) {
    return { ok: false, error: `Erro ao carregar dados de exemplo: ${firstErr.message}` };
  }

  revalidateAll();
  return {
    ok: true,
    message: 'Dados de exemplo carregados com sucesso! Confira o Dashboard e as demais abas.',
  };
}

export async function clearSampleDataAction(): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  // Ordem segura respeitando ON DELETE RESTRICT em family_members
  const r1 = await supabase
    .from('family_payments')
    .delete()
    .eq('user_id', userId)
    .eq('is_sample', true);
  if (r1.error) return { ok: false, error: `Erro ao limpar pagamentos: ${r1.error.message}` };

  const r2 = await supabase
    .from('credit_card_expenses')
    .delete()
    .eq('user_id', userId)
    .eq('is_sample', true);
  if (r2.error) return { ok: false, error: `Erro ao limpar cartão: ${r2.error.message}` };

  const r3 = await supabase
    .from('household_bills')
    .delete()
    .eq('user_id', userId)
    .eq('is_sample', true);
  if (r3.error) return { ok: false, error: `Erro ao limpar contas: ${r3.error.message}` };

  const r4 = await supabase
    .from('va_expenses')
    .delete()
    .eq('user_id', userId)
    .eq('is_sample', true);
  if (r4.error) return { ok: false, error: `Erro ao limpar VA: ${r4.error.message}` };

  // Remove familiares de exemplo (se o usuário tiver lançado compra real em um deles, apenas ignora FK)
  await supabase
    .from('family_members')
    .delete()
    .eq('user_id', userId)
    .eq('is_sample', true);

  revalidateAll();
  return {
    ok: true,
    message: 'Dados de exemplo removidos. Seus lançamentos reais foram preservados.',
  };
}

export async function saveIncomeOverrideAction(input: {
  effective_month: string;
  monthly_salary?: string | number | null;
  monthly_va_credit?: string | number | null;
  notes?: string;
}): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  if (!isValidMonthRef(input.effective_month)) {
    return { ok: false, error: 'Informe um mês de início válido (YYYY-MM).' };
  }

  const hasSalary =
    input.monthly_salary !== undefined &&
    input.monthly_salary !== null &&
    String(input.monthly_salary).trim() !== '';
  const hasVa =
    input.monthly_va_credit !== undefined &&
    input.monthly_va_credit !== null &&
    String(input.monthly_va_credit).trim() !== '';

  if (!hasSalary && !hasVa) {
    return { ok: false, error: 'Informe ao menos o novo Salário ou o novo Vale Alimentação.' };
  }

  const salaryVal = hasSalary ? parseMoneyInput(input.monthly_salary!) : null;
  const vaVal = hasVa ? parseMoneyInput(input.monthly_va_credit!) : null;

  if (salaryVal !== null && (!Number.isFinite(salaryVal) || salaryVal < 0)) {
    return { ok: false, error: 'Valor de salário inválido.' };
  }
  if (vaVal !== null && (!Number.isFinite(vaVal) || vaVal < 0)) {
    return { ok: false, error: 'Valor de Vale Alimentação inválido.' };
  }

  const { error } = await supabase.from('monthly_income_overrides').upsert(
    {
      user_id: userId,
      effective_month: input.effective_month,
      monthly_salary: salaryVal,
      monthly_va_credit: vaVal,
      notes: (input.notes ?? '').trim(),
    },
    { onConflict: 'user_id,effective_month' }
  );

  if (error) {
    return { ok: false, error: `Erro ao salvar reajuste: ${error.message}` };
  }

  revalidateAll();
  return {
    ok: true,
    message: `Reajuste salvo a partir de ${input.effective_month}! Meses anteriores foram preservados.`,
  };
}

export async function deleteIncomeOverrideAction(id: string): Promise<ActionResult> {
  const { supabase, userId, isGuest } = await requireAuth();
  if (isGuest) {
    return {
      ok: true,
      message: 'Modo visitante: ação simulada apenas visualmente (nada foi salvo no banco).',
    };
  }

  const { error } = await supabase
    .from('monthly_income_overrides')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) {
    return { ok: false, error: `Erro ao remover reajuste: ${error.message}` };
  }

  revalidateAll();
  return { ok: true, message: 'Reajuste removido.' };
}
