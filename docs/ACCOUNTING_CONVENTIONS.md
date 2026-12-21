# Accounting conventions

How money is recorded. This document, `src/domain/accounting/` and the tests in `src/__tests__/accounting/` describe the same rules; if they ever disagree, the tests are wrong or the code is, never silently both.

Decisions made by the product owner on 14 December 2026:
- **Deleting** a transaction reverses it **on the original date**.
- **Editing** a transaction **reverses it and posts a corrected entry**, linked to the original.

## 1. The ledger

- **Double entry.** Every financial event is a **journal entry** with two or more **lines**. Each line moves money into or out of one **ledger account**.
- **Money is integer paise.** Never a floating-point number, anywhere: storage, arithmetic or totals. Totals are summed exactly: BigInt in the app, 64-bit integers in SQLite. A total outside the safe range is an error, never a rounded number.
- **Sign convention.** A line's `amount_paise` is **positive for a debit** and **negative for a credit**. Every posted entry sums to **exactly zero**, so debits equal credits.

| Account type | Increases with | Balance shown as |
| --- | --- | --- |
| asset (bank, cash, receivable, investment, other) | debit | sum of lines |
| expense | debit | sum of lines |
| liability (credit card, payable, other) | credit | − sum of lines |
| income | credit | − sum of lines |
| equity (opening balances) | credit | − sum of lines |

So a card owing ₹2,000 has lines summing to −200000, and it is shown as ₹2,000 owed (`naturalBalance`).

## 2. What the database guarantees

These hold even if application code has a bug. Each one is tested by going around the services with raw SQL.

1. An entry is inserted as a **draft**, gets its lines, and is then **posted**. Posting is refused unless it has at least two lines and they sum to zero.
2. **Posted entries and their lines can never be updated or deleted.** Lines can only be added to drafts.
3. Amounts are non-zero integers within ±₹99,99,99,99,999.99.
4. A reversal can point only at a posted entry that is not itself a reversal, and each entry can be reversed at most once (`reverses_entry_id` is UNIQUE).
5. An account that has entries cannot change its type.
6. **Only posted entries count.** Drafts never affect a balance, a total or net worth. Phase 7's pending recurring transactions won't be posted until the person confirms them.

## 3. Corrections

| Action | What happens in the ledger |
| --- | --- |
| Delete | A `reversal` entry with every line negated, **dated on the original date**. That period then reads as if the mistake never happened. The original and the reversal stay, linked, and both are audited. |
| Edit | In one transaction, the original is reversed (as above) and the corrected entry is posted with `replaces_entry_id` pointing at the original. |
| Undo a delete | Not supported as an operation: a reversal cannot be reversed. Enter the transaction again. |

Every operation (post, reverse, edit) is a single database transaction. If any part fails, nothing is written (tested: a failed edit leaves the original posted and un-reversed).

## 4. Posting rules (MASTER_REQUIREMENTS §7)

Builders live in `src/domain/accounting/posting-rules.ts`. Amounts passed in are positive; the builder sets the signs.

| Transaction | Debit (+) | Credit (−) | Notes |
| --- | --- | --- | --- |
| Income ₹40,000 salary | Bank 40,000 | Income 40,000 | |
| Expense ₹500 food | Expense 500 | Bank or cash 500 | |
| Transfer ₹5,000 SBI → ICICI | ICICI 5,000 | SBI 5,000 | No income or expense |
| Card purchase ₹2,000 | Expense 2,000 | Card 2,000 | Expense recorded once; bank unchanged |
| Card payment ₹2,000 from SBI | Card 2,000 | SBI 2,000 | No new expense |
| Refund ₹300 | Bank (or card) 300 | Expense 300 | `related_entry_id` → the original expense where known |
| Lending ₹10,000 | Receivable 10,000 | Bank 10,000 | Not an expense |
| Repayment received ₹2,000 (+ ₹150 interest) | Bank 2,150 | Receivable 2,000; Interest income 150 | Principal is never income |
| Borrowing | Bank | Payable | Not income |
| Repayment made (+ interest) | Payable; Interest expense | Bank | Principal is never an expense |
| Shared bill ₹3,000, friend owes ₹1,000 | Expense 2,000; Receivable 1,000 | Bank or card 3,000 | The full outflow leaves the paying account |
| Opening balance | The account (signed) | Opening balances equity | Negative for an overdrawn or owed start |

