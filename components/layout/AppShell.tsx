'use client';

import { Suspense, useState, type ReactNode } from 'react';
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
  Menu,
  X,
} from 'lucide-react';
import { MonthSelector } from './MonthSelector';
import { HeaderAccountBalance } from './HeaderAccountBalance';
import { CaixinhasPrivacyBoot, PrivacyToggle } from '@/components/ui/PrivacyToggle';
import { KDeckLogo } from '@/components/ui/KDeckLogo';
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
  collapsed = false,
  onNavigate,
}: {
  variant: 'sidebar' | 'bottom';
  collapsed?: boolean;
  onNavigate?: () => void;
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
              onClick={onNavigate}
              title={collapsed ? item.label : undefined}
              className={`${styles.sideLink} ${isActive ? styles.sideLinkActive : ''} ${
                collapsed ? styles.sideLinkCollapsed : ''
              }`}
            >
              <Icon size={18} />
              {!collapsed && <span>{item.label}</span>}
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
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div
      className={`${styles.shell} ${
        desktopCollapsed ? styles.shellCollapsed : ''
      }`}
    >
      <CaixinhasPrivacyBoot initialHideSavings={initialHideSavings} />

      {mobileOpen && (
        <div
          className={styles.mobileBackdrop}
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Desktop / Drawer Mobile */}
      <aside
        className={`${styles.sidebar} ${
          mobileOpen ? styles.sidebarMobileOpen : ''
        } ${desktopCollapsed ? styles.sidebarCollapsed : ''}`}
      >
        <div className={`${styles.brand} ${desktopCollapsed ? styles.brandCollapsed : ''}`}>
          {!desktopCollapsed && (
            <div className={styles.brandLeft}>
              <KDeckLogo size={38} />
              <div>
                <div className={styles.brandTitle}>K-Deck</div>
                <div className={styles.brandSub}>Finanças Pessoais</div>
              </div>
            </div>
          )}

          <button
            type="button"
            className={`btn btn-ghost btn-icon ${styles.menuToggleDesktop}`}
            onClick={() => setDesktopCollapsed((prev) => !prev)}
            aria-label={desktopCollapsed ? 'Expandir menu lateral' : 'Minimizar menu lateral'}
            title={desktopCollapsed ? 'Expandir menu' : 'Minimizar menu'}
          >
            <Menu size={19} />
          </button>

          <button
            type="button"
            className={`btn btn-ghost btn-icon ${styles.mobileCloseBtn}`}
            onClick={() => setMobileOpen(false)}
            aria-label="Fechar menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className={styles.sideNav} aria-label="Menu principal">
          <Suspense fallback={null}>
            <NavLinks
              variant="sidebar"
              collapsed={desktopCollapsed}
              onNavigate={() => setMobileOpen(false)}
            />
          </Suspense>
        </nav>

        <div className={styles.sideFooter}>
          {!desktopCollapsed && (
            <div className={styles.userBox}>
              <span className={styles.userLabel}>Conectado como</span>
              <span className={styles.userEmail} title={userEmail}>
                {userEmail || 'Conta autenticada'}
              </span>
            </div>
          )}
          <form action="/auth/signout" method="post">
            <button
              type="submit"
              title="Sair"
              className={`btn btn-ghost ${styles.logoutBtn} ${
                desktopCollapsed ? styles.logoutBtnCollapsed : ''
              }`}
            >
              <LogOut size={16} />
              {!desktopCollapsed && <span>Sair</span>}
            </button>
          </form>
        </div>
      </aside>

      {/* Área Principal */}
      <div className={styles.mainColumn}>
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            <button
              type="button"
              className={`btn btn-ghost btn-icon ${styles.menuToggleMobile}`}
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'}
              title={mobileOpen ? 'Fechar menu' : 'Abrir menu'}
            >
              <Menu size={20} />
            </button>

            <div className={styles.mobileBrand}>
              <KDeckLogo size={30} />
              <span className={styles.mobileBrandText}>K-Deck</span>
            </div>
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
