'use client';

import { useMemo, useState, useTransition } from 'react';
import { Upload, FileSpreadsheet, AlertCircle } from 'lucide-react';
import {
  importDebitTransactionsAction,
  type DebitHouseholdMode,
} from './actions';
import { formatBRL } from '@/lib/formatters';
import { formatMonthShort } from '@/lib/months';
import {
  parseBankStatementFileContent,
  type ParsedBankItem,
} from '@/lib/statement-import';
import {
  DEBIT_CATEGORIES,
  HOUSEHOLD_CATEGORIES,
  type DebitTxType,
  type HouseholdBill,
} from '@/lib/types';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import styles from '../cartao/ImportStatementModal.module.css';

async function readFileSmartEncoding(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const utf8Text = new TextDecoder('utf-8').decode(buffer);
  if (utf8Text.includes('\uFFFD')) {
    return new TextDecoder('windows-1252').decode(buffer);
  }
  return utf8Text;
}

interface EditableDebitRow extends ParsedBankItem {
  household_mode: DebitHouseholdMode;
  existing_bill_id: string;
  bill_type: 'fixed' | 'variable';
}

export function ImportDebitModal({
  open,
  householdBills,
  onClose,
  onSuccess,
}: {
  open: boolean;
  householdBills: HouseholdBill[];
  onClose: () => void;
  onSuccess: (message: string, importedMonth?: string) => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<EditableDebitRow[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  function resetState() {
    setFileName('');
    setRows([]);
    setWarnings([]);
    setError(null);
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
      const parsed = parseBankStatementFileContent(file.name, text);
      setWarnings(parsed.warnings);
      setRows(
        parsed.items.map((item) => ({
          ...item,
          household_mode: 'none',
          existing_bill_id: '',
          bill_type: 'fixed',
        }))
      );
    } catch {
      setError('Não foi possível ler o arquivo selecionado.');
      setRows([]);
    }
  }

  function updateRow(tempId: string, patch: Partial<EditableDebitRow>) {
    setRows((prev) =>
      prev.map((row) => (row.tempId === tempId ? { ...row, ...patch } : row))
    );
  }

  function selectExpensesOnly() {
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        selected: r.tx_type === 'expense' && !r.isInternalOrCardBill,
      }))
    );
  }

  function toggleAll(checked: boolean) {
    setRows((prev) => prev.map((r) => ({ ...r, selected: checked })));
  }

  const selectedRows = useMemo(() => rows.filter((r) => r.selected), [rows]);
  const selectedExpensesTotal = useMemo(
    () =>
      selectedRows
        .filter((r) => r.tx_type === 'expense')
        .reduce((acc, r) => acc + r.amount, 0),
    [selectedRows]
  );

  function handleImport() {
    if (selectedRows.length === 0) {
      setError('Selecione ao menos uma movimentação para importar.');
      return;
    }

    setError(null);
    startTransition(async () => {
      const res = await importDebitTransactionsAction({
        items: selectedRows.map((r) => ({
          transaction_date: r.transaction_date,
          description: r.description,
          category: r.category,
          tx_type: r.tx_type,
          amount: r.amount,
          household_mode: r.household_mode,
          existing_bill_id: r.existing_bill_id || undefined,
          bill_type: r.bill_type,
        })),
      });

      if (!res.ok) {
        setError(res.error ?? 'Erro ao importar extrato.');
        return;
      }

      const msg = res.message ?? 'Extrato importado com sucesso!';
      resetState();
      onSuccess(msg, res.importedMonth);
    });
  }

  return (
    <Modal
      open={open}
      title="Importar extrato da conta / débito (OFX / CSV)"
      wide
      onClose={handleClose}
    >
      <div className={styles.container}>
        <label className={styles.dropzone}>
          <Upload size={20} className={styles.dropIcon} />
          <div className={styles.dropText}>
            <strong>
              {fileName
                ? `Arquivo: ${fileName}`
                : 'Clique para escolher o extrato .OFX ou .CSV da conta Nubank'}
            </strong>
            <span>
              Cada movimentação será salva automaticamente no mês correspondente à sua data.
              Pagamentos de fatura/caixinha vêm desmarcados para evitar duplicidade.
            </span>
          </div>
          <input
            type="file"
            accept=".ofx,.qfx,.csv,text/csv"
            onChange={handleFileChange}
            className={styles.fileInput}
          />
        </label>

        {error && <div className="alert alert-danger">{error}</div>}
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

              <button
                type="button"
                className="btn btn-sm"
                onClick={selectExpensesOnly}
              >
                Selecionar só saídas no débito
              </button>
            </div>

            <div className={styles.listWrap}>
              {rows.map((row) => (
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
                        value={row.transaction_date}
                        onChange={(e) =>
                          updateRow(row.tempId, { transaction_date: e.target.value })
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
                      <strong
                        className={`${styles.amountText} money ${
                          row.tx_type === 'income' ? 'text-positive' : 'text-warning'
                        }`}
                      >
                        {row.tx_type === 'income' ? '+' : '-'} {formatBRL(row.amount)}
                      </strong>
                    </div>

                    <div className={styles.itemBottomLine}>
                      {row.tx_type === 'expense' && (
                        <select
                          className={`select ${styles.compactSelect}`}
                          value={row.household_mode}
                          onChange={(e) => {
                            const nextMode = e.target.value as DebitHouseholdMode;
                            updateRow(row.tempId, {
                              household_mode: nextMode,
                              category:
                                nextMode === 'create_paid'
                                  ? HOUSEHOLD_CATEGORIES[0]
                                  : row.category,
                            });
                          }}
                        >
                          <option value="none">Gasto no Débito</option>
                          <option value="create_paid">
                            Conta da Casa: 1º cadastro (já Pago)
                          </option>
                          <option value="mark_paid">
                            Conta da Casa: já cadastrada (dar baixa)
                          </option>
                        </select>
                      )}

                      {row.household_mode === 'mark_paid' ? (
                        <select
                          className={`select ${styles.compactSelect}`}
                          value={row.existing_bill_id}
                          onChange={(e) =>
                            updateRow(row.tempId, { existing_bill_id: e.target.value })
                          }
                        >
                          <option value="">Selecione a conta cadastrada...</option>
                          {householdBills.map((b) => (
                            <option key={b.id} value={b.id}>
                              {formatMonthShort(b.month_ref)} · {b.description} (
                              {formatBRL(b.amount)}) —{' '}
                              {b.status === 'paid' ? 'Pago' : 'Pendente'}
                            </option>
                          ))}
                        </select>
                      ) : row.household_mode === 'create_paid' ? (
                        <>
                          <select
                            className={`select ${styles.compactSelect}`}
                            value={row.category}
                            onChange={(e) =>
                              updateRow(row.tempId, { category: e.target.value })
                            }
                          >
                            {HOUSEHOLD_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                          <select
                            className={`select ${styles.compactSelect}`}
                            value={row.bill_type}
                            onChange={(e) =>
                              updateRow(row.tempId, {
                                bill_type: e.target.value as 'fixed' | 'variable',
                              })
                            }
                          >
                            <option value="fixed">Fixa</option>
                            <option value="variable">Variável</option>
                          </select>
                        </>
                      ) : (
                        <>
                          <select
                            className={`select ${styles.compactSelect}`}
                            value={row.tx_type}
                            onChange={(e) =>
                              updateRow(row.tempId, { tx_type: e.target.value as DebitTxType })
                            }
                          >
                            <option value="expense">Saída (Débito/Pix)</option>
                            <option value="income">Entrada (Pix/Depósito)</option>
                          </select>

                          <select
                            className={`select ${styles.compactSelect}`}
                            value={row.category}
                            onChange={(e) =>
                              updateRow(row.tempId, { category: e.target.value })
                            }
                          >
                            {DEBIT_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </>
                      )}

                      {row.isInternalOrCardBill && (
                        <Badge variant="neutral">Fatura / Interno</Badge>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {rows.length === 0 && !error && warnings.length === 0 && (
          <div className={styles.emptyGuide}>
            <FileSpreadsheet size={24} />
            <p>
              No app ou site do Nubank, exporte o extrato da sua conta em <strong>.OFX</strong> ou{' '}
              <strong>.CSV</strong> e selecione o arquivo acima.
            </p>
          </div>
        )}

        <div className={styles.footer}>
          <div className={styles.footerSummary}>
            {rows.length > 0 && (
              <span>
                <strong>{selectedRows.length}</strong> selecionado(s) · Saídas:{' '}
                <strong className="money">{formatBRL(selectedExpensesTotal)}</strong>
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
