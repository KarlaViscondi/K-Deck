import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateRealBudget,
  calculateInvoiceCashflow,
  calculateFamilySettlement,
  calculateVaMonth,
  buildWhatsAppSummary,
  calculateDailyCdiRate,
  calculateSavingsBoxSummary,
  resolveMonthlyIncome,
} from '../calculations';
import { clampDayToMonth, addMonths } from '../months';
import { splitAmountEqually, recalculateSplitAmounts } from '../formatters';
import {
  parseStatementFileContent,
  suggestInvoiceMonth,
  parseBankStatementFileContent,
  buildDebitImportFingerprint,
  buildCardImportFingerprint,
  filterNewImportItems,
  buildCardOwnerHintKey,
  findCardOwnerHint,
  stripInstallmentSuffix,
} from '../statement-import';
import {
  calculateShoppingTotals,
  detectShoppingSection,
  normalizeShoppingName,
} from '../shopping';
import {
  extractPricesFromOcrText,
  searchShoppingSuggestions,
} from '../shopping-catalog';
import type {
  CreditCardExpense,
  FamilyMember,
  FamilyPayment,
  HouseholdBill,
} from '../types';

const mae: FamilyMember = {
  id: 'fam-mae',
  user_id: 'u1',
  name: 'Mãe',
  color: '#f472b6',
  is_active: true,
  is_sample: false,
};

const irmaoInativo: FamilyMember = {
  id: 'fam-irmao',
  user_id: 'u1',
  name: 'Irmão',
  color: '#818cf8',
  is_active: false,
  is_sample: false,
};

const bills: HouseholdBill[] = [
  {
    id: 'b1',
    user_id: 'u1',
    month_ref: '2026-12',
    due_date: '2026-12-05',
    description: 'Aluguel',
    category: 'Moradia',
    bill_type: 'fixed',
    amount: 1500,
    status: 'paid',
    is_sample: false,
  },
  {
    id: 'b2',
    user_id: 'u1',
    month_ref: '2026-12',
    due_date: '2026-12-15',
    description: 'Luz',
    category: 'Energia',
    bill_type: 'variable',
    amount: 200,
    status: 'pending',
    is_sample: false,
  },
];

const cardExpenses: CreditCardExpense[] = [
  {
    id: 'c1',
    user_id: 'u1',
    purchase_date: '2026-12-02',
    invoice_month: '2026-12',
    description: 'Streaming',
    category: 'Assinaturas',
    owner_type: 'self',
    family_member_id: null,
    expense_type: 'fixed_card',
    installment_group_id: null,
    installment_current: 1,
    installment_total: 1,
    amount: 100,
    is_sample: false,
  },
  {
    id: 'c2',
    user_id: 'u1',
    purchase_date: '2026-12-04',
    invoice_month: '2026-12',
    description: 'Jantar',
    category: 'Alimentação',
    owner_type: 'self',
    family_member_id: null,
    expense_type: 'variable',
    installment_group_id: null,
    installment_current: 1,
    installment_total: 1,
    amount: 200,
    is_sample: false,
  },
  // Compra alta da família (fatura total excede salário, mas não deve afetar Orçamento Real)
  {
    id: 'c3',
    user_id: 'u1',
    purchase_date: '2026-12-05',
    invoice_month: '2026-12',
    description: 'Geladeira',
    category: 'Casa',
    owner_type: 'family',
    family_member_id: mae.id,
    expense_type: 'third_party',
    installment_group_id: 'grp-1',
    installment_current: 1,
    installment_total: 3,
    amount: 4500,
    is_sample: false,
  },
  {
    id: 'c4',
    user_id: 'u1',
    purchase_date: '2026-12-06',
    invoice_month: '2026-12',
    description: 'Farmácia',
    category: 'Saúde',
    owner_type: 'family',
    family_member_id: irmaoInativo.id,
    expense_type: 'third_party',
    installment_group_id: null,
    installment_current: 1,
    installment_total: 1,
    amount: 300,
    is_sample: false,
  },
];

test('1. Meu Orçamento Real isola rigorosamente gastos da família', () => {
  const budget = calculateRealBudget(4000, bills, cardExpenses);
  assert.equal(budget.householdTotal, 1700);
  assert.equal(budget.myCardTotal, 300); // Apenas c1 (100) + c2 (200)
  assert.equal(budget.totalMyExpenses, 2000);
  assert.equal(budget.freeBalance, 2000);
  assert.equal(budget.committedPercent, 50);
  assert.equal(budget.status, 'positive');
});

