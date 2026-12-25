import { parseMoneyInput, roundMoney } from './formatters';
import { addMonths } from './months';
import { CARD_CATEGORIES, type CardExpenseType, type DebitTxType } from './types';

export interface ParsedStatementItem {
  tempId: string;
  purchase_date: string; // YYYY-MM-DD
  description: string;
  category: string;
  amount: number;
  installment_current: number;
  installment_total: number;
  expense_type: CardExpenseType;
  isCreditOrPayment: boolean;
  selected: boolean;
}

export interface StatementParseResult {
  format: 'csv' | 'ofx';
  items: ParsedStatementItem[];
  warnings: string[];
}

function stripAccents(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function normalizeDateToIso(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;

  // YYYY-MM-DD
  const isoMatch = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // DD/MM/YYYY ou DD/MM/YY
  const brMatch = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (brMatch) {
    const [, d, m, yRaw] = brMatch;
    const y = yRaw.length === 2 ? `20${yRaw}` : yRaw;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // OFX: YYYYMMDD...
  const ofxMatch = value.match(/^(\d{4})(\d{2})(\d{2})/);
  if (ofxMatch) {
    const [, y, m, d] = ofxMatch;
    return `${y}-${m}-${d}`;
  }

  return null;
}

export function extractInstallmentFromDescription(description: string): {
  current: number;
  total: number;
} {
  const match =
    description.match(/(?:parc(?:ela)?\.?\s*|\()(\d{1,2})\s*\/\s*(\d{1,2})\)?/i) ??
    description.match(/\b(\d{1,2})\/(\d{1,2})\b/);

  if (!match) return { current: 1, total: 1 };

  const current = Number(match[1]);
  const total = Number(match[2]);
  if (
    Number.isInteger(current) &&
    Number.isInteger(total) &&
    current >= 1 &&
    total >= current &&
    total <= 60
  ) {
    return { current, total };
  }
  return { current: 1, total: 1 };
}

export function guessCardCategory(description: string, rawCategory?: string): string {
  if (rawCategory) {
    const cleanRaw = stripAccents(rawCategory);
    const directMatch = CARD_CATEGORIES.find((c) => stripAccents(c) === cleanRaw);
    if (directMatch) return directMatch;
    if (cleanRaw.includes('restaurante') || cleanRaw.includes('alimenta')) return 'Alimentação';
    if (cleanRaw.includes('transporte')) return 'Transporte';
    if (cleanRaw.includes('saude') || cleanRaw.includes('farmacia')) return 'Saúde / Farmácia';
    if (cleanRaw.includes('casa')) return 'Casa';
    if (cleanRaw.includes('lazer')) return 'Lazer';
    if (cleanRaw.includes('eletronico')) return 'Eletrônicos';
    if (cleanRaw.includes('vestuario') || cleanRaw.includes('roupa')) return 'Vestuário';
    if (cleanRaw.includes('servico') || cleanRaw.includes('assinatura')) return 'Assinaturas';
  }

  const text = stripAccents(description);
  if (/uber|99app|99pop|cabify|posto|shell|ipiranga|petrobras|estacionamento|sem parar|veloe/.test(text)) {
    return 'Transporte';
  }
  if (/ifood|rappi|ze delivery|restaurante|lanchonete|padaria|pizzaria|burger|mcdonald|starbucks|cafe|mercado|supermercado|assai|carrefour|pao de acucar|atacadao/.test(text)) {
    return 'Alimentação';
  }
  if (/netflix|spotify|amazon prime|disney|hbo|max|youtube|icloud|apple\.com|google|chatgpt|openai|adobe|microsoft/.test(text)) {
    return 'Assinaturas';
  }
  if (/drogasil|droga raia|pague menos|drogaria|farmacia|clinica|hospital|laboratorio|odonto/.test(text)) {
    return 'Saúde / Farmácia';
  }
  if (/cinema|ingresso|sympla|steam|playstation|xbox|nintendo|show|viagem|hotel|airbnb/.test(text)) {
    return 'Lazer';
  }
  if (/renner|riachuelo|cea|c&a|zara|shein|nike|adidas|centauro|netshoes/.test(text)) {
    return 'Vestuário';
  }
  if (/leroy|telhanorte|cobasi|petz|tok stok|magazine|magalu|casas bahia/.test(text)) {
    return 'Casa';
  }
  if (/kabum|pichau|terabyte|apple store|samsung|fast shop/.test(text)) {
    return 'Eletrônicos';
  }
  if (/amazon|mercado livre|mercadolivre|shopee|aliexpress/.test(text)) {
    return 'Compras';
  }
  return 'Outros';
}

function isLikelyInvoicePayment(description: string): boolean {
  const text = stripAccents(description);
  return (
    text.includes('pagamento recebido') ||
    text.includes('pagamento de fatura') ||
    text.includes('pagamento fatura') ||
    text.includes('pagto fatura') ||
    text.includes('debito automatico fatura') ||
    text.startsWith('pagamento efetuado')
  );
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function detectCsvDelimiter(headerLine: string): string {
  const semicolons = (headerLine.match(/;/g) ?? []).length;
  const commas = (headerLine.match(/,/g) ?? []).length;
  const tabs = (headerLine.match(/\t/g) ?? []).length;
  if (tabs > semicolons && tabs > commas) return '\t';
  return semicolons >= commas && semicolons > 0 ? ';' : ',';
}

export function parseCsvStatement(rawContent: string): StatementParseResult {
  const content = rawContent.replace(/^\uFEFF/, '').trim();
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      format: 'csv',
      items: [],
      warnings: ['O arquivo CSV precisa ter cabeçalho e ao menos uma linha de lançamento.'],
    };
  }

  const delimiter = detectCsvDelimiter(lines[0]);
  const headers = splitCsvLine(lines[0], delimiter).map(stripAccents);

  const dateIdx = headers.findIndex((h) =>
    ['data', 'date', 'dt', 'data compra', 'data da compra', 'lancamento', 'data_compra'].includes(h) ||
    h.startsWith('data')
  );
  const descIdx = headers.findIndex((h) =>
    ['descricao', 'title', 'estabelecimento', 'historico', 'nome', 'memo', 'description', 'lancamento'].includes(h) ||
    h.includes('descri') ||
    h.includes('estabelec')
  );
  const amountIdx = headers.findIndex((h) =>
    ['valor', 'amount', 'valor (r$)', 'valor r$', 'vlr', 'quantia', 'value'].includes(h) ||
    h.startsWith('valor')
  );
  const catIdx = headers.findIndex((h) => ['categoria', 'category'].includes(h));

  if (dateIdx === -1 || descIdx === -1 || amountIdx === -1) {
    return {
      format: 'csv',
      items: [],
      warnings: [
        'Não foi possível identificar as colunas obrigatórias (Data, Descrição e Valor) no cabeçalho do CSV.',
      ],
    };
  }

  const rawRows: Array<{
    date: string;
    description: string;
    rawCategory?: string;
    signedAmount: number;
  }> = [];
  const warnings: string[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i], delimiter);
    const isoDate = normalizeDateToIso(cols[dateIdx] ?? '');
    const description = (cols[descIdx] ?? '').trim();
    const signedAmount = parseMoneyInput(cols[amountIdx]);

    if (!isoDate || !description || !Number.isFinite(signedAmount) || signedAmount === 0) {
      continue;
    }

    rawRows.push({
      date: isoDate,
      description,
      rawCategory: catIdx !== -1 ? cols[catIdx] : undefined,
      signedAmount,
    });
  }

  // Em faturas de cartão: se a maioria dos valores for negativa (padrão Itaú/OFX),
  // negativos são compras e positivos são pagamentos/estornos.
  const negCount = rawRows.filter((r) => r.signedAmount < 0).length;
  const posCount = rawRows.filter((r) => r.signedAmount > 0).length;
  const negativeMeansPurchase = negCount > posCount;

  const items: ParsedStatementItem[] = rawRows.map((row, idx) => {
    const isSignCredit = negativeMeansPurchase ? row.signedAmount > 0 : row.signedAmount < 0;
    const isCreditOrPayment = isSignCredit || isLikelyInvoicePayment(row.description);
    const { current, total } = extractInstallmentFromDescription(row.description);

    return {
      tempId: `csv-${idx}-${row.date}`,
      purchase_date: row.date,
      description: row.description,
      category: guessCardCategory(row.description, row.rawCategory),
      amount: roundMoney(Math.abs(row.signedAmount)),
      installment_current: current,
      installment_total: total,
      expense_type: 'variable',
      isCreditOrPayment,
      selected: !isCreditOrPayment,
    };
  });

  if (items.length === 0) {
    warnings.push('Nenhuma transação válida foi encontrada no arquivo CSV.');
  }

  return { format: 'csv', items, warnings };
}