Categories and subcategories are reporting labels on a transaction (Phase 4). They are **not** ledger accounts and never replace these entries (MASTER_REQUIREMENTS §17). UPI apps are payment methods; a UPI payment debits or credits the linked bank account, never a separate balance.

## 4a. From transactions to the ledger (Phase 4)

`TransactionService` turns each transaction into a journal entry with the rules above, and saves both in one database transaction.

- Income and expenses use the system ledger accounts `income:general` and `expense:general`. The **category is on the transaction record**, so reports group by it, and a category can be reassigned without touching the ledger.
- Each bank or cash account has its own asset ledger account. A shared expense creates (or reuses) a receivable ledger account per person.
- A **refund** must point at an active expense. It cannot exceed the person's own share minus what is already refunded. An expense with active refunds cannot be deleted, and its amount cannot go below what has been refunded.
- **Editing** a transaction replaces its journal entry and keeps the same transaction record. **Deleting** reverses the entry on its original date and marks the record `deleted`.
- **Archived accounts and turned-off categories or payment methods** are refused for new transactions. Old transactions keep them.

## 4b. Credit cards (Phase 5)

Product decisions made on 14 December 2026:
- **Statements** are created automatically when the statement day has passed, then reviewed.
- **The minimum due** is entered from the bank's statement; until then the app shows an estimate.
- **Cashback** is income.
- **EMI interest** comes from the plan's schedule and is posted when its statement is reviewed.

**What each card transaction does:**

| Transaction | Ledger | Effect |
| --- | --- | --- |
| Purchase on a card (an expense on a card account) | Dr Expense, Cr Card | The expense is recorded once; the liability grows; no bank change |
| Card payment, from bank or cash | Dr Card, Cr Bank | Not an expense |
| Card charge (fee, interest, late fee, GST, EMI interest) | Dr Expense, Cr Card | |
| Cashback | Dr Card, Cr Income | |
| Refund to a card | Dr Card, Cr Expense | |

The credit limit is never a ledger amount, so it is never counted as money or net worth.

**Statement figures (calculated, never stored):**
- **Owed** at a date: the card's natural ledger balance.
- **Total due** on a statement: owed on the statement date − EMI principal billed on later statements.
- **Paid**: card payments, plus refunds and cashback to the card, dated after the statement date (up to the next statement, or today).
- **Still due**: total due − paid, never below 0.
- **Unbilled**: owed now − EMI principal still to bill − still due.
- **Available credit**: limit − owed now (MASTER_REQUIREMENTS §10).
- **Minimum due**: the bank's figure once reviewed. Before that, an estimate: 5% of the non-EMI total, at least ₹200 (capped at the total), plus EMI due on the statement.
- **Overdue**: still due > 0 after the due date, on the latest statement.

**Cycles:** a statement closes at the end of its statement day; transactions dated on that day belong to it. A statement day past the end of a month uses the month's last day. The due date is the first due day after the statement date.

**EMI:**
- The purchase stays one expense.
- The plan only spreads the principal across statements: each instalment's principal is billed on its statement date.
- Interest and GST come from a reducing-balance schedule, computed with exact fractions; the last instalment absorbs rounding. They are posted as an `emi_interest` card charge when that statement is reviewed.
- A plan can't be removed once any of its interest has been posted.

**Review:** in one transaction, the review posts the bank's extra charges and the EMI interest (dated on the statement date) and records the minimum due. That due can't exceed the total.

## 4c. Investments, loans given and assets (Phase 6)

Product decisions (14 December 2026), in the owner's words where they set a rule:

