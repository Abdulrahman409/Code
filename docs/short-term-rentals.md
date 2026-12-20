# Short-term rental statements

After-pilot item 11, rules agreed 19 December 2026. This note sets out how units let by the night are recorded and how their figures are worked out, with examples worked by hand. The code is in src/lib/shortterm; the unit tests in tests/unit/shortterm.test.ts and tests/unit/net-income.test.ts, and the browser tests in tests/e2e/short-term-report.spec.ts, tests/e2e/short-term-effects.spec.ts and tests/e2e/statements.spec.ts check every figure below.

## Where it shows

- On each unit: "Mark as short-term" with the date it starts, and "End short-term" with the first day it stops.
- Booking statements (/short-term/statements): download the template, upload a file, match its columns, check the preview, confirm.
- Short-term rentals (/short-term), in the menu under Finance after net income: one month at a time, per unit, per platform, and the last twelve months.
- The Excel file of that page: three sheets (units, platforms, months).
- Net income, the frozen months, and the property page (unit list and expenses).
- No email or SMS. No link to any platform in the pilot copy. On the build branch, booking apps' calendar links show coming nights (docs/booking-calendars.md); money still comes only from statements.

## Who does what

| Role                           | Sees                                                                   | Can do                                         |
| ------------------------------ | ---------------------------------------------------------------------- | ---------------------------------------------- |
| Portfolio manager              | Every short-term unit of the company                                   | Mark units, upload and confirm statements      |
| Owner                          | Their own units; for a property they hold a share of, their share only | Read only                                      |
| Finance                        | Every short-term unit of the company                                   | Read only                                      |
| Agent, reviewer, administrator | Nothing                                                                | Nothing (the page is refused, the export 403s) |

Another company's units, statements and bookings are never found, whatever the role.

## Marking a unit short-term

- Only apartments and whole-property units (a rest house) can be let by the night.
- A unit is short-term from its start date up to the day before its end date, or with no end. It may have several periods over time; they must not overlap.
- No lease may overlap a short-term period, either way round. A unit earns from its leases or from bookings, never both on the same day.

## The statement file

- One row per booking. Our template has the columns below; a platform's own file works too once its columns are matched.
- The match is remembered for the next statement.
- Columns set to "Not read", such as guest names and phone numbers, are ignored. They are never read or saved, and the uploaded file is deleted once the upload is confirmed or cancelled.

| Field                | Notes                                                                      |
| -------------------- | -------------------------------------------------------------------------- |
| Property code        | Required.                                                                  |
| Unit code            | May be left out when the property has one unit.                            |
| Platform             | Required, as written (Airbnb, Gathern, Booking.com, direct).               |
| Booking reference    | Required.                                                                  |
| Check-in             | Required.                                                                  |
| Check-out or nights  | One of them. When both are given they must agree.                          |
| Gross amount         | Required, in riyals.                                                       |
| Commission or payout | Commission from its column, or the gross less the payout. Neither means 0. |
| Status               | Empty means confirmed. Other words are matched to confirmed or cancelled.  |
| Currency             | Optional. When matched it must say riyals.                                 |

## The preview

Each row is shown as new, replaced, unchanged or rejected before anything is saved. A rejected row gives its reason:

| Reason                                          | When                                                                                                      |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| No unit in the register                         | The property and unit codes do not match a unit.                                                          |
| The property has several units                  | The unit code is missing and the property has more than one unit.                                         |
| Nights must be a whole number from 1 to 999     | The nights column holds something else.                                                                   |
| Check-out must be after check-in                | The days are the wrong way round or the same.                                                             |
| The nights do not match                         | Check-in plus nights is not the check-out day.                                                            |
| The payout or commission is more than the gross | The row's amounts cannot be right.                                                                        |
| Unknown status                                  | A status word not yet matched.                                                                            |
| Amounts must be in riyals                       | The currency column names another currency.                                                               |
| The unit is not let by the night on these days  | A confirmed booking's nights fall outside the unit's short-term periods; a cancelled one's check-in does. |
| Overlaps another booking                        | A confirmed booking shares a night with another confirmed booking on the unit.                            |
| Appears earlier in this file                    | The same platform and reference twice in one file: the later row.                                         |

The same platform and reference in a later file replaces the booking saved earlier; the same values again change nothing. Uploading a month twice never counts it twice.

## The figures

- A booking's nights are the days from check-in up to the day before check-out.
- A booking that crosses a month end is split by nights. Its amount and commission are shared by nights, rounded so the parts add up to the whole to the halala.
- A cancelled booking counts no nights. Any amount still paid counts as revenue in its check-in month.
- Available nights are every night the unit is short-term in the month.

| Measure                     | How it is worked out                           |
| --------------------------- | ---------------------------------------------- |
| Occupancy                   | Booked nights over available nights.           |
| Average nightly rate        | Revenue over booked nights.                    |
| Revenue per available night | Revenue over available nights.                 |
| Net after commission        | Revenue less commission.                       |
| Net income                  | Net after commission less the unit's expenses. |