function extractOfxTag(block: string, tagName: string): string {
  const xmlRegex = new RegExp(`<${tagName}>([\\s\\S]*?)</${tagName}>`, 'i');
  const xmlMatch = block.match(xmlRegex);
  if (xmlMatch) return xmlMatch[1].trim();

  const sgmlRegex = new RegExp(`<${tagName}>([^<\\r\\n]+)`, 'i');
  const sgmlMatch = block.match(sgmlRegex);
  return sgmlMatch ? sgmlMatch[1].trim() : '';
}

export function parseOfxStatement(rawContent: string): StatementParseResult {
  const blocks = rawContent.match(/<STMTTRN>[\s\S]*?(?:<\/STMTTRN>|(?=<STMTTRN>|<\/BANKTRANLIST>))/gi);
  if (!blocks || blocks.length === 0) {
    return {
      format: 'ofx',
      items: [],
      warnings: ['Nenhuma transação (<STMTTRN>) encontrada no arquivo OFX.'],
    };
  }

  const rawRows: Array<{
    date: string;
    description: string;
    signedAmount: number;
    trnType: string;
  }> = [];

  for (const block of blocks) {
    const dtPosted = extractOfxTag(block, 'DTPOSTED');
    const trnAmt = extractOfxTag(block, 'TRNAMT');
    const memo = extractOfxTag(block, 'MEMO');
    const name = extractOfxTag(block, 'NAME');
    const trnType = extractOfxTag(block, 'TRNTYPE').toUpperCase();

    const isoDate = normalizeDateToIso(dtPosted);
    const description = (memo || name).replace(/\s+/g, ' ').trim();
    const signedAmount = parseMoneyInput(trnAmt);

    if (!isoDate || !description || !Number.isFinite(signedAmount) || signedAmount === 0) {
      continue;
    }

    rawRows.push({ date: isoDate, description, signedAmount, trnType });
  }

  const negCount = rawRows.filter((r) => r.signedAmount < 0).length;
  const posCount = rawRows.filter((r) => r.signedAmount > 0).length;
  const negativeMeansPurchase = negCount >= posCount;

  const items: ParsedStatementItem[] = rawRows.map((row, idx) => {
    const isSignCredit = negativeMeansPurchase ? row.signedAmount > 0 : row.signedAmount < 0;
    const isCreditOrPayment =
      isSignCredit ||
      row.trnType === 'CREDIT' ||
      isLikelyInvoicePayment(row.description);
    const { current, total } = extractInstallmentFromDescription(row.description);

    return {
      tempId: `ofx-${idx}-${row.date}`,
      purchase_date: row.date,
      description: row.description,
      category: guessCardCategory(row.description),
      amount: roundMoney(Math.abs(row.signedAmount)),
      installment_current: current,
      installment_total: total,
      expense_type: 'variable',
      isCreditOrPayment,
      selected: !isCreditOrPayment,
    };
  });

  return {
    format: 'ofx',
    items,
    warnings: items.length === 0 ? ['Nenhuma transação válida encontrada no arquivo OFX.'] : [],
  };
}

