'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { KeyRound, ArrowLeft } from 'lucide-react';
import { updatePasswordAction, type AuthActionState } from '@/app/login/actions';
import { PasswordInput } from '@/components/ui/PasswordInput';
import styles from '@/app/login/login.module.css';

const initialState: AuthActionState = {};

export default function RedefinirSenhaForm({ userEmail }: { userEmail: string }) {
  const [state, formAction, isPending] = useActionState(
    updatePasswordAction,
    initialState
  );

  return (
    <div className={styles.wrapper}>
      <div className={styles.card}>
        <div className={styles.brand}>
          <div className={styles.logo}>
            <KeyRound size={22} />
          </div>
          <div>
            <h1 className={styles.title}>Nova senha</h1>
            <p className={styles.subtitle}>
              {userEmail ? `Conta: ${userEmail}` : 'Defina uma nova senha de acesso'}
            </p>
          </div>
        </div>

        {state.error && <div className="alert alert-danger">{state.error}</div>}
        {state.success && <div className="alert alert-positive">{state.success}</div>}

        <form action={formAction} className={styles.form}>
          <div className="field">
            <label htmlFor="new-password">Nova senha</label>
            <PasswordInput
              id="new-password"
              name="password"
              required
              minLength={6}
              autoComplete="new-password"
              placeholder="Mínimo de 6 caracteres"
            />
          </div>

          <div className="field">
            <label htmlFor="confirm-new-password">Confirmar nova senha</label>
            <PasswordInput
              id="confirm-new-password"
              name="confirmPassword"
              required
              minLength={6}
              autoComplete="new-password"
              placeholder="Digite a nova senha novamente"
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            className={`btn btn-primary ${styles.submitBtn}`}
          >
            {isPending ? 'Salvando nova senha...' : 'Salvar nova senha'}
          </button>

          <Link href="/" className={`btn btn-ghost ${styles.backBtn}`}>
            <ArrowLeft size={16} />
            Ir para o Dashboard
          </Link>
        </form>
      </div>
    </div>
  );
}
