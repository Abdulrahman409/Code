# White land fee: hand calculation check

Phase 7 asks that the fee match a reference calculation for the same inputs.
The ministry's online calculator needs a Nafath sign-in, so the reference is
the published executive regulation, worked by hand (decided 16 December 2026).
The checks on real plots move to the pilot (Phase 10).

Source: the executive regulation of the white land fees law, published in Umm
al-Qura on 22 August 2025 (28/2/1447H), as reproduced in full by Al Eqtisadiah
on the same day. The original Umm al-Qura text was not read directly.

The owners, plots and prices below are invented.

## Rules used

| Rule                                                                                                           | Regulation               | In the app                                                                                 |
| -------------------------------------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------ |
| Yearly fee = rate × value of the land                                                                          | Article 6(2)             | Same                                                                                       |
| Rates: zone 1 10%, zone 2 7.5%, zone 3 5%, zone 4 2.5%, zone 5 none                                            | Article 6(2)             | Rates come from the fee settings table                                                     |
| Zone 5 land pays nothing but counts toward the owner's total                                                   | Article 6(2), fifth tier | Same                                                                                       |
| The fee applies when the land, or the owner's white land in the city added together, is not less than 5,000 m² | Article 7(4)             | Same since 16 December 2026 (before, exactly 5,000 m² paid nothing)                        |
| The land value is set by a technical committee with licensed valuers                                           | Article 3                | The reviewed price per m² stands in for the committee's value: value = area × price per m² |

## The three owners

### Owner 1: two plots, total 8,345.67 m²

| Plot   | Area (m²) | Price per m² (SAR) | Zone | Rate |
| ------ | --------- | ------------------ | ---- | ---- |
| REF-1A | 6,000.00  | 1,200.00           | 1    | 10%  |
| REF-1B | 2,345.67  | 1,234.56           | 4    | 2.5% |

1. Total area: 6,000.00 + 2,345.67 = 8,345.67 m². Not less than 5,000, so the fee applies.
2. REF-1A value: 6,000.00 × 1,200.00 = SAR 7,200,000.00. Fee: 7,200,000.00 × 10% = **SAR 720,000.00**.
3. REF-1B value: 2,345.67 × 1,234.56 = SAR 2,895,870.3552. Fee: 2,895,870.3552 × 2.5% = 72,396.75888, rounded to the halala: **SAR 72,396.76**.
4. Owner total: 720,000.00 + 72,396.76 = **SAR 792,396.76** a year.

### Owner 2: exactly 5,000 m², one plot in zone 5

| Plot   | Area (m²) | Price per m² (SAR) | Zone | Rate |
| ------ | --------- | ------------------ | ---- | ---- |
| REF-2A | 3,000.00  | 900.00             | 3    | 5%   |
| REF-2B | 2,000.00  | 600.00             | 5    | none |

1. Total area: 3,000.00 + 2,000.00 = 5,000.00 m². The zone 5 plot counts. Not less than 5,000, so the fee applies.
2. REF-2A value: 3,000.00 × 900.00 = SAR 2,700,000.00. Fee: 2,700,000.00 × 5% = **SAR 135,000.00**.
3. REF-2B: zone 5, **SAR 0**.
4. Owner total: **SAR 135,000.00** a year.

### Owner 3: under the threshold

| Plot   | Area (m²) | Price per m² (SAR) | Zone | Rate |
| ------ | --------- | ------------------ | ---- | ---- |
| REF-3A | 4,800.00  | 1,500.00           | 2    | 7.5% |

1. Total area: 4,800.00 m². Less than 5,000, so no fee.
2. Value is still shown: 4,800.00 × 1,500.00 = SAR 7,200,000.00.
3. Owner total: **SAR 0**.

## Result

The app gives the same figures to the halala for all three owners
(`tests/unit/white-land-reference.test.ts`).

## Not covered by the app yet

These parts of the regulation are not calculated. Each needs your decision
before the pilot:

- Co-owned land: each co-owner pays in proportion to their share (Article
  2(3)). The register records shares since 19 December 2026, but how a
  co-owned plot counts toward the 5,000 m² threshold is not confirmed yet, so
  a co-owned plot shows "co-ownership rule pending" with no fee (see
  docs/co-owned-shares.md).
- Conditions for the fee to apply (Article 7): the land must be white land,
  developable, inside the announced scope, and in one of the listed uses. The
  app assumes the reviewer has checked this when setting the zone.
- Suspension (Article 8), for example when disposal or licences are blocked.
- Article 6(1)(c) lets the ministerial decision set the minimum area per city.
  The threshold is already a setting, so a different city value can be entered.
