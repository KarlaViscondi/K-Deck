'use client';

import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  LayoutDashboard,
  Home,
  CreditCard,
  Landmark,
  Users,
  Utensils,
  PiggyBank,
  Settings,
  LogOut,
  Wallet,
} from 'lucide-react';
import { MonthSelector } from './MonthSelector';
import { HeaderAccountBalance } from './HeaderAccountBalance';
import { CaixinhasPrivacyBoot, PrivacyToggle } from '@/components/ui/PrivacyToggle';
import styles from './AppShell.module.css';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', shortLabel: 'Início', icon: LayoutDashboard },
  { href: '/contas', label: 'Contas da Casa', shortLabel: 'Contas', icon: Home },
  { href: '/cartao', label: 'Cartão de Crédito', shortLabel: 'Cartão', icon: CreditCard },
  { href: '/debito', label: 'Conta / Débito', shortLabel: 'Débito', icon: Landmark },
  { href: '/familia', label: 'Acerto Família', shortLabel: 'Família', icon: Users },
  { href: '/va', label: 'Vale Alimentação', shortLabel: 'VA', icon: Utensils },
  { href: '/caixinhas', label: 'Caixinhas CDI', shortLabel: 'Caixinha', icon: PiggyBank },
  { href: '/configuracoes', label: 'Configurações', shortLabel: 'Config', icon: Settings },
] as const;

function NavLinks({
  variant,
}: {
  variant: 'sidebar' | 'bottom';
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const mes = searchParams.get('mes');

  function buildHref(base: string) {
    return mes ? `${base}?mes=${encodeURIComponent(mes)}` : base;
  }

  return (
    <>
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive =
          item.href === '/'
            ? pathname === '/'
            : pathname === item.href || pathname.startsWith(`${item.href}/`);

        if (variant === 'sidebar') {
          return (
            <Link
              key={item.href}
              href={buildHref(item.href)}
              className={`${styles.sideLink} ${isActive ? styles.sideLinkActive : ''}`}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </Link>
          );
        }

        return (
          <Link
            key={item.href}
            href={buildHref(item.href)}
            className={`${styles.bottomLink} ${isActive ? styles.bottomLinkActive : ''}`}
          >
            <Icon size={19} />
            <span>{item.shortLabel}</span>
          </Link>
        );
      })}
    </>
  );
}

export function AppShell({
  userEmail,
  initialHideSavings = false,
  initialAccountBalance = 0,
  children,
}: {
  userEmail: string;
  initialHideSavings?: boolean;
  initialAccountBalance?: number;
  children: ReactNode;
}) {
  return (
    <div className={styles.shell}>
      <CaixinhasPrivacyBoot initialHideSavings={initialHideSavings} />
      {/* Sidebar Desktop */}
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <div className={styles.brandIcon}>
            <Wallet size={20} />
          </div>
          <div>
            <div className={styles.brandTitle}>Finanças</div>
            <div className={styles.brandSub}>Assistente Pessoal</div>
          </div>
        </div>

        <nav className={styles.sideNav} aria-label="Menu principal">
          <Suspense fallback={null}>
            <NavLinks variant="sidebar" />
          </Suspense>
        </nav>

        <div className={styles.sideFooter}>
          <div className={styles.userBox}>
            <span className={styles.userLabel}>Conectado como</span>
            <span className={styles.userEmail} title={userEmail}>
              {userEmail || 'Conta autenticada'}
            </span>
          </div>
          <form action="/auth/signout" method="post">
            <button type="submit" className={`btn btn-ghost ${styles.logoutBtn}`}>
              <LogOut size={16} />
              Sair
            </button>
          </form>
        </div>
      </aside>

      {/* Área Principal */}
      <div className={styles.mainColumn}>
        <header className={styles.header}>
          <div className={styles.mobileBrand}>
            <div className={styles.brandIconSm}>
              <Wallet size={16} />
            </div>
            <span className={styles.mobileBrandText}>Finanças</span>
          </div>

          <div className={styles.headerControls}>
            <Suspense fallback={null}>
              <HeaderAccountBalance initialBalance={initialAccountBalance} />
            </Suspense>
            <PrivacyToggle compact />
            <Suspense fallback={<div className={styles.monthPlaceholder} />}>
              <MonthSelector />
            </Suspense>
          </div>

          <form action="/auth/signout" method="post" className={styles.mobileLogout}>
            <button
              type="submit"
              className="btn btn-ghost btn-icon"
              aria-label="Sair da conta"
              title="Sair"
            >
              <LogOut size={17} />
            </button>
          </form>
        </header>

        <main className={styles.content}>{children}</main>
      </div>

      {/* Navegação Inferior Mobile */}
      <nav className={styles.bottomNav} aria-label="Navegação mobile">
        <Suspense fallback={null}>
          <NavLinks variant="bottom" />
        </Suspense>
      </nav>
    </div>
  );
}
