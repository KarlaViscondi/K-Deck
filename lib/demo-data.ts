import { addMonths, clampDayToMonth } from './months';
import type { CardOwnerHint } from './statement-import';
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
  UserSettings,
  VaExpense,
} from './types';

export const GUEST_USER_ID = 'guest-demo-user';
export const GUEST_COOKIE_NAME = 'kdeck_guest';

export function getDemoSettings(monthRef: string): UserSettings {
  return {
    user_id: GUEST_USER_ID,
    monthly_salary: 5800,
    monthly_va_credit: 850,
    va_initial_balance: 320,
    va_start_month: addMonths(monthRef, -1),
    pix_key: 'visitante@kdeck.demo',
    self_color: '#8b5cf6',
    card_closing_day: 4,
    card_due_day: 11,
    cdi_annual_rate: 14.15,
    hide_savings_values: false,
  };
}

export function getDemoFamilyMembers(): FamilyMember[] {
  return [
    {
      id: 'demo-fam-ana',
      user_id: GUEST_USER_ID,
      name: 'Ana (Demo)',
      color: '#f472b6',
      is_active: true,
      is_sample: true,
    },
    {
      id: 'demo-fam-lucas',
      user_id: GUEST_USER_ID,
      name: 'Lucas (Demo)',
      color: '#2dd4bf',
      is_active: true,
      is_sample: true,
    },
  ];
}

export function getDemoHouseholdBills(monthRef: string): HouseholdBill[] {
  return [
    {
      id: `demo-bill-1-${monthRef}`,
      user_id: GUEST_USER_ID,
      month_ref: monthRef,
      due_date: clampDayToMonth(monthRef, 5),
      description: 'Aluguel / Condomínio',
      category: 'Moradia',
      bill_type: 'fixed',
      amount: 1650,
      status: 'paid',
      is_sample: true,
    },
    {
      id: `demo-bill-2-${monthRef}`,
      user_id: GUEST_USER_ID,
      month_ref: monthRef,
      due_date: clampDayToMonth(monthRef, 10),
      description: 'Energia Elétrica',
      category: 'Energia',
      bill_type: 'variable',
      amount: 185.4,
      status: 'paid',
      is_sample: true,
    },
    {
      id: `demo-bill-3-${monthRef}`,
      user_id: GUEST_USER_ID,
      month_ref: monthRef,
      due_date: clampDayToMonth(monthRef, 15),
      description: 'Internet Fibra',
      category: 'Internet / Telefone',
      bill_type: 'fixed',
      amount: 109.9,
      status: 'pending',
      is_sample: true,
    },
  ];
}

export function getDemoCardExpenses(monthRef: string): CreditCardExpense[] {
  return [
    {
      id: `demo-cc-1-${monthRef}`,
      user_id: GUEST_USER_ID,
      purchase_date: clampDayToMonth(monthRef, 2),
      invoice_month: monthRef,
      description: 'Streaming & Assinaturas',
      category: 'Assinaturas',
      owner_type: 'self',
      family_member_id: null,
      expense_type: 'fixed_card',
      installment_group_id: null,
      installment_current: 1,
      installment_total: 1,
      amount: 55.9,
      is_paid: true,
      paid_date: clampDayToMonth(monthRef, 4),
      is_sample: true,
    },
    {
      id: `demo-cc-2-${monthRef}`,
      user_id: GUEST_USER_ID,
      purchase_date: clampDayToMonth(monthRef, 1),
      invoice_month: monthRef,
      description: 'Farmácia Central',
      category: 'Saúde / Farmácia',
      owner_type: 'self',
      family_member_id: null,
      expense_type: 'variable',
      installment_group_id: null,
      installment_current: 1,
      installment_total: 1,
      amount: 142.5,
      is_paid: false,
      paid_date: null,
      is_sample: true,
    },
    {
      id: `demo-cc-3-${monthRef}`,
      user_id: GUEST_USER_ID,
      purchase_date: clampDayToMonth(addMonths(monthRef, -1), 18),
      invoice_month: monthRef,
      description: 'Notebook Estudo - Parcela 3/10',
      category: 'Eletrônicos',
      owner_type: 'self',
      family_member_id: null,
      expense_type: 'variable',
      installment_group_id: 'demo-grp-1',
      installment_current: 3,
      installment_total: 10,
      amount: 349.9,
      is_paid: false,
      paid_date: null,
      is_sample: true,
    },
    {
      id: `demo-cc-4-${monthRef}`,
      user_id: GUEST_USER_ID,
      purchase_date: clampDayToMonth(addMonths(monthRef, -1), 22),
      invoice_month: monthRef,
      description: 'Eletrodoméstico Casa - Parcela 2/6',
      category: 'Casa',
      owner_type: 'family',
      family_member_id: 'demo-fam-ana',
      expense_type: 'third_party',
      installment_group_id: 'demo-grp-2',
      installment_current: 2,
      installment_total: 6,
      amount: 420,
      is_paid: false,
      paid_date: null,
      is_sample: true,
    },
    {
      id: `demo-cc-5-${monthRef}`,
      user_id: GUEST_USER_ID,
      purchase_date: clampDayToMonth(addMonths(monthRef, -1), 26),
      invoice_month: monthRef,
      description: 'Restaurante Jantar',
      category: 'Alimentação',
      owner_type: 'family',
      family_member_id: 'demo-fam-lucas',
      expense_type: 'third_party',
      installment_group_id: null,
      installment_current: 1,
      installment_total: 1,
      amount: 168,
      is_paid: false,
      paid_date: null,
      is_sample: true,
    },
  ];
}

