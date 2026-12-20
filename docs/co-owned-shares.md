# Co-owned properties: hand calculation check

How the app counts a co-owned property, with every figure worked by hand.
The rules were decided on 19 December 2026 (see the decisions entry in
docs/PROGRESS.md). The owners, properties and amounts below are invented. The
unit test `tests/unit/shares-reference.test.ts` checks each figure to the halala.

## Rules

| Rule                                                                                                                                                                                                              | In the app                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Shares are parts of a total, as on the deed (3 of 8). The parts add up exactly to the total.                                                                                                                      | Co-owners form on the property, for the portfolio manager only                       |
| The owner already on the property is its lead owner and always holds a share.                                                                                                                                     | The lead owner's row cannot be removed                                               |
| A co-owner sees the whole property: units, leases, files, and the other holders' names and shares.                                                                                                                | Property page, side drawer and history                                               |
| An owner account's dashboards and reports count only its share of the money. Staff see everything whole.                                                                                                          | Owner page, overview, net income, classification, fees, trends and their Excel files |
| Each holder's part of an amount is rounded down to the halala. The halalas left over go one at a time to the largest shares; equal shares go in order of owner name. The parts always add up to the whole amount. | `splitHalalas` in src/lib/shares/rules.ts                                            |
| A negative amount (a net loss) is split by its size and given back negative.                                                                                                                                      | Same                                                                                 |
| White land fee on a co-owned plot: "co-ownership rule pending". No fee, left out of the owner's counted area and every total, never 0.                                                                            | Until the regulation's rule for co-owned land is confirmed                           |
| A past month keeps the shares as they stood when it was frozen. A later change of shares does not change it.                                                                                                      | Trends pages and the overview's past months                                          |

Kept whole on purpose: the property page and side drawer (they describe the
property), and the lease and arrears lists (they describe what a tenant owes).

## Example 1: rounding with three holders

A deed of 10 parts: owner A holds 4, Badr (بدر) 3, Saad (سعد) 3.
An amount of SAR 1,000.02 = 100,002 halalas.

1. Rounded down: A 100,002 × 4/10 = 40,000.8 → 40,000; Badr 100,002 × 3/10 = 30,000.6 → 30,000; Saad 30,000.
2. Given out: 100,000. Left over: 2 halalas.
3. The first goes to the largest share, A. The second goes to the next in line: Badr and Saad hold the same share, and Badr comes first by name.
4. Result: A **400.01**, Badr **300.01**, Saad **300.00**. Total 1,000.02.

## Example 2: net income, 5 of 8 and 3 of 8

A building held 5 of 8 by the lead owner and 3 of 8 by a co-owner. The whole
figures are the hand-checked example of the net income page: value 1,000,000.00,
bought for 800,000.00, collected 55,000.50, expenses 5,000.50.

| Figure         | Whole        | Co-owner, 3 of 8                               | Lead owner, 5 of 8                    |
| -------------- | ------------ | ---------------------------------------------- | ------------------------------------- |
| Collected      | 55,000.50    | 5,500,050 × 3/8 = 2,062,518.75 → **20,625.18** | 55,000.50 − 20,625.18 = **34,375.32** |
| Expenses       | 5,000.50     | 500,050 × 3/8 = 187,518.75 → **1,875.18**      | **3,125.32**                          |
| Net income     | 50,000.00    | **18,750.00**                                  | **31,250.00**                         |
| Value          | 1,000,000.00 | **375,000.00**                                 | **625,000.00**                        |
| Purchase price | 800,000.00   | **300,000.00**                                 | **500,000.00**                        |
| Yield on value | 5.00%        | 18,750.00 / 375,000.00 = **5.00%**             | **5.00%**                             |
| Yield on cost  | 6.25%        | 18,750.00 / 300,000.00 = **6.25%**             | **6.25%**                             |

The leftover halala of collected and of expenses goes to the larger share,
the lead owner. Collected and expenses are split first and the net worked
out from the split figures, so each holder's net is their collected minus
their expenses.

## Example 3: a net loss

A net of −0.05 (−5 halalas), 5 of 8 and 3 of 8: by size, 5 × 5/8 = 3.125 → 3 and
5 × 3/8 = 1.875 → 1, the leftover halala to the lead owner. Result: lead owner
**−0.04**, co-owner **−0.01**.

## Example 4: white land on a co-owned plot

An owner has a plot of their own of 3,000.00 m² and leads a co-owned plot of
6,000.00 m² at SAR 1,500.00 in zone 1.

1. The co-owned plot shows "co-ownership rule pending": no value, no fee.
2. Counted area: 3,000.00 m². Under 5,000, so the owner's own plot is not due.
3. Owner total: **SAR 0**, with a note that one co-owned plot was not counted.

Whole and counted, the two plots would make 9,000.00 m², and the co-owned plot
alone would carry 6,000.00 × 1,500.00 × 10% = SAR 900,000.00. That is why the
status says pending rather than not due: the figure depends on a rule not yet
confirmed.

## Example 5: a past month

Rent of 10,000.01 due and collected in the month, frozen with shares 5 of 8
and 3 of 8. The shares later change to 4 of 8 each.

1. The month keeps 5 of 8 and 3 of 8.
2. Co-owner: 1,000,001 × 3/8 = 375,000.375 → **3,750.00**. Lead owner: **6,250.01**.
3. A month frozen before the shares were recorded is shown to the lead owner whole, and not to the co-owner.

## Not covered yet

- How co-owned land counts toward the white land threshold (Article 2(3) and
  Article 7(4)). Until it is confirmed, co-owned plots show "rule pending".
- Shares from the Excel import or the phone form. They are entered on the
  property's co-owners form only.
- Former co-owners: their names show as "—" in a property's history for an
  owner account, since an owner account sees only the current holders' names.
- A month rebuilt later from the records uses the shares at the time it is
  rebuilt.
