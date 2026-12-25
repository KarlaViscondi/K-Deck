'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Upload,
  Search,
  Pencil,
  Trash2,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react';
import {
  saveDebitTransactionAction,
  deleteDebitTransactionAction,
  bulkDeleteDebitTransactionsAction,
  type DebitHouseholdMode,
} from './actions';
import { ImportDebitModal } from './ImportDebitModal';
import { formatBRL, formatDateBR, normalizeSearchText } from '@/lib/formatters';
import { formatMonthLong, formatMonthShort, getTodayIsoBR } from '@/lib/months';
import {
  DEBIT_CATEGORIES,
  HOUSEHOLD_CATEGORIES,
  type DebitTransaction,
  type DebitTxType,
  type HouseholdBill,
} from '@/lib/types';
import { Badge } from '@/components/ui/Badge';
import { ConfirmModal, type ConfirmDialogState } from '@/components/ui/ConfirmModal';
import { Modal } from '@/components/ui/Modal';
import styles from './debito.module.css';

interface DebitFormState {
  id?: string;
  transaction_date: string;
  month_ref: string;
  description: string;
  category: string;
  tx_type: DebitTxType;
  amount: string;
  notes: string;
  household_mode: DebitHouseholdMode;
  existing_bill_id: string;
  bill_type: 'fixed' | 'variable';
}

