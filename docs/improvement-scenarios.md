# Improvement scenarios per property

After-pilot item 7, decided 19 December 2026. This note sets out the rules the scenarios follow, with examples worked by hand. The code is in src/lib/scenarios; the unit tests in tests/unit/scenarios.test.ts and tests/unit/scenario-plan.test.ts check every figure below.

## Where it shows

- On each property: the button "Improvement scenarios" opens the property's options side by side against keeping it as it is.
- The list of properties with scenarios (/scenarios), in the menu under Overview, with each property's best option and the owners' choices.
- The Excel file of the list: one row per option of each property.
- No email or SMS.

## Who does what

| Role                           | Sees                                                 | Can do                                                                              |
| ------------------------------ | ---------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Portfolio manager              | Every property of the company                        | Add, edit and delete options; change the starting point or return it to the records |
| Owner                          | Their own properties, and those they hold a share of | Mark the option they prefer                                                         |
| Finance                        | Every property of the company                        | Read only                                                                           |
| Agent, reviewer, administrator | Nothing                                              | Nothing                                                                             |

The administrator keeps the discount rate and the period in Settings, with effective dates. Starting values: 8% a year over 5 years.

## The options

| Option              | What the manager enters                                                                      |
| ------------------- | -------------------------------------------------------------------------------------------- |
| Keep as it is       | Nothing: it comes from the records (see below). The manager may change it once per property. |
| Lease better        | A yearly rent for each unit and the month it is let from.                                    |
| Renovate then lease | The works cost, the works months, and the rents after the works.                             |
| Sell                | The sale price (starts from the market value on record) and the selling costs.               |

Developing land is left for later.

## The starting point (keep as it is)

- Each unit with a lease in force today is let from month 1 at that lease's yearly rent, renewed at the same rent through the period. A vacant unit stays vacant.
- Expenses each year are those paid in the last 12 months.
- The fee is today's fee: the vacant property fee when the building is due one, or the white land fee when the plot is due one. A co-owned plot whose rule is still pending counts no fee.
- The market value is the one on record (for land, area times price per square metre).

An option starts from the same point. Its expenses field, left empty, uses the starting point's; its unit rows start from today's leases.

## How each option is worked out

- Month 1 is the first month. Year 0 is now; years 1 to N follow.
- Rent: each unit earns a twelfth of its yearly rent for each month it is let. Rents stay flat unless a yearly increase is entered, applied from year 2. Each year's rent is rounded to the halala.
- Expenses: the yearly amount in every year, also during works.
- Fee: a twelfth a month while it applies. The vacant property fee stops from the first month any unit earns rent; it never stops if nothing is let. The white land fee never stops. A sale ends every fee.
- Renovate: the works cost is paid now (year 0). No unit earns rent during the works months, so a unit's rent starts at the later of its own month and the month after the works.
- Sell: the sale price less selling costs now, then nothing.

## The measures

| Measure                   | How it is worked out                                                                                                                                                                                     |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Net cash over the period  | Year 0 plus every year's rent less expenses and fee, not discounted.                                                                                                                                     |
| Change against keeping it | The option's net cash less that of keeping it as it is.                                                                                                                                                  |
| Present value             | Each year's cash divided by (1 + rate) to the power of the year; year 0 is not discounted. Not shown when no rate is in force.                                                                           |
| Change in present value   | The option's present value less that of keeping it as it is.                                                                                                                                             |
| Yield on market value     | The yearly net once settled over the market value: the yearly rents of the units that end up let, less expenses, less a fee that never stops. No growth. Not shown for a sale or without a market value. |
| Payback                   | For a renovation only: the first month in which the extra cash against keeping it, month by month, has covered the works cost. "Not within the period" when it never does.                               |

The best option on the list is the one with the largest gain in present value, or in net cash when no rate is in force. When no option gains anything, the list says so.

## Co-owned properties

Everything is worked out on the whole property first. An owner account then sees the money as its share: for 3 of 8 parts, three eighths of each amount, rounded to the halala the same way as elsewhere. Percentages and months are the same for everyone.

## Examples

A building with three units worth 2,000,000 SAR, 12,000 SAR of expenses a year, two units let at 60,000 SAR each and one vacant, over 5 years at 8%. The present value of 1 a year for 5 years at 8% is 3.99271004.

1. Keep as it is: 120,000 rent less 12,000 expenses = 108,000 a year; 540,000 over 5 years. Present value 108,000 × 3.99271004 = 431,212.68. Yield 108,000 / 2,000,000 = 5.4%.
2. Lease better, the vacant unit at 48,000 from month 4: 144,000 in year 1 (9 months of the new unit), then 156,000 a year; 768,000 in all, 228,000 more. Present value 611,751.65, 180,538.97 more. No cost, so no payback. Yield (168,000 − 12,000) / 2,000,000 = 7.8%.
3. Renovate for 300,000 over 6 months, then all three units at 70,000: −300,000 now, 93,000 in year 1 (6 months of 210,000 less 12,000), then 198,000 a year; 585,000 in all, 45,000 more. Present value 393,334.37, 37,878.31 less, because the cost comes first. Yield 9.9%.
4. The same renovation pays back in month 54: against keeping it, 10,000 less a month during the works (60,000), then 7,500 more a month; 360,000 / 7,500 = 48 months after month 6.
5. Sell at 2,100,000 less 52,500 costs: 2,047,500 now and nothing after. Present value 2,047,500, which is 1,616,287.32 more than keeping it.
6. A vacant property fee of 20,000 a year on a building let from month 4: 3 months of fee in year 1 (5,000), none after, and no fee in the settled yield. Kept as it is with nothing let, the fee runs every year and the settled net falls from 108,000 to 88,000.
7. Rents rising 5% a year from year 2 on 100,000: 100,000, 105,000, 110,250.
8. A co-owned building held 3 of 8 by the owner, with 240,000 of net cash over 5 years if kept: the owner sees 90,000. Leasing its vacant unit at 40,000 from month 4 brings 430,000 (the owner's share 161,250), 190,000 more (71,250).
