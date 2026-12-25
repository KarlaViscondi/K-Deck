export type BillType = 'fixed' | 'variable';
export type BillStatus = 'pending' | 'paid';
export type CardOwnerType = 'self' | 'family';
export type CardExpenseType = 'fixed_card' | 'variable' | 'third_party';

export interface UserSettings {
  user_id: string;
  monthly_salary: number;
  monthly_va_credit: number;
  va_initial_balance: number;
  va_start_month: string; // YYYY-MM
  pix_key: string;
  self_color: string;
  card_closing_day: number;
  card_due_day: number;
  cdi_annual_rate: number;
  hide_savings_values: boolean;
}

export type SavingsTxType = 'deposit' | 'withdrawal';

export interface SavingsBox {
  id: string;
  user_id: string;
  name: string;
  institution: string;
  cdi_percentage: number;
  target_amount: number | null;
  color: string;
  is_sample: boolean;
}

export interface SavingsTransaction {
  id: string;
  user_id: string;
  box_id: string;
  transaction_date: string; // YYYY-MM-DD
  tx_type: SavingsTxType;
  amount: number;
  notes: string;
  is_sample: boolean;
}

export type DebitTxType = 'expense' | 'income';

export interface DebitTransaction {
  id: string;
  user_id: string;
  transaction_date: string; // YYYY-MM-DD
  month_ref: string; // YYYY-MM
  description: string;
  category: string;
  tx_type: DebitTxType;
  amount: number;
  notes: string;
  is_sample: boolean;
}

export const DEBIT_CATEGORIES = [
  'Alimentação',
  'Transporte',
  'Compras',
  'Saúde / Farmácia',
  'Pix / Transferência',
  'Casa / Contas',
  'Lazer',
  'Salário / Entrada',
  'Outros',
] as const;

export interface FamilyMember {
  id: string;
  user_id: string;
  name: string;
  color: string;
  is_active: boolean;
  is_sample: boolean;
}

export interface HouseholdBill {
  id: string;
  user_id: string;
  month_ref: string;
  due_date: string; // YYYY-MM-DD
  description: string;
  category: string;
  bill_type: BillType;
  amount: number;
  status: BillStatus;
  is_sample: boolean;
}

export interface CreditCardExpense {
  id: string;
  user_id: string;
  purchase_date: string; // YYYY-MM-DD
  invoice_month: string; // YYYY-MM
  description: string;
  category: string;
  owner_type: CardOwnerType;
  family_member_id: string | null;
  expense_type: CardExpenseType;
  installment_group_id: string | null;
  installment_current: number;
  installment_total: number;
  amount: number;
  is_paid?: boolean;
  paid_date?: string | null;
  is_sample: boolean;
}

export interface CreditCardInvoiceStatus {
  id?: string;
  user_id: string;
  invoice_month: string; // YYYY-MM
  my_part_paid: boolean;
  paid_date: string | null;
  is_closed?: boolean;
  closed_at?: string | null;
}

export interface FamilyPayment {
  id: string;
  user_id: string;
  family_member_id: string;
  invoice_month: string; // YYYY-MM
  payment_date: string; // YYYY-MM-DD
  amount: number;
  notes: string;
  is_sample: boolean;
}

export interface VaExpense {
  id: string;
  user_id: string;
  expense_date: string; // YYYY-MM-DD
  month_ref: string; // YYYY-MM
  merchant: string;
  category: string;
  amount: number;
  notes: string;
  is_sample: boolean;
}

export const HOUSEHOLD_CATEGORIES = [
  'Moradia',
  'Energia',
  'Água',
  'Internet / Telefone',
  'Condomínio',
  'Transporte',
  'Saúde',
  'Educação',
  'Serviços',
  'Outros',
] as const;

export const CARD_CATEGORIES = [
  'Assinaturas',
  'Alimentação',
  'Transporte',
  'Compras',
  'Saúde / Farmácia',
  'Lazer',
  'Casa',
  'Eletrônicos',
  'Vestuário',
  'Terceiros',
  'Outros',
] as const;

export const VA_CATEGORIES = [
  'Supermercado',
  'Hortifruti',
  'Açougue',
  'Padaria',
  'Restaurante',
  'Delivery',
  'Atacadão',
  'Outros',
] as const;

export const FAMILY_COLOR_PRESETS = [
  '#818cf8',
  '#f472b6',
  '#a78bfa',
  '#fb923c',
  '#2dd4bf',
  '#facc15',
  '#fb7185',
  '#60a5fa',
] as const;

export const SHOPPING_SECTIONS = [
  'Hortifruti',
  'Açougue',
  'Laticínios',
  'Mercearia',
  'Padaria',
  'Bebidas',
  'Congelados',
  'Limpeza',
  'Higiene',
  'Outros',
] as const;

export type ShoppingSection = (typeof SHOPPING_SECTIONS)[number];

export const SHOPPING_UNITS = ['un', 'kg', 'L', 'pct'] as const;

export type ShoppingUnit = (typeof SHOPPING_UNITS)[number];

export type ShoppingPaymentTarget = 'va' | 'debit' | 'credit' | 'clear_only';

export interface ShoppingItem {
  id: string;
  user_id: string;
  name: string;
  section: ShoppingSection;
  quantity: number;
  unit: ShoppingUnit;
  unit_price: number;
  is_checked: boolean;
  notes: string;
  created_at?: string;
  updated_at?: string;
}

export interface ShoppingFrequentItem {
  id: string;
  user_id: string;
  name: string;
  normalized_name: string;
  section: ShoppingSection;
  default_unit: ShoppingUnit;
  last_price: number;
  times_bought: number;
  created_at?: string;
}

export interface MonthlyIncomeOverride {
  id: string;
  user_id: string;
  effective_month: string; // YYYY-MM
  monthly_salary: number | null;
  monthly_va_credit: number | null;
  notes: string;
  created_at?: string;
}
