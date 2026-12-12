'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/utils/supabase/server';

export type AuthActionState = {
  error?: string;
  success?: string;
};

async function getAppOrigin(): Promise<string> {
  const headerList = await headers();
  const origin = headerList.get('origin');
  if (origin) return origin;

  const host = headerList.get('x-forwarded-host') ?? headerList.get('host');
  const proto = headerList.get('x-forwarded-proto') ?? 'http';
  if (host) return `${proto}://${host}`;

  return 'http://localhost:3000';
}

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'E-mail ou senha incorretos.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Seu e-mail ainda não foi confirmado. Verifique sua caixa de entrada.';
  }
  if (lower.includes('user already registered')) {
    return 'Este e-mail já está cadastrado. Tente entrar na sua conta.';
  }
  if (lower.includes('password should be at least')) {
    return 'A senha deve ter pelo menos 6 caracteres.';
  }
  if (lower.includes('new password should be different')) {
    return 'A nova senha precisa ser diferente da senha anterior.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Muitas tentativas em sequência. Aguarde alguns instantes e tente novamente.';
  }
  return `Não foi possível concluir a operação: ${message}`;
}

export async function loginAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const password = String(formData.get('password') ?? '');

  if (!email || !password) {
    return { error: 'Informe e-mail e senha para entrar.' };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: translateAuthError(error.message) };
  }

  revalidatePath('/', 'layout');
  redirect('/');
}

export async function signupAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const password = String(formData.get('password') ?? '');
  const confirmPassword = String(formData.get('confirmPassword') ?? '');

  if (!email || !password) {
    return { error: 'Preencha e-mail e senha para criar sua conta.' };
  }

  if (password.length < 6) {
    return { error: 'A senha precisa ter pelo menos 6 caracteres.' };
  }

  if (password !== confirmPassword) {
    return { error: 'As senhas digitadas não coincidem.' };
  }

  const origin = await getAppOrigin();
  const supabase = await createClient();
  const emailRedirectTo = `${origin}/auth/confirm?next=/`;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo,
    },
  });

  if (error) {
    return { error: translateAuthError(error.message) };
  }

  // Quando o e-mail já existe no Supabase Auth, signUp retorna identities vazio.
  // Bloqueia o novo cadastro e orienta o usuário a entrar ou redefinir a senha.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return {
      error:
        'Este e-mail já está cadastrado. Vá para a aba Entrar para acessar sua conta ou clique em "Esqueci minha senha".',
    };
  }

  if (data.session) {
    revalidatePath('/', 'layout');
    redirect('/');
  }

  return {
    success:
      'Conta criada! Verifique seu e-mail para confirmar o cadastro e depois faça login.',
  };
}

export async function resendConfirmationAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();

  if (!email) {
    return { error: 'Informe o e-mail cadastrado para reenviar a confirmação.' };
  }

  const origin = await getAppOrigin();
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: {
      emailRedirectTo: `${origin}/auth/confirm?next=/`,
    },
  });

  if (error) {
    return { error: translateAuthError(error.message) };
  }

  return {
    success:
      'Se este e-mail ainda estiver aguardando confirmação, um novo link foi enviado. Verifique sua caixa de entrada e o spam (o envio padrão do Supabase limita a poucos e-mails por hora).',
  };
}

export async function forgotPasswordAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();

  if (!email) {
    return { error: 'Informe o e-mail cadastrado para receber o link de redefinição.' };
  }

  const origin = await getAppOrigin();
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/confirm?next=/redefinir-senha`,
  });

  if (error) {
    return { error: translateAuthError(error.message) };
  }

  return {
    success:
      'Se este e-mail estiver cadastrado, enviamos um link de redefinição de senha. Verifique sua caixa de entrada e o spam.',
  };
}

export async function updatePasswordAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const password = String(formData.get('password') ?? '');
  const confirmPassword = String(formData.get('confirmPassword') ?? '');

  if (password.length < 6) {
    return { error: 'A nova senha precisa ter pelo menos 6 caracteres.' };
  }

  if (password !== confirmPassword) {
    return { error: 'As senhas digitadas não coincidem.' };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });

  if (error) {
    return { error: translateAuthError(error.message) };
  }

  revalidatePath('/', 'layout');
  redirect('/');
}
