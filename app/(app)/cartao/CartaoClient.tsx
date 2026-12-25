'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Layers,
  Upload,
  Split,
  CheckCircle2,
  Clock,
  ArrowRight,
  Lock,
  Unlock,
} from 'lucide-react';
import {
  saveCardExpenseAction,
  saveSplitCardExpenseAction,
  splitExistingCardExpenseAction,
  deleteCardExpenseAction,
  toggleMyCardInvoicePaidAction,
  toggleCardInvoiceClosedAction,
  bulkDeleteCardExpensesAction,
  toggleSingleCardExpensePaidAction,
  bulkMarkCardExpensesPaidAction,
} from './actions';
import type {
  FamilyMemberSettlement,
  InvoiceCashflowSummary,
} from '@/lib/calculations';
import { ImportStatementModal } from './ImportStatementModal';
import { SplitExpenseModal } from './SplitExpenseModal';
import {
  formatBRL,
  formatDateBR,
  normalizeSearchText,
  parseMoneyInput,
  recalculateSplitAmounts,
  roundMoney,
  splitAmountEqually,
} from '@/lib/formatters';
import { formatMonthLong, getTodayIsoBR } from '@/lib/months';
import { suggestInvoiceMonth, type CardOwnerHint } from '@/lib/statement-import';
import {
  CARD_CATEGORIES,
  type CardExpenseType,
  type CardOwnerType,
  type CreditCardExpense,
  type FamilyMember,
} from '@/lib/types';
import { Badge } from '@/components/ui/Badge';
import { ConfirmModal, type ConfirmDialogState } from '@/components/ui/ConfirmModal';
import { Modal } from '@/components/ui/Modal';
import styles from './cartao.module.css';

interface CardFormState {
  id?: string;
  purchase_date: string;
  invoice_month: string;
  description: string;
  category: string;
  ownerValue: string; // 'self' | family_member_id
  expense_type: CardExpenseType;
  installment_current: number;
  installment_total: number;
  amount: string;
}

const EXPENSE_TYPE_LABELS: Record<CardExpenseType, string> = {
  fixed_card: 'Fixa no Cartão',
  variable: 'Variável',
  third_party: 'Terceiros',
};

