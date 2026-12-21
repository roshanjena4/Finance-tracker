# UI DESIGN GUIDELINES

Status: **Design foundation approved** (14 December 2026). Sections 13 to 25 record the decisions. Feature screens are not designed yet.

Artefacts:
- `src/styles/tokens.css` is the single source of truth for every colour, face, size, space, radius, duration and layer.
- `docs/design/base.css` holds the shared base rules.
- `docs/design/foundation.html` with `foundation.css` is a living specimen of every token, component, state and the shell, in light and dark. Open it to see the system; it is not a feature screen.

## 1. Purpose

This document defines the visual design system and UI/UX implementation standards for the Personal Finance Manager application.

The authoritative functional and business requirements are maintained in:
`docs/MASTER_REQUIREMENTS.md`

The design system below was established with the Hallmark design skill (app scope, theme Dusk). Later UI work must reuse it rather than introduce new patterns.

## 2. Design Philosophy

Create a premium, modern, trustworthy and professional personal finance application.

The interface should feel like a carefully designed financial product rather than a generic admin dashboard or template.

Priorities:

- Simplicity over visual complexity.
- Clarity over decoration.
- Consistency across all screens.
- Easy access to important financial information.
- Minimal unnecessary interactions.
- Excellent readability on mobile devices.
- Fast and smooth user experience.

Avoid:
- Generic AI-generated dashboard layouts.
- Excessive gradients and shadows.
- Unnecessary animations.
- Too many colors competing for attention.
- Excessive cards and nested containers.
- Inconsistent spacing and typography.
- Decorative elements that reduce usability.

## 3. Platform and Responsive Design

- Android-first design.
- Optimize primarily for mobile portrait screens.
- Support different Android screen sizes and densities.
- Ensure touch-friendly interactive elements.
- Respect device safe areas and system navigation.
- Support keyboard visibility and scrolling in forms.
- Handle smaller screens without horizontal overflow.
- Maintain responsive layouts for larger screens where applicable.

Breakpoints (decided):
- **Under 600dp**: the phone layout, which is the primary target.
- **600dp and wider**: a navigation rail replaces the bottom bar, lists cap at 640px, forms at 560px, and screen padding grows from 16 to 24.
- Layouts are checked at 360 × 640, 393 × 851 and 412 × 915 in portrait, and at 600dp+ for tablets and foldables.

## 4. Design System Creation

Completed: see sections 13 to 18 for the colour system, typography, spacing and layout, elevation and radii.

## 5. Component Design System

Completed: see section 17. Before creating a new component, check whether an existing one can be extended. Avoid unnecessary abstraction.

## 6. Navigation and Interaction

- Design intuitive navigation for a finance application.
- Keep frequently used actions easy to access.
- Maintain consistent navigation behavior.
- Provide clear visual feedback for selected navigation items.
- Prevent accidental destructive actions.
- Use confirmation dialogs where appropriate.
- Ensure forms have clear validation messages.
- Prevent duplicate submissions.
- Preserve user-entered form data when validation fails.

The concrete decisions are in sections 19 and 20.

## 7. Financial Data Presentation

Financial information must be easy to understand.

Follow these principles:

- Display currency consistently in INR (₹).
- Clearly distinguish income, expenses, savings and investments.
- Use consistent visual treatment for positive and negative values.
- Display large numbers in readable formats.
- Use charts only when they provide meaningful insights.
- Include appropriate labels and legends.
- Never rely on color alone to communicate financial information.
- Avoid misleading chart scales and visualizations.

The concrete rules are in section 16 (amounts) and section 21 (charts).

## 8. Screen States

Every screen must consider:

- Initial loading state
- Empty state
- Populated state
- Error state
- Validation state
- Success feedback
- Offline state where relevant

Do not build only the ideal populated screen.

Because the app is fully offline, there is no network "offline" state for financial data. The only offline-relevant moments are user-chosen export destinations, such as a Google Drive folder through the document picker; treat their failures as error states.

## 9. Accessibility

- Maintain sufficient color contrast.
- Use readable text sizes.
- Provide meaningful labels for controls.
- Support screen readers.
- Ensure touch targets are appropriately sized.
- Do not communicate important information through color alone.

Decided minimums:
- Body text contrast at least 4.5:1, targeting 7:1.
- Icons, focus rings and field edges at least 3:1, in both modes (verified, see section 22).
- Body text at least 16px.
- Touch targets at least 48 × 48dp.
- Every icon-only button has an `aria-label`.
- Amounts are read out in full, e.g. "minus five hundred rupees".
- The design respects the system font scale up to 200%, so rows grow and never clip.
- `prefers-reduced-motion` stops all non-essential motion.

## 10. Design Workflow

Before implementing individual screens:

1. Read MASTER_REQUIREMENTS.md.
2. Review the complete feature requirements.
3. Establish the application's visual direction. **(Done: this document.)**
4. Define design tokens and reusable components. **(Done: tokens.css and section 17.)**
5. Create the initial application shell and navigation. **(Designed: section 19. Built in Phase 1.)**
6. Implement the first screen using the established design system.
7. Validate the design on different Android screen sizes.

After implementing each screen:

- Review consistency with the design system.
- Check responsiveness.
- Check interaction behavior.
- Check accessibility.
- Verify all required screen states.

## 11. Design System Evolution

The design system will evolve as the application develops.

- Update this document when design decisions change.
- Keep design tokens centralized.
- Avoid screen-specific styling when a reusable pattern exists.
- Do not introduce a new visual pattern without a clear reason.
- Refactor inconsistent UI patterns when discovered.
- Preserve consistency across all modules.

## 12. Priority Rules

When design and functionality conflict:

1. Security requirements take priority.
2. Business requirements take priority.
3. Data integrity takes priority.
4. Accessibility and usability must be maintained.
5. Visual aesthetics must never compromise functionality.

MASTER_REQUIREMENTS.md remains the authoritative source for application functionality and business rules.

---

# FINALIZED DESIGN DECISIONS

## 13. Visual Identity: "Dusk"

**Character:** calm, exact, unhurried. The app feels like money at the calm end of the day, never a neon trading screen or a wall of tiles.

