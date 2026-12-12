'use client';

import { useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { formatBRL } from '@/lib/formatters';
import { resolveMonthParam } from '@/lib/months';
import styles from './HeaderAccountBalance.module.css';

export function HeaderAccountBalance({
  initialBalance,
}: {
  initialBalance: number;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const monthRef = resolveMonthParam(searchParams.get('mes') ?? undefined);
  const [balance, setBalance] = useState(initialBalance);

  useEffect(() => {
    let active = true;
    fetch(`/api/account-balance?mes=${encodeURIComponent(monthRef)}`, {
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { balance?: number } | null) => {
        if (active && data && typeof data.balance === 'number') {
          setBalance(data.balance);
        }
      })
      .catch(() => {
        // Mantém o valor atual em caso de falha momentânea de rede
      });

    return () => {
      active = false;
    };
  }, [monthRef, pathname, initialBalance]);

  return (
    <div
      className={styles.pill}
      title="Saldo disponível da conta no mês (sem Caixinhas CDI)"
    >
      <span className={styles.label}>Disponível:</span>
      <strong
        className={`${styles.value} money ${
          balance < 0 ? 'text-danger' : 'text-positive'
        }`}
      >
        {formatBRL(balance)}
      </strong>
    </div>
  );
}
