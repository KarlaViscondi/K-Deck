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
  ShoppingCart,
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

type NavItem = {
  href: string;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
};

const NAV_SECTIONS: readonly { title: string; items: readonly NavItem[] }[] = [
  {
    title: 'Visão Geral',
    items: [
      { href: '/', label: 'Dashboard', shortLabel: 'Início', icon: LayoutDashboard },
    ],
  },
  {
    title: 'Financeiro',
    items: [
      { href: '/contas', label: 'Contas da Casa', shortLabel: 'Contas', icon: Home },
      { href: '/cartao', label: 'Cartão de Crédito', shortLabel: 'Cartão', icon: CreditCard },
      { href: '/debito', label: 'Conta / Débito', shortLabel: 'Débito', icon: Landmark },
      { href: '/familia', label: 'Acerto Família', shortLabel: 'Família', icon: Users },
      { href: '/va', label: 'Vale Alimentação', shortLabel: 'VA', icon: Utensils },
      { href: '/caixinhas', label: 'Caixinhas CDI', shortLabel: 'Caixinha', icon: PiggyBank },
    ],
  },
  {
    title: 'Casa & Rotina',
    items: [
      { href: '/mercado', label: 'Lista de Mercado', shortLabel: 'Mercado', icon: ShoppingCart },
    ],
  },
];

const SETTINGS_ITEM: NavItem = {
  href: '/configuracoes',
  label: 'Configurações',
  shortLabel: 'Config',
  icon: Settings,
};

const MOBILE_BOTTOM_ITEMS: readonly NavItem[] = [
  { href: '/', label: 'Dashboard', shortLabel: 'Início', icon: LayoutDashboard },
  { href: '/cartao', label: 'Cartão de Crédito', shortLabel: 'Cartão', icon: CreditCard },
  { href: '/va', label: 'Vale Alimentação', shortLabel: 'VA', icon: Utensils },
  { href: '/mercado', label: 'Lista de Mercado', shortLabel: 'Mercado', icon: ShoppingCart },
];

function NavLinks({
  variant,
  collapsed = false,
  onNavigate,
  onOpenMenu,
}: {
  variant: 'sidebar' | 'bottom';
  collapsed?: boolean;
  onNavigate?: () => void;
  onOpenMenu?: () => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const mes = searchParams.get('mes');
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [prevPathname, setPrevPathname] = useState(pathname);

  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    setPendingHref(null);
  }

  function buildHref(base: string) {
    return mes ? `${base}?mes=${encodeURIComponent(mes)}` : base;
  }

  function isHrefActive(href: string) {
    const target = pendingHref ?? pathname;
    return href === '/'
      ? target === '/'
      : target === href || target.startsWith(`${href}/`);
  }

  if (variant === 'bottom') {
    return (
      <>
        {MOBILE_BOTTOM_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = isHrefActive(item.href);
          return (
            <Link
              key={item.href}
              href={buildHref(item.href)}
              prefetch
              onClick={() => setPendingHref(item.href)}
              className={`${styles.bottomLink} ${isActive ? styles.bottomLinkActive : ''}`}
            >
              <Icon size={19} />
              <span>{item.shortLabel}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={onOpenMenu}
          className={styles.bottomLink}
          aria-label="Abrir menu completo"
        >
          <Menu size={19} />
          <span>Mais</span>
        </button>
      </>
    );
  }

  return (
    <>
      {NAV_SECTIONS.map((section, idx) => (
        <div
          key={section.title}
          className={`${styles.navSection} ${idx > 0 ? styles.navSectionSpaced : ''}`}
        >
          {!collapsed ? (
            <span className={styles.navSectionLabel}>{section.title}</span>
          ) : (
            idx > 0 && <span className={styles.navSectionDivider} aria-hidden="true" />
          )}
          {section.items.map((item) => {
            const Icon = item.icon;
            const isActive = isHrefActive(item.href);
            return (
              <Link
                key={item.href}
                href={buildHref(item.href)}
                prefetch
                onClick={() => {
                  setPendingHref(item.href);
                  onNavigate?.();
                }}
                title={collapsed ? item.label : undefined}
                className={`${styles.sideLink} ${isActive ? styles.sideLinkActive : ''} ${
                  collapsed ? styles.sideLinkCollapsed : ''
                }`}
              >
                <Icon size={18} />
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}
        </div>
      ))}
    </>
  );
}

function SidebarSettingsLink({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const mes = searchParams.get('mes');
  const href = mes ? `${SETTINGS_ITEM.href}?mes=${encodeURIComponent(mes)}` : SETTINGS_ITEM.href;
  const isActive =
    pathname === SETTINGS_ITEM.href || pathname.startsWith(`${SETTINGS_ITEM.href}/`);
  const Icon = SETTINGS_ITEM.icon;

  return (
    <Link
      href={href}
      onClick={onNavigate}
      title={collapsed ? SETTINGS_ITEM.label : undefined}
      className={`${styles.sideLink} ${isActive ? styles.sideLinkActive : ''} ${
        collapsed ? styles.sideLinkCollapsed : ''
      }`}
    >
      <Icon size={18} />
      {!collapsed && <span>{SETTINGS_ITEM.label}</span>}
    </Link>
  );
}

export function AppShell({
  userEmail,
  isGuest = false,
  initialHideSavings = false,
  initialAccountBalance = 0,
  children,
}: {
  userEmail: string;
  isGuest?: boolean;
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
                <div className={styles.brandSub}>Assistente Pessoal</div>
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
          <Suspense fallback={null}>
            <SidebarSettingsLink
              collapsed={desktopCollapsed}
              onNavigate={() => setMobileOpen(false)}
            />
          </Suspense>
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
            <div className={styles.mobileBrand}>
              <KDeckLogo size={30} />
              <span className={styles.mobileBrandText}>K-Deck</span>
            </div>
          </div>

          <div className={styles.headerControls}>
            <div className={styles.headerBalanceGroup}>
              <Suspense fallback={null}>
                <HeaderAccountBalance initialBalance={initialAccountBalance} />
              </Suspense>
              <PrivacyToggle compact />
            </div>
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

        <main className={styles.content}>
          {isGuest && (
            <div className={styles.guestBanner}>
              <span>
                <strong>Modo Visitante:</strong> dados fictícios para demonstração. Alterações
                feitas aqui não são salvas no banco.
              </span>
              <form action="/auth/signout" method="post">
                <button type="submit" className="btn btn-sm">
                  Sair / Fazer login
                </button>
              </form>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Navegação Inferior Mobile */}
      <nav className={styles.bottomNav} aria-label="Navegação mobile">
        <Suspense fallback={null}>
          <NavLinks variant="bottom" onOpenMenu={() => setMobileOpen(true)} />
        </Suspense>
      </nav>
    </div>
  );
}
