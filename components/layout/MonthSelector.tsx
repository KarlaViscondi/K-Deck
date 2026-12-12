'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight, Calendar } from 'lucide-react';
import {
  addMonths,
  formatMonthShort,
  getCurrentMonthRef,
  resolveMonthParam,
} from '@/lib/months';
import styles from './MonthSelector.module.css';

export function MonthSelector() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const currentMonth = resolveMonthParam(searchParams.get('mes') ?? undefined);
  const todayMonth = getCurrentMonthRef();

  function navigateToMonth(nextMonth: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set('mes', nextMonth);
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <div className={styles.wrapper} aria-label="Seletor global de mês">
      {currentMonth !== todayMonth && (
        <button
          type="button"
          className={styles.todayBtn}
          onClick={() => navigateToMonth(todayMonth)}
          title="Voltar para o mês atual"
        >
          Hoje
        </button>
      )}

      <button
        type="button"
        className={styles.navBtn}
        onClick={() => navigateToMonth(addMonths(currentMonth, -1))}
        aria-label="Mês anterior"
      >
        <ChevronLeft size={18} />
      </button>

      <div className={styles.center}>
        <Calendar size={15} className={styles.icon} />
        <span className={styles.label}>{formatMonthShort(currentMonth)}</span>
      </div>

      <button
        type="button"
        className={styles.navBtn}
        onClick={() => navigateToMonth(addMonths(currentMonth, 1))}
        aria-label="Próximo mês"
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
}