Each rate is left empty when its divisor is zero. For several units, the measures are worked out from the sums, never by averaging the units' rates.

### Worked example: November 2026

A building with two apartments.

Unit 1, short-term from 1 November: 30 nights available.

- AIR-1 on Airbnb, 3 to 8 November: 5 nights, 2,500.00, commission 375.00.
- GAT-1 on Gathern, 28 November to 3 December: 5 nights, 1,000.00, commission 100.00. Three nights fall in November (28, 29, 30) and two in December, so November takes 600.00 and 60.00, December 400.00 and 40.00.
- An expense of 300.00 on 10 November that names the unit.

| Unit 1                      | Figure                       |
| --------------------------- | ---------------------------- |
| Booked nights               | 5 + 3 = 8                    |
| Revenue                     | 2,500.00 + 600.00 = 3,100.00 |
| Commission                  | 375.00 + 60.00 = 435.00      |
| Occupancy                   | 8 / 30 = 26.7%               |
| Average nightly rate        | 3,100.00 / 8 = 387.50        |
| Revenue per available night | 3,100.00 / 30 = 103.33       |
| Net after commission        | 3,100.00 − 435.00 = 2,665.00 |
| Net income                  | 2,665.00 − 300.00 = 2,365.00 |

Unit 2, short-term from 16 November: 15 nights available.

- GAT-2 on Gathern, 20 to 22 November, cancelled with 200.00 kept: no nights, 200.00 of revenue in November.
- Occupancy 0 / 15 = 0%, no average rate, revenue per available night 200.00 / 15 = 13.33, net income 200.00.

The building: 45 nights available, 8 booked, revenue 3,300.00, commission 435.00, expenses 300.00.

- Occupancy 8 / 45 = 17.8%, not the average of 26.7% and 0%.
- Average nightly rate 3,300.00 / 8 = 412.50.
- Revenue per available night 3,300.00 / 45 = 73.33.
- Net income 2,565.00.
- By platform: Airbnb 2,500.00 (75.8%), Gathern 800.00 (24.2%).

In December, unit 1 shows the other 2 nights of GAT-1 and its 400.00.

### Rounding

A 3-night booking of 100.00 is shared 33.33, 33.34 and 33.33. Each part is the running total rounded, less the parts before it, so the parts always add up to 100.00. The same rule splits a booking at a month end and at the edge of any range of days (net income, frozen months).

### Owners with a share

An owner who holds a share of a property sees their share of the money: revenue, commission, expenses and net. The nights and the rates stay those of the whole property, since a share does not change how often the unit was let.

Example: one third of a unit with 10 of 20 nights booked, 3,000.00 revenue, 450.00 commission and 300.00 expenses.

- Nights 10 of 20, occupancy 50%, average rate 300.00, revenue per available night 150.00 (from the whole).
- Revenue 1,000.00, commission 150.00, expenses 100.00, net income 750.00 (the share).

## Net income and the frozen months

- Net income adds a column "Short-term" when the company has short-term units: revenue less commission of bookings in the range, split by nights at the edges as above. Net is lease collections plus short-term, less expenses.
- In the example, net income for the building over a range holding all three bookings: short-term 2,500.00 − 375.00 + 1,000.00 − 100.00 + 200.00 = 3,225.00, expenses 300.00, net 2,925.00.
- Each frozen month counts the month's short-term net in its income, in the same way. No new columns were added to the frozen month.
- Short-term bookings stay out of lease arrears and out of lease occupancy.

## Expenses that name a unit

- An expense on a property with short-term units may name one of them. It then counts in that unit's net income on the short-term page.
- An expense left on the whole property always counts in net income for the property.
- On a property with only one unit, such as a rest house, an expense left on the whole property also counts for that unit on the short-term page when it is dated on a day the unit is short-term (decided 20 December 2026). Before the unit became short-term, it stays with the property only.
- On a property with several units, an expense left on the whole property counts for no unit on the short-term page.
- Example: a rest house short-term from 11 October. Expenses on the whole property of 400.00 on 5 October and 250.00 on 20 October, and 100.00 naming the unit on 25 October. The unit's October expenses are 250.00 + 100.00 = 350.00.
- A unit of another property is refused.

## Occupancy and the vacant property fee

- A unit short-term on a day is left out of the lease occupancy count and the vacant unit count for that day (dashboard, scorecards, classification, frozen let-unit count).
- For the vacant property fee, a short-term unit counts as in use, so a building with a short-term unit is partly let, not vacant. This is our reading; it needs checking against the official fee text before the pilot.
- The unit list on the property page shows "Short-term rental" in place of the occupancy and no vacancy date for such units.

## Not done

- Readers for each platform's own export layout beyond column matching.
- Nights blocked by the owner (item 12).
- VAT and tourism fees on bookings.
- Guest details of any kind.
