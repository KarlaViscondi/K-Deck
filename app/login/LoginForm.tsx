'use client';

import { useActionState, useState } from 'react';
import { LogIn, UserPlus, KeyRound, MailCheck, ArrowLeft } from 'lucide-react';
import {
  loginAction,
  signupAction,
  forgotPasswordAction,
  resendConfirmationAction,
  type AuthActionState,
} from './actions';
import { KDeckLogo } from '@/components/ui/KDeckLogo';
import { PasswordInput } from '@/components/ui/PasswordInput';
import styles from './login.module.css';

const initialState: AuthActionState = {};

type AuthMode = 'login' | 'signup' | 'forgot' | 'resend';

export default function LoginForm({ initialError }: { initialError?: string }) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [loginState, loginFormAction, loginPending] = useActionState(
    loginAction,
    initialState
  );
  const [signupState, signupFormAction, signupPending] = useActionState(
    signupAction,
    initialState
  );
  const [forgotState, forgotFormAction, forgotPending] = useActionState(
    forgotPasswordAction,
    initialState
  );
  const [resendState, resendFormAction, resendPending] = useActionState(
    resendConfirmationAction,
    initialState
  );

  const activeState =
    mode === 'login'
      ? loginState
      : mode === 'signup'
        ? signupState
        : mode === 'forgot'
          ? forgotState
          : resendState;

  const isPending =
    mode === 'login'
      ? loginPending
      : mode === 'signup'
        ? signupPending
        : mode === 'forgot'
          ? forgotPending
          : resendPending;

  const errorMsg = activeState.error || (mode === 'login' ? initialError : undefined);

  return (
    <div className={styles.wrapper}>
      <div className={styles.card}>
        <div className={styles.brand}>
          <KDeckLogo size={46} />
          <div>
            <h1 className={styles.title}>K-Deck</h1>
            <p className={styles.subtitle}>Assistente Pessoal</p>
          </div>
        </div>

        {mode === 'login' || mode === 'signup' ? (
          <div className={styles.tabs} role="tablist" aria-label="Modo de acesso">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`${styles.tab} ${mode === 'login' ? styles.tabActive : ''}`}
              onClick={() => setMode('login')}
            >
              <LogIn size={16} />
              Entrar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              className={`${styles.tab} ${mode === 'signup' ? styles.tabActive : ''}`}
              onClick={() => setMode('signup')}
            >
              <UserPlus size={16} />
              Criar conta
            </button>
          </div>
        ) : mode === 'forgot' ? (
          <div className={styles.forgotHeader}>
            <div className={styles.forgotTitleRow}>
              <KeyRound size={18} className={styles.forgotIcon} />
              <h2 className={styles.forgotTitle}>Redefinir senha</h2>
            </div>
            <p className={styles.forgotHint}>
              Informe seu e-mail para receber um link seguro de redefinição.
            </p>
          </div>
        ) : (
          <div className={styles.forgotHeader}>
            <div className={styles.forgotTitleRow}>
              <MailCheck size={18} className={styles.forgotIcon} />
              <h2 className={styles.forgotTitle}>Reenviar confirmação</h2>
            </div>
            <p className={styles.forgotHint}>
              Informe o e-mail cadastrado para receber um novo link de ativação da conta.
            </p>
          </div>
        )}

        {errorMsg && (
          <div className="alert alert-danger" style={{ flexDirection: 'column', gap: 8 }}>
            <span>{errorMsg}</span>
            {mode === 'login' && (
              <button
                type="button"
                className={styles.forgotLink}
                style={{ alignSelf: 'flex-start' }}
                onClick={() => setMode('resend')}
              >
                Reenviar e-mail de confirmação
              </button>
            )}
            {mode === 'signup' && errorMsg.includes('já está cadastrado') && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                <button
                  type="button"
                  className={styles.forgotLink}
                  onClick={() => setMode('login')}
                >
                  Ir para Entrar
                </button>
                <button
                  type="button"
                  className={styles.forgotLink}
                  onClick={() => setMode('forgot')}
                >
                  Esqueci minha senha
                </button>
              </div>
            )}
          </div>
        )}
        {activeState.success && (
          <div className="alert alert-positive">{activeState.success}</div>
        )}

        {mode === 'forgot' || mode === 'resend' ? (
          <form
            action={mode === 'forgot' ? forgotFormAction : resendFormAction}
            className={styles.form}
          >
            <div className="field">
              <label htmlFor="recovery-email">E-mail da conta</label>
              <input
                id="recovery-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder="voce@exemplo.com"
                className="input"
              />
            </div>

            <button
              type="submit"
              disabled={isPending}
              className={`btn btn-primary ${styles.submitBtn}`}
            >
              {isPending
                ? 'Enviando...'
                : mode === 'forgot'
                  ? 'Enviar link de redefinição'
                  : 'Reenviar link de confirmação'}
            </button>

            <button
              type="button"
              className={`btn btn-ghost ${styles.backBtn}`}
              onClick={() => setMode('login')}
            >
              <ArrowLeft size={16} />
              Voltar para o login
            </button>
          </form>
        ) : (
          <form
            action={mode === 'login' ? loginFormAction : signupFormAction}
            className={styles.form}
          >
            <div className="field">
              <label htmlFor="email">E-mail</label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder="voce@exemplo.com"
                className="input"
              />
            </div>

            <div className="field">
              <div className={styles.passwordLabelRow}>
                <label htmlFor="password">Senha</label>
                {mode === 'login' && (
                  <button
                    type="button"
                    className={styles.forgotLink}
                    onClick={() => setMode('forgot')}
                  >
                    Esqueci minha senha
                  </button>
                )}
              </div>
              <PasswordInput
                id="password"
                name="password"
                required
                minLength={6}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder="Mínimo de 6 caracteres"
              />
            </div>

            {mode === 'signup' && (
              <div className="field">
                <label htmlFor="confirmPassword">Confirmar senha</label>
                <PasswordInput
                  id="confirmPassword"
                  name="confirmPassword"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  placeholder="Digite a senha novamente"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={isPending}
              className={`btn btn-primary ${styles.submitBtn}`}
            >
              {isPending
                ? mode === 'login'
                  ? 'Entrando...'
                  : 'Criando conta...'
                : mode === 'login'
                  ? 'Entrar na conta'
                  : 'Criar minha conta'}
            </button>

            {mode === 'signup' && (
              <button
                type="button"
                className={`btn btn-ghost ${styles.backBtn}`}
                onClick={() => setMode('resend')}
              >
                Já se cadastrou e o link expirou? Reenviar confirmação
              </button>
            )}
          </form>
        )}

        <form action="/auth/guest" method="post" style={{ marginTop: 4 }}>
          <button type="submit" className={`btn ${styles.submitBtn}`}>
            Explorar como visitante (Modo Demo)
          </button>
        </form>

        <p className={styles.footnote}>
          Seus dados ficam isolados na sua conta com segurança Row Level Security (RLS) no Supabase.
        </p>
      </div>
    </div>
  );
}