test('2. Fluxo de Caixa da Fatura separa Minha Parte, Família, Recebido e Status', () => {
  const partialPayments: FamilyPayment[] = [
    {
      id: 'p1',
      user_id: 'u1',
      family_member_id: mae.id,
      invoice_month: '2026-12',
      payment_date: '2026-12-10',
      amount: 2000,
      notes: 'Parcial',
      is_sample: false,
    },
  ];

  const waiting = calculateInvoiceCashflow(cardExpenses, partialPayments, [mae, irmaoInativo]);
  assert.equal(waiting.invoiceTotal, 5100);
  assert.equal(waiting.myPart, 300);
  assert.equal(waiting.familyPart, 4800);
  assert.equal(waiting.familyReceived, 2000);
  assert.equal(waiting.familyPending, 2800);
  assert.equal(waiting.status, 'waiting_family');
  assert.equal(waiting.statusLabel, 'Aguardando família');

  const fullPayments: FamilyPayment[] = [
    ...partialPayments,
    {
      id: 'p2',
      user_id: 'u1',
      family_member_id: mae.id,
      invoice_month: '2026-12',
      payment_date: '2026-12-12',
      amount: 2500,
      notes: 'Restante',
      is_sample: false,
    },
    {
      id: 'p3',
      user_id: 'u1',
      family_member_id: irmaoInativo.id,
      invoice_month: '2026-12',
      payment_date: '2026-12-12',
      amount: 300,
      notes: 'Integral',
      is_sample: false,
    },
  ];

  const ready = calculateInvoiceCashflow(cardExpenses, fullPayments, [mae, irmaoInativo]);
  assert.equal(ready.familyPending, 0);
  assert.equal(ready.status, 'ready');
  assert.equal(ready.statusLabel, 'Pronta para pagar');
  assert.equal(ready.overallStatus, 'family_paid_waiting_me');

  // Usuário confirmou que pagou sua parte, mas família ainda está pendente
  const myPaidWaitingFamily = calculateInvoiceCashflow(
    cardExpenses,
    partialPayments,
    [mae, irmaoInativo],
    '#38bdf8',
    true,
    '2026-12-15'
  );
  assert.equal(myPaidWaitingFamily.myPartPaid, true);
  assert.equal(myPaidWaitingFamily.myPartRemaining, 0);
  assert.equal(myPaidWaitingFamily.familyPending, 2800);
  assert.equal(myPaidWaitingFamily.overallStatus, 'my_part_paid_waiting_family');

  // Usuário confirmou sua parte e toda a família quitou
  const settled = calculateInvoiceCashflow(
    cardExpenses,
    fullPayments,
    [mae, irmaoInativo],
    '#38bdf8',
    true,
    '2026-12-15'
  );
  assert.equal(settled.totalRemainingToClose, 0);
  assert.equal(settled.overallStatus, 'settled');
  assert.equal(settled.overallStatusLabel, 'Fatura quitada');
});

test('3. Acerto Família preserva familiar inativo que tem histórico no mês', () => {
  const settlements = calculateFamilySettlement([mae, irmaoInativo], cardExpenses, []);
  assert.equal(settlements.length, 2);
  assert.equal(settlements[1].member.id, irmaoInativo.id);
  assert.equal(settlements[1].status, 'pending');

  const noHistory = calculateFamilySettlement([mae, irmaoInativo], [], []);
  assert.equal(noHistory.length, 1); // Apenas o ativo aparece quando não há histórico
  assert.equal(noHistory[0].status, 'none');
});

test('4. VA rollover acumula saldo entre meses e trata mês anterior ao início com saldo 0', () => {
  const settings = {
    monthly_va_credit: 800,
    va_initial_balance: 200,
    va_start_month: '2026-11',
  };

  const vaExpenses = [
    { month_ref: '2026-11', amount: 650 }, // 200 + 800 - 650 = 350
    { month_ref: '2026-12', amount: 500 }, // 350 + 800 - 500 = 650
    { month_ref: '2027-01', amount: 1500 }, // 650 + 800 - 1500 = -50 (excedido)
  ];

  const before = calculateVaMonth(settings, vaExpenses, '2026-10');
  assert.equal(before.isBeforeStart, true);
  assert.equal(before.previousBalance, 0);
  assert.equal(before.monthlyCredit, 0);
  assert.equal(before.finalBalance, 0);

  const nov = calculateVaMonth(settings, vaExpenses, '2026-11');
  assert.equal(nov.previousBalance, 200);
  assert.equal(nov.totalAvailable, 1000);
  assert.equal(nov.finalBalance, 350);

  const dez = calculateVaMonth(settings, vaExpenses, '2026-12');
  assert.equal(dez.previousBalance, 350);
  assert.equal(dez.finalBalance, 650);

  const jan = calculateVaMonth(settings, vaExpenses, '2027-01');
  assert.equal(jan.previousBalance, 650);
  assert.equal(jan.finalBalance, -50);
  assert.equal(jan.status, 'exceeded');
});

