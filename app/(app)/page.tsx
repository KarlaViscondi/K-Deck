import Link from 'next/link';
import {
  Wallet,
  CreditCard,
  Landmark,
  Utensils,
  PiggyBank,
  Sparkles,
  ArrowRight,
  Settings,
  AlertTriangle,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import {
  requireAuth,
  getOrCreateUserSettings,
  getFamilyMembers,
  getHouseholdBillsForMonth,
  getCardExpensesForMonth,
  getFamilyPaymentsForMonth,
  getCardInvoiceStatusForMonth,
  getDebitTransactionsForMonth,
  getAllVaExpensesUpTo,
  getSavingsBoxes,
  getSavingsTransactions,
  getMonthlyIncomeOverrides,
} from '@/lib/data';
import {
  calculateRealBudget,
  calculateInvoiceCashflow,
  calculateVaMonth,
  calculateSavingsBoxSummary,
  resolveMonthlyIncome,
} from '@/lib/calculations';
import { formatBRL, formatPercent, roundMoney } from '@/lib/formatters';
import {
  clampDayToMonth,
  compareMonths,
  formatMonthLong,
  getCurrentMonthRef,
  getTodayIsoBR,
  resolveMonthParam,
} from '@/lib/months';
import { Badge } from '@/components/ui/Badge';
import { BudgetCompositionChart } from '@/components/charts/BudgetCompositionChart';
import { InvoiceSplitChart } from '@/components/charts/InvoiceSplitChart';
import styles from './dashboard.module.css';

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const params = await searchParams;
  const monthRef = resolveMonthParam(params.mes);

  const { supabase, userId } = await requireAuth();

  const [
    settings,
    familyMembers,
    householdBills,
    cardExpenses,
    familyPayments,
    invoiceStatus,
    debitTransactions,
    vaExpenses,
    savingsBoxes,
    savingsTransactions,
    incomeOverrides,
  ] = await Promise.all([
    getOrCreateUserSettings(supabase, userId),
    getFamilyMembers(supabase, userId),
    getHouseholdBillsForMonth(supabase, userId, monthRef),
    getCardExpensesForMonth(supabase, userId, monthRef),
    getFamilyPaymentsForMonth(supabase, userId, monthRef),
    getCardInvoiceStatusForMonth(supabase, userId, monthRef),
    getDebitTransactionsForMonth(supabase, userId, monthRef),
    getAllVaExpensesUpTo(supabase, userId, monthRef),
    getSavingsBoxes(supabase, userId),
    getSavingsTransactions(supabase, userId),
    getMonthlyIncomeOverrides(supabase, userId),
  ]);

  const debitExpensesTotal = roundMoney(
    debitTransactions
      .filter((t) => t.tx_type === 'expense')
      .reduce((acc, t) => acc + t.amount, 0)
  );
  const debitIncomeTotal = roundMoney(
    debitTransactions
      .filter((t) => t.tx_type === 'income')
      .reduce((acc, t) => acc + t.amount, 0)
  );

  const hasAnyActivity =
    householdBills.length > 0 ||
    cardExpenses.length > 0 ||
    debitTransactions.length > 0;
  const { salary: monthSalary } = resolveMonthlyIncome(settings, incomeOverrides, monthRef);
  const effectiveSalary = hasAnyActivity ? monthSalary : 0;

  const budget = calculateRealBudget(effectiveSalary, householdBills, cardExpenses);
  const availableAfterAll = roundMoney(
    budget.freeBalance + debitIncomeTotal - debitExpensesTotal
  );

  const todayIso = getTodayIsoBR();
  const currentMonth = getCurrentMonthRef();
  const caixinhaRefDate =
    compareMonths(monthRef, currentMonth) < 0
      ? clampDayToMonth(monthRef, 31)
      : todayIso;

  const txByBox = new Map<string, typeof savingsTransactions>();
  for (const tx of savingsTransactions) {
    const list = txByBox.get(tx.box_id) ?? [];
    list.push(tx);
    txByBox.set(tx.box_id, list);
  }
  const savingsSummaries = savingsBoxes.map((box) =>
    calculateSavingsBoxSummary(
      box,
      txByBox.get(box.id) ?? [],
      settings.cdi_annual_rate,
      caixinhaRefDate
    )
  );
  const savingsTotalBalance = roundMoney(
    savingsSummaries.reduce((acc, s) => acc + s.currentBalance, 0)
  );
  const savingsTotalYield = roundMoney(
    savingsSummaries.reduce((acc, s) => acc + s.accumulatedYield, 0)
  );
  const totalNetWorth = roundMoney(availableAfterAll + savingsTotalBalance);
  const invoice = calculateInvoiceCashflow(
    cardExpenses,
    familyPayments,
    familyMembers,
    settings.self_color,
    invoiceStatus.my_part_paid,
    invoiceStatus.paid_date
  );
  const va = calculateVaMonth(settings, vaExpenses, monthRef, incomeOverrides);

  const q = `?mes=${encodeURIComponent(monthRef)}`;
  const vaBadgeVariant =
    va.status === 'exceeded'
      ? 'danger'
      : va.status === 'warning'
        ? 'warning'
        : va.status === 'before_start'
          ? 'neutral'
          : 'positive';

  const budgetBadgeVariant = !hasAnyActivity
    ? 'neutral'
    : budget.status === 'danger'
      ? 'danger'
      : budget.status === 'warning'
        ? 'warning'
        : 'positive';

  const budgetStatusLabel = !hasAnyActivity
    ? 'Sem lançamentos'
    : budget.status === 'danger'
      ? 'Déficit no mês'
      : budget.status === 'warning'
        ? 'Orçamento apertado'
        : 'Dentro do orçamento';

  const hasEmptySetup = settings.monthly_salary === 0 && settings.monthly_va_credit === 0;

  return (
    <div className={styles.page}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Visão Geral</h1>
          <p className="page-subtitle">
            Competência de <strong>{formatMonthLong(monthRef)}</strong> — 3 visões separadas
          </p>
        </div>
        <div className="page-actions">
          <Link href={`/contas${q}`} className="btn btn-sm">
            + Contas
          </Link>
          <Link href={`/cartao${q}`} className="btn btn-sm">
            + Cartão
          </Link>
          <Link href={`/debito${q}`} className="btn btn-sm">
            + Débito
          </Link>
          <Link href={`/va${q}`} className="btn btn-sm">
            + VA
          </Link>
        </div>
      </div>

      {hasEmptySetup && (
        <div className="alert alert-info">
          <Settings size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Primeiro acesso?</strong> Configure seu salário mensal, Vale Alimentação, chave
            Pix e familiares em{' '}
            <Link href={`/configuracoes${q}`} style={{ textDecoration: 'underline', fontWeight: 600 }}>
              Configurações
            </Link>{' '}
            (ou carregue dados de exemplo para testar).
          </div>
        </div>
      )}

      {/* PAINEL CONSOLIDADO: QUANTO EU TENHO */}
      <section className={`${styles.sectionCard} ${styles.consolidatedCard}`} aria-label="Quanto Eu Tenho">
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <div className={`${styles.iconBox} ${styles.iconPositive}`}>
              <Sparkles size={19} />
            </div>
            <div>
              <h2 className={styles.sectionTitle}>Resumo Geral — Quanto Eu Tenho</h2>
              <p className={styles.sectionHint}>
                Visão consolidada do que sobra no mês + patrimônio guardado em Caixinhas CDI (VA
                controlado à parte)
              </p>
            </div>
          </div>
          <Badge variant={totalNetWorth >= 0 ? 'positive' : 'danger'}>
            {totalNetWorth >= 0 ? 'Saldo positivo' : 'Saldo negativo'}
          </Badge>
        </div>

        <div className={styles.kpiGrid}>
          <div className={styles.kpiBox}>
            <span className={styles.kpiLabel}>Disponível no Mês</span>
            <strong
              className={`${styles.kpiValue} money ${
                availableAfterAll < 0 ? 'text-danger' : 'text-positive'
              }`}
            >
              {formatBRL(availableAfterAll)}
            </strong>
            <span className={styles.kpiMeta}>
              Salário + Entradas (<span className="money">{formatBRL(debitIncomeTotal)}</span>) −
              Gastos (
              <span className="money">
                {formatBRL(budget.totalMyExpenses + debitExpensesTotal)}
              </span>
              )
            </span>
          </div>

          <div className={styles.kpiBox}>
            <span className={styles.kpiLabel}>Guardado (Caixinhas CDI)</span>
            <strong className={`${styles.kpiValue} money money-caixinha text-positive`}>
              {formatBRL(savingsTotalBalance)}
            </strong>
            <Link href="/caixinhas" className={styles.inlineLink}>
              <PiggyBank size={13} />
              <span className="money money-caixinha">+ {formatBRL(savingsTotalYield)}</span> de
              rendimento
            </Link>
          </div>

          <div className={styles.kpiBox}>
            <span className={styles.kpiLabel}>Vale Alimentação (Separado)</span>
            <strong className={`${styles.kpiValue} money`}>
              {formatBRL(va.finalBalance)}
            </strong>
            <Link href={`/va${q}`} className={styles.inlineLink}>
              Saldo acumulado no VA <ArrowRight size={13} />
            </Link>
          </div>

          <div className={`${styles.kpiBox} ${styles.kpiHighlight}`}>
            <span className={styles.kpiLabel}>Total Livre + Guardado</span>
            <strong
              className={`${styles.kpiValue} money money-caixinha ${
                totalNetWorth < 0 ? 'text-danger' : 'text-positive'
              }`}
            >
              {formatBRL(totalNetWorth)}
            </strong>
            <span className={styles.kpiMeta}>Disponível no mês + Caixinhas CDI</span>
          </div>
        </div>
      </section>

      {/* BLOCO 1: MEU ORÇAMENTO REAL */}
      <section className={styles.sectionCard} aria-label="Meu Orçamento Real">
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <div className={`${styles.iconBox} ${styles.iconAccent}`}>
              <Wallet size={19} />
            </div>
            <div>
              <h2 className={styles.sectionTitle}>1. Meu Orçamento Real</h2>
              <p className={styles.sectionHint}>
                Salário − Contas da Casa − Apenas minha parte do cartão (sem família e sem VA)
              </p>
            </div>
          </div>
          <Badge variant={budgetBadgeVariant}>{budgetStatusLabel}</Badge>
        </div>

        <div className={styles.kpiGrid}>
          <div className={styles.kpiBox}>
            <span className={styles.kpiLabel}>Salário do Mês</span>
            <strong className={`${styles.kpiValue} money`}>{formatBRL(budget.salary)}</strong>
            <span className={styles.kpiMeta}>Base mensal configurada</span>
          </div>

          <div className={styles.kpiBox}>
            <span className={styles.kpiLabel}>Contas da Casa</span>
            <strong className={`${styles.kpiValue} money`}>
              {formatBRL(budget.householdTotal)}
            </strong>
            <span className={styles.kpiMeta}>
              Pago: <span className="money">{formatBRL(budget.householdPaid)}</span> · Pendente:{' '}
              <span className="money">{formatBRL(budget.householdPending)}</span>
            </span>
          </div>

          <div className={styles.kpiBox}>
            <span className={styles.kpiLabel}>Minha Parte no Cartão</span>
            <strong className={`${styles.kpiValue} money`}>{formatBRL(budget.myCardTotal)}</strong>
            <span className={styles.kpiMeta}>
              Fixas: <span className="money">{formatBRL(budget.myCardFixed)}</span> · Variáveis:{' '}
              <span className="money">{formatBRL(budget.myCardVariable)}</span>
            </span>
          </div>

          <div className={`${styles.kpiBox} ${styles.kpiHighlight}`}>
            <span className={styles.kpiLabel}>Saldo Real Livre</span>
            <strong
              className={`${styles.kpiValue} money ${
                budget.freeBalance < 0 ? 'text-danger' : 'text-positive'
              }`}
            >
              {formatBRL(budget.freeBalance)}
            </strong>
            <span className={styles.kpiMeta}>
              {formatPercent(budget.committedPercent)} do salário comprometido
            </span>
          </div>
        </div>

        <div className={styles.progressWrap}>
          <div className={styles.progressTop}>
            <span>Comprometimento do salário</span>
            <strong className="money">{formatPercent(budget.committedPercent)}</strong>
          </div>
          <div className={styles.progressTrack}>
            <div
              className={`${styles.progressFill} ${
                budget.status === 'danger'
                  ? styles.fillDanger
                  : budget.status === 'warning'
                    ? styles.fillWarning
                    : styles.fillPositive
              }`}
              style={{ width: `${Math.min(budget.committedPercent, 100)}%` }}
            />
          </div>
        </div>
      </section>

      {/* BLOCO 2: FLUXO DE CAIXA DA FATURA DO CARTÃO */}
      <section className={styles.sectionCard} aria-label="Fluxo de Caixa da Fatura">
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <div className={`${styles.iconBox} ${styles.iconWarning}`}>
              <CreditCard size={19} />
            </div>
            <div>
              <h2 className={styles.sectionTitle}>2. Fluxo de Caixa da Fatura do Cartão</h2>
              <p className={styles.sectionHint}>
                Fatura compartilhada (fecha dia {settings.card_closing_day} · vence dia{' '}
                {settings.card_due_day})
              </p>
            </div>
          </div>
          <Badge variant={invoice.overallStatus === 'settled' ? 'positive' : 'warning'}>
            {invoice.overallStatus === 'settled' ? (
              <CheckCircle2 size={13} />
            ) : (
              <Clock size={13} />
            )}
            {invoice.overallStatusLabel}
          </Badge>
        </div>

        <div className={styles.kpiGridFive}>
          <div className={styles.kpiBox}>
            <span className={styles.kpiLabel}>Total da Fatura</span>
            <strong className={`${styles.kpiValue} money`}>
              {formatBRL(invoice.invoiceTotal)}
            </strong>
            <span className={styles.kpiMeta}>Valor cheio da fatura</span>
          </div>

          <div className={styles.kpiBox}>
            <span className={styles.kpiLabel}>Minha Parte</span>
            <strong className={`${styles.kpiValue} money`}>{formatBRL(invoice.myPart)}</strong>
            <span className={styles.kpiMeta}>
              {invoice.myPartPaid ? 'Pagamento confirmado' : 'Sai do seu orçamento real'}
            </span>
          </div>

          <div className={styles.kpiBox}>
            <span className={styles.kpiLabel}>Parte da Família</span>
            <strong className={`${styles.kpiValue} money`}>{formatBRL(invoice.familyPart)}</strong>
            <span className={styles.kpiMeta}>Gastos de terceiros</span>
          </div>

          <div className={styles.kpiBox}>
            <span className={styles.kpiLabel}>Já Recebido (Pix)</span>
            <strong className={`${styles.kpiValue} money text-positive`}>
              {formatBRL(invoice.familyReceived)}
            </strong>
            <span className={styles.kpiMeta}>Repassado pelos familiares</span>
          </div>

          <div className={`${styles.kpiBox} ${styles.kpiHighlight}`}>
            <span className={styles.kpiLabel}>Falta Receber</span>
            <strong
              className={`${styles.kpiValue} money ${
                invoice.familyPending > 0 ? 'text-warning' : 'text-positive'
              }`}
            >
              {formatBRL(invoice.familyPending)}
            </strong>
            <Link href={`/familia${q}`} className={styles.inlineLink}>
              Ver acerto família <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </section>

      {/* BLOCO 3: VALE ALIMENTAÇÃO (BENEFÍCIO SEPARADO) */}
      <section className={styles.sectionCard} aria-label="Vale Alimentação">
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <div className={`${styles.iconBox} ${styles.iconPositive}`}>
              <Utensils size={19} />
            </div>
            <div>
              <h2 className={styles.sectionTitle}>3. Vale Alimentação (VA — Saldo Acumulado)</h2>
              <p className={styles.sectionHint}>
                Benefício separado com rollover mensal (não entra no orçamento real nem na fatura)
              </p>
            </div>
          </div>
          <Badge variant={vaBadgeVariant}>{va.statusLabel}</Badge>
        </div>

        {va.isBeforeStart ? (
          <div className="alert alert-warning">
            <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              O mês selecionado é anterior ao início do controle do VA configurado (
              <strong>{settings.va_start_month}</strong>). Saldo exibido como R$ 0,00.
            </div>
          </div>
        ) : (
          <>
            <div className={styles.kpiGridFive}>
              <div className={styles.kpiBox}>
                <span className={styles.kpiLabel}>Saldo Anterior</span>
                <strong className={`${styles.kpiValue} money`}>
                  {formatBRL(va.previousBalance)}
                </strong>
              </div>

              <div className={styles.kpiBox}>
                <span className={styles.kpiLabel}>Crédito Mensal</span>
                <strong className={`${styles.kpiValue} money text-positive`}>
                  + {formatBRL(va.monthlyCredit)}
                </strong>
              </div>

              <div className={styles.kpiBox}>
                <span className={styles.kpiLabel}>Total Disponível</span>
                <strong className={`${styles.kpiValue} money`}>
                  {formatBRL(va.totalAvailable)}
                </strong>
              </div>

              <div className={styles.kpiBox}>
                <span className={styles.kpiLabel}>Gasto no Mês</span>
                <strong className={`${styles.kpiValue} money`}>
                  {formatBRL(va.spentInMonth)}
                </strong>
                <span className={styles.kpiMeta}>{formatPercent(va.usedPercent)} utilizado</span>
              </div>

              <div className={`${styles.kpiBox} ${styles.kpiHighlight}`}>
                <span className={styles.kpiLabel}>Saldo Final Acumulado</span>
                <strong
                  className={`${styles.kpiValue} money ${
                    va.finalBalance < 0 ? 'text-danger' : 'text-positive'
                  }`}
                >
                  {formatBRL(va.finalBalance)}
                </strong>
                <Link href={`/va${q}`} className={styles.inlineLink}>
                  Ver evolução anual <ArrowRight size={13} />
                </Link>
              </div>
            </div>

            <div className={styles.progressWrap}>
              <div className={styles.progressTop}>
                <span>Uso do saldo disponível no VA</span>
                <strong className="money">{formatPercent(va.usedPercent)}</strong>
              </div>
              <div className={styles.progressTrack}>
                <div
                  className={`${styles.progressFill} ${
                    va.status === 'exceeded'
                      ? styles.fillDanger
                      : va.status === 'warning'
                        ? styles.fillWarning
                        : styles.fillPositive
                  }`}
                  style={{ width: `${Math.min(va.usedPercent, 100)}%` }}
                />
              </div>
            </div>
          </>
        )}
      </section>

      {/* BLOCO 4: CONTA / DÉBITO (NUBANK) */}
      <section className={styles.sectionCard} aria-label="Conta e Débito">
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <div className={`${styles.iconBox} ${styles.iconAccent}`}>
              <Landmark size={19} />
            </div>
            <div>
              <h2 className={styles.sectionTitle}>4. Conta / Débito e Pix</h2>
              <p className={styles.sectionHint}>
                Movimentações importadas ou lançadas na conta corrente no mês
              </p>
            </div>
          </div>
          <Link href={`/debito${q}`} className="btn btn-sm">
            Ver extrato <ArrowRight size={14} />
          </Link>
        </div>

        <div className={styles.kpiGrid}>
          <div className={styles.kpiBox}>
            <span className={styles.kpiLabel}>Saídas no Débito / Pix</span>
            <strong className={`${styles.kpiValue} money text-warning`}>
              {debitExpensesTotal > 0
                ? formatBRL(-debitExpensesTotal)
                : formatBRL(0)}
            </strong>
            <span className={styles.kpiMeta}>
              {debitTransactions.filter((t) => t.tx_type === 'expense').length} saída(s)
            </span>
          </div>

          <div className={styles.kpiBox}>
            <span className={styles.kpiLabel}>Entradas na Conta</span>
            <strong className={`${styles.kpiValue} money text-positive`}>
              + {formatBRL(debitIncomeTotal)}
            </strong>
            <span className={styles.kpiMeta}>
              {debitTransactions.filter((t) => t.tx_type === 'income').length} entrada(s)
            </span>
          </div>

          <div className={styles.kpiBox}>
            <span className={styles.kpiLabel}>Saldo Real Livre (s/ Débito)</span>
            <strong className={`${styles.kpiValue} money`}>
              {formatBRL(budget.freeBalance)}
            </strong>
            <span className={styles.kpiMeta}>Salário − Contas − Meu Cartão</span>
          </div>

          <div className={`${styles.kpiBox} ${styles.kpiHighlight}`}>
            <span className={styles.kpiLabel}>Disponível após Débito/Entradas</span>
            <strong
              className={`${styles.kpiValue} money ${
                availableAfterAll < 0 ? 'text-danger' : 'text-positive'
              }`}
            >
              {formatBRL(availableAfterAll)}
            </strong>
            <span className={styles.kpiMeta}>Saldo Real + Entradas − Débito</span>
          </div>
        </div>
      </section>

      {/* GRÁFICOS */}
      <div className={styles.chartsGrid}>
        <section className={styles.sectionCard}>
          <div className={styles.chartHeader}>
            <h3 className={styles.chartTitle}>Composição dos Meus Gastos Reais</h3>
            <span className={styles.chartSub}>Sobre salário + despesas reais</span>
          </div>
          <BudgetCompositionChart budget={budget} />
        </section>

        <section className={styles.sectionCard}>
          <div className={styles.chartHeader}>
            <h3 className={styles.chartTitle}>Divisão da Fatura por Responsável</h3>
            <span className={styles.chartSub}>Cores personalizadas por pessoa</span>
          </div>
          <InvoiceSplitChart shares={invoice.shares} invoiceTotal={invoice.invoiceTotal} />
        </section>
      </div>
    </div>
  );
}
