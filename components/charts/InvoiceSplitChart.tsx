import { formatBRL, formatPercent } from '@/lib/formatters';
import type { InvoicePersonShare } from '@/lib/calculations';
import styles from './Charts.module.css';

export function InvoiceSplitChart({
  shares,
  invoiceTotal,
}: {
  shares: InvoicePersonShare[];
  invoiceTotal: number;
}) {
  if (shares.length === 0 || invoiceTotal <= 0) {
    return (
      <div className={styles.empty}>
        Nenhum lançamento no cartão neste mês para exibir a divisão por responsável.
      </div>
    );
  }

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const arcs = shares.reduce<
    Array<{ share: InvoicePersonShare; dash: number; dashOffset: number; nextOffset: number }>
  >((acc, share) => {
    const prevOffset = acc.length > 0 ? acc[acc.length - 1].nextOffset : 0;
    const dash = (share.amount / invoiceTotal) * circumference;
    acc.push({
      share,
      dash,
      dashOffset: -prevOffset,
      nextOffset: prevOffset + dash,
    });
    return acc;
  }, []);

  return (
    <div className={styles.donutContainer}>
      <div className={styles.donutSvgWrap}>
        <svg viewBox="0 0 148 148" className={styles.donutSvg} role="img" aria-label="Divisão da fatura por responsável">
          <circle
            cx="74"
            cy="74"
            r={radius}
            fill="none"
            stroke="rgba(148, 163, 184, 0.14)"
            strokeWidth="18"
          />
          {arcs.map(({ share, dash, dashOffset }) => (
            <circle
              key={share.key}
              cx="74"
              cy="74"
              r={radius}
              fill="none"
              stroke={share.color}
              strokeWidth="18"
              strokeDasharray={`${dash} ${circumference}`}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 74 74)"
            />
          ))}
        </svg>
        <div className={styles.donutCenter}>
          <span className={styles.donutCenterLabel}>Fatura</span>
          <strong className={`${styles.donutCenterValue} money`}>
            {formatBRL(invoiceTotal)}
          </strong>
        </div>
      </div>

      <div className={styles.legendList}>
        {shares.map((share) => (
          <div key={share.key} className={styles.legendRow}>
            <div className={styles.legendLeft}>
              <span className={styles.dot} style={{ backgroundColor: share.color }} />
              <span className={styles.legendLabel}>{share.label}</span>
            </div>
            <div className={styles.legendRight}>
              <span className="money">{formatBRL(share.amount)}</span>
              <span className={styles.pct}>{formatPercent(share.percent)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
