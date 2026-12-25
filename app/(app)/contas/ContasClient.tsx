'use client';

import { useState, useTransition } from 'react';
import {
  Plus,
  Copy,
  CheckCircle2,
  Clock,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  saveHouseholdBillAction,
  toggleBillStatusAction,
  deleteHouseholdBillAction,
  duplicatePreviousFixedBillsAction,
  bulkDeleteHouseholdBillsAction,
  bulkMarkHouseholdBillsPaidAction,
} from './actions';
import { formatBRL, formatDateBR } from '@/lib/formatters';
import { clampDayToMonth, formatMonthLong } from '@/lib/months';
import { HOUSEHOLD_CATEGORIES, type BillStatus, type BillType, type HouseholdBill } from '@/lib/types';
import { Badge } from '@/components/ui/Badge';
import { ConfirmModal, type ConfirmDialogState } from '@/components/ui/ConfirmModal';
import { Modal } from '@/components/ui/Modal';
import styles from './contas.module.css';

interface BillFormState {
  id?: string;
  month_ref: string;
  due_date: string;
  description: string;
  category: string;
  bill_type: BillType;
  amount: string;
  status: BillStatus;
}

export default function ContasClient({
  monthRef,
  bills,
}: {
  monthRef: string;
  bills: HouseholdBill[];
}) {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'paid'>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);

  const emptyForm = (): BillFormState => ({
    month_ref: monthRef,
    due_date: clampDayToMonth(monthRef, 10),
    description: '',
    category: HOUSEHOLD_CATEGORIES[0],
    bill_type: 'fixed',
    amount: '',
    status: 'pending',
  });

  const [form, setForm] = useState<BillFormState>(emptyForm);

  const total = bills.reduce((acc, b) => acc + b.amount, 0);
  const paidTotal = bills.filter((b) => b.status === 'paid').reduce((acc, b) => acc + b.amount, 0);
  const pendingTotal = bills
    .filter((b) => b.status === 'pending')
    .reduce((acc, b) => acc + b.amount, 0);

  const filtered = bills.filter((b) =>
    statusFilter === 'all' ? true : b.status === statusFilter
  );

  const visibleSelectedCount = filtered.filter((b) => selectedIds.has(b.id)).length;
  const allVisibleSelected = filtered.length > 0 && visibleSelectedCount === filtered.length;

  function toggleSelectAll(checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const b of filtered) {
        if (checked) next.add(b.id);
        else next.delete(b.id);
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

  function handleBulkMarkPaid() {
    const ids = filtered.filter((b) => selectedIds.has(b.id)).map((b) => b.id);
    if (ids.length === 0) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await bulkMarkHouseholdBillsPaidAction(ids);
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao marcar como pagas.' });
      } else {
        setSelectedIds(new Set());
        setFeedback({ type: 'ok', text: res.message ?? 'Contas marcadas como pagas.' });
      }
    });
  }

  function handleBulkDelete() {
    const ids = filtered.filter((b) => selectedIds.has(b.id)).map((b) => b.id);
    if (ids.length === 0) return;
    setConfirmState({
      title: 'Excluir contas selecionadas',
      message: `Excluir as ${ids.length} conta(s) selecionada(s)?`,
      confirmLabel: `Excluir (${ids.length})`,
      variant: 'danger',
      onConfirm: () => {
        setFeedback(null);
        startTransition(async () => {
          const res = await bulkDeleteHouseholdBillsAction(ids);
          if (!res.ok) {
            setFeedback({ type: 'err', text: res.error ?? 'Erro ao excluir selecionadas.' });
          } else {
            setSelectedIds(new Set());
            setFeedback({ type: 'ok', text: res.message ?? 'Excluídas.' });
          }
        });
      },
    });
  }

  function openCreate() {
    setForm(emptyForm());
    setModalError(null);
    setFeedback(null);
    setModalOpen(true);
  }

  function openEdit(bill: HouseholdBill) {
    setForm({
      id: bill.id,
      month_ref: bill.month_ref,
      due_date: bill.due_date,
      description: bill.description,
      category: bill.category,
      bill_type: bill.bill_type,
      amount: String(bill.amount).replace('.', ','),
      status: bill.status,
    });
    setModalError(null);
    setFeedback(null);
    setModalOpen(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setModalError(null);
    startTransition(async () => {
      const res = await saveHouseholdBillAction(form);
      if (!res.ok) {
        setModalError(res.error ?? 'Erro ao salvar conta.');
        return;
      }
      setModalOpen(false);
      setFeedback({ type: 'ok', text: res.message ?? 'Salvo com sucesso.' });
    });
  }

  function handleToggleStatus(bill: HouseholdBill) {
    const next: BillStatus = bill.status === 'paid' ? 'pending' : 'paid';
    setFeedback(null);
    startTransition(async () => {
      const res = await toggleBillStatusAction(bill.id, next);
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao atualizar status.' });
      } else {
        setFeedback({
          type: 'ok',
          text: next === 'paid' ? 'Conta marcada como paga.' : 'Conta marcada como pendente.',
        });
      }
    });
  }

  function handleDelete(bill: HouseholdBill) {
    setConfirmState({
      title: 'Excluir conta',
      message: `Tem certeza que deseja excluir a conta "${bill.description}"?`,
      confirmLabel: 'Excluir',
      variant: 'danger',
      onConfirm: () => {
        startTransition(async () => {
          const res = await deleteHouseholdBillAction(bill.id);
          if (!res.ok) {
            setFeedback({ type: 'err', text: res.error ?? 'Erro ao excluir.' });
          } else {
            setFeedback({ type: 'ok', text: res.message ?? 'Conta excluída.' });
          }
        });
      },
    });
  }

  function handleDuplicate() {
    setFeedback(null);
    startTransition(async () => {
      const res = await duplicatePreviousFixedBillsAction(monthRef);
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao duplicar contas.' });
      } else {
        setFeedback({ type: 'ok', text: res.message ?? 'Contas fixas duplicadas.' });
      }
    });
  }

  return (
    <div className={styles.page}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Contas da Casa</h1>
          <p className="page-subtitle">
            Competência de <strong>{formatMonthLong(monthRef)}</strong>
          </p>
        </div>

        <div className="page-actions">
          <button
            type="button"
            className="btn"
            onClick={handleDuplicate}
            disabled={isPending}
          >
            <Copy size={16} />
            Duplicar contas fixas do mês anterior
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} />
            Nova conta
          </button>
        </div>
      </div>

      {feedback && (
        <div className={`alert ${feedback.type === 'ok' ? 'alert-positive' : 'alert-danger'}`}>
          {feedback.text}
        </div>
      )}

      {/* Resumo */}
      <div className={styles.summaryGrid}>
        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>Total do Mês</span>
          <strong className={`${styles.summaryValue} money`}>{formatBRL(total)}</strong>
          <span className={styles.summarySub}>{bills.length} conta(s)</span>
        </div>
        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>Já Pago</span>
          <strong className={`${styles.summaryValue} money text-positive`}>
            {formatBRL(paidTotal)}
          </strong>
          <span className={styles.summarySub}>
            {bills.filter((b) => b.status === 'paid').length} paga(s)
          </span>
        </div>
        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>Pendente</span>
          <strong
            className={`${styles.summaryValue} money ${
              pendingTotal > 0 ? 'text-warning' : 'text-positive'
            }`}
          >
            {formatBRL(pendingTotal)}
          </strong>
          <span className={styles.summarySub}>
            {bills.filter((b) => b.status === 'pending').length} pendente(s)
          </span>
        </div>
      </div>

      {/* Filtros */}
      <div className={styles.filterRow}>
        <button
          type="button"
          className={`${styles.pill} ${statusFilter === 'all' ? styles.pillActive : ''}`}
          onClick={() => setStatusFilter('all')}
        >
          Todas ({bills.length})
        </button>
        <button
          type="button"
          className={`${styles.pill} ${statusFilter === 'pending' ? styles.pillActive : ''}`}
          onClick={() => setStatusFilter('pending')}
        >
          Pendentes ({bills.filter((b) => b.status === 'pending').length})
        </button>
        <button
          type="button"
          className={`${styles.pill} ${statusFilter === 'paid' ? styles.pillActive : ''}`}
          onClick={() => setStatusFilter('paid')}
        >
          Pagas ({bills.filter((b) => b.status === 'paid').length})
        </button>
      </div>

      {/* Lista */}
      <section className={styles.card}>
        {filtered.length > 0 && (
          <div className="bulk-bar">
            <div className="bulk-bar-left">
              <label className="bulk-select-all">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={(e) => toggleSelectAll(e.target.checked)}
                />
                <span>Selecionar tudo</span>
              </label>
              <span>{filtered.length} conta(s)</span>
            </div>
            {visibleSelectedCount > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-positive btn-sm"
                  onClick={handleBulkMarkPaid}
                  disabled={isPending}
                >
                  <CheckCircle2 size={14} />
                  Marcar pagas ({visibleSelectedCount})
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={handleBulkDelete}
                  disabled={isPending}
                >
                  <Trash2 size={14} />
                  Excluir ({visibleSelectedCount})
                </button>
              </div>
            )}
          </div>
        )}

        {filtered.length === 0 ? (
          <div className={styles.empty}>
            Nenhuma conta encontrada para este filtro em {formatMonthLong(monthRef)}.
          </div>
        ) : (
          <div className={styles.list}>
            {filtered.map((bill) => {
              const isPaid = bill.status === 'paid';
              return (
                <div key={bill.id} className={styles.row}>
                  <div className={styles.rowMain}>
                    <input
                      type="checkbox"
                      className="bulk-checkbox"
                      checked={selectedIds.has(bill.id)}
                      onChange={() => toggleSelectOne(bill.id)}
                      aria-label={`Selecionar ${bill.description}`}
                    />
                    <button
                      type="button"
                      className={`${styles.statusBtn} ${
                        isPaid ? styles.statusPaid : styles.statusPending
                      }`}
                      onClick={() => handleToggleStatus(bill)}
                      disabled={isPending}
                      title={isPaid ? 'Marcar como pendente' : 'Marcar como paga'}
                    >
                      {isPaid ? <CheckCircle2 size={18} /> : <Clock size={18} />}
                    </button>

                    <div className={styles.rowInfo}>
                      <div className={styles.rowTitleLine}>
                        <span className={styles.rowTitle}>{bill.description}</span>
                        <Badge variant={bill.bill_type === 'fixed' ? 'accent' : 'neutral'}>
                          {bill.bill_type === 'fixed' ? 'Fixa' : 'Variável'}
                        </Badge>
                      </div>
                      <div className={styles.rowMeta}>
                        <span>Venc.: {formatDateBR(bill.due_date)}</span>
                        <span>·</span>
                        <span>{bill.category}</span>
                      </div>
                    </div>
                  </div>

                  <div className={styles.rowRight}>
                    <div className={styles.amountCol}>
                      <strong className={`${styles.amount} money`}>
                        {formatBRL(bill.amount)}
                      </strong>
                      <button
                        type="button"
                        className={styles.quickToggleText}
                        onClick={() => handleToggleStatus(bill)}
                        disabled={isPending}
                      >
                        <Badge variant={isPaid ? 'positive' : 'warning'}>
                          {isPaid ? 'Pago' : 'Pendente'}
                        </Badge>
                      </button>
                    </div>

                    <div className={styles.rowActions}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => openEdit(bill)}
                        aria-label="Editar conta"
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => handleDelete(bill)}
                        disabled={isPending}
                        aria-label="Excluir conta"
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

      {/* Modal Criar / Editar */}
      <Modal
        open={modalOpen}
        title={form.id ? 'Editar conta da casa' : 'Nova conta da casa'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className={styles.form}>
          {modalError && <div className="alert alert-danger">{modalError}</div>}
          <div className="field">
            <label htmlFor="bill-desc">Descrição</label>
            <input
              id="bill-desc"
              className="input"
              required
              placeholder="Ex.: Aluguel, Conta de Luz, Internet"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>

          <div className={styles.twoCols}>
            <div className="field">
              <label htmlFor="bill-amount">Valor (R$)</label>
              <input
                id="bill-amount"
                className="input"
                required
                inputMode="decimal"
                placeholder="0,00"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="bill-due">Vencimento</label>
              <input
                id="bill-due"
                type="date"
                className="input"
                required
                value={form.due_date}
                onChange={(e) => setForm({ ...form, due_date: e.target.value })}
              />
            </div>
          </div>

          <div className={styles.twoCols}>
            <div className="field">
              <label htmlFor="bill-month">Mês de Referência</label>
              <input
                id="bill-month"
                type="month"
                className="input"
                required
                value={form.month_ref}
                onChange={(e) => setForm({ ...form, month_ref: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="bill-cat">Categoria</label>
              <select
                id="bill-cat"
                className="select"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {HOUSEHOLD_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={styles.twoCols}>
            <div className="field">
              <label htmlFor="bill-type">Tipo</label>
              <select
                id="bill-type"
                className="select"
                value={form.bill_type}
                onChange={(e) => setForm({ ...form, bill_type: e.target.value as BillType })}
              >
                <option value="fixed">Fixa</option>
                <option value="variable">Variável</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="bill-status">Status</label>
              <select
                id="bill-status"
                className="select"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as BillStatus })}
              >
                <option value="pending">Pendente</option>
                <option value="paid">Pago</option>
              </select>
            </div>
          </div>

          <div className={styles.modalFooter}>
            <button
              type="button"
              className="btn"
              onClick={() => setModalOpen(false)}
            >
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={isPending}>
              {isPending ? 'Salvando...' : form.id ? 'Salvar alterações' : 'Adicionar conta'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        state={confirmState}
        loading={isPending}
        onClose={() => setConfirmState(null)}
      />
    </div>
  );
}