export default function DebitoClient({
  monthRef,
  transactions,
  householdBills,
}: {
  monthRef: string;
  transactions: DebitTransaction[];
  householdBills: HouseholdBill[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);

  const emptyForm = (): DebitFormState => ({
    transaction_date: getTodayIsoBR(),
    month_ref: monthRef,
    description: '',
    category: DEBIT_CATEGORIES[0],
    tx_type: 'expense',
    amount: '',
    notes: '',
    household_mode: 'none',
    existing_bill_id: '',
    bill_type: 'fixed',
  });

  const [form, setForm] = useState<DebitFormState>(emptyForm);

  const totalExpenses = useMemo(
    () =>
      transactions
        .filter((t) => t.tx_type === 'expense')
        .reduce((acc, t) => acc + t.amount, 0),
    [transactions]
  );

  const totalIncome = useMemo(
    () =>
      transactions
        .filter((t) => t.tx_type === 'income')
        .reduce((acc, t) => acc + t.amount, 0),
    [transactions]
  );

  const netBalance = totalIncome - totalExpenses;

  const filtered = useMemo(() => {
    const term = normalizeSearchText(search);
    return transactions.filter((t) => {
      if (typeFilter !== 'all' && t.tx_type !== typeFilter) return false;
      if (term) {
        const matchDesc = normalizeSearchText(t.description).includes(term);
        const matchCat = normalizeSearchText(t.category).includes(term);
        if (!matchDesc && !matchCat) return false;
      }
      return true;
    });
  }, [transactions, typeFilter, search]);

  function openCreate() {
    setForm(emptyForm());
    setModalError(null);
    setFeedback(null);
    setModalOpen(true);
  }

  function openEdit(tx: DebitTransaction) {
    setForm({
      id: tx.id,
      transaction_date: tx.transaction_date,
      month_ref: tx.month_ref,
      description: tx.description,
      category: tx.category,
      tx_type: tx.tx_type,
      amount: String(tx.amount).replace('.', ','),
      notes: tx.notes,
      household_mode: 'none',
      existing_bill_id: '',
      bill_type: 'fixed',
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
      const res = await saveDebitTransactionAction(form);
      if (!res.ok) {
        setModalError(res.error ?? 'Erro ao salvar lançamento.');
        return;
      }
      setModalOpen(false);
      setFeedback({ type: 'ok', text: res.message ?? 'Salvo com sucesso.' });
    });
  }

  function handleDelete(tx: DebitTransaction) {
    setConfirmState({
      title: 'Excluir movimentação',
      message: `Tem certeza que deseja excluir "${tx.description}"?`,
      confirmLabel: 'Excluir',
      variant: 'danger',
      onConfirm: () => {
        startTransition(async () => {
          const res = await deleteDebitTransactionAction(tx.id);
          if (!res.ok) {
            setFeedback({ type: 'err', text: res.error ?? 'Erro ao excluir.' });
          } else {
            setFeedback({ type: 'ok', text: res.message ?? 'Lançamento excluído.' });
          }
        });
      },
    });
  }

  return (
    <div className={styles.page}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Conta / Débito</h1>
          <p className="page-subtitle">
            Controle do que sai no débito e Pix (Nubank) ·{' '}
            <strong>{formatMonthLong(monthRef)}</strong>
          </p>
        </div>

        <div className="page-actions">
          <button type="button" className="btn" onClick={() => setImportOpen(true)}>
            <Upload size={16} />
            Importar extrato (OFX / CSV)
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} />
            Lançar no débito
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
          <span className={styles.summaryLabel}>Saídas no Débito / Pix</span>
          <strong className={`${styles.summaryValue} money text-warning`}>
            {totalExpenses > 0 ? formatBRL(-totalExpenses) : formatBRL(0)}
          </strong>
          <span className={styles.summarySub}>
            {transactions.filter((t) => t.tx_type === 'expense').length} saída(s)
          </span>
        </div>

        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>Entradas na Conta</span>
          <strong className={`${styles.summaryValue} money text-positive`}>
            + {formatBRL(totalIncome)}
          </strong>
          <span className={styles.summarySub}>
            {transactions.filter((t) => t.tx_type === 'income').length} entrada(s)
          </span>
        </div>

        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>Saldo das Movimentações</span>
          <strong
            className={`${styles.summaryValue} money ${
              netBalance < 0 ? 'text-danger' : 'text-positive'
            }`}
          >
            {formatBRL(netBalance)}
          </strong>
          <span className={styles.summarySub}>Entradas − Saídas no mês</span>
        </div>
      </div>

      {/* Filtros + Busca */}
      <div className={styles.toolbar}>
        <div className={styles.pills}>
          <button
            type="button"
            className={`${styles.pill} ${typeFilter === 'all' ? styles.pillActive : ''}`}
            onClick={() => setTypeFilter('all')}
          >
            Todas ({transactions.length})
          </button>
          <button
            type="button"
            className={`${styles.pill} ${typeFilter === 'expense' ? styles.pillActive : ''}`}
            onClick={() => setTypeFilter('expense')}
          >
            Saídas ({transactions.filter((t) => t.tx_type === 'expense').length})
          </button>
          <button
            type="button"
            className={`${styles.pill} ${typeFilter === 'income' ? styles.pillActive : ''}`}
            onClick={() => setTypeFilter('income')}
          >
            Entradas ({transactions.filter((t) => t.tx_type === 'income').length})
          </button>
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

      {/* Lista */}
      <section className={styles.card}>
        {filtered.length > 0 && (
          <div className="bulk-bar">
            <div className="bulk-bar-left">
              <label className="bulk-select-all">
                <input
                  type="checkbox"
                  checked={filtered.length > 0 && filtered.every((t) => selectedIds.has(t.id))}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      for (const t of filtered) {
                        if (checked) next.add(t.id);
                        else next.delete(t.id);
                      }
                      return next;
                    });
                  }}
                />
                <span>Selecionar tudo</span>
              </label>
              <span>{filtered.length} movimentação(ões)</span>
            </div>
            {filtered.some((t) => selectedIds.has(t.id)) && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={isPending}
                onClick={() => {
                  const ids = filtered.filter((t) => selectedIds.has(t.id)).map((t) => t.id);
                  if (ids.length === 0) return;
                  setConfirmState({
                    title: 'Excluir movimentações',
                    message: `Excluir as ${ids.length} movimentação(ões) selecionada(s)?`,
                    confirmLabel: `Excluir (${ids.length})`,
                    variant: 'danger',
                    onConfirm: () => {
                      setFeedback(null);
                      startTransition(async () => {
                        const res = await bulkDeleteDebitTransactionsAction(ids);
                        if (!res.ok) {
                          setFeedback({ type: 'err', text: res.error ?? 'Erro ao excluir.' });
                        } else {
                          setSelectedIds(new Set());
                          setFeedback({ type: 'ok', text: res.message ?? 'Excluídas.' });
                        }
                      });
                    },
                  });
                }}
              >
                <Trash2 size={14} />
                Excluir ({filtered.filter((t) => selectedIds.has(t.id)).length})
              </button>
            )}
          </div>
        )}

        {filtered.length === 0 ? (
          <div className={styles.empty}>
            Nenhuma movimentação no débito encontrada em {formatMonthLong(monthRef)}.
          </div>
        ) : (
          <div className={styles.list}>
            {filtered.map((tx) => {
              const isIncome = tx.tx_type === 'income';
              return (
                <div key={tx.id} className={styles.row}>
                  <div className={styles.rowMain}>
                    <input
                      type="checkbox"
                      className="bulk-checkbox"
                      checked={selectedIds.has(tx.id)}
                      onChange={() =>
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(tx.id)) next.delete(tx.id);
                          else next.add(tx.id);
                          return next;
                        })
                      }
                      aria-label={`Selecionar ${tx.description}`}
                    />
                    <div
                      className={`${styles.iconCircle} ${
                        isIncome ? styles.iconIncome : styles.iconExpense
                      }`}
                    >
                      {isIncome ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}
                    </div>

                    <div className={styles.rowInfo}>
                      <div className={styles.rowTitleLine}>
                        <span className={styles.rowTitle}>{tx.description}</span>
                        <Badge variant="neutral">{tx.category}</Badge>
                      </div>
                      <div className={styles.rowMeta}>
                        <span>{formatDateBR(tx.transaction_date)}</span>
                        {tx.notes && (
                          <>
                            <span>·</span>
                            <span>{tx.notes}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className={styles.rowRight}>
                    <strong
                      className={`${styles.amount} money ${
                        isIncome ? 'text-positive' : 'text-warning'
                      }`}
                    >
                      {isIncome ? `+${formatBRL(tx.amount)}` : formatBRL(-tx.amount)}
                    </strong>
                    <div className={styles.rowActions}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => openEdit(tx)}
                        aria-label="Editar lançamento"
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => handleDelete(tx)}
                        disabled={isPending}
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

      {/* Modal Importar Extrato OFX/CSV */}
      <ImportDebitModal
        open={importOpen}
        householdBills={householdBills}
        onClose={() => setImportOpen(false)}
        onSuccess={(msg, importedMonth) => {
          setImportOpen(false);
          setFeedback({ type: 'ok', text: msg });
          if (importedMonth && importedMonth !== monthRef) {
            router.push(`/debito?mes=${encodeURIComponent(importedMonth)}`);
          }
        }}
      />

      {/* Modal Criar / Editar */}
      <Modal
        open={modalOpen}
        title={form.id ? 'Editar lançamento no débito' : 'Novo lançamento no débito'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className={styles.form}>
          {modalError && <div className="alert alert-danger">{modalError}</div>}
          {!form.id && (
            <div className="field">
              <label htmlFor="deb-class">Classificação</label>
              <select
                id="deb-class"
                className="select"
                value={form.household_mode}
                onChange={(e) => {
                  const mode = e.target.value as DebitHouseholdMode;
                  setForm((prev) => ({
                    ...prev,
                    household_mode: mode,
                    tx_type: mode === 'none' ? prev.tx_type : 'expense',
                    category:
                      mode === 'create_paid'
                        ? HOUSEHOLD_CATEGORIES[0]
                        : mode === 'none'
                          ? DEBIT_CATEGORIES[0]
                          : prev.category,
                  }));
                }}
              >
                <option value="none">Gasto / Entrada avulsa no Débito</option>
                <option value="create_paid">
                  Conta da Casa — 1º cadastro (salvar já como Pago)
                </option>
                <option value="mark_paid">
                  Conta da Casa — já cadastrada (dar baixa como Pago)
                </option>
              </select>
            </div>
          )}

          {!form.id && form.household_mode === 'mark_paid' ? (
            <div className="field">
              <label htmlFor="deb-bill">Selecione a conta da casa paga</label>
              <select
                id="deb-bill"
                className="select"
                required
                value={form.existing_bill_id}
                onChange={(e) =>
                  setForm({ ...form, existing_bill_id: e.target.value })
                }
              >
                <option value="">Escolha uma conta...</option>
                {householdBills.map((b) => (
                  <option key={b.id} value={b.id}>
                    {formatMonthShort(b.month_ref)} · {b.description} ({formatBRL(b.amount)}) —{' '}
                    {b.status === 'paid' ? 'Pago' : 'Pendente'}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <>
              <div className="field">
                <label htmlFor="deb-desc">Descrição</label>
                <input
                  id="deb-desc"
                  className="input"
                  required
                  placeholder="Ex.: Padaria, Aluguel, Conta de Luz..."
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </div>

              <div className={styles.twoCols}>
                <div className="field">
                  <label htmlFor="deb-amount">Valor (R$)</label>
                  <input
                    id="deb-amount"
                    className="input"
                    required
                    inputMode="decimal"
                    placeholder="0,00"
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  />
                </div>

                {form.household_mode === 'create_paid' ? (
                  <div className="field">
                    <label htmlFor="deb-bill-type">Tipo da Conta da Casa</label>
                    <select
                      id="deb-bill-type"
                      className="select"
                      value={form.bill_type}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          bill_type: e.target.value as 'fixed' | 'variable',
                        })
                      }
                    >
                      <option value="fixed">Fixa</option>
                      <option value="variable">Variável</option>
                    </select>
                  </div>
                ) : (
                  <div className="field">
                    <label htmlFor="deb-type">Tipo</label>
                    <select
                      id="deb-type"
                      className="select"
                      value={form.tx_type}
                      onChange={(e) =>
                        setForm({ ...form, tx_type: e.target.value as DebitTxType })
                      }
                    >
                      <option value="expense">Saída (Débito / Pix)</option>
                      <option value="income">Entrada (Pix / Depósito)</option>
                    </select>
                  </div>
                )}
              </div>

              <div className={styles.twoCols}>
                <div className="field">
                  <label htmlFor="deb-date">
                    {form.household_mode === 'create_paid' ? 'Data / Vencimento' : 'Data'}
                  </label>
                  <input
                    id="deb-date"
                    type="date"
                    className="input"
                    required
                    value={form.transaction_date}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        transaction_date: val,
                        month_ref: /^\d{4}-\d{2}/.test(val) ? val.slice(0, 7) : prev.month_ref,
                      }));
                    }}
                  />
                </div>

                <div className="field">
                  <label htmlFor="deb-cat">Categoria</label>
                  <select
                    id="deb-cat"
                    className="select"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                  >
                    {(form.household_mode === 'create_paid'
                      ? HOUSEHOLD_CATEGORIES
                      : DEBIT_CATEGORIES
                    ).map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {form.household_mode === 'none' && (
                <div className="field">
                  <label htmlFor="deb-notes">Observações (opcional)</label>
                  <input
                    id="deb-notes"
                    className="input"
                    placeholder="Ex.: Débito Nubank"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  />
                </div>
              )}
            </>
          )}

          <div className={styles.modalFooter}>
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={isPending}>
              {isPending ? 'Salvando...' : form.id ? 'Salvar' : 'Lançar'}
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