export function parseStatementFileContent(
  fileName: string,
  content: string
): StatementParseResult {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.ofx') || lower.endsWith('.qfx') || /<OFX>/i.test(content)) {
    return parseOfxStatement(content);
  }
  return parseCsvStatement(content);
}

/**
 * Sugere o mês da fatura (YYYY-MM) com base na maior data de compra do arquivo
 * e no dia de fechamento do cartão configurado pelo usuário.
 * Ex.: fechamento dia 4, compra em 28/11 -> fatura de 12/2026; compra em 03/12 -> fatura de 12/2026.
 */
export function suggestInvoiceMonth(
  purchaseDates: string[],
  closingDay: number
): string | null {
  const validDates = purchaseDates
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  if (validDates.length === 0) return null;

  const latest = validDates[validDates.length - 1];
  const monthRef = latest.slice(0, 7);
  const day = Number(latest.slice(8, 10));

  if (day >= closingDay) {
    return addMonths(monthRef, 1);
  }
  return monthRef;
}

export interface ParsedBankItem {
  tempId: string;
  transaction_date: string; // YYYY-MM-DD
  description: string;
  category: string;
  tx_type: DebitTxType;
  amount: number;
  isInternalOrCardBill: boolean;
  selected: boolean;
}

export interface BankParseResult {
  format: 'csv' | 'ofx';
  items: ParsedBankItem[];
  warnings: string[];
}