- **Two kinds of value.** Stocks and mutual funds (including gold and silver ETFs and funds, "paper" metal) are valued at the latest price you enter. Physical gold and silver jewellery, deposits, PPF, EPF, loans given and other assets are counted at what was paid or deposited: "Gold or silver jewellary are not calculate on current market price rate" because they are kept, sold only in an emergency.
- **Jewellery cost** = rate per gram × weight + making charges + GST, all part of the asset. The form suggests the total; the amount actually paid is what counts.
- **No estimated value** is recorded for jewellery or other assets. This deliberately overrides the optional "current estimated value" in MASTER_REQUIREMENTS §11; the owner chose not to record it.
- **Selling part of a holding:** you enter the profit or loss from your broker's contract note ("i will manually enter what i have made profit"). The app uses no FIFO or average-cost rule. Cost removed = amount received − profit. Selling everything (or selling any at-cost asset) works the profit out as amount received − remaining cost, and closes the holding.
- **IPO blocked money** stays in the bank balance and net worth, shown as blocked. Nothing posts until allotment, so it is never counted twice. Allotment posts one purchase from that bank account (shares × price); the rest stays marked blocked until the refund is marked received.
- **Interest** on deposits, PPF and EPF counts as income when credited; dividends count as income when received.

| Action | Debit | Credit |
| --- | --- | --- |
| Buy, instalment, contribution, lend | holding | bank or cash |
| Already held (opening) | holding | opening balance equity |
| EPF salary contribution | holding | income (chosen category) |
| Interest credited into the holding | holding | `income:investment` |
| Interest or dividend paid out | bank or cash | `income:investment` |
| Sell | bank or cash (amount); `income:investment-gains` takes the profit (or gives the loss) | holding (cost removed) |
| Withdraw, mature, repaid | bank or cash | holding (never more than its balance; at 0 it closes) |
| Charges | expense (chosen category) | bank or cash |
| Friend settles a split | bank or cash | shared-expense receivable |

Realised gains are kept apart from ordinary income: `periodTotals` returns them as `gains`, so monthly income and spending stay about everyday money.

**Net worth** = the ledger's net worth (holdings at cost) + the unrealised gain on stocks and funds at their latest price. Historical net worth uses cost only until price history is used in reports (Phase 8).

Deleting an investment event reverses it on its own date, like any transaction. It is refused if it would leave negative units or a negative balance (delete later events first), and it reopens a holding it had closed. Investment and settlement rows are changed from their investment or person page, never from the transaction form.

## 4d. Budgets and recurring entries (Phase 7)

**Budget spending** for a month is calculated from active transactions dated in that month whose category is an expense category (product decision, 14 December 2026):

| Transaction | Counts as |
| --- | --- |
| Expense from a bank, cash or card | its amount (a card purchase counts when made, not when the bill is paid) |
| Shared expense | the person's own share only (bill − what others owe) |
| Card charge (fee, interest, GST) | its amount, in its category |
| Investment charge filed under an expense category | its amount |
| Refund | minus its amount, in the month the refund is dated, in the original's category |
| Deleted transactions, income, transfers, card bill payments | nothing |

A category budget includes its subcategories; a subcategory budget only its own. The overall budget counts all of it. The total equals the ledger's expense total for the month (tested). Each budget's warning and overspend are notified once; changing its amount or warning level re-arms both.

**Recurring entries** are not transactions until confirmed. Pending entries have no journal entry, so they never change balances, income, expenses, net worth or budgets (§13). Confirming posts an ordinary transaction (the rule's template, or the person's edited version) dated on the entry's due date, using the same posting rules as any other transaction. Skipping posts nothing.

## 4e. Reports and net worth history (Phase 8)

Decisions of 14 December 2026:

