import { INVESTMENT_TYPE_LABEL, TYPE_LABEL, transactionTitle } from '@/components/finance/labels';
import { monthName } from '@/domain/budgets/budget';
import type { MonthReport } from '@/services/report-service';
import type { TransactionRecord } from '@/services/transaction-service';

/**
 * The tables an exported monthly report contains, as label/amount rows (amounts in paise). PDF and
 * Excel draw the same rows, so both formats always agree with each other and with the screen.
 */
export interface ReportTable {
  title: string;
  columns: string[];
  /** Text cells, or amounts in paise (number). */
  rows: (string | number | null)[][];
}

export function reportTables(r: MonthReport): ReportTable[] {
  const t: ReportTable[] = [];
  t.push({
    title: 'Summary',
    columns: ['', 'Amount'],
    rows: [
      ['Income', r.summary.income],
      ['Expenses', r.summary.expenses],
      ['Savings', r.summary.savings],
      [
        'Savings percentage',
        r.summary.savingsPercent === null ? 'No income' : `${String(r.summary.savingsPercent)}%`,
      ],
      ['Realised gains (not in income)', r.summary.gains],
    ],
  });
  t.push({
    title: 'Spending by category',
    columns: ['Category', 'Amount'],
    rows: r.expenseCategories.flatMap((c) => [
      [c.name, c.amount],
      ...c.children.map((s) => [`   ${s.name}`, s.amount]),
    ]),
  });
  t.push({
    title: 'Income by category',
    columns: ['Category', 'Amount'],
    rows: r.incomeCategories.flatMap((c) => [
      [c.name, c.amount],
      ...c.children.map((s) => [`   ${s.name}`, s.amount]),
    ]),
  });
  t.push({
    title: 'Spending by account',
    columns: ['Account', 'Amount'],
    rows: r.byAccount.map((a) => [a.name, a.amount]),
  });
  t.push({
    title: 'Spending by payment method',
    columns: ['Payment method', 'Amount'],
    rows: r.byMethod.map((m) => [m.name, m.amount]),
  });
  t.push({
    title: 'Account balances',
    columns: ['Account', 'Balance'],
    rows: r.accounts.map((a) => [a.kind === 'credit_card' ? `${a.name} (owed)` : a.name, a.balance]),
  });
  if (r.cards.length > 0) {
    t.push({
      title: 'Credit cards',
      columns: ['Card', 'Statement total', 'Due date', 'Still due', 'Paid this month', 'Owed now'],
      rows: r.cards.map((c) => {
        const s = c.statements.at(-1);
        return [
          c.name,
          s ? s.totalDue : null,
          s ? s.statement.dueDate : '',
          s ? s.remaining : null,
          c.payments,
          c.owed,
        ];
      }),
    });
  }
  if (r.investments.holdings.length > 0) {
    t.push({
      title: 'Investment portfolio',
      columns: ['Holding', 'Type', 'Cost', 'Value'],
      rows: r.investments.holdings.map((h) => [h.name, INVESTMENT_TYPE_LABEL[h.type], h.book, h.value]),
    });
    t.push({
      title: 'Investment returns',
      columns: ['', 'Amount'],
      rows: [
        ['Interest and dividends this month', r.investments.income],
        ['Realised gains this month', r.investments.realized],
        ['Unrealised gain at month end', r.investments.unrealized],
      ],
    });
  }
  if (r.loans.length > 0) {
    t.push({
      title: 'Loans given',
      columns: ['Loan', 'Lent', 'Repaid', 'Interest', 'Outstanding'],
      rows: r.loans.map((l) => [
        l.person ? `${l.name} (${l.person})` : l.name,
        l.lent,
        l.repaid,
        l.interest,
        l.outstanding,
      ]),
    });
  }
  t.push({
    title: 'Assets and liabilities',
    columns: ['', 'Amount'],
    rows: [
      ['Bank accounts', r.sheet.bank],
      ['Cash', r.sheet.cash],
      ['Investments and assets', r.sheet.investmentsTotal],
      ['Owed to you', r.sheet.receivables],
      ...(r.sheet.otherAssets !== 0 ? [['Other assets', r.sheet.otherAssets]] : []),
      ['Total assets', r.sheet.assets],
      ['Credit cards owed', r.sheet.cardsOwed],
      ...(r.sheet.loansOwed !== 0 ? [['Loans you owe', r.sheet.loansOwed]] : []),
      ...(r.sheet.emiOwed !== 0 ? [['EMI still to pay', r.sheet.emiOwed]] : []),
      ...(r.sheet.otherLiabilities !== 0 ? [['Other liabilities', r.sheet.otherLiabilities]] : []),
      ['Total liabilities', r.sheet.liabilities],
      ['Net worth', r.sheet.netWorth],
    ],
  });
  const budgetLines = [...(r.budgets.overall ? [r.budgets.overall] : []), ...r.budgets.categories];
  if (budgetLines.length > 0) {
    t.push({
      title: 'Budget performance',
      columns: ['Budget', 'Budget amount', 'Spent', 'Left', 'Used'],
      rows: budgetLines.map((l) => [
        l.name,
        l.status.budget,
        l.status.spent,
        l.status.remaining,
        `${String(l.status.percent)}%`,
      ]),
    });
  }
  return t;
}

export function reportTitle(r: MonthReport): string {
  return `Monthly report: ${monthName(r.month)}`;
}

export function transactionColumns(): string[] {
  return [
    'Date',
    'Type',
    'Title',
    'Category',
    'Account',
    'To account',
    'Payment method',
    'Amount (₹)',
    'Description',
    'Merchant',
    'Notes',
  ];
}

/** One export row per transaction. The Type column says which way the money moved. */
export function transactionRow(t: TransactionRecord): (string | number | null)[] {
  const category = t.categoryName
    ? t.categoryParentName
      ? `${t.categoryParentName} › ${t.categoryName}`
      : t.categoryName
    : null;
  return [
    t.date,
    TYPE_LABEL[t.type],
    transactionTitle(t),
    category,
    t.accountName,
    t.toAccountName,
    t.paymentMethodName,
    t.amount,
    t.description,
    t.merchant,
    t.notes,
  ];
}
