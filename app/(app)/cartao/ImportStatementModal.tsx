'use client';

import { useMemo, useState, useTransition } from 'react';
import { Upload, FileSpreadsheet, AlertCircle } from 'lucide-react';
import { importCardExpensesAction, type ImportCardItemInput } from './actions';
import {
  formatBRL,
  parseMoneyInput,
  recalculateSplitAmounts,
  roundMoney,
  splitAmountEqually,
} from '@/lib/formatters';
import { formatMonthLong } from '@/lib/months';
import {
  findCardOwnerHint,
  parseStatementFileContent,
  suggestInvoiceMonth,
  type CardOwnerHint,
  type ParsedStatementItem,
} from '@/lib/statement-import';
import { CARD_CATEGORIES, type FamilyMember } from '@/lib/types';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import styles from './ImportStatementModal.module.css';

interface SplitParticipantState {
  checked: boolean;
  amountText: string;
}

interface EditableImportRow extends ParsedStatementItem {
  ownerValue: string; // 'self' | family_member_id | 'split'
  splitShares: Record<string, SplitParticipantState>;
  splitManualKeys: string[];
  autoMatchedOwner?: boolean;
}

async function readFileSmartEncoding(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const utf8Text = new TextDecoder('utf-8').decode(buffer);
  if (utf8Text.includes('\uFFFD')) {
    return new TextDecoder('windows-1252').decode(buffer);
  }
  return utf8Text;
}

function buildEqualSplitMap(
  totalAmount: number,
  activeMembers: FamilyMember[],
  checkedOverride?: Record<string, boolean>
): Record<string, SplitParticipantState> {
  const keys = ['self', ...activeMembers.map((m) => m.id)];
  const checkedKeys = keys.filter((k) =>
    checkedOverride ? Boolean(checkedOverride[k]) : k === 'self' || k === activeMembers[0]?.id
  );
  const parts =
    checkedKeys.length > 0 ? splitAmountEqually(totalAmount, checkedKeys.length) : [];

  const result: Record<string, SplitParticipantState> = {};
  for (const k of keys) {
    const idx = checkedKeys.indexOf(k);
    result[k] = {
      checked: idx !== -1,
      amountText:
        idx !== -1 && parts[idx] !== undefined
          ? String(parts[idx].toFixed(2)).replace('.', ',')
          : '',
    };
  }
  return result;
}

function getSplitSum(splitShares: Record<string, SplitParticipantState>): number {
  return roundMoney(
    Object.values(splitShares).reduce((acc, s) => {
      if (!s.checked) return acc;
      const val = parseMoneyInput(s.amountText);
      return acc + (Number.isFinite(val) && val > 0 ? val : 0);
    }, 0)
  );
}