test('5. Helpers de mês e resumo WhatsApp funcionam corretamente', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(clampDayToMonth('2026-02', 31), '2026-02-28');

  const msg = buildWhatsAppSummary({
    memberName: 'Mãe',
    monthRef: '2026-12',
    expenses: [cardExpenses[2]],
    totalSpent: 4500,
    totalPaid: 2000,
    pendingBalance: 2500,
    pixKey: 'minha-chave@pix.com',
  });
  assert.ok(msg.includes('Geladeira (1/3)'));
  assert.ok(msg.includes('minha-chave@pix.com'));
});

test('6. Importação de fatura CSV (Nubank e padrão BR ;) detecta parcelas, categorias e pagamentos', () => {
  const nubankCsv = [
    'date,category,title,amount',
    '2026-12-02,transporte,Uber *Trip,34.90',
    '2026-12-05,casa,Loja Exemplo 2/6,199.90',
    '2026-12-10,pagamentos,Pagamento recebido,-1500.00',
  ].join('\n');

  const resNubank = parseStatementFileContent('fatura_nubank.csv', nubankCsv);
  assert.equal(resNubank.format, 'csv');
  assert.equal(resNubank.items.length, 3);
  assert.equal(resNubank.items[0].category, 'Transporte');
  assert.equal(resNubank.items[0].selected, true);
  assert.equal(resNubank.items[1].installment_current, 2);
  assert.equal(resNubank.items[1].installment_total, 6);
  assert.equal(resNubank.items[2].isCreditOrPayment, true);
  assert.equal(resNubank.items[2].selected, false);

  const brCsv = [
    'Data;Descrição;Valor',
    '05/12/2026;IFOOD *RESTAURANTE;R$ 85,50',
    '07/12/2026;Drogasil Farmacia;120,00',
  ].join('\n');

  const resBr = parseStatementFileContent('fatura_itau.csv', brCsv);
  assert.equal(resBr.items.length, 2);
  assert.equal(resBr.items[0].purchase_date, '2026-12-05');
  assert.equal(resBr.items[0].amount, 85.5);
  assert.equal(resBr.items[0].category, 'Alimentação');
  assert.equal(resBr.items[1].category, 'Saúde / Farmácia');
});

test('7. Importação de fatura OFX extrai compras, parcelas e ignora pagamento por padrão', () => {
  const ofxContent = `
OFXHEADER:100
<OFX>
<CREDITCARDMSGSRSV1>
<CCSTMTTRNRS>
<CCSTMTRS>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261204120000[-3:BRT]
<TRNAMT>-79.90
<MEMO>NETFLIX.COM
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261206120000[-3:BRT]
<TRNAMT>-250.00
<MEMO>MAGAZINE LUIZA PARC 03/10
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261208120000[-3:BRT]
<TRNAMT>1200.00
<MEMO>PAGAMENTO FATURA
</STMTTRN>
</BANKTRANLIST>
</CCSTMTRS>
</CCSTMTTRNRS>
</CREDITCARDMSGSRSV1>
</OFX>`;

  const resOfx = parseStatementFileContent('extrato.ofx', ofxContent);
  assert.equal(resOfx.format, 'ofx');
  assert.equal(resOfx.items.length, 3);
  assert.equal(resOfx.items[0].purchase_date, '2026-12-04');
  assert.equal(resOfx.items[0].amount, 79.9);
  assert.equal(resOfx.items[0].category, 'Assinaturas');
  assert.equal(resOfx.items[1].installment_current, 3);
  assert.equal(resOfx.items[1].installment_total, 10);
  assert.equal(resOfx.items[2].isCreditOrPayment, true);
  assert.equal(resOfx.items[2].selected, false);
});

test('8. Divisão igualitária de compra fecha centavos exatos', () => {
  const parts300 = splitAmountEqually(300, 3);
  assert.deepEqual(parts300, [100, 100, 100]);

  const parts100 = splitAmountEqually(100, 3);
  assert.deepEqual(parts100, [33.34, 33.33, 33.33]);
});