- **Quiet headings, loud figures.** Titles use Display 500 at modest sizes, and amounts carry the hierarchy.
- **Two signal colours, each with one job.** Periwinkle means *act, selected, done*. Apricot means *owed, due, waiting, not yet settled*. Every other colour has a single narrow meaning (section 14).
- **Surfaces are flat.** Slate in dark mode, warm bone in light mode, separated by hairlines and lightness steps instead of shadows.
- **The signature was the ledger tally** (Assets, Liabilities, a heavy rule, Net worth). It still heads Net worth history. **On the dashboard it became a net worth card (December 2026, owner's request after the first device test):** net worth large, with Assets and Liabilities as two tiles beneath, and the apricot *owed strip* directly under it, naming the next thing due. This month's income, expenses and savings are cards too. Every card is a link to its records, and every figure still comes from ReportService.
- **Voice:** plain and specific. Say what happened, what is owed and what to do next, as in "Example Card bill due in 4 days", "₹420 left" or "Over by ₹600". No exclamation marks, no "Oops", no jargon.

**Never:** gradients (apart from the glass rule in section 18), glow, a card inside a card, emoji as icons, red for an ordinary expense, all-caps or letter-spaced labels, a coloured dot as the only status signal, middle-dot-joined meta text (use a comma or a second line).

## 14. Colour System

Values are OKLCH and live only in `src/styles/tokens.css`. Components reference tokens by role and never use a literal colour.

### 14.1 Semantic tokens

| Token | Role | Light ("Day") | Dark ("Dusk") |
|---|---|---|---|
| `--color-paper` | Screen background | 95.5% 0.008 75 (bone) | 17.5% 0.014 268 (slate) |
| `--color-paper-2` | Surface: sheets, dialogs, raised rows | 99.5% 0.003 75 | 21% 0.016 268 |
| `--color-paper-3` | Well: secondary buttons, pressed, skeletons | 92% 0.010 75 | 25% 0.017 268 |
| `--color-ink` | Primary text, expense amounts | 21% 0.016 268 | 96% 0.006 75 |
| `--color-ink-2` | Secondary text, field labels | 32% 0.018 266 | 85% 0.010 262 |
| `--color-muted` | Supporting text, paise, meta, transfers | 47% 0.016 265 | 72% 0.016 262 |
| `--color-rule` | Hairlines and dividers | 87.5% 0.009 75 | 30% 0.016 266 |
| `--color-field-edge` | Input and chip outlines (3:1) | 62% 0.014 265 | 52% 0.016 264 |
| `--color-accent` | **Primary** fill: primary button, Add, switch on | 77% 0.10 274 (periwinkle) | same |
| `--color-accent-ink` | Text on accent fill | 19% 0.035 274 | same |
| `--color-accent-text` | Accent as text or icon: links, selected tab, success, info | 44% 0.13 274 | 84% 0.085 274 |
| `--color-accent-tint` | Selected nav pill, selected chip, info banner | 91% 0.038 274 | 30% 0.045 274 |
| `--color-focus` | Focus ring | 44% 0.13 274 | 80% 0.10 274 |
| `--color-owed` | **Secondary** signal fill (apricot) | 83% 0.095 62 | same |
| `--color-owed-text` | Owed, pending, blocked, warning as text | 50% 0.11 55 | 83% 0.095 62 |
| `--color-owed-tint` | Owed strip, warning banner, pending badge | 93% 0.035 70 | 28% 0.035 62 |
| `--color-income` | Income amounts and glyphs (sage) | 46% 0.09 160 | 80% 0.07 160 |
| `--color-expense` | Expense amounts | = error red | = error red |
| `--color-transfer` | Transfer amounts | = muted | = muted |
| `--color-investment` | Investment amounts and series (mauve) | 48% 0.11 330 | 76% 0.09 330 |
| `--color-error` | Validation, destructive actions, budget exceeded, overdue | 50% 0.15 28 | 72% 0.13 28 |
| `--color-error-tint` | Error banner and badge background | 93% 0.03 28 | 28% 0.05 28 |
| `--color-scrim` | Behind sheets and dialogs | 10% 0.022 268 / 0.55 | 8% 0.02 268 / 0.65 |

Mapping to the requested roles:
- Primary = accent (periwinkle).
- Secondary = owed (apricot).
- Background = paper. Surface = paper-2.
- Primary text = ink. Secondary text = ink-2 and muted.
- Borders = rule and field-edge.
- Success = accent-text with a check icon.
- Warning = owed.
- Error = error.
- Information = accent-text with an info icon.
- Income, Expense and Investment as listed in the table.

### 14.2 Colour rules
- **Meaning is never colour alone.** On screen, income and expense amounts carry no `+` or `−` (owner's decision, December 2026): the colour, the row's glyph and the spoken text ("plus" / "minus") carry the direction.
  - Income: `₹` in the income green, with no plus sign, and an arrow-in glyph.
  - Expense: `₹` in the expense red, with no minus sign (owner's decision, December 2026). The spoken text still says "minus", and rows keep their category or arrow-out glyph.
  - Transfer: no sign, the ⇄ glyph and muted text.
  - Status always has a word and an icon.
  - Budget meters always state what is left or over in words.
- **Apricot means "not settled yet"** everywhere: credit-card dues, pending recurring entries, IPO amount blocked, refund pending, budget past its warning %.
- **Expenses are red, income is green** (owner's decision, December 2026; this replaces the earlier "spending is shown in ink" rule). `--color-expense` uses the theme's error red, so an expense amount and an error share a hue; error states are still told apart by their icon and wording. Error red otherwise stays reserved for validation, destructive actions, overdue items and budgets that are exceeded.
- **Accent footprint stays under 5% of any screen.** Periwinkle marks the one primary action, the current selection and focus, nothing else.
- **Category palette.** `--cat-1` to `--cat-10` are the only colours a user can assign to a category (requirement §8 "Change colors"). They share lightness and chroma, so no category shouts. Each has a light and a dark value, and all are at least 4.5:1 on paper in both modes. They are used only in category glyphs and category chart series.

## 15. Typography

| Role | Token | Size / line height | Face and weight | Use |
|---|---|---|---|---|
| Entry figure | `--text-entry` | 44 / 1.0 | Display 500 | The amount being typed in a form |
| Hero figure | `--text-figure` | 40 / 1.0 | Display 500 | Net worth, an account or card balance header |
| Headline figure | `--text-xl` | 28 / 1.15 | Display 500 | Detail and sheet headlines |
| Screen title | `--text-lg` | 23 / 1.15 | Display 500 | Top app bar title |
| Section title | `--text-md` | 19 / 1.15 | Display 500 | Section heads within a screen |
| Body | `--text-base` | 16 / 1.5 | Text 400; row titles 500 | Everything readable |
| Label | `--text-sm` | 14 / 1.5 | Text 500 | Field labels, meta, badges, chips, tabs |
| Fine | `--text-xs` | 13 / 1.5 | Text 500 | Nav labels, chart ticks; never for sentences |

**Faces:**
- Wix Madefor Display (500) and Wix Madefor Text (400, 500, 600). Three weights in total.
- The fonts are bundled locally as woff2 under the app's assets (they are OFL-licensed). The app is offline-first, so it **never loads fonts from a CDN**. The fallback is `system-ui`.
- `font-display: swap`, `font-synthesis: none`.
- The recovery key is the only monospace text (`--font-key`).

**Rules:**
- Sentence case everywhere.
- No letter-spaced or all-caps labels.
- Headings are one weight and one colour.
- Display tracking is −0.022em.
- No fluid type: sizes are fixed, and the Android font scale does the scaling.

## 16. Amount Presentation

- **Source:** integer paise from the domain layer. Formatting happens in one shared formatter, `formatINR(paise)` using `Intl.NumberFormat('en-IN')`. A single `AmountText` component renders every amount. No screen formats money by hand.
- **Format:** Indian grouping, always two decimals in lists and details: ₹1,25,000.50. The paise part (`.50`) is the same size in `--color-muted`. On hero figures, paise drop to 0.6em.
- **Figures:** always `tabular-nums`, right-aligned in rows so they compare down a column.

| Kind | Rendering | Colour |
|---|---|---|
| Income, refund received, repayment in | `₹40,000.00` (no plus sign; read as "plus") and arrow-in glyph | income (sage) |
| Expense, charge | `₹500.00` (no minus sign; read as "minus") and arrow-out glyph | expense red |
| Transfer, card payment | `₹5,000.00` and ⇄ glyph, no sign | muted |
| Investment movement | `₹10,000.00` and trend glyph | investment (mauve) |
| Liability or owed (card outstanding, minimum due) | `₹2,000.00` with an "Outstanding" or "Due" label | owed-text |
| Negative balance or net worth | `−₹60,000.00` | ink, with the minus sign |
| Pending or unconfirmed | Muted, dashed row rule, "Not counted yet" badge | muted |

- **Amounts inside a sentence** (meter notes, the owed strip, banners, dialog copy, e.g. "₹420 left", "Over by ₹600") drop `.00` when the paise are zero and show them otherwise ("₹420.50 left"). Amounts in a row's figure column, a tally or a detail value always show two decimals.
- **Compact forms** (₹1.25 L, ₹2.3 Cr) appear only on chart axes and tick labels, never as the value of record.
- **Screen readers:** amounts carry an accessible label in words with the sign spoken.

## 17. Spacing, Layout, Shape, Elevation

- **Spacing scale (4pt):** 2 · 4 · 8 · 12 · 16 · 24 · 40 · 64 (`--space-3xs` to `--space-2xl`). There are no other values.
- **Screen padding:** 16 (24 at 600dp+).
- **Gaps:** section gap 40; padding inside surfaces 16; gap between label, control and help text 4.
- **Rows:** one-line row 56dp, two-line row 72dp, 12dp gap between glyph and text.
- **Controls:** primary and secondary 48dp. Compact buttons and chips are 40dp visually, with the hit area extended to 48dp. Inputs 48dp. Add pill 56dp. Icon buttons 48 × 48dp.
- **Radii:** card or surface 18, inner and input 10, sheet top 24, pill (buttons, chips, badges, nav pill) 999. Radii are concentric (inner = outer − padding).
- **Elevation ladder:** whitespace, then a hairline (`--color-rule`), then a well (`--color-paper-3`), then a surface (`--color-paper-2`).
  - **Dark mode:** no drop shadows; elevation is lightness only.
  - **Light mode:** one soft shadow at most (`--shadow-raised`), and never a border and a shadow together.
  - **Never** a card inside a card, and never a bordered box inside a well.
- **Lists before cards.** Records are ruled lists on the paper, not stacks of cards. A surface (paper-2) is only for something independently interactive: a sheet, a dialog, an owed strip.
- **Layers:** base 1, raised 10, sticky 200, nav 300, sheet 400, dialog 450, snackbar 500, tooltip 600.

## 18. Components

Each interactive component ships these states: default, pressed, focus-visible, disabled, loading, error and success where they apply. The specimen draws each one.

### Actions
- **Button, primary:**
  - Periwinkle pill, `--color-accent-ink` text, a lit inset top edge.
  - **One per screen or dialog.**
  - Hover lightens it, press scales it to 0.97, focus draws a 2px focus outline.
  - Disabled is 55% opacity with `not-allowed`.
  - Loading shows a spinner and verb text ("Saving") and sets `aria-busy`.
- **Button, secondary:** a tonal paper-3 pill. **Button, text:** accent-text, used for "See all" and in snackbars.
- **Button, destructive:** secondary style with error text. A filled error button appears only inside its own confirm dialog.
- **Icon button:** 48dp, `aria-label` required.
- **Add pill (FAB):** an extended pill, 56dp, above the bottom bar, that adds what the current tab is about and names it: **Add transaction** on Home and Transactions; on Accounts it follows the open section (**Add account**, **Add cash**, **Add card**, **Add loan**); on Investments, **Add investment** opens the "What are you adding?" sheet (every investment type and IPO application). Reports has none.

### Inputs
- **TextField:**
  - Label above at 14/500.
  - Required fields get a `*`, with a form legend "Fields marked * are required".
  - A help or error line is reserved below, so the layout never jumps.
  - Focus draws a 2px inset outline.
  - Error draws a 2px error outline, an icon and a message that says what is wrong and how to fix it.
  - Disabled is 55% opacity and uses the native `disabled` attribute.
- **CurrencyField:**
  - ₹ prefix, `inputmode="decimal"`, at most two decimals. The text is regrouped the Indian way when the field is left ("125000.5" becomes "1,25,000.50"); grouping while typing was dropped because it moves the caret.
  - Parsed to **integer paise**, never to a float. Bounds are validated against the domain's limits.
  - The main amount on a transaction form uses the 44px entry figure with an accent underline.
- **DateField:** the platform's native date input (`type="date"`) styled as a TextField. On Android it opens the system date picker, which is accessible, localised and offline. The custom calendar sheet was dropped (decided in Phase 4).
- **PickerField:** a button that looks like a field and opens a searchable bottom-sheet list. Used for category and subcategory, account, payment method (including UPI apps as methods, never balances), credit card and person.
- **SearchField:** sticky under the top bar on list screens, with a clear button. It filters as you type.

### Selection
- **Tabs:** an underlined row (2px accent-text underline, label 600), never boxed segments. A row that doesn't fit scrolls sideways. Used for transaction type, account groups and investment types.
- **Chips:** filter chips are outlined; when selected they get an accent-tint fill and a check. Input chips can be removed.
- **Switch:** periwinkle when on. **Checkbox** and **Radio** are native and accent-coloured, with a 48dp row target.

### Status
- **Badge:** a pill holding a word and an icon, never a lone dot.

| Tone | Badges |
|---|---|
| Owed | Pending, Due, Amount blocked, Refund pending, Partially allotted |
| Done | Allotted, Received, Matured, Confirmed |
| Error | Overdue, Not allotted (when action is needed), Over budget |
| Neutral | Archived, Inactive, Skipped |

### Lists and rows
- **TransactionRow:**
  - Category glyph: a category-colour icon on a 16% tint circle.
  - Title: merchant or description.
  - Meta: account and method separated by a comma, or the date.
  - Signed amount on the right.
  - Pending variant: dashed rule, muted text, "Not counted yet" badge.
- **AccountRow:** a round initial, name, type meta and balance. Credit cards show the outstanding amount in owed-text with "Available ₹x" as meta.
- **SectionHeader:** a section title with an optional "See all" text link. No small label above it.
- **KeyValue (`<dl>`):** for detail screens; the term in ink-2, the value right-aligned.

### Financial
- **AmountText:** see section 16.
- **LedgerTally (signature):**
  - A label ("Net worth, 14 December") over the 40px figure.
  - Then ruled rows: Assets and Liabilities, with a 2px ink rule before the Net worth total.
  - Each row drills down to its records.
  - Loading: a skeleton of the label, the figure and three ruled rows.
  - Empty (no accounts yet): EmptyState "No accounts yet. Add an account to see your net worth" with an Add account action.
  - Error: ErrorState with Retry in the tally's place.
- **OwedStrip:** an apricot-tint strip with a clock icon, one sentence ("Example Card bill due in 4 days") and one compact action. At most one per screen, for the most urgent item.
- **BudgetMeter:**
  - Category name and "₹spent of ₹budget" above an 8px bar.
  - The bar is accent-text up to the user's warning %, apricot past it, and error past 100% (capped visually).
  - The line below always states "₹x left", "Past your 80% warning, ₹x left" or "Over by ₹x".

### Overlays
- **BottomSheet:**
  - A paper-2 surface with a 24 top radius and a drag handle, at most 90% height, with its own scroll.
  - Closes on scrim tap, swipe down or Android back.
  - Used for pickers, filters and sort, quick actions on a row, and the month picker.
- **Dialog / ConfirmDialog:**
  - A centred surface at most 360px wide.
  - The title states the consequence ("Delete this transaction?") and the body states the effect in figures.
  - The confirming button carries the verb ("Delete transaction"), never "OK" or "Yes".
  - Cancel is the secondary button.
  - Used only for destructive or irreversible actions.

### Feedback
- **Live regions:** `role="status"` goes only on messages that appear dynamically (snackbars, form results). Static strips and banners present on load carry no live role.
- **Snackbar:** an inverted surface (ink on paper), one line and at most one action ("View", or "Undo" for reversible non-financial actions). It sits above the bottom bar and stays 4–6s.
- **Banner:** an inline tinted strip (info, warning, error) with an icon and one or two sentences. For persistent conditions such as "3 recurring entries are waiting for review".
- **Skeleton:** shaped like the rows it replaces, with a gentle pulse. It shows only after 150–300ms, so fast loads never flash.
- **EmptyState:** an icon, what is empty, why it matters, and one action ("No transactions in December. Add transaction").
- **ErrorState:** what broke, the reassurance that data is safe where true, and Retry. Never a raw error code or a stack trace, and never anything sensitive.

### Security
- **PinPad:**
  - **The PIN is exactly 6 digits** (decided by the product owner, 14 December 2026). Six dots that never echo the digit, a 3 × 4 keypad (64dp keys) and delete. Entry submits automatically on the sixth digit.
  - A wrong PIN shakes the dots once (a transform, skipped under reduced motion) and shows an error line.
  - Lockout shows a warning banner with a countdown ("Try again in 30 seconds"). It never wipes data.
- **RecoveryKeyPanel:**
  - The key in monospace, in groups of four, on a well.
  - Actions: copy and save to file.
  - An "I have saved my recovery key" checkbox gates continuing.
  - The panel states plainly that a lost key with a forgotten PIN cannot be recovered.
- **PrivacyCover:** shown while the app is backgrounded or in recents. A plain paper screen with the app mark and "Locked", and no figures.

### Data visualisation
- **ChartFrame:** a title that states the comparison, a legend, and an "as table" toggle that shows the same data as an accessible table. Charts (Recharts) receive **precomputed series only**. No financial maths happens in chart components.

### Icons
- Lucide icons, bundled offline, 24px (20 in rows, 16 in badges), stroke 1.75.
- The category icon picker offers a curated Lucide subset.
- Emoji are never used as icons.

## 19. Android Shell and Navigation

```
┌──────────────────────────────┐  status bar (edge-to-edge, icons follow the mode)
│ Title            [🔍] [🔒] [⚙] │  top app bar 64dp
├──────────────────────────────┤
│                              │
│   screen content (scrolls)   │
│                     [+ Add]  │  Add pill, bottom right
├──────────────────────────────┤
│ Home  Transactions  Accounts │  bottom bar 64dp + gesture inset
│        Investments  Reports  │  (5 tabs, labels always visible)
└──────────────────────────────┘
```
(The bracketed symbols in this diagram are labels only. The app uses Lucide icons.)

- **Edge-to-edge:**
  - `viewport-fit=cover` with `env(safe-area-inset-*)` padding on the bars.
  - Status bar and Android navigation bar colours follow the mode (Capacitor StatusBar).
  - When the keyboard opens, the focused field scrolls into view and the Save bar stays above the keyboard.
- **Top app bar (64dp):**
  - Screen title on the left.
  - Actions on the right: the screen's **⋮ menu** when it has one (detail screens: Edit, Archive) and the **notifications bell** (a red dot when something is overdue or due today). Nothing else (owner's decision, December 2026: the Lock and Settings buttons were removed; manual lock is gone, Settings is a tab).
  - Detail screens show the item's real name as the title ("SBI Gold", "Cash") through `useScreenHeader`.
  - Sub-screens show a back arrow and their title.
  - Once content scrolls under it, the bar takes a hairline (light) or slate glass with a lit edge (dark).
- **Bottom bar (5 tabs, December 2026):** Home, Transactions, **Wealth** (Accounts and Investments together: inner tabs Bank · Cash · Cards · Loans · EMI · Investments · Lent, in `?tab=`; the old `?tab=owed` opens Lent), Reports, **Settings**. Old `/accounts?kind=…` and `/investments` addresses redirect to the matching Wealth tab.
  - **Motion:** one selection pill sits behind the icons and slides to the new tab (transform transition, measured to the icon slot); the new icon zooms to 110% and the old one settles back. Icons never leave the screen. The new screen slides in 24px from the side of the tab you moved to. Off under reduced motion.
  - **Swipe (WhatsApp style):** a quick, clearly sideways swipe on a tab root moves through the screen's inner tabs first (Wealth's tabs, the Transactions quick filters, a card's Transactions/Statements/EMIs/Rewards) and past the last one to the next bottom tab. Ignored when the drag is mostly vertical, starts on an input, chart or anything that scrolls sideways, or a sheet is open; pushed screens swipe only their own inner tabs.
  - Labels scale down slightly on narrow phones (11–13px) so "Transactions" always fits in full.
  - Icons and labels are always visible.
  - The current tab gets an accent-tint pill behind its icon, a 600 label and `aria-current="page"`.
  - Re-tapping the current tab scrolls to top, then pops to the tab root.
  - Each tab keeps its own history stack.
- **Settings** opens from the top bar on every top-level screen as a pushed screen (no tab).
- **600dp and wider:** a navigation rail (80dp) with the same five destinations replaces the bottom bar.

### Where every module lives (navigation only; screens not designed yet)

| Destination | Contents (from MASTER_REQUIREMENTS §5) |
|---|---|
| Home | Dashboard (§14): ledger tally, owed strip, month income, expense and savings, upcoming card bills and recurring payments. Every value drills down to its records |
| Transactions | Transaction list, search and filters (§7); pending recurring review queue at the top (§13); add, edit, view, reverse; attachments |
| Accounts | Tabs: Bank, Cash, Credit cards (§6, §10). Account detail with history; card detail with statements, payments, EMIs, rewards |
| Investments | Portfolio summary, then tabs: Gold & jewellery, IPO, FD/RD, Stocks & mutual funds, PPF/EPF, Loans given, Other assets (§11, §12) |
| Reports | Analytics, Monthly report, Compare months, Budgets, Net worth history, Export PDF/Excel/CSV (§9, §15, §16) |
| Settings (top bar) | Categories & subcategories, Payment methods, Recurring rules, Reminders & notifications, Security (PIN, recovery key, lock), Backup & restore, Appearance, About (§8, §13, §17, §18, §19, §21) |

### Routing and back behaviour
- React Router v7. Filters, tabs, sort and the selected month live in the URL, so back restores them.
- Android back closes the top sheet, then the dialog, then goes back in the tab's history. On a tab root it returns to Home, and on Home it exits.
- A form with unsaved changes asks "Discard changes?" before leaving.

## 20. Interaction Patterns

### Adding or editing a transaction
- **Container:** a full-screen route, not a sheet, because it has too many fields for a sheet.
- **Order:**
  1. Type tabs: Income, Expense, Transfer, Card purchase, Card payment, Investment, Refund, Lending, Borrowing.
  2. The 44px amount entry.
  3. The required fields: category, account, date, payment method.
  4. "More details" disclosure for description, merchant, notes, attachment and shared expense.
- **Fields follow the type** as the domain layer defines it, for example:
  - A transfer shows From and To accounts and no category.
  - A refund offers to link the original expense.
  - A shared expense reveals the split with the receivable.
- **Save bar:** sticky above the keyboard, with Cancel (secondary) and Save (primary).

### Forms (all)
- **Validation:** on blur, then live once a field has been touched. Never while the user is still typing for the first time.
- **Required fields:** marked with `*` and a legend.
- **Messages:** errors sit under their field and say what to do ("Choose a category to save this expense."). Never just "Invalid".
- **Failed submit:** focus moves to the first invalid field and scrolls it into view. Every entered value is kept.
- **Duplicate prevention:** Submit stays enabled until pressed, then shows a spinner, sets `aria-busy` and ignores further presses until the operation settles.
- **Exits:** Save and Cancel are always visible, and leaving with unsaved changes asks first.
- **Success:** a snackbar ("Transaction saved", with View) and a return to where the user came from.

### Sheets vs dialogs vs screens
- **Screen:** creating or editing a record.
- **Bottom sheet:** choosing (pickers), narrowing (filters, sort, month), quick actions on a row (long-press or overflow).
- **Dialog:** confirming something destructive or irreversible. Nothing else.
- **Inline:** everything that can be done in place (toggles, chips, disclosure).

### Destructive and sensitive actions (requirements §7, §8, §18, §19)
- **Delete or reverse a transaction:** a ConfirmDialog stating the balance effect in figures and that it is kept in the audit history.
- **Delete a category or account that has history:** a sheet offering reassignment or archive first. Deletion is not offered while history depends on it.
- **Restore backup:** two steps.
  1. A summary of the validated backup (date, version, contents).
  2. A ConfirmDialog naming what will be replaced, with "Restore backup" as the verb.
  The existing data stays untouched until the restore succeeds.
- **Export:** an explicit user action that names the format and destination before writing.

### Pending recurring entries (§13)
- They appear in a review queue at the top of Transactions, with an apricot count badge, and on Home in "Upcoming".
- Each entry offers Confirm, Edit then confirm, or Skip.
- Until confirmed they are muted, dashed and labelled "Not counted yet", and they are excluded from every total.

### Data screens
- Every data region has four states: skeleton, empty, error, populated.
- Long lists are virtualised, grouped by date with sticky date headers.
- Search, filter chips and a sort sheet appear where the requirements call for them (§7, §22).

### Motion (state only, never decoration)
- **Durations:** 120ms press and tick; 220ms hover, tab and colour; 420ms sheet and dialog enter. Exits run at about 70% of the entry time.
- **Easing:** `--ease-out` for arrivals, `--ease-in` for exits.
- **Properties:** only `transform` and `opacity` animate. Never `transition: all`, and never width, height, top or left.
- **Never:** page-load reveals, parallax or looping decoration. The only loops are the spinner and the skeleton pulse.
- **Reduced motion:** with `prefers-reduced-motion`, everything ends at once.

### Privacy (§18)
- Sensitive screens set FLAG_SECURE natively, which blocks screenshots and blanks the recents preview.
- When backgrounded, the PrivacyCover replaces content.
- The app locks immediately on close and after 30 s in the background. There is no manual lock (owner's decision, December 2026).
- Notification copy never contains figures or names, e.g. "A card payment is due tomorrow".

## 21. Charts

- **Library:** Recharts, fed with precomputed, domain-calculated series.
- **Honest scales:** bar and area charts always start at zero. No 3D, no dual axes, and no pie or donut with more than 6 slices (the rest are grouped as "Other").
- **Colour:**
  - Category charts use the category palette.
  - Income vs expense uses the chart tokens `--chart-income` (teal) and `--chart-expense` (violet). Sage and ink-2 were tried first and failed the dataviz palette validator in dark mode (normal-vision ΔE 8.8), so Phase 8 added dedicated chart tokens that pass every check in both modes (light L 52%, dark L 68%; adjacent CVD ΔE ≥ 14.6).
  - Net worth history is one 2px `--chart-line` (periwinkle) line with straight segments between month ends, never a smoothed curve that suggests values between them.
  - Ranked breakdowns (category, account, payment method) are HTML bars in `--chart-expense`, value at the tip; the row label carries identity.
  - Investments use investment (mauve).
  - Budget vs actual uses accent-text vs a paper-3 track.
  - One argued series may use the accent; the others stay neutral.
- **Labels:** axis ticks at 13px muted with compact INR (₹1.2 L). Tooltips and the table view show full figures.
- **Required parts:** every chart has a title stating the comparison, a legend when there is more than one series, and the "as table" toggle.
- **Dark mode:** marks use their dark token values and gridlines use the dark `--color-rule`. Light-mode colours are never inverted.

## 22. Light and Dark Themes

- **One token system:**
  - `:root` holds Day (light).
  - `[data-mode="dark"]` holds Dusk (dark).
  - `@media (prefers-color-scheme: dark) :root:not([data-mode])` applies Dusk when following the system.
  - `color-scheme` is set accordingly, so native controls follow.
- **Default:** follow the system. Settings › Appearance offers System, Light or Dark.
  - The choice is stored in app settings.
  - A non-sensitive copy of the mode is read before first paint, so the app never flashes the wrong theme.
  - Choosing System removes `data-mode`.
- **Dark mode is derived, never inverted:**
  - Hues never move between modes.
  - Surfaces get lighter as they rise.
  - No drop shadows.
  - Accents are lighter and softer.
  - Glass (blurred slate with a lit top edge) is used only on the bottom bar and on the top bar once content scrolls under it.
- **Light mode:** warm bone paper, near-white surfaces, ink text, and one soft shadow at most.
- **Verified contrast** (WCAG 2.x, computed from the token values):

| Pairing | Light | Dark | Minimum |
|---|---|---|---|
| ink on paper | 15.5 | 16.9 | 7 |
| muted on paper / paper-3 | 6.0 / 5.4 | 7.7 / 6.5 | 4.5 |
| accent-ink on accent | 8.8 | 8.8 | 4.5 |
| accent-text on paper | 7.1 | 11.5 | 4.5 |
| owed-text on paper / owed-tint | 5.5 / 5.1 | 11.0 / 8.5 | 4.5 |
| income on paper | 6.0 | 10.5 | 4.5 |
| investment on paper | 6.1 | 8.5 | 4.5 |
| error on paper / error-tint | 5.7 / 5.2 | 7.2 / 5.7 | 4.5 |
| focus ring on paper | 7.1 | 10.0 | 3 |
| field edge on paper-2 | 3.6 | 3.2 | 3 |
| category colours on paper | 4.6 – 5.1 | 8.5 – 9.2 | 3 |

## 23. Implementation Notes for Phase 1

- **Tailwind v4 (done):** `src/styles/app.css` imports `src/styles/tokens.css` and maps the tokens with `@theme inline`, after removing Tailwind's default colours, fonts, sizes, radii and shadows. Utilities like `bg-paper`, `text-muted` and `rounded-card` resolve to tokens and nothing else exists. No arbitrary colour values (`bg-[#…]`) and no `transition-all` utilities.
- **Shared components:** live in `src/components/common` and `src/components/forms`. `AmountText`, `CurrencyField`, `LedgerTally`, `BudgetMeter` and `ConfirmDialog` are shared, never feature-local.
- **Dependencies (Phase 1, installed):** `lucide-react`, `@fontsource/wix-madefor-display` and `@fontsource/wix-madefor-text` (bundled woff2, no CDN), `clsx` and `tailwind-merge`. `framer-motion` was not needed: the adopted Skiper theme switch runs on CSS transforms and View Transitions.
- **Built in Phase 1:** Button, IconButton, AmountText, Badge, Banner, EmptyState, ErrorState, SkeletonRows, Spinner, SegmentedControl, TextField, CurrencyField, ConfirmDialog, BottomSheet, and the shell (AppShell, TopBar, MainNav). **Built in Phase 4:** PickerField (searchable sheet), the native DateField, TextAreaField, Snackbar, Tabs, Chip, Switch, CategoryGlyph, TransactionRow, AccountRow, the AddFab, and the transaction, account, category and payment-method screens. **Built with their first feature:** TransactionRow and AccountRow (Phase 4), LedgerTally and OwedStrip (Phase 8), BudgetMeter (Phase 7), ChartFrame (Phase 8). **Built in Phase 2:** PinPad (on-screen keypad and hardware keyboard, remounts to clear), RecoveryKeyPanel, RecoveryKeyInput, PrivacyCover, DevelopmentBanner, the full-screen SecurityLayout (setup, lock, recovery), Settings › Security and Change PIN.
- **Built in Phase 5:** the Credit cards tab on Accounts, the card form, the card dashboard (owed figure, a limit bar in the owed colour, statement due with due and overdue badges, minimum due marked "Estimate" until reviewed, unbilled, EMIs, reward points, history), statement review, the EMI plan form with a schedule preview, and the "Card bill" tab plus card charge and cashback modes in the transaction form. Apricot (owed) is used for card amounts throughout, and only the latest statement asks for review.
- **Built in Phase 6:** the Investments tab (portfolio figures as ruled rows, holdings grouped by type, IPO applications with an apricot "blocked" amount, money owed to you with Settle up, closed holdings on request), the type-specific investment form, the investment page (figures, verb-labelled action pills such as "Buy more" and "Sell", Update price sheet, history with delete, prices entered, bills and documents), the event form (asks for profit or loss only on a partial sale), and the IPO form and page with allotment and listing sheets. History rows use past-tense labels ("Sold"); buttons use verbs ("Sell"). Investment amounts use the mauve investment colour; a holding counted at cost says so in a muted line. When no bank or cash account exists, forms say "Add a bank or cash account first" instead of showing an empty picker.
- **Built in Phase 7:** BudgetMeter (a bar drawn with `transform: scaleX`, periwinkle, apricot from the warning level, error when over, always with "₹x left" or "Over by ₹x" and "₹spent of ₹budget, n%"), Reports › Budgets (month switcher, overall and category meters, an error banner naming what is over, spending without a budget, other months with budgets), the budget form (an empty month offers "Start from November 2026" or "Start empty"; a copied month shows an info banner until saved), the apricot pending strip at the top of Transactions, the To review list (Confirm, Edit, Skip, Skip all before this month), the transaction form in review mode (warn banner, button reads Confirm), Settings › Recurring rules (list, page with history and a Create entries switch, form with Every n Days/Weeks/Months/Years), and Settings › Reminders & notifications (Allow notifications, which asks Android for permission, one switch per kind, card days-before, your reminders with a Done button, and a reminder form that can fill in from a maturing deposit).
- **Built in Phase 8:** the dashboard (the LedgerTally signature with each row opening its records, the apricot OwedStrip naming the next card bill or the review queue, this month's income, expenses and savings with savings %, bank, cash, cards owed with available credit, investments, "Coming up" card bills and recurring entries, and a 6-month income and expense chart loaded after the figures), Reports home, Monthly report (summary, spending by category with subcategories, income by category, balances, cards, investments and returns, loans given, assets and liabilities, budget performance, PDF and Excel export), Analytics (period selector, income versus expenses, monthly trend, categories, subcategories, accounts, payment methods, budget versus actual), Compare months (two month fields and a table per dimension with neutral up and down arrows plus words, never colour alone), Net worth history (tally, period selector, chart with table view, today's make-up) and Export (a warn banner, monthly report as PDF or Excel, transactions as CSV for a date range). Every export first shows "Export an unencrypted file?" and then opens the share sheet. MonthSwitcher, ChartFrame (title, legend for 2+ series, Show table toggle, a screen-reader table always present), IncomeExpenseChart, NetWorthChart and BreakdownBars are the shared pieces.
- **Built in Phase 9:** Settings › Backup & restore. Make a backup (one primary button; the share sheet follows). Restore from a backup: the system file picker, a recovery-key sheet when the backup came from another phone, a checked summary card ("Backup from 14 Dec 2026, 10:30. It holds n transactions, n accounts, n attachments") with a danger "Restore this backup" button, and a second step, the "Replace all data on this phone?" dialog, whose button reads "Replace my data". Also "Undo the last restore" while a safety copy exists, and a history list with Done and Failed badges.
- **Built in Phase 10 (review fixes):**
  - **Loans:** a Loans tab on Accounts (total you owe, open loans with what is still owed, repaid loans folded away); the loan form; the loan page (owed figure, Record a repayment with principal, interest and its category, Borrow more, history with delete).
  - **Transactions:** a Sort by picker (newest, oldest, largest, smallest); amount sorts list rows flat with their date in the second line. The type filter covers every type. The dashboard's Income and Expenses open `?kind=` lists that add up to the figures.
  - **Investments:** an Edit details sheet on investment pages. Removing an investment attachment asks first.
  - **Forms:** Cancel on the IPO, investment event and EMI forms.
- **Built after the first device test (December 2026):**
  - **Number fields use the phone's own keyboard** (second device test, December 2026): the app's custom keypad was removed at the owner's request. `TextField` passes `inputMode="decimal"` (amounts) or `"numeric"` (whole numbers) to the input, so Android opens its number keyboard; each form's parser still validates the text (one decimal point, at most two decimals for amounts). The PIN screens use the numeric keyboard too, on a hidden password input under the dots.
  - **Form action bar** (`FormActionBar.tsx`): all ten form screens put Cancel and the primary action in one bar docked to the bottom, above the Android navigation inset and above the keypad. The bottom navigation is hidden while a form is open (a form is a task: leave it with Cancel, Save or back). A spacer ends the form so the last field scrolls clear of the bar. Error banners at the top of a form scroll themselves into view, and `scroll-padding` keeps focused fields clear of the top bar, the action bar and the keypad.
  - **No horizontal overflow:** a flex input needs `w-0 min-w-0 flex-1`. `min-w-0` alone does not stop an input's built-in width (about 20 characters, 505px at the amount's 44px size) from widening the whole form column. Fixed in the amount field, the transaction search and picker search; checked on every route at 360px.
  - **Dashboard:** net worth card (count-up figure that scales with screen width), month cards with "Up/Down n% on last month" in words and an icon (neutral: more spending is not an error), a savings bar, **Top spending** (top five categories this month as bars in each category's colour, with amount and share of spending; each opens that category's transactions), **Recent transactions** (latest five, View all), then Your money, Coming up and the 6-month chart. Cards wrap by content: two side by side when their amounts fit, stacked when one needs the room.
  - **Motion on the dashboard:** figures count up only once real data is shown (600ms ease-out, whole paise every frame, ending exactly on the value; assistive technology reads only the final value); bars grow with `transform`; sections settle in with a 6px rise. All of it is off under reduced motion, and nothing waits on an animation.
  - **Recurring rules:** when no account fits the rule's type, the account field keeps its label, says which kinds fit, and offers Add an account.
- **Tab switches** (second device test, December 2026): `NavLink viewTransition` runs each tab change as a view transition where the WebView supports it. The selection pill slides to the new tab (it carries a view-transition name), the icon scales up slightly, the page fades and rises 8px, and the top bar and navigation stay still. Snapshots only: nothing remounts or reloads, and nothing waits on the animation. No support: instant switch with the pill growing in. Reduced motion: instant.
- **Third device test (December 2026):**
  - **Add button:** one round "+" (icon only, with a descriptive label for screen readers) that adds what the screen is about; Investments opens a chooser sheet; none on Reports or Settings; on Lent it is "Lend money".
  - **Amounts:** income green with "+", spending red with "−" again; debts (liabilities, card and loan owed) in red or apricot without a sign.
  - **Confirm modal** (`ConfirmDialog`, reference `docs/Images/confirm-model.png`): a rounded card with the question and what will happen, then two full-width stacked pills, the action on top (red when destructive) and Cancel below; both lock while the action runs. Used before: confirming or skipping a recurring entry (list and review form, including from a notification), marking a reminder done, paying a card bill (card page and form), recording a loan repayment or borrowing more, archiving an account or card, and every earlier delete or restore.
  - **Notifications screen** behind the bell: everything due, in full (card bills, entries to review, reminders, budgets), with an icon and colour per kind; tapping opens the item. Android notifications carry the same text and a tap opens the item's screen after the PIN.
  - **Net worth eye** hides the Home figures as "₹ ••••••"; the choice (never an amount) is remembered on the phone until tapped again.
  - **Shared surfaces** in `components/common/Surface.tsx`: Card, StatCard + StatGrid (2×2 bento), Accordion (collapsed card with a summary), MeterBar (income green, spending red). Report, Wealth and detail screens are built from these.
- **Settings redesign (December 2026):**
  - **Bottom bar only on the five tab screens;** every pushed screen (back arrow) and every form uses the full height. Floating "+" buttons sit at `--nav-offset` (the bar's height, or 0 when it is hidden).
  - **Reminders** (the bell): one screen, "Needs attention" (bills, entries to review, budgets) then "Your reminders" as cards. Tapping a card edits it; "Mark done" is a separate pill (with the confirm modal), well away from the edit target; done reminders fold away. Notification switches moved to a tune icon in the header (`/notifications/settings`). "+" adds a reminder.
  - **Stepper** (`components/forms/Stepper.tsx`): small whole numbers (days before a due date, "Every [− 1 +] [Months ▾]") instead of full-width text boxes.
  - **Settings list:** the System | Light | Dark switch sits on the list itself (the Appearance page was removed; its address redirects); links are grouped in two cards, Money and Safety.
  - **Security:** one card with Change PIN and an **Auto-lock** picker (Immediately, 30 seconds, 1 minute, 5 minutes; stored in the encrypted settings, default 30 s); Wrong-PIN and AES-256 facts in a quiet "Privacy & encryption" card. No fingerprint unlock (owner's decision).
  - **Payment methods** in three cards (UPI apps, Cards & bank, Cash & other) with icons, no repeated subtitles, and a switch to hide a method from the forms. **Recurring rules** as cards with a type badge, signed coloured amount and a pause switch. **Backup** as two cards (last backup + Make a backup; Choose backup file + safety-copy note), history folded away. **Categories** and **About** in cards; the Skiper UI credit stays visible.
  - **Animations never hold a transform:** slide and rise animations use `fill-mode: backwards`, because a lingering transform would make the wrapper the containing block for fixed elements (the "+" and the Save bar would stop being fixed to the screen).
- **Device test round 4 (December 2026):**
  - **Fixed elements live in `<body>`:** the "+" (AddFab) and the form Save bar are portalled, so no transformed (page slide-in, swipe pager) ancestor can capture them. That was the "+" appearing near the top and jumping down while a page loaded. `--nav-offset` is set on `<html>` before paint. A submit button in the bar names its form (`form={formId}`).
  - **Status bar:** Capacitor SystemBars in `css` mode; on WebView < 140 Capacitor pads the window, and the app's `AppWindow` plugin paints the window in the page colour (sent on start and every theme change), so there is no band between the status bar and the header. Safe-area padding uses the larger of `env()` and Capacitor's `--safe-area-inset-*`.
  - **Keyboard:** the bottom bar steps aside while the keyboard is open (`useKeyboardOpen`: a text field has focus and the window got at least 150px shorter).
  - **Page transitions:** a new page slides in from the right, Back from the left; bottom tabs follow their order. Keyed by path, so inner tabs and filters do not replay it.
  - **Swipe:** no swipe between the five main tabs (owner's decision). Inner tabs (Wealth, a card's sections) use `SwipePager`: neighbours are rendered beside the current panel and follow the finger; a quarter-width drag or a flick completes, otherwise it springs back.
  - **Sheets:** every BottomSheet closes on a downward swipe (handle and title always; content only when scrolled to the top; a quarter of its height or a flick), and every sheet and dialog freezes the page behind it and restores its scroll position (`scroll-lock.ts`).
  - **Header:** the bell only on the five tab screens; detail screens use the pencil (`action`) and ⋮ (`menu`). Active bottom-bar icons fill (Lucide has no filled set; a 32% fill of the icon's own colour).
  - **Transactions:** search and filters stick under the header. **Coming up:** Confirm/Edit/Skip for entries to review, Pay/View for card bills, Mark done/Edit for due reminders, View/Pause for upcoming rules, each change through the confirm modal. **Recovery key:** a random, numbered group is asked for.
- **Lending (December 2026):** Wealth › Lent replaces "Owed to you" and holds loans given (moved out of Investments; old investment links for them redirect).
  - **Lent tab:** a total card (to come back; principal, interest due, shared), then one card per person (initials, loans and shared amounts, the total, an Overdue badge); settled people collapse under "Settled".
  - **Person page** (`/lent/people/:id`): hero with what is still to come back, a Call button, their loans, shared expenses with Record payment, details (Edit via ⋮ or the card), ID proofs; the "+" lends them money.
  - **Loan page** (`/lent/:id`): hero with to come back (principal + estimated interest, labelled as an estimate), a progress meter, Record repayment (Full / Partial / Interest only presets, then the confirm modal) and Lend more (confirm modal); Loan details accordion; Witnesses (each with ID proofs); Documents labelled Collateral, Security deposit, Agreement, ID proof or Other with a note; History.
  - **Lend form** (`/lent/new`): person picker with "Add a person", amount, From an account / Lent earlier, date, interest (None · Fixed · Simple · Compound, rate a month or a year), due date, a live estimate card, optional name and notes, any number of witnesses. Documents are added on the loan page after saving.
- **EMI (December 2026):** Wealth › EMI, between Loans and Investments.
  - **EMI tab:** a summary card (total still to pay; this month, upcoming and overdue counts), a "needs attention" list (overdue and bounced first, then the next 30 days), then Active plans (progress meter, paid and left, next due badge), "On your credit cards" (card EMI plans, linking to their card), Completed and Closed early. The "+" adds an EMI.
  - **Add EMI** (`/emi/new`): Bank loan · Merchant · Credit card. Credit card explains that card EMI is set up from the card and links to that card's Convert to EMI. Otherwise: purchase (name, lender, category, date, price, down payment and where it was paid from), EMI terms exactly as the lender gave them (amount, instalments, first date, monthly day, rate, interest, fees), a "What the plan adds up to" card with warnings that never block saving, the fixed source ("Paid from", bank, cash or card) and reminders (day chips 1, 2, 3, 5, 7, 10, a time, daily while overdue).
  - **Plan page** (`/emi/:id`): hero with still to pay, progress, the next instalment and Confirm payment. A warning shows when the source's recorded balance is short; it says the bank's own balance may differ. Below: Plan details accordion, Instalments (tap one: Confirm payment, Mark bounced or failed, Reschedule; for a paid one, Open the transaction or Undo), Earlier schedule, Charges, Documents and Activity. The ⋮ menu has Edit plan, Reminders, Pay extra towards the principal, Close early and Delete plan.
  - **Every money step asks first** in the confirm modal: payments, bounces with charges, extra payments with the revised schedule, early closure, undo and delete.
- **Recurring confirm with an amount (December 2026):** Confirm on Pending and on Home's Coming up opens `ConfirmPendingDialog`, with the amount editable (for example, part of the rent received). The rule keeps its own amount. Edit still opens the full form.
- **Discard prompt:** a form asks "Discard changes?" only when the person changed something. Values the form fills in by itself (last-used account, a fitting payment method) don't count as changes.
- **Squircle corners (December 2026):** cards keep the skiper63 Apple squircle (owner's request), through an adapted filter. As published, it blurred the card's colours and blended them underneath, which tinted cards, grew them by about 4px and smeared edge lines into a faint seam in dark mode. Now only the shape is blurred and thresholded at its midpoint, and the card is cut to it: the same corners, nothing outside the card, no colour change. A focused card shows plain rounded corners so its focus ring isn't cut. Fields and pill buttons keep plain rounded corners. Buttons have no inner top highlight (`--edge-lit` is empty); on a pill it drew a sharp white curve.
- **Shell parts:** the Add pill is on Home, Transactions and Wealth, and on Reminders, Categories, Payment methods and Recurring rules.
- **Receipts:** photos open in a sheet. PDFs are stored and listed, but can't be previewed yet: the strict CSP blocks embedded documents. A preview is to be decided later.
- **tailwind-merge** is configured with our token names (`src/utils/cn.ts`). Without that it treats `text-figure` and `text-expense` as a conflict and drops one (found and fixed in Phase 4).
- **Nav rail width** is 96dp (`--rail-w`) so that "Transactions" fits without truncation.

## 24. Component Source: Skiper UI (approved 14 December 2026)

The product owner asked for **free Skiper UI components** (https://skiper-ui.com) to be used wherever they improve UI and UX behaviour, for example the light and dark mode switch.

**What it is:** a shadcn-compatible registry of copy-in React files (one `.tsx` per component), built on Tailwind, `framer-motion` / Motion, `clsx`, `tailwind-merge` and `lucide-react`. Some components also need `gsap` or `react-use-measure`. Install is through the shadcn CLI (e.g. `npx shadcn add @skiper-ui/skiper40`).

**Licence (as published on its quick-start page):**
- Free components may be used and modified in personal and commercial projects.
- **Attribution to Skiper UI is required.** This goes in Settings › About ("Some interface components from Skiper UI").
- Only components marked free are used; "Premium" components are not, unless a licence is bought.
- The site's Terms of Service also forbid copying or redistributing site material, which sits awkwardly with the free licence. Before release, confirm with Skiper UI that free-component use in this app is covered.

**Adoption rules.** A Skiper UI component is adopted only if all of these hold:
1. **It fits a component already specified here** (section 18) or a need named in MASTER_REQUIREMENTS. It never adds an unrequested feature or a decorative effect.
2. **It is re-skinned to `tokens.css`.** Its colours, radii, fonts and durations are replaced with our tokens, and no literal colour, gradient or font is left in. It must look like Dusk, not like the Skiper demo.
3. **It meets the motion rules (section 20):**
   - Only `transform` and `opacity` animate, within our durations.
   - It has a full `prefers-reduced-motion` fallback.
   - No looping or ambient animation, parallax, cursor effects or page-load reveals.
4. **It meets accessibility (section 9):** a 48dp hit area, focus-visible, keyboard and screen-reader support, a `role`, and correct ARIA.
5. **It works offline in the Capacitor Android WebView under Vite.** It has no Next.js-only APIs (`next/image`, `next/link`, server components, `next-themes` dependent on Next), no remote assets, fonts or images, and it performs acceptably on a mid-range Android phone.
6. **Each new dependency it pulls in is approved before installation.**
   - `framer-motion` (Motion), `clsx` and `tailwind-merge` are accepted as the base set when the first Skiper component is adopted.
   - `gsap` and `react-use-measure` need their own justification.
7. The adopted file lives in `src/components/ui/skiper/` with a header comment naming the source component and the changes made, and it is wrapped by our own component name (e.g. `ThemeSwitch`), so features never import Skiper files directly.

**Theme switch:**
- The Appearance control (System, Light, Dark) and the quick toggle use a free Skiper UI theme-switch component if the catalogue has one that passes the rules above. Its animated transition (typically a View Transitions reveal) must fall back to an instant swap under reduced motion and on WebViews without View Transitions support.
- If no free Skiper theme switch qualifies, we build the same behaviour ourselves on `data-mode` (section 22).
- Either way the mode logic stays ours: `data-mode` on `<html>`, a persisted choice, and no flash on start.

**Adopted so far:**

| Skiper component | Used as | Changes |
|---|---|---|
| skiper26 "Theme toggle btn" (free) | `src/components/ui/skiper/theme-transition.ts`: the **polygon** reveal from the **top-right** with **blur** (December 2026; was the circle) | No next-themes (our `data-mode` + Redux), no GIF variant, no options panel; the published polygons and 8→4→0 px blur over 0.7 s; token easing; instant swap under reduced motion or without View Transitions |
| skiper4 "Theme toggle buttons" (free; adapted from toggles.dev) | `ThemeToggleButton2.tsx`, the sun/moon button on the Settings theme card | Controlled by the app's mode; token colours; accessible name; framer-motion jumps under reduced motion |
| skiper63 "Apple squicircle effect" (free) | `SquircleFilter.tsx` (rendered once) and the `.squircle` class on cards | Adapted in December 2026: only the shape is blurred and thresholded, and the card is cut to it (the published blend left a seam and tinted cards). Fields and pill buttons keep plain rounded corners |
| skiper106 "Smooth caret input" (free) | `SmoothInput.tsx`, used by TextField for text-like fields (dates keep the native input) | No dialkit (its defaults: spring 500/30/0.5); accepts `ref`; no demo wrapper; accent caret; guards for missing Font Loading API and ResizeObserver. Skiper's note: "not intended for production or accessibility-critical scenarios" — the native input stays underneath |

Other free candidates noted for later: skiper37 "Animated number" (for figures that change; it must keep tabular figures and only animate the display) and skiper101 "Custom tooltip".

**Where to look first:** the theme switch, animated tabs and segmented controls, drawers and bottom sheets, toasts, the number or amount change animation (it must keep tabular figures and never animate the stored value), and loaders. The full free catalogue must be reviewed in a browser at build time; it renders client-side and could not be listed in advance.

## 25. Requirements Traceability

| Design element | Requirement |
|---|---|
| INR formatting, paise-based `AmountText` / `CurrencyField` | §4 Currency |
| Five-tab bar, Settings in the top bar, module map | §5 Modules, §22 Main navigation |
| UPI apps as payment methods in PickerField, never as balance rows | §6 |
| Transaction form type tabs, required/optional split, attachments, shared expense | §7 |
| Category palette and icon picker; reassign-before-delete sheet | §8 |
| BudgetMeter with user warning %; budgets set monthly (no auto-copy UI) | §9 |
| Card rows (outstanding, available, due) in owed tone; unbilled vs statement labels | §10 |
| Investment tabs, mauve investment tone, status badges incl. IPO "Amount blocked" | §11 |
| Pending recurring queue, "Not counted yet" | §13 |
| Ledger tally, owed strip, drill-down, no tile grid | §14 Dashboard ("do not overcrowd") |
| ChartFrame, table view, honest scales, export confirmation | §15 |
| Net worth = Assets − Liabilities tally | §16 |
| PinPad, lockout without wipe, RecoveryKeyPanel, PrivacyCover, manual lock, notification copy | §18 |
| Two-step restore confirm, backup history list | §19 |
| Form rules, four data states, search/filter/sort, destructive confirmations | §22 Forms, Data screens |

Nothing in this design system adds functionality beyond MASTER_REQUIREMENTS.md.
