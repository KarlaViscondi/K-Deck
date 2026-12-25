'use client';

import { useMemo, useState, useTransition } from 'react';
import {
  PiggyBank,
  Plus,
  TrendingUp,
  RefreshCw,
  ArrowUpCircle,
  ArrowDownCircle,
  Pencil,
  Trash2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  saveCdiRateAction,
  fetchLatestBcbCdiAction,
  saveSavingsBoxAction,
  deleteSavingsBoxAction,
  addSavingsTransactionAction,
  deleteSavingsTransactionAction,
  setHideSavingsValuesAction,
} from './actions';
import type { SavingsBoxSummary } from '@/lib/calculations';
import { formatBRL, formatDateBR, formatPercent, roundMoney } from '@/lib/formatters';
import { getTodayIsoBR } from '@/lib/months';
import { FAMILY_COLOR_PRESETS, type SavingsBox, type SavingsTxType } from '@/lib/types';
import { Badge } from '@/components/ui/Badge';
import { ConfirmModal, type ConfirmDialogState } from '@/components/ui/ConfirmModal';
import { Modal } from '@/components/ui/Modal';
import { PrivacyToggle } from '@/components/ui/PrivacyToggle';
import styles from './caixinhas.module.css';

interface BoxFormState {
  id?: string;
  name: string;
  institution: string;
  cdi_percentage: string;
  target_amount: string;
  color: string;
  initial_deposit: string;
  initial_date: string;
}

