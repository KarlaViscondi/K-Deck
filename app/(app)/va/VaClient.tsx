'use client';

import { useState, useTransition } from 'react';
import { Plus, Pencil, Trash2, AlertTriangle } from 'lucide-react';
import { saveVaExpenseAction, deleteVaExpenseAction, bulkDeleteVaExpensesAction } from './actions';
import type { VaMonthSummary } from '@/lib/calculations';
import { formatBRL, formatDateBR, formatPercent, parseMoneyInput, roundMoney } from '@/lib/formatters';
import {
  formatMonthLong,
  formatMonthShort,
  getTodayIsoBR,
} from '@/lib/months';
import { VA_CATEGORIES, type VaExpense } from '@/lib/types';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { ConfirmModal, type ConfirmDialogState } from '@/components/ui/ConfirmModal';
import { Modal } from '@/components/ui/Modal';
import styles from './va.module.css';

interface VaFormState {
  id?: string;
  expense_date: string;
  month_ref: string;
  merchant: string;
  category: string;
  amount: string;
  notes: string;
}

function vaStatusVariant(status: VaMonthSummary['status']): BadgeVariant {
  if (status === 'exceeded') return 'danger';
  if (status === 'warning') return 'warning';
  if (status === 'before_start') return 'neutral';
  return 'positive';
}