test('9. Caixinha 100% CDI calcula rendimento composto por dia útil e meta', () => {
  const daily = calculateDailyCdiRate(14.15, 100);
  assert.ok(daily > 0.0005 && daily < 0.0006);

  const box = {
    id: 'box-1',
    user_id: 'u1',
    name: 'Reserva de Emergência',
    institution: 'Nubank',
    cdi_percentage: 100,
    target_amount: 10000,
    color: '#10b981',
    is_sample: false,
  };

  const txs = [
    {
      id: 'tx-1',
      user_id: 'u1',
      box_id: 'box-1',
      transaction_date: '2026-11-02', // segunda-feira
      tx_type: 'deposit' as const,
      amount: 5000,
      notes: 'Saldo inicial',
      is_sample: false,
    },
    {
      id: 'tx-2',
      user_id: 'u1',
      box_id: 'box-1',
      transaction_date: '2026-12-01',
      tx_type: 'deposit' as const,
      amount: 1000,
      notes: 'Aporte mensal',
      is_sample: false,
    },
  ];

  const summary = calculateSavingsBoxSummary(box, txs, 14.15, '2026-12-12');
  assert.equal(summary.netInvested, 6000);
  assert.ok(summary.currentBalance > 6000);
  assert.ok(summary.accumulatedYield > 50);
  assert.ok(summary.projectedMonthlyYield > 50);
  assert.ok(summary.targetProgressPercent !== null && summary.targetProgressPercent > 60);
});