- **Savings** = income − expenses for the period. **Savings %** = savings ÷ income, shown only when there was income. Income is salary, interest, dividends and cashback (ledger income, excluding `income:investment-gains`). Realised gains are reported beside it and never counted in income or savings. Transfers, card bill payments, investment purchases, sales and withdrawals are not income or expenses.
- **Expenses** in reports use the budget rule (§4d): what the person bears. The category, account and payment-method breakdowns all add up to the ledger's expense total (tested).
- **Balance sheet at a date** = bank + cash + investments and assets + money owed to you + other assets − (cards owed + other liabilities). Investments are each holding's ledger balance at that date; stocks and funds instead use units at that date × the latest price entered on or before it. Physical metal, deposits, PPF/EPF, loans given and other assets stay at cost. It always equals the net worth NetWorthService reports (tested).
- **Net worth history** uses each month's last day (today for the current month), recalculated from the ledger every time. No snapshot table is stored: MASTER_REQUIREMENTS §17 lists `monthly_snapshots` in an initial logical model only, and a calculated history can never drift from the ledger. If reports become slow years from now, a cache can be added without changing any figure.
- **Never counted:** credit limits (available credit is limit − owed, shown separately), pending recurring entries, and IPO blocked money as a holding (it stays inside the bank balance until allotment).

## 4f. Money borrowed, and rules added in the Phase 10 review

**Loans you owe** (LoanService):

| Event | Debit | Credit | Effect |
| --- | --- | --- | --- |
| Borrow ₹1,00,000 into SBI | SBI 1,00,000 | Loan payable 1,00,000 | Not income; net worth unchanged |
| Repay ₹40,000 principal | Loan payable 40,000 | SBI 40,000 | Not an expense |
| Pay ₹1,000 interest | Expense 1,000 (its category) | SBI 1,000 | An expense: counts in totals and budgets |

A repayment can't exceed what is still owed, or be dated before the latest event of the loan. Borrowed money can't be deleted while a later repayment relies on it. The balance sheet shows "Loans you owe" separately from credit cards.

**Rules added after the calculation review** (each has a regression test in `src/__tests__/accounting/review-fixes.test.ts`):
- A card purchase converted to an EMI plan can't be deleted, nor its amount, date, card or type changed, until the plan is deleted. Otherwise the plan would keep subtracting unbilled principal from statements.
- A refund always carries its expense's current category: editing the expense's category moves its refunds too.
- No investment event may be dated before the holding was opened. Otherwise it would vanish from past balance sheets.
- A sale or withdrawal can't be dated before the holding's latest event, so its checks against units and cost are right for its date. Money paid in can't be deleted while a later sale or withdrawal relies on it.
- An IPO application marked "Not yet blocked" (status `applied`) is no longer shown as blocked money.

## 4g. Money you lent (December 2026)

A loan you gave is an investment of type `loan_given` with its own receivable account (§4c), managed from Wealth › Lent by LendingService.

| Event | Debit | Credit | Effect |
| --- | --- | --- | --- |
| Lend ₹1,00,000 from SBI | Loan receivable 1,00,000 | SBI 1,00,000 | Not an expense; net worth unchanged |
| Lent before using the app | Loan receivable | Opening balances | No account moves |
| Receive ₹40,000 principal | SBI 40,000 | Loan receivable 40,000 | Not income |
| Receive ₹2,000 interest | SBI 2,000 | Investment income (its category) | Income, when received |

- **Interest terms** (none, a fixed amount, simple or compound at a rate a month or a year) only drive the figures shown. The interest the terms give up to today is an **estimate** (`domain/lending/interest.ts`): simple interest accrues daily on the principal still owed; compound adds unpaid interest to the balance each month from the first lending date; a monthly rate is spread as rate × 12 ÷ 365 a day. Interest received pays the newest accrued interest first. The estimate is never posted: interest becomes income only when it is recorded as received.
- **Fixed amount:** the interest is the agreed total minus the amount lent, whatever the dates.
- **To come back** = principal still owed + interest due (earned − received, never below zero).
- A repayment records interest and principal together, interest first. The principal can't exceed what is still owed; when the principal is all back, the loan closes. Lending more on a closed loan reopens it.
- Each person's card also shows what they owe from shared expenses (their person receivable). That money is kept apart from loans and settled separately.

## 4h. Spending only what is there (December 2026)

Owner's decision: no account may spend more than it holds. AccountingService checks every posting, edit and delete with `BalanceGuard` (src/services/balance-guard.ts) inside the same database transaction, so a refused change saves nothing.

