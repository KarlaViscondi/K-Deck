import { formatBRL, formatPercent } from '@/lib/formatters';
import type { RealBudgetSummary } from '@/lib/calculations';
import styles from './Charts.module.css';

interface Segment {
  label: string;
  amount: number;
  color: string;
}

export function BudgetCompositionChart({ budget }: { budget: RealBudgetSummary }) {
  const segments: Segment[] = [
    { label: 'Contas Fixas', amount: budget.householdFixed, color: '#38bdf8' },
    { label: 'Contas Variáveis', amount: budget.householdVariable, color: '#818cf8' },
    { label: 'Cartão Fixas (Meu)', amount: budget.myCardFixed, color: '#f59e0b' },
    { label: 'Cartão Variáveis (Meu)', amount: budget.myCardVariable, color: '#f472b6' },
  ].filter((s) => s.amount > 0);

  if (budget.freeBalance > 0) {
    segments.push({
      label: 'Saldo Real Livre',
      amount: budget.freeBalance,
      color: '#10b981',
    });
  }

  const base = Math.max(budget.salary, budget.totalMyExpenses, 1);

  if (segments.length === 0) {
    return (
      <div className={styles.empty}>
        Configure seu salário e lance suas contas para ver a composição do seu orçamento real.
      </div>
    );
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.stackedBar} role="img" aria-label="Composição dos meus gastos reais">
        {segments.map((seg) => {
          const pct = (seg.amount / base) * 100;
          return (
            <div
              key={seg.label}
              className={styles.stackedSegment}
              style={{ width: `${Math.max(pct, 1.5)}%`, backgroundColor: seg.color }}
              title={`${seg.label}: ${formatBRL(seg.amount)} (${formatPercent(pct)})`}
            />
          );
        })}
      </div>

      <div className={styles.legendList}>
        {segments.map((seg) => {
          const pct = (seg.amount / base) * 100;
          return (
            <div key={seg.label} className={styles.legendRow}>
              <div className={styles.legendLeft}>
                <span className={styles.dot} style={{ backgroundColor: seg.color }} />
                <span className={styles.legendLabel}>{seg.label}</span>
              </div>
              <div className={styles.legendRight}>
                <span className="money">{formatBRL(seg.amount)}</span>
                <span className={styles.pct}>{formatPercent(pct)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
