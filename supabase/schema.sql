-- ============================================================================
-- Assistente Financeiro Pessoal — Schema Relacional + RLS + Índices (Supabase)
-- ============================================================================
-- Todas as tabelas ficam isoladas por usuário autenticado (auth.uid() = user_id)
-- com Row Level Security (RLS) habilitada e políticas otimizadas via subselect.

-- Função auxiliar de timestamp (SECURITY INVOKER + search_path vazio)
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 1. Configurações do Usuário (1 registro por usuário)
-- ============================================================================
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  monthly_salary numeric(12, 2) not null default 0 check (monthly_salary >= 0),
  monthly_va_credit numeric(12, 2) not null default 0 check (monthly_va_credit >= 0),
  va_initial_balance numeric(12, 2) not null default 0,
  va_start_month text not null default to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM')
    check (va_start_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  pix_key text not null default '',
  self_color text not null default '#38bdf8' check (self_color ~ '^#[0-9a-fA-F]{6}$'),
  card_closing_day smallint not null default 10 check (card_closing_day between 1 and 31),
  card_due_day smallint not null default 17 check (card_due_day between 1 and 31),
  cdi_annual_rate numeric(6, 2) not null default 14.15 check (cdi_annual_rate >= 0),
  hide_savings_values boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_user_settings_updated_at on public.user_settings;
create trigger trg_user_settings_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 2. Familiares do Cartão Compartilhado
-- ============================================================================
create table if not exists public.family_members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  color text not null default '#818cf8' check (color ~ '^#[0-9a-fA-F]{6}$'),
  is_active boolean not null default true,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_family_members_user_id
  on public.family_members (user_id);

create unique index if not exists uidx_family_members_user_lower_name
  on public.family_members (user_id, lower(trim(name)));

drop trigger if exists trg_family_members_updated_at on public.family_members;
create trigger trg_family_members_updated_at
  before update on public.family_members
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 3. Contas da Casa
-- ============================================================================
create table if not exists public.household_bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  month_ref text not null check (month_ref ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  due_date date not null,
  description text not null check (char_length(trim(description)) > 0),
  category text not null check (char_length(trim(category)) > 0),
  bill_type text not null check (bill_type in ('fixed', 'variable')),
  amount numeric(12, 2) not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending', 'paid')),
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_household_bills_user_month_due
  on public.household_bills (user_id, month_ref, due_date);

drop trigger if exists trg_household_bills_updated_at on public.household_bills;
create trigger trg_household_bills_updated_at
  before update on public.household_bills
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 4. Gastos no Cartão de Crédito (Compartilhado)
-- ============================================================================
create table if not exists public.credit_card_expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  purchase_date date not null,
  invoice_month text not null check (invoice_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  description text not null check (char_length(trim(description)) > 0),
  category text not null check (char_length(trim(category)) > 0),
  owner_type text not null check (owner_type in ('self', 'family')),
  family_member_id uuid null references public.family_members (id) on delete restrict,
  expense_type text not null check (expense_type in ('fixed_card', 'variable', 'third_party')),
  installment_group_id uuid null,
  installment_current smallint not null default 1 check (installment_current >= 1),
  installment_total smallint not null default 1 check (installment_total >= installment_current),
  amount numeric(12, 2) not null check (amount > 0),
  is_paid boolean not null default false,
  paid_date date null,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_credit_card_owner_consistency check (
    (owner_type = 'self' and family_member_id is null)
    or (owner_type = 'family' and family_member_id is not null)
  )
);

create index if not exists idx_credit_card_expenses_user_month
  on public.credit_card_expenses (user_id, invoice_month);

create index if not exists idx_credit_card_expenses_family_member
  on public.credit_card_expenses (family_member_id)
  where family_member_id is not null;

create index if not exists idx_credit_card_expenses_installment_group
  on public.credit_card_expenses (user_id, installment_group_id)
  where installment_group_id is not null;

drop trigger if exists trg_credit_card_expenses_updated_at on public.credit_card_expenses;
create trigger trg_credit_card_expenses_updated_at
  before update on public.credit_card_expenses
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 4B. Status de Pagamento da Fatura do Cartão (Minha Parte)
-- ============================================================================
create table if not exists public.credit_card_invoice_status (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  invoice_month text not null check (invoice_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  my_part_paid boolean not null default false,
  paid_date date null,
  is_closed boolean not null default false,
  closed_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, invoice_month)
);

create index if not exists idx_credit_card_invoice_status_user_month
  on public.credit_card_invoice_status (user_id, invoice_month);

drop trigger if exists trg_credit_card_invoice_status_updated_at on public.credit_card_invoice_status;
create trigger trg_credit_card_invoice_status_updated_at
  before update on public.credit_card_invoice_status
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 5. Pagamentos Recebidos da Família (Acerto Pix)
-- ============================================================================
create table if not exists public.family_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  family_member_id uuid not null references public.family_members (id) on delete restrict,
  invoice_month text not null check (invoice_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  payment_date date not null,
  amount numeric(12, 2) not null check (amount > 0),
  notes text not null default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_family_payments_user_month_member
  on public.family_payments (user_id, invoice_month, family_member_id);

create index if not exists idx_family_payments_family_member
  on public.family_payments (family_member_id);

drop trigger if exists trg_family_payments_updated_at on public.family_payments;
create trigger trg_family_payments_updated_at
  before update on public.family_payments
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 6. Gastos no Vale Alimentação (VA — Rollover Separado)
-- ============================================================================
create table if not exists public.va_expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  expense_date date not null,
  month_ref text not null check (month_ref ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  merchant text not null check (char_length(trim(merchant)) > 0),
  category text not null check (char_length(trim(category)) > 0),
  amount numeric(12, 2) not null check (amount > 0),
  notes text not null default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_va_expenses_user_month_date
  on public.va_expenses (user_id, month_ref, expense_date);

drop trigger if exists trg_va_expenses_updated_at on public.va_expenses;
create trigger trg_va_expenses_updated_at
  before update on public.va_expenses
  for each row execute function public.set_updated_at();

-- ============================================================================
-- Permissões (Grants) e Row Level Security (RLS)
-- ============================================================================
revoke all on table
  public.user_settings,
  public.family_members,
  public.household_bills,
  public.credit_card_expenses,
  public.credit_card_invoice_status,
  public.family_payments,
  public.va_expenses
from anon;

grant select, insert, update, delete on table
  public.user_settings,
  public.family_members,
  public.household_bills,
  public.credit_card_expenses,
  public.credit_card_invoice_status,
  public.family_payments,
  public.va_expenses
to authenticated;

alter table public.user_settings enable row level security;
alter table public.family_members enable row level security;
alter table public.household_bills enable row level security;
alter table public.credit_card_expenses enable row level security;
alter table public.credit_card_invoice_status enable row level security;
alter table public.family_payments enable row level security;
alter table public.va_expenses enable row level security;

-- credit_card_invoice_status
drop policy if exists "credit_card_invoice_status_select_own" on public.credit_card_invoice_status;
create policy "credit_card_invoice_status_select_own" on public.credit_card_invoice_status
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "credit_card_invoice_status_insert_own" on public.credit_card_invoice_status;
create policy "credit_card_invoice_status_insert_own" on public.credit_card_invoice_status
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "credit_card_invoice_status_update_own" on public.credit_card_invoice_status;
create policy "credit_card_invoice_status_update_own" on public.credit_card_invoice_status
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "credit_card_invoice_status_delete_own" on public.credit_card_invoice_status;
create policy "credit_card_invoice_status_delete_own" on public.credit_card_invoice_status
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- user_settings
drop policy if exists "user_settings_select_own" on public.user_settings;
create policy "user_settings_select_own" on public.user_settings
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "user_settings_insert_own" on public.user_settings;
create policy "user_settings_insert_own" on public.user_settings
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_settings_update_own" on public.user_settings;
create policy "user_settings_update_own" on public.user_settings
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_settings_delete_own" on public.user_settings;
create policy "user_settings_delete_own" on public.user_settings
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- family_members
drop policy if exists "family_members_select_own" on public.family_members;
create policy "family_members_select_own" on public.family_members
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "family_members_insert_own" on public.family_members;
create policy "family_members_insert_own" on public.family_members
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "family_members_update_own" on public.family_members;
create policy "family_members_update_own" on public.family_members
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "family_members_delete_own" on public.family_members;
create policy "family_members_delete_own" on public.family_members
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- household_bills
drop policy if exists "household_bills_select_own" on public.household_bills;
create policy "household_bills_select_own" on public.household_bills
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "household_bills_insert_own" on public.household_bills;
create policy "household_bills_insert_own" on public.household_bills
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "household_bills_update_own" on public.household_bills;
create policy "household_bills_update_own" on public.household_bills
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "household_bills_delete_own" on public.household_bills;
create policy "household_bills_delete_own" on public.household_bills
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- credit_card_expenses
drop policy if exists "credit_card_expenses_select_own" on public.credit_card_expenses;
create policy "credit_card_expenses_select_own" on public.credit_card_expenses
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "credit_card_expenses_insert_own" on public.credit_card_expenses;
create policy "credit_card_expenses_insert_own" on public.credit_card_expenses
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "credit_card_expenses_update_own" on public.credit_card_expenses;
create policy "credit_card_expenses_update_own" on public.credit_card_expenses
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "credit_card_expenses_delete_own" on public.credit_card_expenses;
create policy "credit_card_expenses_delete_own" on public.credit_card_expenses
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- family_payments
drop policy if exists "family_payments_select_own" on public.family_payments;
create policy "family_payments_select_own" on public.family_payments
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "family_payments_insert_own" on public.family_payments;
create policy "family_payments_insert_own" on public.family_payments
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "family_payments_update_own" on public.family_payments;
create policy "family_payments_update_own" on public.family_payments
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "family_payments_delete_own" on public.family_payments;
create policy "family_payments_delete_own" on public.family_payments
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- va_expenses
drop policy if exists "va_expenses_select_own" on public.va_expenses;
create policy "va_expenses_select_own" on public.va_expenses
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "va_expenses_insert_own" on public.va_expenses;
create policy "va_expenses_insert_own" on public.va_expenses
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "va_expenses_update_own" on public.va_expenses;
create policy "va_expenses_update_own" on public.va_expenses
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "va_expenses_delete_own" on public.va_expenses;
create policy "va_expenses_delete_own" on public.va_expenses
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ============================================================================
-- 7. Caixinhas / Poupança (Rendimento CDI)
-- ============================================================================
create table if not exists public.savings_boxes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  institution text not null default '',
  cdi_percentage numeric(6, 2) not null default 100 check (cdi_percentage >= 0),
  target_amount numeric(12, 2) null check (target_amount is null or target_amount > 0),
  color text not null default '#10b981' check (color ~ '^#[0-9a-fA-F]{6}$'),
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_savings_boxes_user_id
  on public.savings_boxes (user_id);

drop trigger if exists trg_savings_boxes_updated_at on public.savings_boxes;
create trigger trg_savings_boxes_updated_at
  before update on public.savings_boxes
  for each row execute function public.set_updated_at();

create table if not exists public.savings_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  box_id uuid not null references public.savings_boxes (id) on delete cascade,
  transaction_date date not null,
  tx_type text not null check (tx_type in ('deposit', 'withdrawal')),
  amount numeric(12, 2) not null check (amount > 0),
  notes text not null default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_savings_transactions_user_box_date
  on public.savings_transactions (user_id, box_id, transaction_date);

create index if not exists idx_savings_transactions_box_id
  on public.savings_transactions (box_id);

drop trigger if exists trg_savings_transactions_updated_at on public.savings_transactions;
create trigger trg_savings_transactions_updated_at
  before update on public.savings_transactions
  for each row execute function public.set_updated_at();

revoke all on table public.savings_boxes, public.savings_transactions from anon;
grant select, insert, update, delete on table public.savings_boxes, public.savings_transactions to authenticated;

alter table public.savings_boxes enable row level security;
alter table public.savings_transactions enable row level security;

drop policy if exists "savings_boxes_select_own" on public.savings_boxes;
create policy "savings_boxes_select_own" on public.savings_boxes
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "savings_boxes_insert_own" on public.savings_boxes;
create policy "savings_boxes_insert_own" on public.savings_boxes
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "savings_boxes_update_own" on public.savings_boxes;
create policy "savings_boxes_update_own" on public.savings_boxes
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "savings_boxes_delete_own" on public.savings_boxes;
create policy "savings_boxes_delete_own" on public.savings_boxes
  for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "savings_transactions_select_own" on public.savings_transactions;
create policy "savings_transactions_select_own" on public.savings_transactions
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "savings_transactions_insert_own" on public.savings_transactions;
create policy "savings_transactions_insert_own" on public.savings_transactions
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "savings_transactions_update_own" on public.savings_transactions;
create policy "savings_transactions_update_own" on public.savings_transactions
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "savings_transactions_delete_own" on public.savings_transactions;
create policy "savings_transactions_delete_own" on public.savings_transactions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ============================================================================
-- 8. Conta / Débito e Pix (Nubank / Conta Corrente)
-- ============================================================================
create table if not exists public.debit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  transaction_date date not null,
  month_ref text not null check (month_ref ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  description text not null check (char_length(trim(description)) > 0),
  category text not null check (char_length(trim(category)) > 0),
  tx_type text not null check (tx_type in ('expense', 'income')),
  amount numeric(12, 2) not null check (amount > 0),
  notes text not null default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_debit_transactions_user_month_date
  on public.debit_transactions (user_id, month_ref, transaction_date);

drop trigger if exists trg_debit_transactions_updated_at on public.debit_transactions;
create trigger trg_debit_transactions_updated_at
  before update on public.debit_transactions
  for each row execute function public.set_updated_at();

revoke all on table public.debit_transactions from anon;
grant select, insert, update, delete on table public.debit_transactions to authenticated;

alter table public.debit_transactions enable row level security;

drop policy if exists "debit_transactions_select_own" on public.debit_transactions;
create policy "debit_transactions_select_own" on public.debit_transactions
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "debit_transactions_insert_own" on public.debit_transactions;
create policy "debit_transactions_insert_own" on public.debit_transactions
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "debit_transactions_update_own" on public.debit_transactions;
create policy "debit_transactions_update_own" on public.debit_transactions
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "debit_transactions_delete_own" on public.debit_transactions;
create policy "debit_transactions_delete_own" on public.debit_transactions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ============================================================================
-- 9. Lista de Mercado (Itens Atuais e Itens Frequentes)
-- ============================================================================
create table if not exists public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  section text not null default 'Outros' check (
    section in (
      'Hortifruti',
      'Açougue',
      'Laticínios',
      'Mercearia',
      'Padaria',
      'Bebidas',
      'Congelados',
      'Limpeza',
      'Higiene',
      'Outros'
    )
  ),
  quantity numeric(10, 3) not null default 1 check (quantity > 0),
  unit text not null default 'un' check (unit in ('un', 'kg', 'L', 'pct')),
  unit_price numeric(12, 2) not null default 0 check (unit_price >= 0),
  is_checked boolean not null default false,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_shopping_items_user_checked
  on public.shopping_items (user_id, is_checked, section);

drop trigger if exists trg_shopping_items_updated_at on public.shopping_items;
create trigger trg_shopping_items_updated_at
  before update on public.shopping_items
  for each row execute function public.set_updated_at();

revoke all on table public.shopping_items from anon;
grant select, insert, update, delete on table public.shopping_items to authenticated;

alter table public.shopping_items enable row level security;

drop policy if exists "shopping_items_select_own" on public.shopping_items;
create policy "shopping_items_select_own" on public.shopping_items
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "shopping_items_insert_own" on public.shopping_items;
create policy "shopping_items_insert_own" on public.shopping_items
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "shopping_items_update_own" on public.shopping_items;
create policy "shopping_items_update_own" on public.shopping_items
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "shopping_items_delete_own" on public.shopping_items;
create policy "shopping_items_delete_own" on public.shopping_items
  for delete to authenticated using ((select auth.uid()) = user_id);

create table if not exists public.shopping_frequent_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  normalized_name text not null check (char_length(trim(normalized_name)) > 0),
  section text not null default 'Outros' check (
    section in (
      'Hortifruti',
      'Açougue',
      'Laticínios',
      'Mercearia',
      'Padaria',
      'Bebidas',
      'Congelados',
      'Limpeza',
      'Higiene',
      'Outros'
    )
  ),
  default_unit text not null default 'un' check (default_unit in ('un', 'kg', 'L', 'pct')),
  last_price numeric(12, 2) not null default 0 check (last_price >= 0),
  times_bought integer not null default 0 check (times_bought >= 0),
  created_at timestamptz not null default now(),
  constraint uq_shopping_frequent_items_user_norm_name unique (user_id, normalized_name)
);

create index if not exists idx_shopping_frequent_items_user_name
  on public.shopping_frequent_items (user_id, times_bought desc, name);

revoke all on table public.shopping_frequent_items from anon;
grant select, insert, update, delete on table public.shopping_frequent_items to authenticated;

alter table public.shopping_frequent_items enable row level security;

drop policy if exists "shopping_frequent_items_select_own" on public.shopping_frequent_items;
create policy "shopping_frequent_items_select_own" on public.shopping_frequent_items
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "shopping_frequent_items_insert_own" on public.shopping_frequent_items;
create policy "shopping_frequent_items_insert_own" on public.shopping_frequent_items
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "shopping_frequent_items_update_own" on public.shopping_frequent_items;
create policy "shopping_frequent_items_update_own" on public.shopping_frequent_items
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "shopping_frequent_items_delete_own" on public.shopping_frequent_items;
create policy "shopping_frequent_items_delete_own" on public.shopping_frequent_items
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ============================================================================
-- 10. Histórico de Reajustes (Salário e VA por vigência a partir de YYYY-MM)
-- ============================================================================
create table if not exists public.monthly_income_overrides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  effective_month text not null check (effective_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  monthly_salary numeric(12, 2) null check (monthly_salary is null or monthly_salary >= 0),
  monthly_va_credit numeric(12, 2) null check (monthly_va_credit is null or monthly_va_credit >= 0),
  notes text not null default '',
  created_at timestamptz not null default now(),
  constraint uq_monthly_income_overrides_user_month unique (user_id, effective_month)
);

create index if not exists idx_monthly_income_overrides_user_month
  on public.monthly_income_overrides (user_id, effective_month);

revoke all on table public.monthly_income_overrides from anon;
grant select, insert, update, delete on table public.monthly_income_overrides to authenticated;

alter table public.monthly_income_overrides enable row level security;

drop policy if exists "monthly_income_overrides_select_own" on public.monthly_income_overrides;
create policy "monthly_income_overrides_select_own" on public.monthly_income_overrides
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "monthly_income_overrides_insert_own" on public.monthly_income_overrides;
create policy "monthly_income_overrides_insert_own" on public.monthly_income_overrides
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "monthly_income_overrides_update_own" on public.monthly_income_overrides;
create policy "monthly_income_overrides_update_own" on public.monthly_income_overrides
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "monthly_income_overrides_delete_own" on public.monthly_income_overrides;
create policy "monthly_income_overrides_delete_own" on public.monthly_income_overrides
  for delete to authenticated using ((select auth.uid()) = user_id);