export default function CartaoClient({
  monthRef,
  expenses,
  familyMembers,
  invoiceCashflow,
  familySettlements,
  selfColor,
  closingDay,
  dueDay,
  ownerHints = [],
  isInvoiceClosed = false,
}: {
  monthRef: string;
  expenses: CreditCardExpense[];
  familyMembers: FamilyMember[];
  invoiceCashflow: InvoiceCashflowSummary;
  familySettlements: FamilyMemberSettlement[];
  selfColor: string;
  closingDay: number;
  dueDay: number;
  ownerHints?: CardOwnerHint[];
  isInvoiceClosed?: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [ownerFilter, setOwnerFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [splitTarget, setSplitTarget] = useState<CreditCardExpense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CreditCardExpense | null>(null);
  const [payConfirmOpen, setPayConfirmOpen] = useState(false);
  const [payConfirmDate, setPayConfirmDate] = useState(() => getTodayIsoBR());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);
  const [splitMap, setSplitMap] = useState<
    Record<string, { checked: boolean; amountText: string }>
  >({});
  const [splitManualKeys, setSplitManualKeys] = useState<Set<string>>(new Set());

  const memberMap = useMemo(
    () => new Map(familyMembers.map((m) => [m.id, m])),
    [familyMembers]
  );

  const settlementByMemberId = useMemo(
    () => new Map(familySettlements.map((s) => [s.member.id, s])),
    [familySettlements]
  );

  const activeMembers = useMemo(
    () => familyMembers.filter((m) => m.is_active),
    [familyMembers]
  );

  const visibleFilterMembers = useMemo(() => {
    const usedIds = new Set(
      expenses.map((e) => e.family_member_id).filter((id): id is string => Boolean(id))
    );
    return familyMembers.filter((m) => m.is_active || usedIds.has(m.id));
  }, [familyMembers, expenses]);

  const emptyForm = (): CardFormState => {
    const today = getTodayIsoBR();
    const suggested = suggestInvoiceMonth([today], closingDay) ?? monthRef;
    return {
      purchase_date: today,
      invoice_month: suggested,
      description: '',
      category: CARD_CATEGORIES[1],
      ownerValue: 'self',
      expense_type: 'variable',
      installment_current: 1,
      installment_total: 1,
      amount: '',
    };
  };

  const [form, setForm] = useState<CardFormState>(emptyForm);

  const filtered = useMemo(() => {
    const term = normalizeSearchText(search);
    return expenses.filter((exp) => {
      if (ownerFilter === 'self' && exp.owner_type !== 'self') return false;
      if (ownerFilter !== 'all' && ownerFilter !== 'self' && exp.family_member_id !== ownerFilter) {
        return false;
      }
      if (term) {
        const matchDesc = normalizeSearchText(exp.description).includes(term);
        const matchCat = normalizeSearchText(exp.category).includes(term);
        if (!matchDesc && !matchCat) return false;
      }
      return true;
    });
  }, [expenses, ownerFilter, search]);

  const invoiceTotal = expenses.reduce((acc, e) => acc + e.amount, 0);
  const myTotal = expenses
    .filter((e) => e.owner_type === 'self')
    .reduce((acc, e) => acc + e.amount, 0);
  const familyTotal = expenses
    .filter((e) => e.owner_type === 'family')
    .reduce((acc, e) => acc + e.amount, 0);
  const filteredTotal = filtered.reduce((acc, e) => acc + e.amount, 0);

  function openCreate() {
    setForm(emptyForm());
    setSplitMap({});
    setModalError(null);
    setFeedback(null);
    setModalOpen(true);
  }

  function initSplitShares(totalStr: string, customChecked?: Record<string, boolean>) {
    setSplitManualKeys(new Set());
    const total = parseMoneyInput(totalStr);
    const participants = ['self', ...activeMembers.map((m) => m.id)];
    const checkedKeys = participants.filter((k) =>
      customChecked ? Boolean(customChecked[k]) : k === 'self' || k === activeMembers[0]?.id
    );
    const parts =
      Number.isFinite(total) && total > 0 && checkedKeys.length > 0
        ? splitAmountEqually(total, checkedKeys.length)
        : [];

    const next: Record<string, { checked: boolean; amountText: string }> = {};
    for (const k of participants) {
      const idx = checkedKeys.indexOf(k);
      next[k] = {
        checked: idx !== -1,
        amountText:
          idx !== -1 && parts[idx] !== undefined
            ? String(parts[idx].toFixed(2)).replace('.', ',')
            : '',
      };
    }
    setSplitMap(next);
  }

  function openEdit(exp: CreditCardExpense) {
    setForm({
      id: exp.id,
      purchase_date: exp.purchase_date,
      invoice_month: exp.invoice_month,
      description: exp.description,
      category: exp.category,
      ownerValue: exp.owner_type === 'self' ? 'self' : (exp.family_member_id ?? 'self'),
      expense_type: exp.expense_type,
      installment_current: exp.installment_current,
      installment_total: exp.installment_total,
      amount: String(exp.amount).replace('.', ','),
    });
    setSplitMap({});
    setModalError(null);
    setFeedback(null);
    setModalOpen(true);
  }

  function handleInlineSplitAmountChange(editedKey: string, editedText: string) {
    const totalAmount = parseMoneyInput(form.amount);
    const participants = ['self', ...activeMembers.map((m) => m.id)];
    const orderedCheckedKeys = participants.filter((k) => splitMap[k]?.checked);
    const currentAmounts: Record<string, string> = {};
    participants.forEach((k) => {
      currentAmounts[k] = splitMap[k]?.amountText ?? '';
    });

    const { nextAmounts, nextManualKeys } = recalculateSplitAmounts({
      totalAmount: Number.isFinite(totalAmount) ? totalAmount : 0,
      orderedCheckedKeys,
      currentAmounts,
      editedKey,
      editedText,
      manualKeys: splitManualKeys,
    });

    setSplitManualKeys(nextManualKeys);
    setSplitMap((prev) => {
      const updated = { ...prev };
      for (const k of orderedCheckedKeys) {
        updated[k] = {
          checked: true,
          amountText: nextAmounts[k] ?? prev[k]?.amountText ?? '',
        };
      }
      return updated;
    });
  }

  function handleOwnerChange(nextOwner: string) {
    if (nextOwner === 'split') {
      setForm((prev) => ({
        ...prev,
        ownerValue: 'split',
        expense_type: 'variable',
      }));
      initSplitShares(form.amount);
    } else if (nextOwner === 'self') {
      setForm((prev) => ({
        ...prev,
        ownerValue: 'self',
        expense_type: prev.expense_type === 'third_party' ? 'variable' : prev.expense_type,
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        ownerValue: nextOwner,
        expense_type: 'third_party',
      }));
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setModalError(null);

    if (form.installment_current > form.installment_total) {
      setModalError(
        `A parcela atual (${form.installment_current}) não pode ser maior que o total (${form.installment_total}).`
      );
      return;
    }

    if (form.ownerValue === 'split') {
      const participants = [
        { key: 'self', owner_type: 'self' as const, family_member_id: null },
        ...activeMembers.map((m) => ({
          key: m.id,
          owner_type: 'family' as const,
          family_member_id: m.id,
        })),
      ];

      const shares = participants
        .filter((p) => splitMap[p.key]?.checked)
        .map((p) => ({
          owner_type: p.owner_type,
          family_member_id: p.family_member_id,
          amount: splitMap[p.key]?.amountText ?? '0',
        }));

      startTransition(async () => {
        const res = form.id
          ? await splitExistingCardExpenseAction({
              expense_id: form.id,
              shares,
              description: form.description,
              category: form.category,
              purchase_date: form.purchase_date,
              invoice_month: form.invoice_month,
              total_amount: form.amount,
            })
          : await saveSplitCardExpenseAction({
              purchase_date: form.purchase_date,
              invoice_month: form.invoice_month,
              description: form.description,
              category: form.category,
              installment_current: form.installment_current,
              installment_total: form.installment_total,
              total_amount: form.amount,
              shares,
            });

        if (!res.ok) {
          setModalError(res.error ?? 'Erro ao dividir compra.');
          return;
        }

        setModalOpen(false);
        setFeedback({ type: 'ok', text: res.message ?? 'Compra dividida!' });
      });
      return;
    }

    const isSelf = form.ownerValue === 'self';
    const ownerType: CardOwnerType = isSelf ? 'self' : 'family';

    startTransition(async () => {
      const res = await saveCardExpenseAction({
        id: form.id,
        purchase_date: form.purchase_date,
        invoice_month: form.invoice_month,
        description: form.description,
        category: form.category,
        owner_type: ownerType,
        family_member_id: isSelf ? null : form.ownerValue,
        expense_type: form.expense_type,
        installment_current: form.installment_current,
        installment_total: form.installment_total,
        amount: form.amount,
      });

      if (!res.ok) {
        setModalError(res.error ?? 'Erro ao salvar compra.');
        return;
      }

      setModalOpen(false);
      setFeedback({ type: 'ok', text: res.message ?? 'Salvo com sucesso.' });
    });
  }

  function handleConfirmDelete(mode: 'single' | 'group') {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    startTransition(async () => {
      const res = await deleteCardExpenseAction({
        id: target.id,
        installment_group_id: target.installment_group_id,
        mode,
      });
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao excluir lançamento.' });
      } else {
        setFeedback({ type: 'ok', text: res.message ?? 'Excluído.' });
      }
    });
  }

  function handleToggleMyPartPaid() {
    if (!invoiceCashflow.myPartPaid) {
      setPayConfirmDate(getTodayIsoBR());
      setPayConfirmOpen(true);
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await toggleMyCardInvoicePaidAction({
        invoice_month: monthRef,
        paid: false,
        paid_date: null,
      });
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao desfazer pagamento.' });
      } else {
        setFeedback({ type: 'ok', text: res.message ?? 'Atualizado.' });
      }
    });
  }

  function handleConfirmPayMyPart(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await toggleMyCardInvoicePaidAction({
        invoice_month: monthRef,
        paid: true,
        paid_date: payConfirmDate,
      });
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao confirmar pagamento.' });
      } else {
        setPayConfirmOpen(false);
        setFeedback({ type: 'ok', text: res.message ?? 'Atualizado.' });
      }
    });
  }

  function requestDelete(exp: CreditCardExpense) {
    if (exp.installment_group_id && exp.installment_total > 1) {
      setDeleteTarget(exp);
      return;
    }
    setConfirmState({
      title: 'Excluir lançamento',
      message: `Tem certeza que deseja excluir o lançamento "${exp.description}"?`,
      confirmLabel: 'Excluir',
      variant: 'danger',
      onConfirm: () => {
        startTransition(async () => {
          const res = await deleteCardExpenseAction({
            id: exp.id,
            installment_group_id: null,
            mode: 'single',
          });
          if (!res.ok) {
            setFeedback({ type: 'err', text: res.error ?? 'Erro ao excluir.' });
          } else {
            setFeedback({ type: 'ok', text: res.message ?? 'Lançamento excluído.' });
          }
        });
      },
    });
  }

  const parcelsToGenerate =
    !form.id && form.installment_total > form.installment_current
      ? form.installment_total - form.installment_current + 1
      : 1;

  const visibleSelectedCount = useMemo(
    () => filtered.filter((e) => selectedIds.has(e.id)).length,
    [filtered, selectedIds]
  );
  const visibleSelectedSelfCount = useMemo(
    () => filtered.filter((e) => selectedIds.has(e.id) && e.owner_type === 'self').length,
    [filtered, selectedIds]
  );
  const allVisibleSelected = filtered.length > 0 && visibleSelectedCount === filtered.length;

  function handleToggleSinglePaid(exp: CreditCardExpense) {
    const nextPaid = !Boolean(exp.is_paid);
    setFeedback(null);
    startTransition(async () => {
      const res = await toggleSingleCardExpensePaidAction({
        id: exp.id,
        paid: nextPaid,
        paid_date: getTodayIsoBR(),
      });
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao atualizar pagamento.' });
      } else {
        setFeedback({ type: 'ok', text: res.message ?? 'Atualizado.' });
      }
    });
  }

  function handleBulkMarkPaid() {
    const selfIds = filtered
      .filter((e) => selectedIds.has(e.id) && e.owner_type === 'self')
      .map((e) => e.id);
    if (selfIds.length === 0) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await bulkMarkCardExpensesPaidAction({
        ids: selfIds,
        paid_date: getTodayIsoBR(),
      });
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao marcar como pagas.' });
      } else {
        setSelectedIds(new Set());
        setFeedback({ type: 'ok', text: res.message ?? 'Marcadas como pagas.' });
      }
    });
  }

  function toggleSelectAllVisible(checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const item of filtered) {
        if (checked) next.add(item.id);
        else next.delete(item.id);
      }
      return next;
    });
  }

  function toggleSelectOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleBulkDelete() {
    const idsToDelete = filtered.filter((e) => selectedIds.has(e.id)).map((e) => e.id);
    if (idsToDelete.length === 0) return;
    setConfirmState({
      title: 'Excluir selecionados',
      message: `Excluir os ${idsToDelete.length} lançamento(s) selecionado(s) desta fatura?`,
      confirmLabel: `Excluir (${idsToDelete.length})`,
      variant: 'danger',
      onConfirm: () => {
        setFeedback(null);
        startTransition(async () => {
          const res = await bulkDeleteCardExpensesAction(idsToDelete);
          if (!res.ok) {
            setFeedback({ type: 'err', text: res.error ?? 'Erro ao excluir selecionados.' });
          } else {
            setSelectedIds(new Set());
            setFeedback({ type: 'ok', text: res.message ?? 'Excluídos.' });
          }
        });
      },
    });
  }

  function handleToggleInvoiceClosed() {
    const nextClosed = !isInvoiceClosed;
    const executeToggle = () => {
      setFeedback(null);
      startTransition(async () => {
        const res = await toggleCardInvoiceClosedAction({
          invoice_month: monthRef,
          closed: nextClosed,
        });
        if (!res.ok) {
          setFeedback({ type: 'err', text: res.error ?? 'Erro ao atualizar fatura.' });
        } else {
          setSelectedIds(new Set());
          setFeedback({ type: 'ok', text: res.message ?? 'Atualizado.' });
        }
      });
    };

    if (nextClosed) {
      setConfirmState({
        title: `Fechar fatura de ${formatMonthLong(monthRef)}`,
        message:
          'Enquanto estiver fechada, novos lançamentos, importações, edições e exclusões neste mês ficarão bloqueados. Você pode reabrir quando precisar.',
        confirmLabel: 'Fechar fatura',
        variant: 'warning',
        onConfirm: executeToggle,
      });
      return;
    }

    executeToggle();
  }

  // Em modo de edição, garante que um familiar desativado continue visível no select
  const selectMembers = useMemo(() => {
    if (form.ownerValue !== 'self' && !activeMembers.some((m) => m.id === form.ownerValue)) {
      const inactive = memberMap.get(form.ownerValue);
      return inactive ? [...activeMembers, inactive] : activeMembers;
    }
    return activeMembers;
  }, [activeMembers, form.ownerValue, memberMap]);

  return (
    <div className={styles.page}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Cartão de Crédito</h1>
          <p className="page-subtitle">
            Fatura de <strong>{formatMonthLong(monthRef)}</strong> · Fecha dia {closingDay} · Vence
            dia {dueDay}
          </p>
        </div>

        <div className="page-actions">
          <button
            type="button"
            className={`btn ${isInvoiceClosed ? 'btn-warning' : ''}`}
            onClick={handleToggleInvoiceClosed}
            disabled={isPending}
          >
            {isInvoiceClosed ? <Unlock size={16} /> : <Lock size={16} />}
            {isInvoiceClosed ? 'Reabrir fatura' : 'Fechar fatura'}
          </button>
          <button type="button" className="btn" onClick={() => setImportOpen(true)}>
            <Upload size={16} />
            Importar fatura (CSV / OFX)
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={openCreate}
            disabled={isInvoiceClosed}
            title={isInvoiceClosed ? 'Reabra a fatura para lançar novas compras' : undefined}
          >
            <Plus size={16} />
            Nova compra
          </button>
        </div>
      </div>

      {isInvoiceClosed && (
        <div className="alert alert-warning">
          <Lock size={17} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            <strong>Fatura fechada:</strong> novos lançamentos, importações, edições e exclusões em{' '}
            <strong>{formatMonthLong(monthRef)}</strong> estão travados. Clique em{' '}
            <strong>Reabrir fatura</strong> se precisar ajustar algo.
          </span>
        </div>
      )}

      {feedback && (
        <div className={`alert ${feedback.type === 'ok' ? 'alert-positive' : 'alert-danger'}`}>
          {feedback.text}
        </div>
      )}

      {/* Resumo */}
      <div className={styles.summaryGrid}>
        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>Total da Fatura</span>
          <strong className={`${styles.summaryValue} money`}>{formatBRL(invoiceTotal)}</strong>
          <span className={styles.summarySub}>{expenses.length} lançamento(s)</span>
        </div>
        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>Minha Parte</span>
          <strong className={`${styles.summaryValue} money`} style={{ color: selfColor }}>
            {formatBRL(myTotal)}
          </strong>
          <span className={styles.summarySub}>
            {invoiceCashflow.myPartPaid
              ? `Pago${invoiceCashflow.paidDate ? ` em ${formatDateBR(invoiceCashflow.paidDate)}` : ''}`
              : 'Pendente de confirmação'}
          </span>
        </div>
        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>Parte da Família</span>
          <strong className={`${styles.summaryValue} money text-warning`}>
            {formatBRL(familyTotal)}
          </strong>
          <span className={styles.summarySub}>
            {invoiceCashflow.familyPending > 0
              ? `Falta receber ${formatBRL(invoiceCashflow.familyPending)} no Acerto`
              : familyTotal > 0
                ? 'Família quitada no Acerto'
                : 'Sem gastos de terceiros'}
          </span>
        </div>
      </div>

      {/* Painel de Confirmação de Pagamento */}
      <section className={styles.paymentBar}>
        <div className={styles.paymentInfo}>
          <div className={styles.paymentStatusRow}>
            <Badge variant={invoiceCashflow.overallStatus === 'settled' ? 'positive' : 'warning'}>
              {invoiceCashflow.overallStatus === 'settled' ? (
                <CheckCircle2 size={14} />
              ) : (
                <Clock size={14} />
              )}
              {invoiceCashflow.overallStatusLabel}
            </Badge>
            {invoiceCashflow.myPartPaid && invoiceCashflow.familyPending > 0 && (
              <Link
                href={`/familia?mes=${encodeURIComponent(monthRef)}`}
                className={styles.familyLink}
              >
                Cobrar no Acerto Família <ArrowRight size={14} />
              </Link>
            )}
          </div>
          <p className={styles.paymentHint}>
            {invoiceCashflow.myPartPaid
              ? invoiceCashflow.familyPending > 0
                ? `Suas compras já estão marcadas como pagas. Faltam ${formatBRL(invoiceCashflow.familyPending)} da família no Acerto Família.`
                : 'Sua parte e os acertos da família estão quitados neste mês.'
              : 'Confirme abaixo quando você pagar a sua parte da fatura; as compras da família acompanham automaticamente o Acerto Família.'}
          </p>
        </div>

        <button
          type="button"
          className={`btn ${invoiceCashflow.myPartPaid ? 'btn-positive' : 'btn-primary'}`}
          onClick={handleToggleMyPartPaid}
          disabled={isPending}
        >
          {invoiceCashflow.myPartPaid ? (
            <>
              <CheckCircle2 size={16} />
              Minha parte paga (desfazer)
            </>
          ) : (
            <>
              <CheckCircle2 size={16} />
              Confirmar que paguei minha parte
            </>
          )}
        </button>
      </section>

      {/* Filtros + Busca */}
      <div className={styles.toolbar}>
        <div className={styles.pills}>
          <button
            type="button"
            className={`${styles.pill} ${ownerFilter === 'all' ? styles.pillActive : ''}`}
            onClick={() => setOwnerFilter('all')}
          >
            Todos
          </button>
          <button
            type="button"
            className={`${styles.pill} ${ownerFilter === 'self' ? styles.pillActive : ''}`}
            onClick={() => setOwnerFilter('self')}
          >
            <span className={styles.colorDot} style={{ backgroundColor: selfColor }} />
            Eu
          </button>
          {visibleFilterMembers.map((member) => (
            <button
              key={member.id}
              type="button"
              className={`${styles.pill} ${ownerFilter === member.id ? styles.pillActive : ''}`}
              onClick={() => setOwnerFilter(member.id)}
            >
              <span className={styles.colorDot} style={{ backgroundColor: member.color }} />
              {member.name}
              {!member.is_active ? ' (inativo)' : ''}
            </button>
          ))}
        </div>

        <div className={styles.searchWrap}>
          <Search size={16} className={styles.searchIcon} />
          <input
            type="search"
            className={`input ${styles.searchInput}`}
            placeholder="Buscar por descrição ou categoria..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Lista de lançamentos */}
      <section className={styles.card}>
        <div className={styles.listHeader}>
          <div className={styles.listHeaderLeft}>
            {filtered.length > 0 && !isInvoiceClosed && (
              <label className="bulk-select-all">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={(e) => toggleSelectAllVisible(e.target.checked)}
                />
                <span>Selecionar tudo</span>
              </label>
            )}
            <span>{filtered.length} lançamento(s) exibido(s)</span>
          </div>
          <div className={styles.listHeaderRight}>
            {visibleSelectedSelfCount > 0 && !isInvoiceClosed && (
              <button
                type="button"
                className="btn btn-positive btn-sm"
                onClick={handleBulkMarkPaid}
                disabled={isPending}
              >
                <CheckCircle2 size={14} />
                Marcar pagas ({visibleSelectedSelfCount})
              </button>
            )}
            {visibleSelectedCount > 0 && !isInvoiceClosed && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={handleBulkDelete}
                disabled={isPending}
              >
                <Trash2 size={14} />
                Excluir ({visibleSelectedCount})
              </button>
            )}
            <strong className="money">Subtotal: {formatBRL(filteredTotal)}</strong>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className={styles.empty}>
            Nenhuma compra encontrada para este filtro em {formatMonthLong(monthRef)}.
          </div>
        ) : (
          <div className={styles.list}>
            {filtered.map((exp) => {
              const member = exp.family_member_id ? memberMap.get(exp.family_member_id) : null;
              const personName = exp.owner_type === 'self' ? 'Eu' : (member?.name ?? 'Familiar');
              const personColor = exp.owner_type === 'self' ? selfColor : (member?.color ?? '#818cf8');

              const memberSettlement =
                exp.owner_type === 'family' && exp.family_member_id
                  ? settlementByMemberId.get(exp.family_member_id)
                  : null;

              const isSelfItemPaid =
                exp.is_paid !== undefined ? Boolean(exp.is_paid) : invoiceCashflow.myPartPaid;

              const isItemPaid =
                exp.owner_type === 'self'
                  ? isSelfItemPaid
                  : memberSettlement?.status === 'paid';

              const itemStatusLabel =
                exp.owner_type === 'self'
                  ? isSelfItemPaid
                    ? exp.paid_date
                      ? `Pago (${formatDateBR(exp.paid_date)})`
                      : 'Pago'
                    : 'A pagar'
                  : memberSettlement?.status === 'paid'
                    ? 'Quitado (Família)'
                    : memberSettlement?.status === 'partial'
                      ? 'Parcial (Família)'
                      : 'A pagar (Família)';

              return (
                <div key={exp.id} className={styles.row}>
                  <div className={styles.rowMain}>
                    {!isInvoiceClosed && (
                      <input
                        type="checkbox"
                        className="bulk-checkbox"
                        checked={selectedIds.has(exp.id)}
                        onChange={() => toggleSelectOne(exp.id)}
                        aria-label={`Selecionar ${exp.description}`}
                      />
                    )}
                    <span
                      className={styles.personStrip}
                      style={{ backgroundColor: personColor }}
                      aria-hidden="true"
                    />
                    <div className={styles.rowInfo}>
                      <div className={styles.rowTitleLine}>
                        <span className={styles.rowTitle}>{exp.description}</span>
                        {exp.installment_total > 1 && (
                          <Badge variant="accent">
                            <Layers size={12} />
                            {exp.installment_current}/{exp.installment_total}
                          </Badge>
                        )}
                      </div>

                      <div className={styles.rowMeta}>
                        <span className={styles.personTag} style={{ color: personColor }}>
                          {personName}
                        </span>
                        <span>·</span>
                        <span>{formatDateBR(exp.purchase_date)}</span>
                        <span>·</span>
                        <span>{exp.category}</span>
                        <span>·</span>
                        <span>{EXPENSE_TYPE_LABELS[exp.expense_type]}</span>
                      </div>
                    </div>
                  </div>

                  <div className={styles.rowRight}>
                    <div className={styles.amountCol}>
                      <strong className={`${styles.amount} money`}>{formatBRL(exp.amount)}</strong>
                      <Badge variant={isItemPaid ? 'positive' : 'warning'}>
                        {itemStatusLabel}
                      </Badge>
                    </div>
                    <div className={styles.rowActions}>
                      {exp.owner_type === 'self' && (
                        <button
                          type="button"
                          className={`btn btn-icon ${isSelfItemPaid ? 'btn-positive' : 'btn-ghost'}`}
                          onClick={() => handleToggleSinglePaid(exp)}
                          disabled={isInvoiceClosed || isPending}
                          title={isSelfItemPaid ? 'Desmarcar como paga' : 'Confirmar que paguei esta compra'}
                          aria-label={isSelfItemPaid ? 'Compra paga' : 'Marcar compra como paga'}
                        >
                          <CheckCircle2 size={16} />
                        </button>
                      )}
                      {activeMembers.length > 0 && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={() => setSplitTarget(exp)}
                          disabled={isInvoiceClosed}
                          title="Dividir compra entre pessoas"
                          aria-label="Dividir compra"
                        >
                          <Split size={16} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => openEdit(exp)}
                        disabled={isInvoiceClosed}
                        aria-label="Editar lançamento"
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => requestDelete(exp)}
                        disabled={isInvoiceClosed || isPending}
                        aria-label="Excluir lançamento"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal Criar / Editar Compra */}
      <Modal
        open={modalOpen}
        title={form.id ? 'Editar lançamento do cartão' : 'Nova compra no cartão'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className={styles.form}>
          {modalError && <div className="alert alert-danger">{modalError}</div>}
          <div className="field">
            <label htmlFor="card-desc">Descrição</label>
            <input
              id="card-desc"
              className="input"
              required
              placeholder="Ex.: Farmácia, Netflix, Tênis..."
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>

          <div className={styles.twoCols}>
            <div className="field">
              <label htmlFor="card-amount">Valor da parcela (R$)</label>
              <input
                id="card-amount"
                className="input"
                required
                inputMode="decimal"
                placeholder="0,00"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="card-owner">Responsável</label>
              <select
                id="card-owner"
                className="select"
                value={form.ownerValue}
                onChange={(e) => handleOwnerChange(e.target.value)}
              >
                <option value="self">Eu</option>
                {selectMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {!m.is_active ? ' (inativo)' : ''}
                  </option>
                ))}
                {activeMembers.length > 0 && (
                  <option value="split">Dividir entre pessoas...</option>
                )}
              </select>
            </div>
          </div>

          {form.ownerValue === 'split' && (
            <div className={styles.splitInlineBox}>
              <div className={styles.splitToolbar}>
                <span className={styles.splitLabel}>Divisão do valor entre pessoas</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    const checkedOnly: Record<string, boolean> = {};
                    Object.entries(splitMap).forEach(([k, v]) => {
                      checkedOnly[k] = v.checked;
                    });
                    initSplitShares(form.amount, checkedOnly);
                  }}
                >
                  Dividir igualmente
                </button>
              </div>
              <div className={styles.splitList}>
                {[
                  { key: 'self', label: 'Eu', color: selfColor },
                  ...activeMembers.map((m) => ({
                    key: m.id,
                    label: m.name,
                    color: m.color,
                  })),
                ].map((person) => {
                  const entry = splitMap[person.key] ?? { checked: false, amountText: '' };
                  return (
                    <div key={person.key} className={styles.splitRow}>
                      <label className={styles.splitCheckLabel}>
                        <input
                          type="checkbox"
                          checked={entry.checked}
                          onChange={(e) => {
                            const checkedOnly: Record<string, boolean> = {};
                            Object.entries(splitMap).forEach(([k, v]) => {
                              checkedOnly[k] = v.checked;
                            });
                            checkedOnly[person.key] = e.target.checked;
                            initSplitShares(form.amount, checkedOnly);
                          }}
                        />
                        <span
                          className={styles.colorDot}
                          style={{ backgroundColor: person.color }}
                        />
                        <span>{person.label}</span>
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        className={`input ${styles.splitAmountInput}`}
                        placeholder="0,00"
                        disabled={!entry.checked}
                        value={entry.amountText}
                        onChange={(e) =>
                          handleInlineSplitAmountChange(person.key, e.target.value)
                        }
                      />
                    </div>
                  );
                })}
              </div>
              {(() => {
                const sum = roundMoney(
                  Object.values(splitMap).reduce((acc, s) => {
                    if (!s.checked) return acc;
                    const v = parseMoneyInput(s.amountText);
                    return acc + (Number.isFinite(v) && v > 0 ? v : 0);
                  }, 0)
                );
                const total = parseMoneyInput(form.amount);
                const ok = Number.isFinite(total) && Math.abs(sum - total) <= 0.01;
                return (
                  <div className={`${styles.splitSummary} ${ok ? 'text-positive' : 'text-warning'}`}>
                    <span>Soma da divisão: {formatBRL(sum)}</span>
                    <span>
                      {Number.isFinite(total) ? `Total: ${formatBRL(total)}` : 'Informe o valor'}
                    </span>
                  </div>
                );
              })()}
            </div>
          )}

          {activeMembers.length === 0 && (
            <p className={styles.helperHint}>
              Quer lançar compras para familiares? Cadastre-os em{' '}
              <Link
                href={`/configuracoes?mes=${encodeURIComponent(monthRef)}`}
                style={{ color: 'var(--accent)', textDecoration: 'underline' }}
              >
                Configurações
              </Link>
              .
            </p>
          )}

          <div className={styles.twoCols}>
            <div className="field">
              <label htmlFor="card-date">Data da compra</label>
              <input
                id="card-date"
                type="date"
                className="input"
                required
                value={form.purchase_date}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  const suggested = !form.id
                    ? suggestInvoiceMonth([nextDate], closingDay)
                    : null;
                  setForm((prev) => ({
                    ...prev,
                    purchase_date: nextDate,
                    invoice_month: suggested ?? prev.invoice_month,
                  }));
                }}
              />
            </div>

            <div className="field">
              <label htmlFor="card-invoice">Mês da fatura</label>
              <input
                id="card-invoice"
                type="month"
                className="input"
                required
                value={form.invoice_month}
                onChange={(e) => setForm({ ...form, invoice_month: e.target.value })}
              />
            </div>
          </div>

          <div className={styles.twoCols}>
            <div className="field">
              <label htmlFor="card-cat">Categoria</label>
              <select
                id="card-cat"
                className="select"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {CARD_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="card-type">Tipo</label>
              <select
                id="card-type"
                className="select"
                value={form.expense_type}
                disabled={form.ownerValue !== 'self'}
                onChange={(e) =>
                  setForm({ ...form, expense_type: e.target.value as CardExpenseType })
                }
              >
                {form.ownerValue === 'self' ? (
                  <>
                    <option value="variable">Variável</option>
                    <option value="fixed_card">Fixa no Cartão</option>
                  </>
                ) : (
                  <option value="third_party">Terceiros</option>
                )}
              </select>
            </div>
          </div>

          <div className={styles.twoCols}>
            <div className="field">
              <label htmlFor="card-parcel-cur">Parcela atual</label>
              <input
                id="card-parcel-cur"
                type="number"
                min={1}
                max={60}
                className="input"
                value={form.installment_current}
                onChange={(e) => {
                  const cur = Math.max(1, Number(e.target.value) || 1);
                  if (modalError) setModalError(null);
                  setForm((prev) => ({
                    ...prev,
                    installment_current: cur,
                  }));
                }}
              />
            </div>

            <div className="field">
              <label htmlFor="card-parcel-tot">Total de parcelas</label>
              <input
                id="card-parcel-tot"
                type="number"
                min={1}
                max={60}
                className="input"
                value={form.installment_total}
                onChange={(e) => {
                  if (modalError) setModalError(null);
                  setForm({
                    ...form,
                    installment_total: Math.max(1, Number(e.target.value) || 1),
                  });
                }}
              />
            </div>
          </div>

          {form.installment_current > form.installment_total && (
            <div className="alert alert-danger">
              Parcela atual ({form.installment_current}) maior que o total de parcelas (
              {form.installment_total}). Ajuste antes de salvar.
            </div>
          )}

          {!form.id && parcelsToGenerate > 1 && (
            <div className="alert alert-info">
              Parcelamento automático: serão gerados <strong>{parcelsToGenerate} lançamentos</strong>{' '}
              (parcelas {form.installment_current}/{form.installment_total} até{' '}
              {form.installment_total}/{form.installment_total}) a partir da fatura{' '}
              <strong>{form.invoice_month}</strong>.
            </div>
          )}

          <div className={styles.modalFooter}>
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isPending || form.installment_current > form.installment_total}
            >
              {isPending ? 'Salvando...' : form.id ? 'Salvar alterações' : 'Lançar compra'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Importar Fatura (CSV / OFX) */}
      <ImportStatementModal
        open={importOpen}
        monthRef={monthRef}
        closingDay={closingDay}
        activeMembers={activeMembers}
        ownerHints={ownerHints}
        onClose={() => setImportOpen(false)}
        onSuccess={(msg) => {
          setImportOpen(false);
          setFeedback({ type: 'ok', text: msg });
        }}
      />

      {/* Modal Dividir Compra Existente */}
      <SplitExpenseModal
        expense={splitTarget}
        activeMembers={activeMembers}
        selfColor={selfColor}
        onClose={() => setSplitTarget(null)}
        onSuccess={(msg) => {
          setSplitTarget(null);
          setFeedback({ type: 'ok', text: msg });
        }}
      />

      {/* Modal Confirmar Pagamento com Data */}
      <Modal
        open={payConfirmOpen}
        title="Confirmar pagamento da sua parte"
        onClose={() => setPayConfirmOpen(false)}
      >
        <form onSubmit={handleConfirmPayMyPart} className={styles.modalForm}>
          <p className={styles.deleteText}>
            Escolha a data em que você pagou a sua parte da fatura de{' '}
            <strong>{formatMonthLong(monthRef)}</strong>. Apenas suas compras ainda em aberto serão
            marcadas como pagas.
          </p>

          <div className="field">
            <label htmlFor="card-pay-date">Data do pagamento</label>
            <input
              id="card-pay-date"
              type="date"
              className="input"
              value={payConfirmDate}
              onChange={(e) => setPayConfirmDate(e.target.value)}
              required
            />
          </div>

          <div className={styles.modalFooter}>
            <button type="button" className="btn" onClick={() => setPayConfirmOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-positive" disabled={isPending}>
              {isPending ? 'Confirmando...' : 'Confirmar pagamento'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Excluir Parcelamento */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Excluir compra parcelada"
        onClose={() => setDeleteTarget(null)}
      >
        {deleteTarget && (
          <div className={styles.deleteBox}>
            <p className={styles.deleteText}>
              O lançamento <strong>{deleteTarget.description}</strong> faz parte de um parcelamento (
              {deleteTarget.installment_current}/{deleteTarget.installment_total}). Como deseja
              excluir?
            </p>
            <div className={styles.deleteActions}>
              <button
                type="button"
                className="btn"
                onClick={() => handleConfirmDelete('single')}
                disabled={isPending}
              >
                Excluir apenas esta parcela ({deleteTarget.installment_current}/
                {deleteTarget.installment_total})
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => handleConfirmDelete('group')}
                disabled={isPending}
              >
                Excluir todo o parcelamento
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setDeleteTarget(null)}
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        state={confirmState}
        loading={isPending}
        onClose={() => setConfirmState(null)}
      />
    </div>
  );
}
