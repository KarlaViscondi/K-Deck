# K-Deck — Finanças Pessoais

Aplicativo web full-stack em **português do Brasil (R$ / BRL)** para controle financeiro pessoal, pronto para deploy na **Vercel** e uso no desktop e no celular, construído com **Next.js (App Router)**, **CSS puro / CSS Modules** (tema Dark Grafite + Roxo-Violeta) e **Supabase** (Postgres + Auth + Row Level Security).

---

## Principais Funcionalidades e Regras de Negócio

O sistema separa rigorosamente as visões para que faturas compartilhadas, benefícios e reservas nunca distorçam o seu saldo real:

1. **Resumo Geral — Quanto Eu Tenho (Dashboard `/`):**
   - **Disponível no Mês:** `Salário + Entradas Extras (Débito/Pix) − Contas da Casa − Minha Parte do Cartão − Saídas no Débito` (exibido também no cabeçalho ao lado do olhinho).
   - **Guardado (Caixinhas CDI):** soma automática das caixinhas com rendimento atualizado.
   - **Vale Alimentação (Separado):** saldo acumulado no mês.
   - **Total Livre + Guardado:** visão consolidada do disponível no mês + patrimônio em caixinhas.

2. **Meu Orçamento Real:**
   - `Salário do Mês − Contas da Casa − Apenas a MINHA parte no cartão de crédito = Saldo Real Livre` e `% do Salário Comprometido`.
   - Gastos de familiares e Vale Alimentação **nunca** entram aqui.

3. **Contas da Casa (`/contas`):**
   - CRUD completo com alternância de status (`Pendente` / `Pago`) em 1 clique e botão **"Duplicar contas fixas do mês anterior"** (com proteção anti-duplicação).

4. **Cartão de Crédito Compartilhado (`/cartao`):**
   - CRUD completo com **parcelamento automático** em `N` meses (`installment_group_id`) e opção de excluir apenas a parcela ou todo o parcelamento.
   - **Importação de fatura por CSV e OFX** com sugestão automática do mês da fatura (baseada no dia de fechamento), detecção de parcelas/categorias e proteção anti-duplicação ao reimportar.
   - **Divisão de compras entre pessoas** (igualitária ou com valores personalizados) tanto no lançamento quanto em compras já importadas/cadastradas.
   - **Confirmação de pagamento da minha parte:** marca as suas compras como pagas e cruza automaticamente as compras de familiares com o **Acerto Família**.

5. **Conta / Débito e Pix (`/debito`):**
   - Controle de saídas no débito/Pix e entradas extras, com **importação de extrato OFX e CSV** (Nubank e outros bancos) e proteção anti-duplicação.
   - **Classificação integrada com Contas da Casa:** permite marcar uma saída do débito como **1º cadastro em Contas da Casa (já Pago)** ou **dar baixa em uma conta já cadastrada**, evitando contagem dupla.

6. **Acerto Família (`/familia`):**
   - Consolida os gastos do cartão por familiar no mês, registra recebimentos parciais/totais via Pix e gera o **resumo formatado para WhatsApp** com a sua chave Pix.

7. **Vale Alimentação (`/va`):**
   - Controle separado com **rollover acumulado mês a mês** (`Saldo Anterior + Crédito Mensal − Gastos no VA`) e tabela de evolução anual.

8. **Caixinhas / Poupança (`/caixinhas`):**
   - Gestão de reservas com simulação de rendimento composto por dia útil (base 252 dias úteis) a **100% do CDI** (ou outro `%` configurado), opção de atualizar a taxa CDI via API do **Banco Central (BCB)** e acompanhamento de metas.

9. **Privacidade e Autenticação (`/login`, `/redefinir-senha` e `/configuracoes`):**
   - Autenticação com **Supabase Auth** (e-mail/senha, mostrar/ocultar senha, recuperação de senha e proteção contra cadastro duplicado).
   - **Modo privacidade ("olhinho"):** botão geral no cabeçalho e botão **independente nas Caixinhas** (persistido no banco de dados entre sessões e dispositivos).
   - Menu lateral retrátil no desktop (modo compacto apenas com ícones) e navegação otimizada para celular.

---

## Configuração Local

1. Instale as dependências:

```bash
npm install
```

2. Copie `.env.example` para `.env.local` e preencha com as credenciais do seu projeto Supabase:

```env
NEXT_PUBLIC_SUPABASE_URL=https://seu-projeto.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_sua_chave_aqui
```

3. Aplique o schema completo em `supabase/schema.sql` no SQL Editor do seu projeto Supabase (inclui tabelas, índices, triggers e políticas RLS).

4. Inicie o servidor de desenvolvimento:

```bash
npm run dev
```

Acesse `http://localhost:3000` (usuários não autenticados são redirecionados para `/login`).

---

## Testes e Validação

```bash
npm run test:calc   # Testa cálculos financeiros, rollover VA, CDI, CSV/OFX e anti-duplicação
npm run lint        # Verifica lint/ESLint
npm run build       # Build de produção Next.js
```

---

## Deploy na Vercel

1. Importe este repositório (`KarlaViscondi/K-Deck`) na Vercel.
2. Em **Settings → Environment Variables**, adicione:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
3. No painel do Supabase (**Authentication → URL Configuration**), adicione o domínio da Vercel em **Site URL** e **Redirect URLs** (`https://seu-app.vercel.app/**`).
4. Clique em **Deploy**.