test('10. Sugestão automática de mês da fatura e parser OFX de conta/débito Nubank', () => {
  // Fechamento dia 4: compras antes do dia 4 ficam no próprio mês; do dia 4 em diante vão para o mês seguinte
  assert.equal(suggestInvoiceMonth(['2026-11-10', '2026-12-03'], 4), '2026-12');
  assert.equal(suggestInvoiceMonth(['2026-11-04'], 4), '2026-12');
  assert.equal(suggestInvoiceMonth(['2026-11-10', '2026-11-28'], 4), '2026-12');
  assert.equal(suggestInvoiceMonth(['2026-12-04', '2026-12-10'], 4), '2027-01');

  const nubankContaOfx = `
OFXHEADER:100
<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261205120000[-3:BRT]
<TRNAMT>-45.90
<MEMO>Compra no debito - Padaria Central
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261206120000[-3:BRT]
<TRNAMT>-1200.00
<MEMO>Pagamento de fatura
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261207120000[-3:BRT]
<TRNAMT>500.00
<MEMO>Transferencia recebida pelo Pix
</STMTTRN>
</BANKTRANLIST>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

  const res = parseBankStatementFileContent('nubank_conta.ofx', nubankContaOfx);
  assert.equal(res.format, 'ofx');
  assert.equal(res.items.length, 3);
  assert.equal(res.items[0].tx_type, 'expense');
  assert.equal(res.items[0].selected, true);
  assert.equal(res.items[1].isInternalOrCardBill, true);
  assert.equal(res.items[1].selected, false);
  assert.equal(res.items[2].tx_type, 'income');
  assert.equal(res.items[2].selected, false);
});

test('11. Deduplicação na reimportação preserva compras repetidas no mesmo dia e ignora já existentes', () => {
  const day10Uber = {
    transaction_date: '2026-12-10',
    tx_type: 'expense' as const,
    description: 'Uber *Trip',
    amount: 25,
  };
  const day20Padaria = {
    transaction_date: '2026-12-20',
    tx_type: 'expense' as const,
    description: 'Padaria Central',
    amount: 18.5,
  };

  // 1ª importação: 2 corridas de Uber de R$ 25 no mesmo dia -> ambas entram
  const first = filterNewImportItems(
    [day10Uber, day10Uber],
    buildDebitImportFingerprint,
    []
  );
  assert.equal(first.toInsert.length, 2);
  assert.equal(first.skippedCount, 0);

  // 2ª importação no fim do mês: mesmo arquivo + 1 padaria nova -> 2 Uber ignorados, 1 padaria entra
  const existing = first.toInsert.map(buildDebitImportFingerprint);
  const second = filterNewImportItems(
    [day10Uber, day10Uber, day20Padaria],
    buildDebitImportFingerprint,
    existing
  );
  assert.equal(second.toInsert.length, 1);
  assert.equal(second.toInsert[0].description, 'Padaria Central');
  assert.equal(second.skippedCount, 2);
});

test('12. Recálculo automático na divisão redistribui o restante entre os campos ainda não editados', () => {
  const keys = ['self', 'mae', 'irmao'];
  const step1 = recalculateSplitAmounts({
    totalAmount: 320,
    orderedCheckedKeys: keys,
    currentAmounts: { self: '106,67', mae: '106,67', irmao: '106,66' },
    editedKey: 'self',
    editedText: '100',
    manualKeys: new Set(),
  });
  assert.equal(step1.nextAmounts.mae, '110,00');
  assert.equal(step1.nextAmounts.irmao, '110,00');

  const step2 = recalculateSplitAmounts({
    totalAmount: 320,
    orderedCheckedKeys: keys,
    currentAmounts: step1.nextAmounts,
    editedKey: 'mae',
    editedText: '120',
    manualKeys: step1.nextManualKeys,
  });
  assert.equal(step2.nextAmounts.self, '100');
  assert.equal(step2.nextAmounts.mae, '120');
  assert.equal(step2.nextAmounts.irmao, '100,00');
});

test('13. Caixinha não considera depósitos posteriores à data de referência do mês', () => {
  const box = {
    id: 'box-1',
    user_id: 'u1',
    name: 'Poupança',
    institution: 'Nubank',
    cdi_percentage: 100,
    target_amount: null,
    color: '#10b981',
    is_sample: false,
  };
  const decDeposit = [
    {
      id: 'tx-dec',
      user_id: 'u1',
      box_id: 'box-1',
      transaction_date: '2026-12-12',
      tx_type: 'deposit' as const,
      amount: 1919.18,
      notes: '',
      is_sample: false,
    },
  ];

  const novSummary = calculateSavingsBoxSummary(box, decDeposit, 14.15, '2026-11-30');
  assert.equal(novSummary.netInvested, 0);
  assert.equal(novSummary.currentBalance, 0);
});

test('14. Nova compra própria não desfaz pagamento de compras já pagas na fatura', () => {
  const paidExpense = {
    ...cardExpenses[0],
    is_paid: true,
    paid_date: '2026-12-04',
  };
  const secondPaidExpense = {
    ...cardExpenses[1],
    is_paid: true,
    paid_date: '2026-12-04',
  };
  const newUnpaidExpense = {
    ...cardExpenses[0],
    id: 'cc-new',
    description: 'Compra nova 12/12',
    amount: 50,
    is_paid: false,
    paid_date: null,
  };

  const cashflow = calculateInvoiceCashflow(
    [paidExpense, secondPaidExpense, newUnpaidExpense, cardExpenses[2]],
    [
      {
        id: 'fp-1',
        user_id: 'u1',
        family_member_id: mae.id,
        invoice_month: '2026-12',
        payment_date: '2026-12-10',
        amount: 4500,
        notes: 'Pix',
        is_sample: false,
      },
    ],
    [mae],
    '#38bdf8',
    true,
    '2026-12-04'
  );

  assert.equal(cashflow.myPartPaidAmount, 300);
  assert.equal(cashflow.myPartRemaining, 50);
  assert.equal(cashflow.myPartPaid, false);
  assert.equal(cashflow.paidDate, '2026-12-04');
  assert.equal(cashflow.overallStatusLabel, 'Parcial · Novas compras a pagar');
});

test('15. Lista de mercado auto-categoriza seções sem acento e calcula totais do carrinho', () => {
  assert.equal(normalizeShoppingName('  Pão  Francês '), 'pao frances');
  assert.equal(detectShoppingSection('Maçã Fuji'), 'Hortifruti');
  assert.equal(detectShoppingSection('Peito de Frango'), 'Açougue');
  assert.equal(detectShoppingSection('Detergente Ypê'), 'Limpeza');
  assert.equal(detectShoppingSection('Pão de Forma'), 'Padaria');
  assert.equal(detectShoppingSection('Produto Misterioso XYZ'), 'Outros');

  const totals = calculateShoppingTotals([
    {
      id: '1',
      user_id: 'u1',
      name: 'Arroz',
      section: 'Mercearia',
      quantity: 2,
      unit: 'pct',
      unit_price: 25.5,
      is_checked: true,
      notes: '',
    },
    {
      id: '2',
      user_id: 'u1',
      name: 'Detergente',
      section: 'Limpeza',
      quantity: 3,
      unit: 'un',
      unit_price: 2.5,
      is_checked: false,
      notes: '',
    },
  ]);

  assert.equal(totals.totalItems, 2);
  assert.equal(totals.checkedCount, 1);
  assert.equal(totals.cartTotal, 51);
  assert.equal(totals.listTotal, 58.5);
});

test('16. Autocomplete do mercado e extração de preços por OCR funcionam corretamente', () => {
  const suggestions = searchShoppingSuggestions('lei', [
    {
      id: 'f1',
      user_id: 'u1',
      name: 'Leite Integral Piracanjuba',
      normalized_name: 'leite integral piracanjuba',
      section: 'Laticínios',
      default_unit: 'L',
      last_price: 5.49,
      times_bought: 4,
    },
  ]);
  assert.ok(suggestions.length >= 2);
  assert.equal(suggestions[0].name, 'Leite Integral Piracanjuba');
  assert.equal(suggestions[0].lastPrice, 5.49);

  const ocrPrices = extractPricesFromOcrText('OFERTA R$ 12,99 UN  ATACADO 10.49  COD 789123456');
  assert.deepEqual(ocrPrices, [12.99, 10.49]);
});

test('17. Histórico de reajustes aplica novo VA e novo Salário apenas a partir do mês de vigência', () => {
  const base = {
    monthly_salary: 2299.32,
    monthly_va_credit: 600,
    va_initial_balance: 0,
    va_start_month: '2026-11',
  };
  const overrides = [
    {
      effective_month: '2026-12',
      monthly_salary: null,
      monthly_va_credit: 800,
    },
    {
      effective_month: '2027-01',
      monthly_salary: 2600,
      monthly_va_credit: null,
    },
  ];

  assert.deepEqual(resolveMonthlyIncome(base, overrides, '2026-11'), {
    salary: 2299.32,
    vaCredit: 600,
  });
  assert.deepEqual(resolveMonthlyIncome(base, overrides, '2026-12'), {
    salary: 2299.32,
    vaCredit: 800,
  });
  assert.deepEqual(resolveMonthlyIncome(base, overrides, '2027-01'), {
    salary: 2600,
    vaCredit: 800,
  });

  const novVa = calculateVaMonth(base, [{ month_ref: '2026-11', amount: 500 }], '2026-11', overrides);
  assert.equal(novVa.monthlyCredit, 600);
  assert.equal(novVa.finalBalance, 100);

  const dezVa = calculateVaMonth(base, [{ month_ref: '2026-11', amount: 500 }], '2026-12', overrides);
  assert.equal(dezVa.previousBalance, 100);
  assert.equal(dezVa.monthlyCredit, 800);
  assert.equal(dezVa.finalBalance, 900);
});

test('18. Reconhecimento automático de responsável associa próximas parcelas ao mesmo familiar', () => {
  const hint = {
    key: buildCardOwnerHintKey('Mercado Livre 2/12', 12),
    baseKey: 'mercado livre',
    owner_type: 'family' as const,
    family_member_id: mae.id,
    expense_type: 'third_party' as const,
    category: 'Compras',
  };

  assert.equal(stripInstallmentSuffix('Mercado Livre 3/12'), 'Mercado Livre');
  const matched = findCardOwnerHint('Mercado Livre 3/12', 12, [hint]);
  assert.ok(matched);
  assert.equal(matched.family_member_id, mae.id);
});

test('19. Deduplicação ignora sufixo "- Parcela X/Y" ao comparar com histórico', () => {
  const fpOld = buildCardImportFingerprint({
    purchase_date: '2026-11-04',
    description: 'Oticas Montanini',
    amount: 75,
    installment_current: 2,
    installment_total: 10,
  });
  const fpNew = buildCardImportFingerprint({
    purchase_date: '2026-11-04',
    description: 'Oticas Montanini - Parcela 2/10',
    amount: 75,
    installment_current: 2,
    installment_total: 10,
  });
  assert.equal(fpOld, fpNew);
});

test('20. Deduplicação de parcelas reconhece mesma parcela mesmo quando Nubank carimba nova data de fechamento', () => {
  const fpGenerated = buildCardImportFingerprint({
    purchase_date: '2026-11-04',
    description: 'Oticas Montanini',
    amount: 75,
    installment_current: 3,
    installment_total: 10,
  });
  const fpOfxNextMonth = buildCardImportFingerprint({
    purchase_date: '2026-12-04',
    description: 'Oticas Montanini - Parcela 3/10',
    amount: 75,
    installment_current: 3,
    installment_total: 10,
  });
  assert.equal(fpGenerated, fpOfxNextMonth);
});