- **Bank, cash, money lent, investments and other assets** never go below zero. **A credit card** never owes more than its credit limit.
- The check covers the change's own date **and every later day**. Back-dated spending is refused if later spending already relies on the money.
- **Deleting** or **reducing** income, a transfer in or a card payment is refused if later spending relies on it. The message says to delete or change the later spending first.
- **Opening balances are facts** and are never refused (an account can start overdrawn, or a card above its limit).
- An account that is already short (from data saved before this rule, or an overdrawn opening balance) can still receive money and reduce its spending. It refuses only changes that make the shortfall worse.
- The refusal is a `BalanceError`, which names the account and the shortfall. Example: "Not enough money in Example SBI. Only ₹20,000 is available; this is ₹500 more."
- **IPO blocked money** is not yet subtracted from what a bank account can spend.

## 4i. EMI plans (December 2026)

Owner's decisions: spending is counted **as it is paid**, and **card EMI stays with the card** (§4b).

| Event | Ledger | Plan |
| --- | --- | --- |
| Create a ₹60,000 purchase, ₹10,000 down, 10 × ₹5,000 | Down payment: Dr Expense (the plan's category) 10,000, Cr source 10,000 | Still to pay +₹50,000 |
| Confirm an instalment | Dr Expense 5,000, Cr the plan's source (bank, cash, or card) | Still to pay −5,000; instalment paid |
| Extra payment towards the principal | Dr Expense, Cr source | Unpaid future instalments replaced by the lender's revised schedule; still to pay = the new schedule's total |
| Bounce or late charges, foreclosure charges | Dr Expense (charges category), Cr source, each separately | The instalment stays unpaid on its date |
| Close early | Settlement: Dr Expense, Cr source; charges separately | Unpaid instalments closed; still to pay 0 |

- **Nothing is recorded because a date passed.** An instalment is recorded only when the person confirms it, in full, from the plan's fixed source, as one expense in one database transaction. A second confirmation is refused, and a failure (including not enough money, §4h) marks nothing paid. There are no partial instalments.
- **Never double counted:** the full price is never an expense. Only the down payment and the money actually paid count. A plan paid from a card adds each confirmed instalment to the card; paying the card bill later is a card payment, not another expense.
- **Net worth** subtracts "EMI still to pay" (the unpaid instalments) as its own liability line. Net worth therefore falls by the whole cost on the purchase day, each payment leaves it unchanged, and an early settlement below the remaining instalments raises it by the difference. Past dates use the plan's activity (`outstanding_delta_paise`).
- **The lender's terms are kept as entered.** The form shows the financed amount, total EMI, total cost and the difference, and warns when they don't add up, but never changes the EMI or tenure. The app never works out a revised schedule or a settlement. The person enters the ones the lender gives.
- **Dates:** monthly on the pay day, or the month's last day when it is shorter. A rescheduled instalment keeps its original date; nothing else moves, and a bounced or overdue instalment is never moved to next month.
- **Undo:** a payment recorded by mistake can be undone from the plan. Its expense is reversed on its date and the activity keeps a record. A plan can be deleted only while nothing has been paid on it, together with its down payment; otherwise it is closed early.
- **Card EMI** (a card purchase converted to EMI) is created from the card and billed on its statements as in §4b. The EMI tab lists it, and its principal is already in the card's balance.

## 5. Derived figures

All figures come from `AccountBalanceService`, which reads the ledger. No figure is stored separately or calculated in a component.

- **Account balance** (optionally as of a date): `naturalBalance(type, Σ posted lines)`.
- **Period income and expenses:** the natural balances of income and expense accounts for entries dated within the period, inclusive.
- **Net worth** = Σ asset balances − Σ liability balances (MASTER_REQUIREMENTS §16). Credit limits are not ledger amounts, so they can never be counted. Drafts are excluded.
- **Trial balance:** Σ of every posted line, which is always 0 (tested).

## 6. Dates

`entry_date` is a calendar date (`YYYY-MM-DD`) with no time or time zone; it is the date the person says the transaction happened. `created_at` and `posted_at` are UTC timestamps of when it was recorded.

## 7. Still to come

| Phase | Adds |
| --- | --- |
