'use client';

import { useState, useTransition } from 'react';
import {
  Save,
  UserPlus,
  Pencil,
  Trash2,
  Power,
  Sparkles,
  Eraser,
} from 'lucide-react';
import {
  saveSettingsAction,
  saveFamilyMemberAction,
  toggleFamilyMemberActiveAction,
  deleteFamilyMemberAction,
  loadSampleDataAction,
  clearSampleDataAction,
  saveIncomeOverrideAction,
  deleteIncomeOverrideAction,
} from './actions';
import { formatBRL } from '@/lib/formatters';
import { formatMonthLong } from '@/lib/months';
import {
  FAMILY_COLOR_PRESETS,
  type FamilyMember,
  type MonthlyIncomeOverride,
  type UserSettings,
} from '@/lib/types';
import { Badge } from '@/components/ui/Badge';
import { ConfirmModal, type ConfirmDialogState } from '@/components/ui/ConfirmModal';
import { Modal } from '@/components/ui/Modal';
import styles from './configuracoes.module.css';

export default function ConfiguracoesClient({
  monthRef,
  settings,
  familyMembers,
  incomeOverrides,
  hasSampleData,
}: {
  monthRef: string;
  settings: UserSettings;
  familyMembers: FamilyMember[];
  incomeOverrides: MonthlyIncomeOverride[];
  hasSampleData: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);

  const [form, setForm] = useState({
    monthly_salary: String(settings.monthly_salary).replace('.', ','),
    monthly_va_credit: String(settings.monthly_va_credit).replace('.', ','),
    va_initial_balance: String(settings.va_initial_balance).replace('.', ','),
    va_start_month: settings.va_start_month,
    pix_key: settings.pix_key,
    self_color: settings.self_color,
    card_closing_day: settings.card_closing_day,
    card_due_day: settings.card_due_day,
  });

  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [memberForm, setMemberForm] = useState<{
    id?: string;
    name: string;
    color: string;
  }>({
    name: '',
    color: FAMILY_COLOR_PRESETS[0],
  });

  const [overrideForm, setOverrideForm] = useState({
    effective_month: monthRef,
    monthly_salary: '',
    monthly_va_credit: '',
    notes: '',
  });

  function handleSaveOverride(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await saveIncomeOverrideAction(overrideForm);
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao salvar reajuste.' });
        return;
      }
      setOverrideForm((prev) => ({
        ...prev,
        monthly_salary: '',
        monthly_va_credit: '',
        notes: '',
      }));
      setFeedback({ type: 'ok', text: res.message ?? 'Reajuste salvo!' });
    });
  }

  function handleDeleteOverride(override: MonthlyIncomeOverride) {
    setConfirmState({
      title: 'Remover reajuste',
      message: `Remover o reajuste de ${formatMonthLong(override.effective_month)}?`,
      confirmLabel: 'Remover',
      variant: 'danger',
      onConfirm: () => {
        setFeedback(null);
        startTransition(async () => {
          const res = await deleteIncomeOverrideAction(override.id);
          if (!res.ok) {
            setFeedback({ type: 'err', text: res.error ?? 'Erro ao remover reajuste.' });
          } else {
            setFeedback({ type: 'ok', text: res.message ?? 'Reajuste removido.' });
          }
        });
      },
    });
  }

  function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await saveSettingsAction(form);
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao salvar configurações.' });
      } else {
        setFeedback({ type: 'ok', text: res.message ?? 'Salvo.' });
      }
    });
  }

  function openNewMember() {
    const nextColor =
      FAMILY_COLOR_PRESETS[familyMembers.length % FAMILY_COLOR_PRESETS.length];
    setMemberForm({ name: '', color: nextColor });
    setFeedback(null);
    setMemberModalOpen(true);
  }

  function openEditMember(member: FamilyMember) {
    setMemberForm({ id: member.id, name: member.name, color: member.color });
    setFeedback(null);
    setMemberModalOpen(true);
  }

  function handleSaveMember(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await saveFamilyMemberAction(memberForm);
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao salvar familiar.' });
        return;
      }
      setMemberModalOpen(false);
      setFeedback({ type: 'ok', text: res.message ?? 'Familiar salvo.' });
    });
  }

  function handleToggleActive(member: FamilyMember) {
    setFeedback(null);
    startTransition(async () => {
      const res = await toggleFamilyMemberActiveAction(member.id, !member.is_active);
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao alterar status.' });
      } else {
        setFeedback({ type: 'ok', text: res.message ?? 'Status atualizado.' });
      }
    });
  }

  function handleDeleteMember(member: FamilyMember) {
    setConfirmState({
      title: 'Excluir familiar',
      message: `Deseja excluir "${member.name}"? (Caso haja compras ou pagamentos vinculados, prefira desativar.)`,
      confirmLabel: 'Excluir',
      variant: 'danger',
      onConfirm: () => {
        setFeedback(null);
        startTransition(async () => {
          const res = await deleteFamilyMemberAction(member.id);
          if (!res.ok) {
            setFeedback({ type: 'err', text: res.error ?? 'Erro ao excluir familiar.' });
          } else {
            setFeedback({ type: 'ok', text: res.message ?? 'Familiar excluído.' });
          }
        });
      },
    });
  }

  function handleLoadSample() {
    setConfirmState({
      title: 'Carregar dados de exemplo',
      message: 'Carregar dados de exemplo para testes iniciais?',
      confirmLabel: 'Carregar',
      variant: 'primary',
      onConfirm: () => {
        setFeedback(null);
        startTransition(async () => {
          const res = await loadSampleDataAction(monthRef);
          if (!res.ok) {
            setFeedback({ type: 'err', text: res.error ?? 'Erro ao carregar dados de exemplo.' });
          } else {
            setFeedback({ type: 'ok', text: res.message ?? 'Dados carregados.' });
          }
        });
      },
    });
  }

  function handleClearSample() {
    setConfirmState({
      title: 'Limpar dados de exemplo',
      message: 'Remover todos os dados de exemplo? Seus dados reais serão mantidos.',
      confirmLabel: 'Remover exemplos',
      variant: 'danger',
      onConfirm: () => {
        setFeedback(null);
        startTransition(async () => {
          const res = await clearSampleDataAction();
          if (!res.ok) {
            setFeedback({ type: 'err', text: res.error ?? 'Erro ao limpar dados de exemplo.' });
          } else {
            setFeedback({ type: 'ok', text: res.message ?? 'Dados de exemplo removidos.' });
          }
        });
      },
    });
  }

  return (
    <div className={styles.page}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Configurações</h1>
          <p className="page-subtitle">
            Parâmetros do orçamento, Vale Alimentação, Pix, cartão e familiares
          </p>
        </div>
      </div>

      {feedback && (
        <div className={`alert ${feedback.type === 'ok' ? 'alert-positive' : 'alert-danger'}`}>
          {feedback.text}
        </div>
      )}

      {/* Parâmetros Gerais */}
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>Parâmetros Financeiros</h2>
          <p className={styles.cardSub}>
            Usados para calcular seu Orçamento Real, Rollover do VA e mensagens de Pix
          </p>
        </div>

        <form onSubmit={handleSaveSettings} className={styles.form}>
          <div className={styles.gridTwo}>
            <div className="field">
              <label htmlFor="cfg-salary">Salário Mensal Base (R$)</label>
              <input
                id="cfg-salary"
                className="input"
                inputMode="decimal"
                required
                value={form.monthly_salary}
                onChange={(e) => setForm({ ...form, monthly_salary: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="cfg-va">Vale Alimentação Mensal (R$)</label>
              <input
                id="cfg-va"
                className="input"
                inputMode="decimal"
                required
                value={form.monthly_va_credit}
                onChange={(e) => setForm({ ...form, monthly_va_credit: e.target.value })}
              />
            </div>
          </div>

          <div className={styles.gridTwo}>
            <div className="field">
              <label htmlFor="cfg-va-init">Saldo Inicial do VA (R$)</label>
              <input
                id="cfg-va-init"
                className="input"
                inputMode="decimal"
                required
                value={form.va_initial_balance}
                onChange={(e) => setForm({ ...form, va_initial_balance: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="cfg-va-start">Mês de Início do Controle do VA</label>
              <input
                id="cfg-va-start"
                type="month"
                className="input"
                required
                value={form.va_start_month}
                onChange={(e) => setForm({ ...form, va_start_month: e.target.value })}
              />
            </div>
          </div>

          <div className={styles.gridTwo}>
            <div className="field">
              <label htmlFor="cfg-pix">Chave Pix (para resumo do WhatsApp)</label>
              <input
                id="cfg-pix"
                className="input"
                placeholder="CPF, e-mail, telefone ou chave aleatória"
                value={form.pix_key}
                onChange={(e) => setForm({ ...form, pix_key: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="cfg-self-color">Cor de &quot;Eu&quot; no Cartão</label>
              <div className={styles.colorInputRow}>
                <input
                  id="cfg-self-color"
                  type="color"
                  className={styles.colorPicker}
                  value={form.self_color}
                  onChange={(e) => setForm({ ...form, self_color: e.target.value })}
                />
                <span className={styles.colorHex}>{form.self_color}</span>
              </div>
            </div>
          </div>

          <div className={styles.gridTwo}>
            <div className="field">
              <label htmlFor="cfg-close">Dia de Fechamento do Cartão</label>
              <input
                id="cfg-close"
                type="number"
                min={1}
                max={31}
                className="input"
                required
                value={form.card_closing_day}
                onChange={(e) =>
                  setForm({ ...form, card_closing_day: Number(e.target.value) || 10 })
                }
              />
            </div>

            <div className="field">
              <label htmlFor="cfg-due">Dia de Vencimento do Cartão</label>
              <input
                id="cfg-due"
                type="number"
                min={1}
                max={31}
                className="input"
                required
                value={form.card_due_day}
                onChange={(e) =>
                  setForm({ ...form, card_due_day: Number(e.target.value) || 17 })
                }
              />
            </div>
          </div>

          <div className={styles.formFooter}>
            <button type="submit" className="btn btn-primary" disabled={isPending}>
              <Save size={16} />
              {isPending ? 'Salvando...' : 'Salvar configurações'}
            </button>
          </div>
        </form>
      </section>

      {/* Histórico de Reajustes (Salário e VA por vigência) */}
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>Histórico de Reajustes (Salário e VA)</h2>
          <p className={styles.cardSub}>
            Defina novos valores <strong>a partir de um mês</strong> sem alterar o histórico dos
            meses anteriores. Preencha apenas o campo que teve aumento.
          </p>
        </div>

        <form onSubmit={handleSaveOverride} className={styles.form}>
          <div className={styles.gridTwo}>
            <div className="field">
              <label htmlFor="ovr-month">Válido a partir de</label>
              <input
                id="ovr-month"
                type="month"
                className="input"
                required
                value={overrideForm.effective_month}
                onChange={(e) =>
                  setOverrideForm({ ...overrideForm, effective_month: e.target.value })
                }
              />
            </div>

            <div className="field">
              <label htmlFor="ovr-notes">Motivo / Observação (opcional)</label>
              <input
                id="ovr-notes"
                type="text"
                className="input"
                placeholder="Ex: Reajuste anual VA"
                value={overrideForm.notes}
                onChange={(e) => setOverrideForm({ ...overrideForm, notes: e.target.value })}
              />
            </div>
          </div>

          <div className={styles.gridTwo}>
            <div className="field">
              <label htmlFor="ovr-salary">Novo Salário (R$) — opcional</label>
              <input
                id="ovr-salary"
                type="text"
                inputMode="decimal"
                className="input"
                placeholder="Manter atual"
                value={overrideForm.monthly_salary}
                onChange={(e) =>
                  setOverrideForm({ ...overrideForm, monthly_salary: e.target.value })
                }
              />
            </div>

            <div className="field">
              <label htmlFor="ovr-va">Novo VA Mensal (R$) — opcional</label>
              <input
                id="ovr-va"
                type="text"
                inputMode="decimal"
                className="input"
                placeholder="Manter atual"
                value={overrideForm.monthly_va_credit}
                onChange={(e) =>
                  setOverrideForm({ ...overrideForm, monthly_va_credit: e.target.value })
                }
              />
            </div>
          </div>

          <div className={styles.formFooter}>
            <button type="submit" className="btn btn-primary" disabled={isPending}>
              <Save size={16} />
              {isPending ? 'Salvando...' : 'Adicionar / Atualizar reajuste'}
            </button>
          </div>
        </form>

        {incomeOverrides.length > 0 && (
          <div className={styles.memberList}>
            {incomeOverrides.map((ovr) => (
              <div key={ovr.id} className={styles.memberRow}>
                <div className={styles.memberLeft}>
                  <div>
                    <div className={styles.memberNameLine}>
                      <strong>A partir de {formatMonthLong(ovr.effective_month)}</strong>
                      {ovr.notes && <Badge variant="neutral">{ovr.notes}</Badge>}
                    </div>
                    <span className={styles.cardSub}>
                      {ovr.monthly_salary !== null
                        ? `Salário: ${formatBRL(ovr.monthly_salary)}`
                        : 'Salário: mantém anterior'}
                      {' · '}
                      {ovr.monthly_va_credit !== null
                        ? `VA: ${formatBRL(ovr.monthly_va_credit)}`
                        : 'VA: mantém anterior'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  title="Remover reajuste"
                  aria-label="Remover reajuste"
                  onClick={() => handleDeleteOverride(ovr)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Familiares do Cartão */}
      <section className={styles.card}>
        <div className={styles.cardHeaderRow}>
          <div>
            <h2 className={styles.cardTitle}>Familiares do Cartão</h2>
            <p className={styles.cardSub}>
              Personalize nome e cor de cada pessoa. Desative para ocultar de novos lançamentos sem
              perder o histórico de faturas antigas.
            </p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={openNewMember}>
            <UserPlus size={15} />
            Adicionar familiar
          </button>
        </div>

        {familyMembers.length === 0 ? (
          <div className={styles.empty}>Nenhum familiar cadastrado ainda.</div>
        ) : (
          <div className={styles.memberList}>
            {familyMembers.map((member) => (
              <div key={member.id} className={styles.memberRow}>
                <div className={styles.memberLeft}>
                  <span
                    className={styles.memberSwatch}
                    style={{ backgroundColor: member.color }}
                  />
                  <div>
                    <div className={styles.memberNameLine}>
                      <strong>{member.name}</strong>
                      <Badge variant={member.is_active ? 'positive' : 'neutral'}>
                        {member.is_active ? 'Ativo' : 'Inativo'}
                      </Badge>
                    </div>
                    <span className={styles.memberHex}>{member.color}</span>
                  </div>
                </div>

                <div className={styles.memberActions}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleToggleActive(member)}
                    disabled={isPending}
                    title={member.is_active ? 'Desativar familiar' : 'Reativar familiar'}
                  >
                    <Power size={14} />
                    {member.is_active ? 'Desativar' : 'Ativar'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => openEditMember(member)}
                    aria-label="Editar familiar"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => handleDeleteMember(member)}
                    disabled={isPending}
                    aria-label="Excluir familiar"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Dados de Exemplo */}
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>Dados de Exemplo (Testes Iniciais)</h2>
          <p className={styles.cardSub}>
            Carregue contas, compras parceladas, acertos Pix e gastos de VA de demonstração. Ao
            limpar, apenas os itens marcados como exemplo são removidos.
          </p>
        </div>

        <div className={styles.sampleActions}>
          <button
            type="button"
            className="btn btn-positive"
            onClick={handleLoadSample}
            disabled={isPending || hasSampleData}
          >
            <Sparkles size={16} />
            {hasSampleData ? 'Dados de exemplo já carregados' : 'Carregar dados de exemplo'}
          </button>

          <button
            type="button"
            className="btn btn-danger"
            onClick={handleClearSample}
            disabled={isPending || !hasSampleData}
          >
            <Eraser size={16} />
            Limpar dados de exemplo
          </button>
        </div>
      </section>

      {/* Modal Adicionar / Editar Familiar */}
      <Modal
        open={memberModalOpen}
        title={memberForm.id ? 'Editar familiar' : 'Adicionar familiar'}
        onClose={() => setMemberModalOpen(false)}
      >
        <form onSubmit={handleSaveMember} className={styles.form}>
          <div className="field">
            <label htmlFor="member-name">Nome</label>
            <input
              id="member-name"
              className="input"
              required
              placeholder="Ex.: Mãe, Pai, Irmã..."
              value={memberForm.name}
              onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="member-color">Cor no cartão</label>
            <div className={styles.presetRow}>
              {FAMILY_COLOR_PRESETS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className={`${styles.presetBtn} ${
                    memberForm.color.toLowerCase() === hex.toLowerCase()
                      ? styles.presetBtnActive
                      : ''
                  }`}
                  style={{ backgroundColor: hex }}
                  onClick={() => setMemberForm({ ...memberForm, color: hex })}
                  aria-label={`Selecionar cor ${hex}`}
                />
              ))}
              <input
                id="member-color"
                type="color"
                className={styles.colorPicker}
                value={memberForm.color}
                onChange={(e) => setMemberForm({ ...memberForm, color: e.target.value })}
              />
            </div>
          </div>

          <div className={styles.formFooter}>
            <button type="button" className="btn" onClick={() => setMemberModalOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={isPending}>
              {isPending ? 'Salvando...' : memberForm.id ? 'Salvar' : 'Adicionar'}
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
