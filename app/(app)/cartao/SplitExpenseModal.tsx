'use client';

import { useMemo, useState, useTransition } from 'react';
import { splitExistingCardExpenseAction } from './actions';
import {
  formatBRL,
  parseMoneyInput,
  recalculateSplitAmounts,
  roundMoney,
  splitAmountEqually,
} from '@/lib/formatters';
import type { CreditCardExpense, FamilyMember } from '@/lib/types';
import { Modal } from '@/components/ui/Modal';
import styles from './cartao.module.css';

interface ShareRowState {
  key: string; // 'self' | member.id
  label: string;
  color: string;
  owner_type: 'self' | 'family';
  family_member_id: string | null;
  checked: boolean;
  amountText: string;
}

export function SplitExpenseModal({
  expense,
  activeMembers,
  selfColor,
  onClose,
  onSuccess,
}: {
  expense: CreditCardExpense | null;
  activeMembers: FamilyMember[];
  selfColor: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const initialShares = useMemo<ShareRowState[]>(() => {
    if (!expense) return [];
    const totalParticipants = 1 + activeMembers.length;
    const equalParts =
      totalParticipants >= 2 ? splitAmountEqually(expense.amount, 2) : [expense.amount];

    const selfRow: ShareRowState = {
      key: 'self',
      label: 'Eu',
      color: selfColor,
      owner_type: 'self',
      family_member_id: null,
      checked: true,
      amountText:
        activeMembers.length > 0
          ? String(equalParts[0].toFixed(2)).replace('.', ',')
          : String(expense.amount.toFixed(2)).replace('.', ','),
    };

    const memberRows: ShareRowState[] = activeMembers.map((m, idx) => ({
      key: m.id,
      label: m.name,
      color: m.color,
      owner_type: 'family',
      family_member_id: m.id,
      checked: idx === 0,
      amountText:
        idx === 0 && equalParts[1] !== undefined
          ? String(equalParts[1].toFixed(2)).replace('.', ',')
          : '',
    }));

    return [selfRow, ...memberRows];
  }, [expense, activeMembers, selfColor]);

  const [shares, setShares] = useState<ShareRowState[]>(initialShares);
  const [manualKeys, setManualKeys] = useState<Set<string>>(new Set());

  // Sincroniza quando o modal abre para um novo lançamento
  const [lastExpenseId, setLastExpenseId] = useState<string | null>(null);
  if (expense && expense.id !== lastExpenseId) {
    setLastExpenseId(expense.id);
    setShares(initialShares);
    setManualKeys(new Set());
    setError(null);
  } else if (!expense && lastExpenseId !== null) {
    setLastExpenseId(null);
  }

  function handleDivideEqually(nextList?: ShareRowState[]) {
    if (!expense) return;
    const base = nextList ?? shares;
    const checkedIndices = base
      .map((s, idx) => (s.checked ? idx : -1))
      .filter((idx) => idx !== -1);

    setManualKeys(new Set());
    if (checkedIndices.length === 0) {
      setShares(base);
      return;
    }
    const parts = splitAmountEqually(expense.amount, checkedIndices.length);

    setShares(
      base.map((s, idx) => {
        const pos = checkedIndices.indexOf(idx);
        if (pos === -1) return { ...s, amountText: '' };
        return { ...s, amountText: String(parts[pos].toFixed(2)).replace('.', ',') };
      })
    );
  }

  function handleAmountChange(editedKey: string, editedText: string) {
    if (!expense) return;
    const orderedCheckedKeys = shares.filter((s) => s.checked).map((s) => s.key);
    const currentAmounts: Record<string, string> = {};
    shares.forEach((s) => {
      currentAmounts[s.key] = s.amountText;
    });

    const { nextAmounts, nextManualKeys } = recalculateSplitAmounts({
      totalAmount: expense.amount,
      orderedCheckedKeys,
      currentAmounts,
      editedKey,
      editedText,
      manualKeys,
    });

    setManualKeys(nextManualKeys);
    setShares((prev) =>
      prev.map((item) =>
        item.checked ? { ...item, amountText: nextAmounts[item.key] ?? item.amountText } : item
      )
    );
  }

  function togglePerson(key: string, checked: boolean) {
    const next = shares.map((s) => (s.key === key ? { ...s, checked } : s));
    handleDivideEqually(next);
  }

  const sharesSum = useMemo(() => {
    return roundMoney(
      shares.reduce((acc, s) => {
        if (!s.checked) return acc;
        const val = parseMoneyInput(s.amountText);
        return acc + (Number.isFinite(val) && val > 0 ? val : 0);
      }, 0)
    );
  }, [shares]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!expense) return;
    setError(null);

    const payloadShares = shares
      .filter((s) => s.checked)
      .map((s) => ({
        owner_type: s.owner_type,
        family_member_id: s.family_member_id,
        amount: s.amountText,
      }));

    startTransition(async () => {
      const res = await splitExistingCardExpenseAction({
        expense_id: expense.id,
        shares: payloadShares,
      });

      if (!res.ok) {
        setError(res.error ?? 'Erro ao dividir compra.');
        return;
      }

      onSuccess(res.message ?? 'Compra dividida com sucesso!');
    });
  }

  const diff = expense ? roundMoney(expense.amount - sharesSum) : 0;

  return (
    <Modal
      open={Boolean(expense)}
      title={expense ? `Dividir: ${expense.description}` : 'Dividir compra'}
      onClose={onClose}
    >
      {expense && (
        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.splitHeaderBox}>
            <span>Valor total da compra:</span>
            <strong className="money">{formatBRL(expense.amount)}</strong>
          </div>

          {error && <div className="alert alert-danger">{error}</div>}

          {activeMembers.length === 0 ? (
            <div className="alert alert-warning">
              Cadastre pelo menos 1 familiar em Configurações para poder dividir uma compra.
            </div>
          ) : (
            <>
              <div className={styles.splitToolbar}>
                <span className={styles.splitLabel}>Selecione quem participa da divisão:</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => handleDivideEqually()}
                >
                  Dividir igualmente
                </button>
              </div>

              <div className={styles.splitList}>
                {shares.map((s) => (
                  <div key={s.key} className={styles.splitRow}>
                    <label className={styles.splitCheckLabel}>
                      <input
                        type="checkbox"
                        checked={s.checked}
                        onChange={(e) => togglePerson(s.key, e.target.checked)}
                      />
                      <span
                        className={styles.colorDot}
                        style={{ backgroundColor: s.color }}
                      />
                      <span>{s.label}</span>
                    </label>

                    <input
                      type="text"
                      inputMode="decimal"
                      className={`input ${styles.splitAmountInput}`}
                      placeholder="0,00"
                      disabled={!s.checked}
                      value={s.amountText}
                      onChange={(e) => handleAmountChange(s.key, e.target.value)}
                    />
                  </div>
                ))}
              </div>

              <div
                className={`${styles.splitSummary} ${
                  Math.abs(diff) <= 0.01 ? 'text-positive' : 'text-warning'
                }`}
              >
                <span>
                  Soma da divisão: <strong className="money">{formatBRL(sharesSum)}</strong>
                </span>
                <span>
                  {Math.abs(diff) <= 0.01
                    ? 'Valor fechado!'
                    : diff > 0
                      ? `Faltam ${formatBRL(diff)}`
                      : `Excedeu ${formatBRL(Math.abs(diff))}`}
                </span>
              </div>
            </>
          )}

          <div className={styles.modalFooter}>
            <button type="button" className="btn" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isPending || activeMembers.length === 0 || Math.abs(diff) > 0.01}
            >
              {isPending ? 'Dividindo...' : 'Confirmar divisão'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
