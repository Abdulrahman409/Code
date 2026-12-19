# Comparing properties and decline alerts

After-pilot item 6, decided 19 December 2026. This note sets out the rules the comparison page and its alerts follow, with examples worked by hand. The code is in src/lib/compare; the unit tests in tests/unit/decline.test.ts and tests/unit/compare.test.ts check every figure below.

## Where it shows

- The comparison page (/compare), in the menu under Trends. The portfolio manager and finance see the whole company; finance cannot change anything. An owner account sees only its own properties.
- A line on the owner page, "Decline alerts: N properties fell from their three-month average", which leads to the comparison page. It shows only when there is at least one alert.
- The Excel file of the comparison page: one sheet of alerts and one sheet per property type.
- No email or SMS.

## The figures

All figures come from frozen months (item 10), never from today's records.

| Figure | How it is worked out |
| --- | --- |
| Collection rate | Rent collected in the month over rent due in the month. None when nothing was due. |
| Occupancy | Let units over all units. None when the property has no units. |
| Arrears | All arrears bands added up, at the month end. |
| Net income (12 months) | Collected less expenses over the twelve months to the month end. |
| Yield on value | Net income (12 months) over market value. None without a market value. |

## Comparing with the type

- Each property is compared with the others of the same type (land, building, warehouse, rest house) in the latest frozen month.
- The benchmark is the type's median: the middle value, or the mean of the two middle ones when the count is even. A property with no value for a figure is left out of that figure's median.
- A figure worse than the median shows in amber: lower for every figure except arrears, where higher is worse.
- For an owner account the median is taken over that owner's own properties, since it sees no others.

## Decline alerts

The latest frozen month is compared with the average of the three calendar months before it. The thresholds are company settings with effective dates (Settings, administrator only); those in force on the last day of the latest month apply. Starting values:

| Figure | Alert when |
| --- | --- |
| Collection rate | 10 points or more below the average |
| Occupancy | 10 points or more below the average |
| Arrears | 25% or more above the average AND SAR 1,000 or more above it |
| Net income (12 months) | 10% or more below the average, only when the average is above zero |
| Yield | No alert of its own |

- A property must be in all three earlier months; a newer property raises nothing yet.
- For the collection rate and occupancy, a month without a rate is left out of the average, and the latest month must have one.
- A threshold with no value in force raises no alert for its figure.

## Co-owned properties

- Whether an alert fires is decided on the whole property's figures.
- A co-owner sees money (arrears, net income) as their share, by the shares frozen with the month: the latest month split by those shares, and the average times their parts over the total, rounded to the halala. Rates and the yield are the same for every holder.

## Examples worked by hand

1. Collection rate. Before: 100%, 100%, 100%. Latest: 9,000 of 10,000 SAR, 90%. The drop is exactly 10 points: alert. At 9,001 SAR (90.01%) the drop is 9.99 points: no alert.
2. Collection rate with a month with nothing due. Before: 100%, nothing due, 80%. Average of the two months with a rate: 90%. Latest 80%: 10 points down, alert.
3. Arrears. Before: 2,000 SAR each month. Latest 3,000 SAR: 50% and 1,000 SAR more, alert. Latest 2,999.99 SAR: only 999.99 SAR more, no alert.
4. Arrears on a larger base. Before: 10,000 SAR each month. Latest 12,000 SAR: 2,000 SAR more but only 20%, no alert. Latest 12,500 SAR: 25% and 2,500 SAR more, alert.
5. Net income. Before: 120,000 SAR each month. Latest 108,000 SAR: exactly 10% below, alert. A property whose average is a loss raises no net income alert.
6. Co-owned building, 5 of 8 and 3 of 8. Arrears 2,000 SAR each month before, 4,000 SAR latest: alert. The 3-of-8 holder sees 1,500.00 SAR against 750.00 SAR. Net income 120,000 SAR shows as 45,000.00 SAR for them; the yield stays 6%.
7. A small share. Held 7 of 8 and 1 of 8. Arrears go from 2,000 to 3,200 SAR (60% and 1,200 SAR more): alert. The 1-of-8 holder's own rise is only 150 SAR, but the rule reads the whole property, so they see the alert too, as 400.00 SAR against 250.00 SAR.
8. Medians. Three buildings collecting 100%, 50% and 80%: median 80%, so the 50% building shows in amber. Two warehouses with 1,000 and 3,000 SAR arrears: median 2,000 SAR, so the 3,000 SAR warehouse shows in amber.