function guessDebitCategory(description: string, txType: DebitTxType): string {
  if (txType === 'income') {
    const text = stripAccents(description);
    if (/salario|pagamento|folha|proventos/.test(text)) return 'Salário / Entrada';
    return 'Pix / Transferência';
  }
  const text = stripAccents(description);
  if (/pix|transferencia|ted|doc/.test(text)) return 'Pix / Transferência';
  if (/luz|energia|agua|aluguel|condominio|internet|vivo|claro|tim/.test(text)) {
    return 'Casa / Contas';
  }
  const guessed = guessCardCategory(description);
  if (
    guessed === 'Alimentação' ||
    guessed === 'Transporte' ||
    guessed === 'Saúde / Farmácia' ||
    guessed === 'Lazer' ||
    guessed === 'Compras'
  ) {
    return guessed;
  }
  return 'Outros';
}

function isLikelyInternalOrCardPayment(description: string): boolean {
  const text = stripAccents(description);
  return (
    text.includes('pagamento de fatura') ||
    text.includes('pagamento fatura') ||
    text.includes('pagto fatura') ||
    text.includes('fatura cartao') ||
    text.includes('aplicacao rdb') ||
    text.includes('resgate rdb') ||
    text.includes('guardar dinheiro') ||
    text.includes('caixinha')
  );
}

/**
 * Parser específico para extratos de Conta Corrente / Débito (OFX ou CSV do Nubank e outros bancos).
 * Valores negativos = Saída (expense); Valores positivos = Entrada (income).
 */
export function parseBankStatementFileContent(
  fileName: string,
  content: string
): BankParseResult {
  const lower = fileName.toLowerCase();
  const isOfx = lower.endsWith('.ofx') || lower.endsWith('.qfx') || /<OFX>/i.test(content);

  if (isOfx) {
    const blocks = content.match(
      /<STMTTRN>[\s\S]*?(?:<\/STMTTRN>|(?=<STMTTRN>|<\/BANKTRANLIST>))/gi
    );
    if (!blocks || blocks.length === 0) {
      return {
        format: 'ofx',
        items: [],
        warnings: ['Nenhuma transação (<STMTTRN>) encontrada no arquivo OFX.'],
      };
    }

    const items: ParsedBankItem[] = [];
    blocks.forEach((block, idx) => {
      const dtPosted = extractOfxTag(block, 'DTPOSTED');
      const trnAmt = extractOfxTag(block, 'TRNAMT');
      const memo = extractOfxTag(block, 'MEMO');
      const name = extractOfxTag(block, 'NAME');

      const isoDate = normalizeDateToIso(dtPosted);
      const description = (memo || name).replace(/\s+/g, ' ').trim();
      const signedAmount = parseMoneyInput(trnAmt);

      if (!isoDate || !description || !Number.isFinite(signedAmount) || signedAmount === 0) {
        return;
      }

      const txType: DebitTxType = signedAmount < 0 ? 'expense' : 'income';
      const isInternalOrCardBill = isLikelyInternalOrCardPayment(description);

      items.push({
        tempId: `bank-ofx-${idx}-${isoDate}`,
        transaction_date: isoDate,
        description,
        category: guessDebitCategory(description, txType),
        tx_type: txType,
        amount: roundMoney(Math.abs(signedAmount)),
        isInternalOrCardBill,
        // Por padrão seleciona apenas saídas que não sejam pagamento de fatura/caixinha
        selected: txType === 'expense' && !isInternalOrCardBill,
      });
    });

    return {
      format: 'ofx',
      items,
      warnings: items.length === 0 ? ['Nenhuma movimentação válida encontrada no OFX.'] : [],
    };
  }

  // Fallback CSV de conta corrente (ex.: Nubank Conta CSV: Data,Valor,Identificador,Descrição)
  const clean = content.replace(/^\uFEFF/, '').trim();
  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      format: 'csv',
      items: [],
      warnings: ['O arquivo CSV precisa ter cabeçalho e ao menos uma linha.'],
    };
  }

  const delimiter = detectCsvDelimiter(lines[0]);
  const headers = splitCsvLine(lines[0], delimiter).map(stripAccents);
  const dateIdx = headers.findIndex((h) => h.startsWith('data') || h === 'date');
  const descIdx = headers.findIndex(
    (h) => h.includes('descri') || h === 'title' || h === 'historico' || h === 'nome'
  );
  const amountIdx = headers.findIndex((h) => h.startsWith('valor') || h === 'amount');

  if (dateIdx === -1 || descIdx === -1 || amountIdx === -1) {
    return {
      format: 'csv',
      items: [],
      warnings: [
        'Não foi possível identificar as colunas Data, Descrição e Valor no CSV da conta.',
      ],
    };
  }

  const items: ParsedBankItem[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i], delimiter);
    const isoDate = normalizeDateToIso(cols[dateIdx] ?? '');
    const description = (cols[descIdx] ?? '').trim();
    const signedAmount = parseMoneyInput(cols[amountIdx]);

    if (!isoDate || !description || !Number.isFinite(signedAmount) || signedAmount === 0) {
      continue;
    }

    const txType: DebitTxType = signedAmount < 0 ? 'expense' : 'income';
    const isInternalOrCardBill = isLikelyInternalOrCardPayment(description);

    items.push({
      tempId: `bank-csv-${i}-${isoDate}`,
      transaction_date: isoDate,
      description,
      category: guessDebitCategory(description, txType),
      tx_type: txType,
      amount: roundMoney(Math.abs(signedAmount)),
      isInternalOrCardBill,
      selected: txType === 'expense' && !isInternalOrCardBill,
    });
  }

  return {
    format: 'csv',
    items,
    warnings: items.length === 0 ? ['Nenhuma movimentação válida encontrada no CSV.'] : [],
  };
}

