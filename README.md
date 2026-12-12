# Finanças — Assistente Financeiro Pessoal

Aplicativo web full-stack em **português do Brasil (R$ / BRL)** para controle financeiro pessoal com **Next.js (App Router)**, **CSS puro / CSS Modules** (Dark Mode) e **Supabase** (Postgres + Auth + RLS).

## Regras de Negócio Principais

O sistema separa rigorosamente 3 visões:

1. **Meu Orçamento Real:** `Salário do Mês - Contas da Casa - Apenas a minha parte do cartão = Saldo Real Livre` e `% do Salário Comprometido`. Gastos de familiares e Vale Alimentação **nunca** entram aqui.
2. **Fluxo de Caixa da Fatura do Cartão:** mostra `Total da Fatura`, `Minha Parte`, `Parte da Família`, `Já Recebido (Pix)`, `Falta Receber` e o status (`Pronta para pagar` vs `Aguardando família`).
3. **Vale Alimentação (VA) — Rollover Separado:** controla o saldo acumulado mês a mês (`Saldo Anterior + Crédito Mensal - Gastos no VA = Saldo Final Acumulado`), transportado automaticamente para os meses seguintes.

## Configuração Local

1. Instale as dependências:

```bash
npm install
```

2. Configure as variáveis de ambiente copiando `.env.example` para `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://seu-projeto.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_sua_chave_aqui
```

3. Aplique o schema em `supabase/schema.sql` no seu projeto Supabase (já aplicado no projeto conectado via MCP).

4. Inicie o servidor de desenvolvimento:

```bash
npm run dev
```

Acesse `http://localhost:3000` — usuários não autenticados são redirecionados automaticamente para `/login`.

## Testes e Build

```bash
npm run test:calc   # Testa as regras financeiras (Orçamento, Fatura, Família e Rollover VA)
npm run lint        # Verifica lint/ESLint
npm run build       # Build de produção Next.js
```

## Deploy na Vercel

1. Importe este repositório na Vercel.
2. Em **Settings → Environment Variables**, adicione:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
3. No painel do Supabase (**Authentication → URL Configuration**), adicione a URL de produção da Vercel em **Site URL** e **Redirect URLs** (`https://seu-app.vercel.app/**`).
4. Clique em **Deploy**.
