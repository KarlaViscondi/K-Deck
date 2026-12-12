import type { ReactNode } from 'react';
import styles from './Badge.module.css';

export type BadgeVariant = 'positive' | 'warning' | 'danger' | 'neutral' | 'accent';

export function Badge({
  variant = 'neutral',
  children,
}: {
  variant?: BadgeVariant;
  children: ReactNode;
}) {
  return <span className={`${styles.badge} ${styles[variant]}`}>{children}</span>;
}