export function ImportStatementModal({
  open,
  monthRef,
  closingDay,
  activeMembers,
  ownerHints = [],
  onClose,
  onSuccess,
}: {
  open: boolean;
  monthRef: string;
  closingDay: number;
  activeMembers: FamilyMember[];
  ownerHints?: CardOwnerHint[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [invoiceMonth, setInvoiceMonth] = useState(monthRef);
  const [autoByDate, setAutoByDate] = useState(true);
  const [suggestedMonth, setSuggestedMonth] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<EditableImportRow[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [bulkOwner, setBulkOwner] = useState('self');

  function resetState() {
    setInvoiceMonth(monthRef);
    setSuggestedMonth(null);
    setFileName('');
    setRows([]);
    setWarnings([]);
    setError(null);
    setBulkOwner('self');
  }

  function handleClose() {
    resetState();
    onClose();
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setFileName(file.name);

    try {
      const text = await readFileSmartEncoding(file);
      const parsed = parseStatementFileContent(file.name, text);
      setWarnings(parsed.warnings);
      const suggested = suggestInvoiceMonth(
        parsed.items.map((i) => i.purchase_date),
        closingDay
      );
      setSuggestedMonth(suggested);
      if (suggested) {
        setInvoiceMonth(suggested);
      }
      const activeIds = new Set(activeMembers.map((m) => m.id));
      setRows(
        parsed.items.map((item) => {
          const hint = findCardOwnerHint(item.description, item.installment_total, ownerHints);
          const canUseHintMember =
            hint &&
            hint.owner_type === 'family' &&
            hint.family_member_id &&
            activeIds.has(hint.family_member_id);

          const matchedOwnerValue = canUseHintMember
            ? hint.family_member_id!
            : 'self';
          const matchedFamily = Boolean(canUseHintMember);

          return {
            ...item,
            category: hint?.category || item.category,
            expense_type: matchedFamily
              ? 'third_party'
              : (hint?.expense_type === 'fixed_card' ? 'fixed_card' : item.expense_type),
            ownerValue: matchedOwnerValue,
            splitShares: {},
            splitManualKeys: [],
            autoMatchedOwner: matchedFamily,
          };
        })
      );
    } catch {
      setError('Não foi possível ler o arquivo selecionado.');
      setRows([]);
    }
  }

  function updateRow(tempId: string, patch: Partial<EditableImportRow>) {
    setRows((prev) =>
      prev.map((row) => {
        if (row.tempId !== tempId) return row;
        const next = { ...row, ...patch };
        if (patch.ownerValue !== undefined) {
          if (patch.ownerValue === 'split') {
            next.expense_type = 'variable';
            if (Object.keys(row.splitShares).length === 0) {
              next.splitShares = buildEqualSplitMap(row.amount, activeMembers);
            }
          } else {
            next.expense_type = patch.ownerValue === 'self' ? 'variable' : 'third_party';
          }
        }
        return next;
      })
    );
  }

  function toggleRowSplitPerson(row: EditableImportRow, personKey: string, checked: boolean) {
    const checkedOverride: Record<string, boolean> = {};
    Object.entries(row.splitShares).forEach(([k, v]) => {
      checkedOverride[k] = v.checked;
    });
    checkedOverride[personKey] = checked;

    updateRow(row.tempId, {
      splitShares: buildEqualSplitMap(row.amount, activeMembers, checkedOverride),
      splitManualKeys: [],
    });
  }

  function divideRowEqually(row: EditableImportRow) {
    const checkedOverride: Record<string, boolean> = {};
    Object.entries(row.splitShares).forEach(([k, v]) => {
      checkedOverride[k] = v.checked;
    });
    updateRow(row.tempId, {
      splitShares: buildEqualSplitMap(row.amount, activeMembers, checkedOverride),
      splitManualKeys: [],
    });
  }

  function updateRowSplitAmount(row: EditableImportRow, personKey: string, amountText: string) {
    const participants = ['self', ...activeMembers.map((m) => m.id)];
    const orderedCheckedKeys = participants.filter((k) => row.splitShares[k]?.checked);
    const currentAmounts: Record<string, string> = {};
    participants.forEach((k) => {
      currentAmounts[k] = row.splitShares[k]?.amountText ?? '';
    });

    const { nextAmounts, nextManualKeys } = recalculateSplitAmounts({
      totalAmount: row.amount,
      orderedCheckedKeys,
      currentAmounts,
      editedKey: personKey,
      editedText: amountText,
      manualKeys: new Set(row.splitManualKeys),
    });

    const updatedShares = { ...row.splitShares };
    for (const k of orderedCheckedKeys) {
      updatedShares[k] = {
        checked: true,
        amountText: nextAmounts[k] ?? updatedShares[k]?.amountText ?? '',
      };
    }

    updateRow(row.tempId, {
      splitShares: updatedShares,
      splitManualKeys: Array.from(nextManualKeys),
    });
  }

  function toggleAll(checked: boolean) {
    setRows((prev) => prev.map((r) => ({ ...r, selected: checked })));
  }

  function applyBulkOwner(ownerVal: string) {
    setBulkOwner(ownerVal);
    setRows((prev) =>
      prev.map((r) => {
        if (!r.selected) return r;
        if (ownerVal === 'split') {
          return {
            ...r,
            ownerValue: 'split',
            expense_type: 'variable',
            splitShares:
              Object.keys(r.splitShares).length > 0
                ? r.splitShares
                : buildEqualSplitMap(r.amount, activeMembers),
          };
        }
        return {
          ...r,
          ownerValue: ownerVal,
          expense_type: ownerVal === 'self' ? 'variable' : 'third_party',
        };
      })
    );
  }

  const selectedRows = useMemo(() => rows.filter((r) => r.selected), [rows]);
  const selectedTotal = useMemo(
    () => selectedRows.reduce((acc, r) => acc + r.amount, 0),
    [selectedRows]
  );

  function handleImport() {
    if (selectedRows.length === 0) {
      setError('Selecione ao menos um lançamento para importar.');
      return;
    }

    const itemsToSend: ImportCardItemInput[] = [];

    for (const r of selectedRows) {
      const rowInvoiceMonth = autoByDate
        ? (suggestInvoiceMonth([r.purchase_date], closingDay) ?? invoiceMonth)
        : invoiceMonth;

      if (r.ownerValue !== 'split') {
        itemsToSend.push({
          purchase_date: r.purchase_date,
          invoice_month: rowInvoiceMonth,
          description: r.description,
          category: r.category,
          owner_type: r.ownerValue === 'self' ? 'self' : 'family',
          family_member_id: r.ownerValue === 'self' ? null : r.ownerValue,
          expense_type: r.ownerValue === 'self' ? r.expense_type : 'third_party',
          installment_current: r.installment_current,
          installment_total: r.installment_total,
          amount: r.amount,
        });
        continue;
      }

      const activeShares = Object.entries(r.splitShares)
        .filter(([, s]) => s.checked)
        .map(([key, s]) => ({
          key,
          amount: parseMoneyInput(s.amountText),
        }))
        .filter((s) => Number.isFinite(s.amount) && s.amount > 0);

      if (activeShares.length < 2) {
        setError(
          `Na divisão de "${r.description}", informe valores maiores que zero para pelo menos 2 pessoas.`
        );
        return;
      }

      const sum = roundMoney(activeShares.reduce((acc, s) => acc + s.amount, 0));
      if (Math.abs(sum - r.amount) > 0.01) {
        setError(
          `A divisão de "${r.description}" soma ${formatBRL(sum)}, mas o valor do item é ${formatBRL(r.amount)}.`
        );
        return;
      }

      for (const share of activeShares) {
        const isSelf = share.key === 'self';
        itemsToSend.push({
          purchase_date: r.purchase_date,
          invoice_month: rowInvoiceMonth,
          description: r.description,
          category: r.category,
          owner_type: isSelf ? 'self' : 'family',
          family_member_id: isSelf ? null : share.key,
          expense_type: isSelf ? 'variable' : 'third_party',
          installment_current: r.installment_current,
          installment_total: r.installment_total,
          amount: share.amount,
        });
      }
    }

    setError(null);
    startTransition(async () => {
      const res = await importCardExpensesAction({
        invoice_month: invoiceMonth,
        items: itemsToSend,
      });

      if (!res.ok) {
        setError(res.error ?? 'Erro ao importar lançamentos.');
        return;
      }

      const msg = res.message ?? 'Fatura importada com sucesso!';
      resetState();
      onSuccess(msg);
    });
  }

  return (
    <Modal
      open={open}
      title="Importar fatura do cartão (CSV / OFX)"
      wide
      onClose={handleClose}
    >
      <div className={styles.container}>
        <div className={styles.topControls}>
          <label className={styles.dropzone}>
            <Upload size={20} className={styles.dropIcon} />
            <div className={styles.dropText}>
              <strong>
                {fileName ? `Arquivo: ${fileName}` : 'Clique para escolher um arquivo .CSV ou .OFX'}
              </strong>
              <span>
                Compatível com extratos/faturas de Nubank, Itaú, Inter, Bradesco, Santander, BTG e
                outros bancos.
              </span>
            </div>
            <input
              type="file"
              accept=".csv,.ofx,.qfx,text/csv"
              onChange={handleFileChange}
              className={styles.fileInput}
            />
          </label>

          <div className="field" style={{ minWidth: 180 }}>
            <label htmlFor="import-invoice-month">Mês da fatura (padrão)</label>
            <input
              id="import-invoice-month"
              type="month"
              className="input"
              value={invoiceMonth}
              disabled={autoByDate}
              onChange={(e) => setInvoiceMonth(e.target.value)}
            />
          </div>
        </div>

        <label className={styles.checkAllLabel}>
          <input
            type="checkbox"
            checked={autoByDate}
            onChange={(e) => setAutoByDate(e.target.checked)}
          />
          <span>
            Lançar automaticamente no mês certo pela data de cada compra (fecha dia{' '}
            <strong>{closingDay}</strong>)
          </span>
        </label>

        {error && <div className="alert alert-danger">{error}</div>}
        {autoByDate ? (
          <div className="alert alert-info">
            <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              Modo automático ativo: compras antes do dia <strong>{closingDay}</strong> vão para o
              mês da compra, e a partir do dia <strong>{closingDay}</strong> vão para a fatura
              seguinte — sem precisar trocar de mês antes de importar.
            </span>
          </div>
        ) : (
          suggestedMonth && (
            <div className="alert alert-info">
              <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                Com base no fechamento dia <strong>{closingDay}</strong> e nas datas do arquivo,
                sugerimos lançar na fatura de <strong>{formatMonthLong(suggestedMonth)}</strong> (já
                selecionado ao lado).
              </span>
            </div>
          )
        )}
        {warnings.map((w, idx) => (
          <div key={idx} className="alert alert-warning">
            <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{w}</span>
          </div>
        ))}

        {rows.length > 0 && (
          <>
            <div className={styles.bulkBar}>
              <label className={styles.checkAllLabel}>
                <input
                  type="checkbox"
                  checked={selectedRows.length === rows.length}
                  onChange={(e) => toggleAll(e.target.checked)}
                />
                <span>
                  Marcar todos ({selectedRows.length}/{rows.length} selecionados)
                </span>
              </label>

              <div className={styles.bulkOwnerWrap}>
                <span>Aplicar responsável aos selecionados:</span>
                <select
                  className={`select ${styles.compactSelect}`}
                  value={bulkOwner}
                  onChange={(e) => applyBulkOwner(e.target.value)}
                >
                  <option value="self">Eu</option>
                  {activeMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                  {activeMembers.length > 0 && (
                    <option value="split">Dividir entre pessoas...</option>
                  )}
                </select>
              </div>
            </div>

            <div className={styles.listWrap}>
              {rows.map((row) => {
                const splitSum =
                  row.ownerValue === 'split' ? getSplitSum(row.splitShares) : row.amount;
                const splitOk =
                  row.ownerValue !== 'split' || Math.abs(splitSum - row.amount) <= 0.01;

                return (
                  <div
                    key={row.tempId}
                    className={`${styles.itemRow} ${!row.selected ? styles.itemUnselected : ''}`}
                  >
                    <div className={styles.itemCheckCol}>
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) => updateRow(row.tempId, { selected: e.target.checked })}
                        aria-label={`Selecionar ${row.description}`}
                      />
                    </div>

                    <div className={styles.itemFields}>
                      <div className={styles.itemTopLine}>
                        <input
                          type="date"
                          className={`input ${styles.dateInput}`}
                          value={row.purchase_date}
                          onChange={(e) =>
                            updateRow(row.tempId, { purchase_date: e.target.value })
                          }
                        />
                        <input
                          type="text"
                          className={`input ${styles.descInput}`}
                          value={row.description}
                          onChange={(e) =>
                            updateRow(row.tempId, { description: e.target.value })
                          }
                        />
                        <strong className={`${styles.amountText} money`}>
                          {formatBRL(row.amount)}
                        </strong>
                      </div>

                      <div className={styles.itemBottomLine}>
                        <select
                          className={`select ${styles.compactSelect}`}
                          value={row.ownerValue}
                          onChange={(e) =>
                            updateRow(row.tempId, {
                              ownerValue: e.target.value,
                              autoMatchedOwner: false,
                            })
                          }
                        >
                          <option value="self">Eu</option>
                          {activeMembers.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                          {activeMembers.length > 0 && (
                            <option value="split">Dividir entre pessoas...</option>
                          )}
                        </select>

                        {row.autoMatchedOwner && (
                          <Badge variant="accent">Auto (histórico)</Badge>
                        )}

                        <select
                          className={`select ${styles.compactSelect}`}
                          value={row.category}
                          onChange={(e) =>
                            updateRow(row.tempId, { category: e.target.value })
                          }
                        >
                          {CARD_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>

                        {row.installment_total > 1 && (
                          <Badge variant="accent">
                            Parcela {row.installment_current}/{row.installment_total}
                          </Badge>
                        )}

                        {row.isCreditOrPayment && (
                          <Badge variant="warning">Pagamento / Estorno</Badge>
                        )}
                      </div>

                      {row.ownerValue === 'split' && (
                        <div className={styles.splitPanel}>
                          <div className={styles.splitPanelTop}>
                            <span className={splitOk ? 'text-positive' : 'text-warning'}>
                              Divisão: {formatBRL(splitSum)} / {formatBRL(row.amount)}
                            </span>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => divideRowEqually(row)}
                            >
                              Dividir igualmente
                            </button>
                          </div>

                          <div className={styles.splitGrid}>
                            {[
                              { key: 'self', label: 'Eu', color: '#38bdf8' },
                              ...activeMembers.map((m) => ({
                                key: m.id,
                                label: m.name,
                                color: m.color,
                              })),
                            ].map((person) => {
                              const entry = row.splitShares[person.key] ?? {
                                checked: false,
                                amountText: '',
                              };
                              return (
                                <div key={person.key} className={styles.splitChip}>
                                  <label className={styles.splitChipLabel}>
                                    <input
                                      type="checkbox"
                                      checked={entry.checked}
                                      onChange={(e) =>
                                        toggleRowSplitPerson(row, person.key, e.target.checked)
                                      }
                                    />
                                    <span
                                      className={styles.splitDot}
                                      style={{ backgroundColor: person.color }}
                                    />
                                    <span>{person.label}</span>
                                  </label>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    className={`input ${styles.splitMiniInput}`}
                                    placeholder="0,00"
                                    disabled={!entry.checked}
                                    value={entry.amountText}
                                    onChange={(e) =>
                                      updateRowSplitAmount(row, person.key, e.target.value)
                                    }
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {rows.length === 0 && !error && warnings.length === 0 && (
          <div className={styles.emptyGuide}>
            <FileSpreadsheet size={24} />
            <p>
              Selecione o arquivo exportado do aplicativo ou site do seu banco para revisar as
              compras antes de salvar na fatura.
            </p>
          </div>
        )}

        <div className={styles.footer}>
          <div className={styles.footerSummary}>
            {rows.length > 0 && (
              <span>
                <strong>{selectedRows.length}</strong> selecionada(s) · Total:{' '}
                <strong className="money">{formatBRL(selectedTotal)}</strong>
              </span>
            )}
          </div>
          <div className={styles.footerBtns}>
            <button type="button" className="btn" onClick={handleClose}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={isPending || selectedRows.length === 0}
              onClick={handleImport}
            >
              {isPending
                ? 'Importando...'
                : `Importar ${selectedRows.length} item(ns)`}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