export default function VaClient({
  monthRef,
  year,
  vaStartMonth,
  summary,
  monthExpenses,
  yearEvolution,
}: {
  monthRef: string;
  year: number;
  vaStartMonth: string;
  summary: VaMonthSummary;
  monthExpenses: VaExpense[];
  yearEvolution: VaMonthSummary[];
}) {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);

  const emptyForm = (): VaFormState => ({
    expense_date: getTodayIsoBR(),
    month_ref: monthRef,
    merchant: '',
    category: VA_CATEGORIES[0],
    amount: '',
    notes: '',
  });

  const [form, setForm] = useState<VaFormState>(emptyForm);

  function openCreate() {
    setForm(emptyForm());
    setModalError(null);
    setFeedback(null);
    setModalOpen(true);
  }

  function openEdit(exp: VaExpense) {
    setForm({
      id: exp.id,
      expense_date: exp.expense_date,
      month_ref: exp.month_ref,
      merchant: exp.merchant,
      category: exp.category,
      amount: String(exp.amount).replace('.', ','),
      notes: exp.notes,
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
      const res = await saveVaExpenseAction(form);
      if (!res.ok) {
        setModalError(res.error ?? 'Erro ao salvar gasto no VA.');
        return;
      }
      setModalOpen(false);
      setFeedback({ type: 'ok', text: res.message ?? 'Salvo com sucesso.' });
    });
  }

  function handleDelete(exp: VaExpense) {
    setConfirmState({
      title: 'Excluir gasto no VA',
      message: `Tem certeza que deseja excluir o gasto em "${exp.merchant}"?`,
      confirmLabel: 'Excluir',
      variant: 'danger',
      onConfirm: () => {
        startTransition(async () => {
          const res = await deleteVaExpenseAction(exp.id);
          if (!res.ok) {
            setFeedback({ type: 'err', text: res.error ?? 'Erro ao excluir.' });
          } else {
            setFeedback({ type: 'ok', text: res.message ?? 'Gasto excluído.' });
          }
        });
      },
    });
  }

  const visibleEvolution = yearEvolution.filter(
    (row) => !row.isBeforeStart || row.spentInMonth > 0
  );

  return (
    <div className={styles.page}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Vale Alimentação (VA)</h1>
          <p className="page-subtitle">
            Benefício separado com rollover mensal · Competência de{' '}
            <strong>{formatMonthLong(monthRef)}</strong>
          </p>
        </div>

        <div className="page-actions">
          <Badge variant={vaStatusVariant(summary.status)}>{summary.statusLabel}</Badge>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} />
            Lançar gasto VA
          </button>
        </div>
      </div>

      {feedback && (
        <div className={`alert ${feedback.type === 'ok' ? 'alert-positive' : 'alert-danger'}`}>
          {feedback.text}
        </div>
      )}

      {summary.isBeforeStart && (
        <div className="alert alert-warning">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            Este mês é anterior ao início configurado do controle do VA (
            <strong>{vaStartMonth}</strong>). Os saldos deste mês são exibidos como R$ 0,00.
          </div>
        </div>
      )}

      {/* 5 Cards do mês */}
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Saldo Anterior</span>
          <strong className={`${styles.kpiValue} money`}>
            {formatBRL(summary.previousBalance)}
          </strong>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Crédito Mensal</span>
          <strong className={`${styles.kpiValue} money text-positive`}>
            + {formatBRL(summary.monthlyCredit)}
          </strong>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Total Disponível</span>
          <strong className={`${styles.kpiValue} money`}>
            {formatBRL(summary.totalAvailable)}
          </strong>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Gasto no Mês</span>
          <strong className={`${styles.kpiValue} money`}>
            {formatBRL(summary.spentInMonth)}
          </strong>
          <span className={styles.kpiSub}>{formatPercent(summary.usedPercent)} utilizado</span>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiHighlight}`}>
          <span className={styles.kpiLabel}>Saldo Final Acumulado</span>
          <strong
            className={`${styles.kpiValue} money ${
              summary.finalBalance < 0 ? 'text-danger' : 'text-positive'
            }`}
          >
            {formatBRL(summary.finalBalance)}
          </strong>
          <span className={styles.kpiSub}>Transportado para o mês seguinte</span>
        </div>
      </div>

      {/* Lista de gastos no mês */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Gastos no VA em {formatMonthLong(monthRef)}</h2>
          <span className={styles.sectionMeta}>{monthExpenses.length} lançamento(s)</span>
        </div>

        {monthExpenses.length > 0 && (
          <div className="bulk-bar">
            <div className="bulk-bar-left">
              <label className="bulk-select-all">
                <input
                  type="checkbox"
                  checked={monthExpenses.every((e) => selectedIds.has(e.id))}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      for (const item of monthExpenses) {
                        if (checked) next.add(item.id);
                        else next.delete(item.id);
                      }
                      return next;
                    });
                  }}
                />
                <span>Selecionar tudo</span>
              </label>
            </div>
            {monthExpenses.some((e) => selectedIds.has(e.id)) && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={isPending}
                onClick={() => {
                  const ids = monthExpenses.filter((e) => selectedIds.has(e.id)).map((e) => e.id);
                  if (ids.length === 0) return;
                  setConfirmState({
                    title: 'Excluir gastos do VA',
                    message: `Excluir os ${ids.length} gasto(s) selecionado(s) do VA?`,
                    confirmLabel: `Excluir (${ids.length})`,
                    variant: 'danger',
                    onConfirm: () => {
                      setFeedback(null);
                      startTransition(async () => {
                        const res = await bulkDeleteVaExpensesAction(ids);
                        if (!res.ok) {
                          setFeedback({ type: 'err', text: res.error ?? 'Erro ao excluir.' });
                        } else {
                          setSelectedIds(new Set());
                          setFeedback({ type: 'ok', text: res.message ?? 'Excluídos.' });
                        }
                      });
                    },
                  });
                }}
              >
                <Trash2 size={14} />
                Excluir ({monthExpenses.filter((e) => selectedIds.has(e.id)).length})
              </button>
            )}
          </div>
        )}

        {monthExpenses.length === 0 ? (
          <div className={styles.empty}>
            Nenhum gasto no Vale Alimentação lançado neste mês.
          </div>
        ) : (
          <div className={styles.list}>
            {monthExpenses.map((exp) => (
              <div key={exp.id} className={styles.row}>
                <div className={styles.rowInfo} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <input
                    type="checkbox"
                    className="bulk-checkbox"
                    checked={selectedIds.has(exp.id)}
                    onChange={() =>
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(exp.id)) next.delete(exp.id);
                        else next.add(exp.id);
                        return next;
                      })
                    }
                    aria-label={`Selecionar ${exp.merchant}`}
                  />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                  <div className={styles.rowTitleLine}>
                    <span className={styles.rowTitle}>{exp.merchant}</span>
                    <Badge variant="neutral">{exp.category}</Badge>
                  </div>
                  <div className={styles.rowMeta}>
                    <span>{formatDateBR(exp.expense_date)}</span>
                    {exp.notes && (
                      <>
                        <span>·</span>
                        <span>{exp.notes}</span>
                      </>
                    )}
                  </div>
                  </div>
                </div>

                <div className={styles.rowRight}>
                  <strong className={`${styles.amount} money`}>{formatBRL(exp.amount)}</strong>
                  <div className={styles.rowActions}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={() => openEdit(exp)}
                      aria-label="Editar gasto VA"
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={() => handleDelete(exp)}
                      disabled={isPending}
                      aria-label="Excluir gasto VA"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Tabela de Evolução Mensal no Ano */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Evolução Mensal do Saldo Acumulado ({year})</h2>
          <span className={styles.sectionMeta}>Início configurado: {vaStartMonth}</span>
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Mês</th>
                <th>Saldo Anterior</th>
                <th>Crédito</th>
                <th>Gasto</th>
                <th>Saldo Final</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {visibleEvolution.map((row) => {
                const isSelected = row.monthRef === monthRef;
                return (
                  <tr
                    key={row.monthRef}
                    className={isSelected ? styles.selectedRow : undefined}
                  >
                    <td>
                      <strong>{formatMonthShort(row.monthRef)}</strong>
                    </td>
                    <td className="money">{formatBRL(row.previousBalance)}</td>
                    <td className="money text-positive">{formatBRL(row.monthlyCredit)}</td>
                    <td className="money">{formatBRL(row.spentInMonth)}</td>
                    <td
                      className={`money ${
                        row.isBeforeStart
                          ? 'text-muted'
                          : row.finalBalance < 0
                            ? 'text-danger'
                            : 'text-positive'
                      }`}
                    >
                      <strong>{formatBRL(row.finalBalance)}</strong>
                    </td>
                    <td>
                      <Badge variant={vaStatusVariant(row.status)}>{row.statusLabel}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal Criar / Editar Gasto VA */}
      <Modal
        open={modalOpen}
        title={form.id ? 'Editar gasto no VA' : 'Novo gasto no Vale Alimentação'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className={styles.form}>
          {modalError && <div className="alert alert-danger">{modalError}</div>}
          {(() => {
            const parsedVal = parseMoneyInput(form.amount);
            const editingExisting = form.id
              ? monthExpenses.find((e) => e.id === form.id)?.amount ?? 0
              : 0;
            const projectedBalance = Number.isFinite(parsedVal)
              ? roundMoney(summary.finalBalance + editingExisting - parsedVal)
              : summary.finalBalance;
            if (
              !summary.isBeforeStart &&
              form.month_ref === monthRef &&
              Number.isFinite(parsedVal) &&
              parsedVal > 0 &&
              projectedBalance < 0
            ) {
              return (
                <div className="alert alert-warning">
                  <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>
                    Atenção: este gasto deixará o saldo acumulado do VA negativo em{' '}
                    <strong>{formatBRL(projectedBalance)}</strong>.
                  </span>
                </div>
              );
            }
            return null;
          })()}
          <div className="field">
            <label htmlFor="va-merchant">Estabelecimento</label>
            <input
              id="va-merchant"
              className="input"
              required
              placeholder="Ex.: Assaí, Carrefour, Padaria..."
              value={form.merchant}
              onChange={(e) => setForm({ ...form, merchant: e.target.value })}
            />
          </div>

          <div className={styles.twoCols}>
            <div className="field">
              <label htmlFor="va-amount">Valor (R$)</label>
              <input
                id="va-amount"
                className="input"
                required
                inputMode="decimal"
                placeholder="0,00"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="va-cat">Categoria</label>
              <select
                id="va-cat"
                className="select"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {VA_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={styles.twoCols}>
            <div className="field">
              <label htmlFor="va-date">Data</label>
              <input
                id="va-date"
                type="date"
                className="input"
                required
                value={form.expense_date}
                onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="va-month">Mês de Referência</label>
              <input
                id="va-month"
                type="month"
                className="input"
                required
                value={form.month_ref}
                onChange={(e) => setForm({ ...form, month_ref: e.target.value })}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="va-notes">Observações (opcional)</label>
            <textarea
              id="va-notes"
              className="textarea"
              placeholder="Ex.: Compra da semana, frutas e legumes..."
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>

          <div className={styles.modalFooter}>
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={isPending}>
              {isPending ? 'Salvando...' : form.id ? 'Salvar alterações' : 'Registrar gasto'}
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