export function normalizeImportKeyText(value: string): string {
  return stripAccents(value).replace(/\s+/g, ' ');
}

export function buildCardImportFingerprint(params: {
  purchase_date: string;
  description: string;
  amount: number;
  installment_current: number;
  installment_total: number;
}): string {
  const isInstallment = params.installment_total > 1;
  return [
    isInstallment ? 'parcel' : params.purchase_date.slice(0, 10),
    normalizeImportKeyText(stripInstallmentSuffix(params.description)),
    roundMoney(params.amount).toFixed(2),
    `${params.installment_current}/${params.installment_total}`,
  ].join('|');
}

export function buildDebitImportFingerprint(params: {
  transaction_date: string;
  tx_type: DebitTxType;
  description: string;
  amount: number;
}): string {
  return [
    params.transaction_date.slice(0, 10),
    params.tx_type,
    normalizeImportKeyText(params.description),
    roundMoney(params.amount).toFixed(2),
  ].join('|');
}

/**
 * Filtra itens de importação usando contagem (multiset) contra registros já existentes.
 * Permite duas compras idênticas no mesmo dia na 1ª importação, mas ignora ambas na reimportação.
 */
export function filterNewImportItems<T>(
  incoming: T[],
  getFingerprint: (item: T) => string,
  existingFingerprints: string[],
  isAlreadySplitDuplicate?: (item: T) => boolean
): { toInsert: T[]; skippedCount: number } {
  const remainingExisting = new Map<string, number>();
  for (const fp of existingFingerprints) {
    remainingExisting.set(fp, (remainingExisting.get(fp) ?? 0) + 1);
  }

  const toInsert: T[] = [];
  let skippedCount = 0;

  for (const item of incoming) {
    const fp = getFingerprint(item);
    const count = remainingExisting.get(fp) ?? 0;
    if (count > 0) {
      remainingExisting.set(fp, count - 1);
      skippedCount += 1;
      continue;
    }

    if (isAlreadySplitDuplicate && isAlreadySplitDuplicate(item)) {
      skippedCount += 1;
      continue;
    }

    toInsert.push(item);
  }

  return { toInsert, skippedCount };
}

export interface CardOwnerHint {
  key: string;
  baseKey: string;
  owner_type: 'self' | 'family';
  family_member_id: string | null;
  expense_type: CardExpenseType;
  category: string;
}

export function stripInstallmentSuffix(description: string): string {
  return description
    .replace(/(?:\s*[-–—]?\s*(?:parcela\s*)?\d{1,2}\s*(?:\/|de)\s*\d{1,2}\s*)$/i, '')
    .trim();
}

export function buildCardOwnerHintKey(description: string, installmentTotal: number): string {
  const base = normalizeImportKeyText(stripInstallmentSuffix(description));
  const total = installmentTotal > 1 ? installmentTotal : 1;
  return `${base}|${total}`;
}

export function findCardOwnerHint(
  description: string,
  installmentTotal: number,
  hints: CardOwnerHint[]
): CardOwnerHint | null {
  if (!description || hints.length === 0) return null;
  const base = normalizeImportKeyText(stripInstallmentSuffix(description));
  if (!base) return null;

  const exactKey = `${base}|${installmentTotal > 1 ? installmentTotal : 1}`;
  const exact = hints.find((h) => h.key === exactKey);
  if (exact) return exact;

  return hints.find((h) => h.baseKey === base) ?? null;
}
