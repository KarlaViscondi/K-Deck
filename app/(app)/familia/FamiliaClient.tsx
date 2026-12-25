'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import {
  Copy,
  Check,
  PlusCircle,
  Trash2,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { addFamilyPaymentAction, deleteFamilyPaymentAction } from './actions';
import {
  buildWhatsAppSummary,
  type FamilyMemberSettlement,
  type InvoiceCashflowSummary,
} from '@/lib/calculations';
import { formatBRL, formatDateBR } from '@/lib/formatters';
import { formatMonthLong, getTodayIsoBR } from '@/lib/months';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { ConfirmModal, type ConfirmDialogState } from '@/components/ui/ConfirmModal';
import { Modal } from '@/components/ui/Modal';
import styles from './familia.module.css';

function statusToVariant(status: FamilyMemberSettlement['status']): BadgeVariant {
  if (status === 'paid') return 'positive';
  if (status === 'partial' || status === 'pending') return 'warning';
  return 'neutral';
}

export default function FamiliaClient({
  monthRef,
  settlements,
  invoice,
  pixKey,
}: {
  monthRef: string;
  settlements: FamilyMemberSettlement[];
  invoice: InvoiceCashflowSummary;
  pixKey: string;
}) {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [payModalMember, setPayModalMember] = useState<FamilyMemberSettlement | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);
  const [payForm, setPayForm] = useState({
    amount: '',
    payment_date: getTodayIsoBR(),
    notes: '',
  });

  function toggleExpand(memberId: string) {
    setExpandedIds((prev) => ({ ...prev, [memberId]: !prev[memberId] }));
  }

  function openPaymentModal(item: FamilyMemberSettlement) {
    setPayModalMember(item);
    setPayForm({
      amount:
        item.pendingBalance > 0
          ? String(item.pendingBalance.toFixed(2)).replace('.', ',')
          : '',
      payment_date: getTodayIsoBR(),
      notes: '',
    });
    setModalError(null);
    setFeedback(null);
  }

  function handleSavePayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payModalMember) return;
    setFeedback(null);
    setModalError(null);

    startTransition(async () => {
      const res = await addFamilyPaymentAction({
        family_member_id: payModalMember.member.id,
        invoice_month: monthRef,
        payment_date: payForm.payment_date,
        amount: payForm.amount,
        notes: payForm.notes,
      });

      if (!res.ok) {
        setModalError(res.error ?? 'Erro ao registrar pagamento.');
        return;
      }

      setPayModalMember(null);
      setFeedback({ type: 'ok', text: res.message ?? 'Pagamento registrado.' });
    });
  }

  function handleDeletePayment(id: string) {
    setConfirmState({
      title: 'Remover pagamento',
      message: 'Remover este registro de pagamento recebido?',
      confirmLabel: 'Remover',
      variant: 'danger',
      onConfirm: () => {
        startTransition(async () => {
          const res = await deleteFamilyPaymentAction(id);
          if (!res.ok) {
            setFeedback({ type: 'err', text: res.error ?? 'Erro ao excluir pagamento.' });
          } else {
            setFeedback({ type: 'ok', text: res.message ?? 'Pagamento removido.' });
          }
        });
      },
    });
  }

  async function handleCopyWhatsApp(item: FamilyMemberSettlement) {
    const text = buildWhatsAppSummary({
      memberName: item.member.name,
      monthRef,
      expenses: item.expenses,
      totalSpent: item.totalSpent,
      totalPaid: item.totalPaid,
      pendingBalance: item.pendingBalance,
      pixKey,
    });

    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.member.id);
      setTimeout(() => setCopiedId((prev) => (prev === item.member.id ? null : prev)), 2500);
    } catch {
      window.prompt('Copie o resumo abaixo para enviar no WhatsApp:', text);
    }
  }

  return (
    <div className={styles.page}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Acerto Família</h1>
          <p className="page-subtitle">
            Consolidação do cartão para <strong>{formatMonthLong(monthRef)}</strong>
          </p>
        </div>

        <Badge variant={invoice.overallStatus === 'settled' ? 'positive' : 'warning'}>
          {invoice.overallStatus === 'settled' ? (
            <CheckCircle2 size={14} />
          ) : (
            <Clock size={14} />
          )}
          Fatura: {invoice.overallStatusLabel}
        </Badge>
      </div>

      {feedback && (
        <div className={`alert ${feedback.type === 'ok' ? 'alert-positive' : 'alert-danger'}`}>
          {feedback.text}
        </div>
      )}

      {/* Resumo consolidado */}
      <div className={styles.summaryGrid}>
        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>Parte da Família na Fatura</span>
          <strong className={`${styles.summaryValue} money`}>{formatBRL(invoice.familyPart)}</strong>
        </div>
        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>Já Recebido (Pix)</span>
          <strong className={`${styles.summaryValue} money text-positive`}>
            {formatBRL(invoice.familyReceived)}
          </strong>
        </div>
        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>Falta Receber</span>
          <strong
            className={`${styles.summaryValue} money ${
              invoice.familyPending > 0 ? 'text-warning' : 'text-positive'
            }`}
          >
            {formatBRL(invoice.familyPending)}
          </strong>
        </div>
      </div>

      {!pixKey && (
        <div className="alert alert-info">
          Dica: salve sua chave Pix em{' '}
          <Link
            href={`/configuracoes?mes=${encodeURIComponent(monthRef)}`}
            style={{ textDecoration: 'underline', fontWeight: 600 }}
          >
            Configurações
          </Link>{' '}
          para que ela seja incluída automaticamente no resumo do WhatsApp.
        </div>
      )}

      {settlements.length === 0 ? (
        <div className={styles.emptyCard}>
          <p>Nenhum familiar cadastrado ainda.</p>
          <Link
            href={`/configuracoes?mes=${encodeURIComponent(monthRef)}`}
            className="btn btn-primary"
          >
            Cadastrar familiares em Configurações
          </Link>
        </div>
      ) : (
        <div className={styles.cardsGrid}>
          {settlements.map((item) => {
            const isExpanded = Boolean(expandedIds[item.member.id]);
            const isCopied = copiedId === item.member.id;

            return (
              <article key={item.member.id} className={styles.memberCard}>
                <div className={styles.memberHeader}>
                  <div className={styles.memberIdentity}>
                    <span
                      className={styles.avatar}
                      style={{
                        backgroundColor: `${item.member.color}24`,
                        borderColor: item.member.color,
                        color: item.member.color,
                      }}
                    >
                      {item.member.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div>
                      <h2 className={styles.memberName}>
                        {item.member.name}
                        {!item.member.is_active && (
                          <span className={styles.inactiveTag}> (inativo)</span>
                        )}
                      </h2>
                      <span className={styles.memberCount}>
                        {item.expenses.length} compra(s) no mês
                      </span>
                    </div>
                  </div>
                  <Badge variant={statusToVariant(item.status)}>{item.statusLabel}</Badge>
                </div>

                <div className={styles.memberMetrics}>
                  <div className={styles.metricItem}>
                    <span>Total gasto</span>
                    <strong className="money">{formatBRL(item.totalSpent)}</strong>
                  </div>
                  <div className={styles.metricItem}>
                    <span>Já recebido</span>
                    <strong className="money text-positive">{formatBRL(item.totalPaid)}</strong>
                  </div>
                  <div className={styles.metricItem}>
                    <span>Falta receber</span>
                    <strong
                      className={`money ${
                        item.pendingBalance > 0 ? 'text-warning' : 'text-positive'
                      }`}
                    >
                      {formatBRL(item.pendingBalance)}
                    </strong>
                  </div>
                </div>

                <div className={styles.memberActions}>
                  <button
                    type="button"
                    className="btn btn-positive btn-sm"
                    onClick={() => openPaymentModal(item)}
                    disabled={item.pendingBalance <= 0.009}
                    title={
                      item.pendingBalance <= 0.009
                        ? 'Nenhum valor pendente para receber neste mês'
                        : 'Registrar recebimento via Pix'
                    }
                  >
                    <PlusCircle size={15} />
                    Registrar Pix recebido
                  </button>

                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleCopyWhatsApp(item)}
                  >
                    {isCopied ? <Check size={15} /> : <Copy size={15} />}
                    {isCopied ? 'Copiado!' : 'Copiar resumo pro WhatsApp'}
                  </button>

                  {(item.expenses.length > 0 || item.payments.length > 0) && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => toggleExpand(item.member.id)}
                    >
                      {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      {isExpanded ? 'Ocultar detalhes' : 'Ver compras e Pix'}
                    </button>
                  )}
                </div>

                {isExpanded && (
                  <div className={styles.detailsSection}>
                    {item.expenses.length > 0 && (
                      <div className={styles.subBlock}>
                        <h3 className={styles.subTitle}>Compras no mês</h3>
                        <ul className={styles.itemList}>
                          {item.expenses.map((exp) => (
                            <li key={exp.id} className={styles.detailRow}>
                              <div>
                                <span>{exp.description}</span>
                                {exp.installment_total > 1 && (
                                  <span className={styles.parcelTag}>
                                    {' '}
                                    ({exp.installment_current}/{exp.installment_total})
                                  </span>
                                )}
                                <div className={styles.detailDate}>
                                  {formatDateBR(exp.purchase_date)} · {exp.category}
                                </div>
                              </div>
                              <strong className="money">{formatBRL(exp.amount)}</strong>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {item.payments.length > 0 && (
                      <div className={styles.subBlock}>
                        <h3 className={styles.subTitle}>Pagamentos recebidos (Pix)</h3>
                        <ul className={styles.itemList}>
                          {item.payments.map((pay) => (
                            <li key={pay.id} className={styles.detailRow}>
                              <div>
                                <span className="text-positive">
                                  Recebido em {formatDateBR(pay.payment_date)}
                                </span>
                                {pay.notes && <div className={styles.detailDate}>{pay.notes}</div>}
                              </div>
                              <div className={styles.payRight}>
                                <strong className="money text-positive">
                                  + {formatBRL(pay.amount)}
                                </strong>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-icon"
                                  onClick={() => handleDeletePayment(pay.id)}
                                  disabled={isPending}
                                  aria-label="Excluir pagamento"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Registrar Pagamento Pix */}
      <Modal
        open={Boolean(payModalMember)}
        title={
          payModalMember ? `Registrar Pix de ${payModalMember.member.name}` : 'Registrar pagamento'
        }
        onClose={() => setPayModalMember(null)}
      >
        {payModalMember && (
          <form onSubmit={handleSavePayment} className={styles.form}>
            {modalError && <div className="alert alert-danger">{modalError}</div>}
            <div className={styles.modalHint}>
              Total no mês: <strong>{formatBRL(payModalMember.totalSpent)}</strong> · Falta
              receber:{' '}
              <strong className="text-warning">{formatBRL(payModalMember.pendingBalance)}</strong>
            </div>

            <div className={styles.twoCols}>
              <div className="field">
                <label htmlFor="pay-amount">Valor recebido (R$)</label>
                <input
                  id="pay-amount"
                  className="input"
                  required
                  inputMode="decimal"
                  placeholder="0,00"
                  value={payForm.amount}
                  onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                />
              </div>

              <div className="field">
                <label htmlFor="pay-date">Data do recebimento</label>
                <input
                  id="pay-date"
                  type="date"
                  className="input"
                  required
                  value={payForm.payment_date}
                  onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="pay-notes">Observações (opcional)</label>
              <input
                id="pay-notes"
                className="input"
                placeholder="Ex.: Pix parcial, transferência Nubank..."
                value={payForm.notes}
                onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
              />
            </div>

            <div className={styles.modalFooter}>
              <button type="button" className="btn" onClick={() => setPayModalMember(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" disabled={isPending}>
                {isPending ? 'Salvando...' : 'Confirmar recebimento'}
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