export default function CaixinhasClient({
  cdiAnnualRate,
  initialHideSavings,
  summaries,
}: {
  cdiAnnualRate: number;
  initialHideSavings: boolean;
  summaries: SavingsBoxSummary[];
}) {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);
  const [cdiInput, setCdiInput] = useState(
    String(cdiAnnualRate.toFixed(2)).replace('.', ',')
  );

  const [boxModalOpen, setBoxModalOpen] = useState(false);
  const [boxForm, setBoxForm] = useState<BoxFormState>({
    name: '',
    institution: '',
    cdi_percentage: '100',
    target_amount: '',
    color: '#10b981',
    initial_deposit: '',
    initial_date: getTodayIsoBR(),
  });

  const [txModalBox, setTxModalBox] = useState<SavingsBox | null>(null);
  const [txForm, setTxForm] = useState<{
    tx_type: SavingsTxType;
    amount: string;
    transaction_date: string;
    notes: string;
  }>({
    tx_type: 'deposit',
    amount: '',
    transaction_date: getTodayIsoBR(),
    notes: '',
  });

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const totals = useMemo(() => {
    const netInvested = roundMoney(summaries.reduce((acc, s) => acc + s.netInvested, 0));
    const currentBalance = roundMoney(
      summaries.reduce((acc, s) => acc + s.currentBalance, 0)
    );
    const accumulatedYield = roundMoney(
      summaries.reduce((acc, s) => acc + s.accumulatedYield, 0)
    );
    const projectedMonthlyYield = roundMoney(
      summaries.reduce((acc, s) => acc + s.projectedMonthlyYield, 0)
    );
    return { netInvested, currentBalance, accumulatedYield, projectedMonthlyYield };
  }, [summaries]);

  function handleSaveCdi(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await saveCdiRateAction(cdiInput);
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao salvar CDI.' });
      } else {
        setFeedback({ type: 'ok', text: res.message ?? 'CDI atualizado.' });
      }
    });
  }

  function handleFetchBcbCdi() {
    setFeedback(null);
    startTransition(async () => {
      const res = await fetchLatestBcbCdiAction();
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao consultar BCB.' });
      } else {
        if (typeof res.rate === 'number') {
          setCdiInput(String(res.rate.toFixed(2)).replace('.', ','));
        }
        setFeedback({ type: 'ok', text: res.message ?? 'CDI atualizado.' });
      }
    });
  }

  function openNewBox() {
    setBoxForm({
      name: '',
      institution: '',
      cdi_percentage: '100',
      target_amount: '',
      color: '#10b981',
      initial_deposit: '',
      initial_date: getTodayIsoBR(),
    });
    setModalError(null);
    setFeedback(null);
    setBoxModalOpen(true);
  }

  function openEditBox(box: SavingsBox) {
    setBoxForm({
      id: box.id,
      name: box.name,
      institution: box.institution,
      cdi_percentage: String(box.cdi_percentage).replace('.', ','),
      target_amount: box.target_amount ? String(box.target_amount).replace('.', ',') : '',
      color: box.color,
      initial_deposit: '',
      initial_date: getTodayIsoBR(),
    });
    setModalError(null);
    setFeedback(null);
    setBoxModalOpen(true);
  }

  function handleSaveBox(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setModalError(null);
    startTransition(async () => {
      const res = await saveSavingsBoxAction({
        id: boxForm.id,
        name: boxForm.name,
        institution: boxForm.institution,
        cdi_percentage: boxForm.cdi_percentage,
        target_amount: boxForm.target_amount || null,
        color: boxForm.color,
        initial_deposit: boxForm.id ? undefined : boxForm.initial_deposit,
        initial_date: boxForm.id ? undefined : boxForm.initial_date,
      });

      if (!res.ok) {
        setModalError(res.error ?? 'Erro ao salvar caixinha.');
        return;
      }

      setBoxModalOpen(false);
      setFeedback({ type: 'ok', text: res.message ?? 'Salvo com sucesso.' });
    });
  }

  function handleDeleteBox(box: SavingsBox) {
    setConfirmState({
      title: 'Excluir caixinha',
      message: `Excluir a caixinha "${box.name}" e todas as suas movimentações?`,
      confirmLabel: 'Excluir',
      variant: 'danger',
      onConfirm: () => {
        setFeedback(null);
        startTransition(async () => {
          const res = await deleteSavingsBoxAction(box.id);
          if (!res.ok) {
            setFeedback({ type: 'err', text: res.error ?? 'Erro ao excluir.' });
          } else {
            setFeedback({ type: 'ok', text: res.message ?? 'Caixinha excluída.' });
          }
        });
      },
    });
  }

  function openTransactionModal(box: SavingsBox, type: SavingsTxType) {
    setTxModalBox(box);
    setTxForm({
      tx_type: type,
      amount: '',
      transaction_date: getTodayIsoBR(),
      notes: '',
    });
    setModalError(null);
    setFeedback(null);
  }

  function handleSaveTransaction(e: React.FormEvent) {
    e.preventDefault();
    if (!txModalBox) return;
    setFeedback(null);
    setModalError(null);

    startTransition(async () => {
      const res = await addSavingsTransactionAction({
        box_id: txModalBox.id,
        transaction_date: txForm.transaction_date,
        tx_type: txForm.tx_type,
        amount: txForm.amount,
        notes: txForm.notes,
      });

      if (!res.ok) {
        setModalError(res.error ?? 'Erro ao registrar movimentação.');
        return;
      }

      setTxModalBox(null);
      setFeedback({ type: 'ok', text: res.message ?? 'Movimentação registrada.' });
    });
  }

  function handleDeleteTransaction(id: string) {
    setConfirmState({
      title: 'Remover movimentação',
      message: 'Remover esta movimentação do histórico da caixinha?',
      confirmLabel: 'Remover',
      variant: 'danger',
      onConfirm: () => {
        startTransition(async () => {
          const res = await deleteSavingsTransactionAction(id);
          if (!res.ok) {
            setFeedback({ type: 'err', text: res.error ?? 'Erro ao excluir.' });
          } else {
            setFeedback({ type: 'ok', text: res.message ?? 'Movimentação removida.' });
          }
        });
      },
    });
  }

  return (
    <div className={styles.page}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Caixinhas / Poupança</h1>
          <p className="page-subtitle">
            Patrimônio separado com simulação de rendimento diário (base 252 dias úteis) a{' '}
            <strong>100% do CDI</strong>
          </p>
        </div>

        <div className="page-actions">
          <PrivacyToggle
            scope="caixinhas"
            initialHidden={initialHideSavings}
            onPersist={setHideSavingsValuesAction}
          />
          <button type="button" className="btn btn-primary" onClick={openNewBox}>
            <Plus size={16} />
            Nova caixinha
          </button>
        </div>
      </div>

      {feedback && (
        <div className={`alert ${feedback.type === 'ok' ? 'alert-positive' : 'alert-danger'}`}>
          {feedback.text}
        </div>
      )}

      {/* Barra da Taxa CDI */}
      <section className={styles.cdiBar}>
        <div className={styles.cdiInfo}>
          <div className={styles.cdiTitleRow}>
            <TrendingUp size={18} className="text-positive" />
            <strong>Taxa CDI Atual (Base Anual)</strong>
          </div>
          <span className={styles.cdiHint}>
            Usada para calcular o rendimento composto por dia útil de todas as suas caixinhas.
          </span>
        </div>

        <form onSubmit={handleSaveCdi} className={styles.cdiControls}>
          <div className={styles.cdiInputGroup}>
            <input
              type="text"
              inputMode="decimal"
              className={`input ${styles.cdiInput}`}
              value={cdiInput}
              onChange={(e) => setCdiInput(e.target.value)}
              aria-label="Taxa CDI anual em porcentagem"
            />
            <span className={styles.cdiSuffix}>% a.a.</span>
          </div>
          <button type="submit" className="btn btn-sm" disabled={isPending}>
            Aplicar taxa
          </button>
          <button
            type="button"
            className="btn btn-positive btn-sm"
            onClick={handleFetchBcbCdi}
            disabled={isPending}
            title="Buscar taxa CDI oficial mais recente no Banco Central"
          >
            <RefreshCw size={14} />
            Atualizar via Banco Central
          </button>
        </form>
      </section>

      {/* Resumo Geral */}
      <div className={styles.summaryGrid}>
        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>Total Guardado (Aplicado)</span>
          <strong className={`${styles.summaryValue} money money-caixinha`}>{formatBRL(totals.netInvested)}</strong>
          <span className={styles.summarySub}>Soma dos depósitos − resgates</span>
        </div>

        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>Rendimento Acumulado</span>
          <strong className={`${styles.summaryValue} money money-caixinha text-positive`}>
            + {formatBRL(totals.accumulatedYield)}
          </strong>
          <span className={styles.summarySub}>Juros compostos até hoje</span>
        </div>

        <div className={`${styles.summaryCard} ${styles.summaryHighlight}`}>
          <span className={styles.summaryLabel}>Saldo Total com Rendimento</span>
          <strong className={`${styles.summaryValue} money money-caixinha text-positive`}>
            {formatBRL(totals.currentBalance)}
          </strong>
          <span className={styles.summarySub}>{summaries.length} caixinha(s)</span>
        </div>

        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>Previsão Próx. Mês (~21 d.u.)</span>
          <strong className={`${styles.summaryValue} money money-caixinha`}>
            + {formatBRL(totals.projectedMonthlyYield)}
          </strong>
          <span className={styles.summarySub}>
            Com CDI a {cdiAnnualRate.toFixed(2).replace('.', ',')}% a.a.
          </span>
        </div>
      </div>

      {/* Lista de Caixinhas */}
      {summaries.length === 0 ? (
        <div className={styles.emptyCard}>
          <PiggyBank size={32} className="text-positive" />
          <div>
            <strong>Nenhuma caixinha criada ainda</strong>
            <p className={styles.emptyHint}>
              Crie sua primeira caixinha (ex.: Reserva de Emergência, Viagem, Troca de Celular) e
              informe quanto você já tem guardado para acompanhar o rendimento a 100% do CDI.
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={openNewBox}>
            <Plus size={16} />
            Criar primeira caixinha
          </button>
        </div>
      ) : (
        <div className={styles.cardsGrid}>
          {summaries.map((item) => {
            const { box } = item;
            const isExpanded = Boolean(expandedIds[box.id]);

            return (
              <article key={box.id} className={styles.boxCard}>
                <div className={styles.boxHeader}>
                  <div className={styles.boxIdentity}>
                    <span
                      className={styles.boxIcon}
                      style={{
                        backgroundColor: `${box.color}22`,
                        borderColor: box.color,
                        color: box.color,
                      }}
                    >
                      <PiggyBank size={19} />
                    </span>
                    <div>
                      <h2 className={styles.boxName}>{box.name}</h2>
                      <span className={styles.boxSub}>
                        {box.institution || 'Poupança / Renda Fixa'}
                      </span>
                    </div>
                  </div>

                  <div className={styles.boxHeaderRight}>
                    <Badge variant="positive">
                      {box.cdi_percentage.toFixed(0)}% CDI
                    </Badge>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={() => openEditBox(box)}
                      aria-label="Editar caixinha"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={() => handleDeleteBox(box)}
                      disabled={isPending}
                      aria-label="Excluir caixinha"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <div className={styles.boxBalanceBlock}>
                  <div>
                    <span className={styles.balanceLabel}>Saldo Atual (com rendimento)</span>
                    <div className={`${styles.balanceValue} money money-caixinha`}>
                      {formatBRL(item.currentBalance)}
                    </div>
                  </div>
                  <div className={styles.yieldPill}>
                    <span className="text-positive money money-caixinha">
                      + {formatBRL(item.accumulatedYield)}
                    </span>
                    <span className={styles.yieldPct}>
                      ({formatPercent(item.yieldPercent)})
                    </span>
                  </div>
                </div>

                <div className={styles.metricsRow}>
                  <div className={styles.metricCell}>
                    <span>Aplicado</span>
                    <strong className="money money-caixinha">{formatBRL(item.netInvested)}</strong>
                  </div>
                  <div className={styles.metricCell}>
                    <span>Rende / dia útil</span>
                    <strong className="money money-caixinha text-positive">
                      + {formatBRL(item.dailyBusinessYield)}
                    </strong>
                  </div>
                  <div className={styles.metricCell}>
                    <span>Rende / mês</span>
                    <strong className="money money-caixinha text-positive">
                      + {formatBRL(item.projectedMonthlyYield)}
                    </strong>
                  </div>
                </div>

                {box.target_amount && item.targetProgressPercent !== null && (
                  <div className={styles.targetWrap}>
                    <div className={styles.targetTop}>
                      <span>Meta: {formatBRL(box.target_amount)}</span>
                      <strong className="money">{formatPercent(item.targetProgressPercent)}</strong>
                    </div>
                    <div className={styles.progressTrack}>
                      <div
                        className={styles.progressFill}
                        style={{
                          width: `${Math.min(item.targetProgressPercent, 100)}%`,
                          backgroundColor: box.color,
                        }}
                      />
                    </div>
                  </div>
                )}

                <div className={styles.boxActions}>
                  <button
                    type="button"
                    className="btn btn-positive btn-sm"
                    onClick={() => openTransactionModal(box, 'deposit')}
                  >
                    <ArrowUpCircle size={15} />
                    Adicionar valor
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => openTransactionModal(box, 'withdrawal')}
                    disabled={item.currentBalance <= 0}
                  >
                    <ArrowDownCircle size={15} />
                    Resgatar
                  </button>
                  {item.transactions.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() =>
                        setExpandedIds((prev) => ({ ...prev, [box.id]: !prev[box.id] }))
                      }
                    >
                      {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      Histórico ({item.transactions.length})
                    </button>
                  )}
                </div>

                {isExpanded && (
                  <div className={styles.historyWrap}>
                    {item.transactions.map((tx) => {
                      const isDep = tx.tx_type === 'deposit';
                      return (
                        <div key={tx.id} className={styles.txRow}>
                          <div>
                            <div className={styles.txTitle}>
                              {isDep ? 'Depósito' : 'Resgate'} · {formatDateBR(tx.transaction_date)}
                            </div>
                            {tx.notes && <div className={styles.txNotes}>{tx.notes}</div>}
                          </div>
                          <div className={styles.txRight}>
                            <strong
                              className={`money money-caixinha ${isDep ? 'text-positive' : 'text-warning'}`}
                            >
                              {isDep ? '+' : '-'} {formatBRL(tx.amount)}
                            </strong>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => handleDeleteTransaction(tx.id)}
                              disabled={isPending}
                              aria-label="Excluir movimentação"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Criar / Editar Caixinha */}
      <Modal
        open={boxModalOpen}
        title={boxForm.id ? 'Editar caixinha' : 'Nova caixinha / poupança'}
        onClose={() => setBoxModalOpen(false)}
      >
        <form onSubmit={handleSaveBox} className={styles.form}>
          {modalError && <div className="alert alert-danger">{modalError}</div>}
          <div className="field">
            <label htmlFor="box-name">Nome da caixinha</label>
            <input
              id="box-name"
              className="input"
              required
              placeholder="Ex.: Reserva de Emergência, Viagem, Carro..."
              value={boxForm.name}
              onChange={(e) => setBoxForm({ ...boxForm, name: e.target.value })}
            />
          </div>

          <div className={styles.twoCols}>
            <div className="field">
              <label htmlFor="box-inst">Banco / Instituição (opcional)</label>
              <input
                id="box-inst"
                className="input"
                placeholder="Ex.: Nubank, Inter, Mercado Pago"
                value={boxForm.institution}
                onChange={(e) => setBoxForm({ ...boxForm, institution: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="box-cdi">Rendimento (% do CDI)</label>
              <input
                id="box-cdi"
                className="input"
                inputMode="decimal"
                required
                value={boxForm.cdi_percentage}
                onChange={(e) => setBoxForm({ ...boxForm, cdi_percentage: e.target.value })}
              />
            </div>
          </div>

          {!boxForm.id && (
            <div className={styles.twoCols}>
              <div className="field">
                <label htmlFor="box-init-val">Valor já guardado hoje (R$, opcional)</label>
                <input
                  id="box-init-val"
                  className="input"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={boxForm.initial_deposit}
                  onChange={(e) => setBoxForm({ ...boxForm, initial_deposit: e.target.value })}
                />
              </div>

              <div className="field">
                <label htmlFor="box-init-date">Data de início</label>
                <input
                  id="box-init-date"
                  type="date"
                  className="input"
                  value={boxForm.initial_date}
                  onChange={(e) => setBoxForm({ ...boxForm, initial_date: e.target.value })}
                />
              </div>
            </div>
          )}

          <div className="field">
            <label htmlFor="box-target">Meta (R$, opcional)</label>
            <input
              id="box-target"
              className="input"
              inputMode="decimal"
              placeholder="Ex.: 10.000,00"
              value={boxForm.target_amount}
              onChange={(e) => setBoxForm({ ...boxForm, target_amount: e.target.value })}
            />
          </div>

          <div className="field">
            <label>Cor da caixinha</label>
            <div className={styles.presetRow}>
              {['#10b981', '#38bdf8', ...FAMILY_COLOR_PRESETS].map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className={`${styles.presetBtn} ${
                    boxForm.color.toLowerCase() === hex.toLowerCase()
                      ? styles.presetBtnActive
                      : ''
                  }`}
                  style={{ backgroundColor: hex }}
                  onClick={() => setBoxForm({ ...boxForm, color: hex })}
                  aria-label={`Cor ${hex}`}
                />
              ))}
            </div>
          </div>

          <div className={styles.modalFooter}>
            <button type="button" className="btn" onClick={() => setBoxModalOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={isPending}>
              {isPending ? 'Salvando...' : boxForm.id ? 'Salvar alterações' : 'Criar caixinha'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Adicionar / Resgatar Valor */}
      <Modal
        open={Boolean(txModalBox)}
        title={
          txModalBox
            ? txForm.tx_type === 'deposit'
              ? `Adicionar valor em ${txModalBox.name}`
              : `Resgatar de ${txModalBox.name}`
            : 'Movimentação'
        }
        onClose={() => setTxModalBox(null)}
      >
        {txModalBox && (
          <form onSubmit={handleSaveTransaction} className={styles.form}>
            {modalError && <div className="alert alert-danger">{modalError}</div>}
            <div className={styles.twoCols}>
              <div className="field">
                <label htmlFor="tx-amount">Valor (R$)</label>
                <input
                  id="tx-amount"
                  className="input"
                  required
                  inputMode="decimal"
                  placeholder="0,00"
                  value={txForm.amount}
                  onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })}
                />
              </div>

              <div className="field">
                <label htmlFor="tx-date">Data</label>
                <input
                  id="tx-date"
                  type="date"
                  className="input"
                  required
                  value={txForm.transaction_date}
                  onChange={(e) => setTxForm({ ...txForm, transaction_date: e.target.value })}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="tx-notes">Observação (opcional)</label>
              <input
                id="tx-notes"
                className="input"
                placeholder={
                  txForm.tx_type === 'deposit'
                    ? 'Ex.: Aporte do mês, 13º salário...'
                    : 'Ex.: Uso na emergência, compra programada...'
                }
                value={txForm.notes}
                onChange={(e) => setTxForm({ ...txForm, notes: e.target.value })}
              />
            </div>

            <div className={styles.modalFooter}>
              <button type="button" className="btn" onClick={() => setTxModalBox(null)}>
                Cancelar
              </button>
              <button
                type="submit"
                className={`btn ${txForm.tx_type === 'deposit' ? 'btn-positive' : 'btn-primary'}`}
                disabled={isPending}
              >
                {isPending
                  ? 'Salvando...'
                  : txForm.tx_type === 'deposit'
                    ? 'Confirmar depósito'
                    : 'Confirmar resgate'}
              </button>
            </div>
          </form>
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