export function getDemoCardInvoiceStatus(monthRef: string): CreditCardInvoiceStatus {
  return {
    user_id: GUEST_USER_ID,
    invoice_month: monthRef,
    my_part_paid: false,
    paid_date: null,
    is_closed: false,
    closed_at: null,
  };
}

export function getDemoFamilyPayments(monthRef: string): FamilyPayment[] {
  return [
    {
      id: `demo-pay-1-${monthRef}`,
      user_id: GUEST_USER_ID,
      family_member_id: 'demo-fam-ana',
      invoice_month: monthRef,
      payment_date: clampDayToMonth(monthRef, 5),
      amount: 420,
      notes: 'Pix recebido (Demo)',
      is_sample: true,
    },
  ];
}

export function getDemoVaExpenses(monthRef: string): VaExpense[] {
  return [
    {
      id: `demo-va-1-${monthRef}`,
      user_id: GUEST_USER_ID,
      expense_date: clampDayToMonth(monthRef, 3),
      month_ref: monthRef,
      merchant: 'Supermercado Modelo',
      category: 'Supermercado',
      amount: 342.8,
      notes: 'Compras da semana (Demo)',
      is_sample: true,
    },
    {
      id: `demo-va-2-${monthRef}`,
      user_id: GUEST_USER_ID,
      expense_date: clampDayToMonth(monthRef, 9),
      month_ref: monthRef,
      merchant: 'Hortifruti Bom Preço',
      category: 'Hortifruti',
      amount: 94.5,
      notes: 'Frutas e verduras (Demo)',
      is_sample: true,
    },
  ];
}

export function getDemoSavingsBoxes(): SavingsBox[] {
  return [
    {
      id: 'demo-box-1',
      user_id: GUEST_USER_ID,
      name: 'Reserva de Emergência',
      institution: 'Nubank',
      cdi_percentage: 100,
      target_amount: 10000,
      color: '#10b981',
      is_sample: true,
    },
  ];
}

export function getDemoSavingsTransactions(monthRef: string): SavingsTransaction[] {
  const prevMonth = addMonths(monthRef, -2);
  return [
    {
      id: 'demo-stx-1',
      user_id: GUEST_USER_ID,
      box_id: 'demo-box-1',
      transaction_date: clampDayToMonth(prevMonth, 10),
      tx_type: 'deposit',
      amount: 4500,
      notes: 'Aporte inicial (Demo)',
      is_sample: true,
    },
  ];
}

export function getDemoDebitTransactions(monthRef: string): DebitTransaction[] {
  return [
    {
      id: `demo-deb-1-${monthRef}`,
      user_id: GUEST_USER_ID,
      transaction_date: clampDayToMonth(monthRef, 4),
      month_ref: monthRef,
      description: 'Padaria & Café',
      category: 'Alimentação',
      tx_type: 'expense',
      amount: 38.5,
      notes: 'Débito (Demo)',
      is_sample: true,
    },
    {
      id: `demo-deb-2-${monthRef}`,
      user_id: GUEST_USER_ID,
      transaction_date: clampDayToMonth(monthRef, 6),
      month_ref: monthRef,
      description: 'Freelance Design',
      category: 'Salário / Entrada',
      tx_type: 'income',
      amount: 450,
      notes: 'Pix recebido (Demo)',
      is_sample: true,
    },
  ];
}

export function getDemoShoppingItems(): ShoppingItem[] {
  return [
    {
      id: 'demo-shop-1',
      user_id: GUEST_USER_ID,
      name: 'Arroz Branco (5kg)',
      section: 'Mercearia',
      quantity: 1,
      unit: 'pct',
      unit_price: 27.9,
      is_checked: true,
      notes: '',
    },
    {
      id: 'demo-shop-2',
      user_id: GUEST_USER_ID,
      name: 'Banana Prata',
      section: 'Hortifruti',
      quantity: 1.5,
      unit: 'kg',
      unit_price: 6.9,
      is_checked: false,
      notes: '',
    },
    {
      id: 'demo-shop-3',
      user_id: GUEST_USER_ID,
      name: 'Leite Integral',
      section: 'Laticínios',
      quantity: 4,
      unit: 'L',
      unit_price: 5.49,
      is_checked: true,
      notes: '',
    },
    {
      id: 'demo-shop-4',
      user_id: GUEST_USER_ID,
      name: 'Detergente Líquido',
      section: 'Limpeza',
      quantity: 2,
      unit: 'un',
      unit_price: 2.69,
      is_checked: false,
      notes: '',
    },
  ];
}

export function getDemoShoppingFrequentItems(): ShoppingFrequentItem[] {
  return [
    {
      id: 'demo-freq-1',
      user_id: GUEST_USER_ID,
      name: 'Arroz Branco (5kg)',
      normalized_name: 'arroz branco (5kg)',
      section: 'Mercearia',
      default_unit: 'pct',
      last_price: 27.9,
      times_bought: 6,
    },
    {
      id: 'demo-freq-2',
      user_id: GUEST_USER_ID,
      name: 'Leite Integral',
      normalized_name: 'leite integral',
      section: 'Laticínios',
      default_unit: 'L',
      last_price: 5.49,
      times_bought: 10,
    },
    {
      id: 'demo-freq-3',
      user_id: GUEST_USER_ID,
      name: 'Peito de Frango',
      normalized_name: 'peito de frango',
      section: 'Açougue',
      default_unit: 'kg',
      last_price: 19.9,
      times_bought: 5,
    },
  ];
}

export function getDemoIncomeOverrides(): MonthlyIncomeOverride[] {
  return [];
}

export function getDemoCardOwnerHints(): CardOwnerHint[] {
  return [];
}
