'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Eye, EyeOff } from 'lucide-react';

const GLOBAL_STORAGE_KEY = 'financas_hide_values';
const GLOBAL_SYNC_EVENT = 'financas:privacy-change';
const CAIXINHA_SYNC_EVENT = 'financas:caixinha-privacy-change';

function applyGlobalDomState(hidden: boolean) {
  if (typeof document === 'undefined') return;
  if (hidden) {
    document.documentElement.setAttribute('data-hide-values', 'true');
  } else {
    document.documentElement.removeAttribute('data-hide-values');
  }
}

export function applyCaixinhasDomState(hidden: boolean) {
  if (typeof document === 'undefined') return;
  if (hidden) {
    document.documentElement.setAttribute('data-hide-caixinhas', 'true');
  } else {
    document.documentElement.removeAttribute('data-hide-caixinhas');
  }
}

function subscribeGlobal(callback: () => void) {
  window.addEventListener(GLOBAL_SYNC_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(GLOBAL_SYNC_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

function getGlobalSnapshot(): boolean {
  return window.localStorage.getItem(GLOBAL_STORAGE_KEY) === 'true';
}

function getServerSnapshot(): boolean {
  return false;
}

export function CaixinhasPrivacyBoot({
  initialHideSavings,
}: {
  initialHideSavings: boolean;
}) {
  useEffect(() => {
    applyCaixinhasDomState(initialHideSavings);
  }, [initialHideSavings]);

  return null;
}

export function PrivacyToggle({
  scope = 'global',
  compact = false,
  initialHidden = false,
  onPersist,
}: {
  scope?: 'global' | 'caixinhas';
  compact?: boolean;
  initialHidden?: boolean;
  onPersist?: (next: boolean) => Promise<unknown>;
}) {
  const globalHidden = useSyncExternalStore(
    subscribeGlobal,
    getGlobalSnapshot,
    getServerSnapshot
  );
  const [caixinhasHidden, setCaixinhasHidden] = useState(initialHidden);

  useEffect(() => {
    if (scope === 'global') {
      applyGlobalDomState(globalHidden);
    }
  }, [scope, globalHidden]);

  useEffect(() => {
    if (scope !== 'caixinhas') return;
    applyCaixinhasDomState(initialHidden);

    const handleSync = (e: Event) => {
      const next = Boolean((e as CustomEvent<boolean>).detail);
      setCaixinhasHidden(next);
      applyCaixinhasDomState(next);
    };

    window.addEventListener(CAIXINHA_SYNC_EVENT, handleSync);
    return () => window.removeEventListener(CAIXINHA_SYNC_EVENT, handleSync);
  }, [scope, initialHidden]);

  const hidden = scope === 'caixinhas' ? caixinhasHidden : globalHidden;

  function toggle() {
    if (scope === 'caixinhas') {
      const next = !caixinhasHidden;
      setCaixinhasHidden(next);
      applyCaixinhasDomState(next);
      window.dispatchEvent(new CustomEvent<boolean>(CAIXINHA_SYNC_EVENT, { detail: next }));
      if (onPersist) {
        void onPersist(next);
      }
      return;
    }

    const next = !globalHidden;
    window.localStorage.setItem(GLOBAL_STORAGE_KEY, String(next));
    applyGlobalDomState(next);
    window.dispatchEvent(new Event(GLOBAL_SYNC_EVENT));
  }

  const label =
    scope === 'caixinhas'
      ? hidden
        ? 'Mostrar valores das caixinhas'
        : 'Ocultar valores das caixinhas'
      : hidden
        ? 'Mostrar valores gerais'
        : 'Ocultar valores gerais';

  return (
    <button
      type="button"
      className={compact ? 'btn btn-ghost btn-icon' : 'btn'}
      onClick={toggle}
      aria-label={label}
      title={label}
    >
      {hidden ? <EyeOff size={17} /> : <Eye size={17} />}
      {!compact && <span>{hidden ? 'Mostrar caixinhas' : 'Ocultar caixinhas'}</span>}
    </button>
  );
}
