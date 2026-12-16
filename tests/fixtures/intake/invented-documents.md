# Invented deeds and leases (Phase 6 check)

Twenty made-up document images: 10 title deeds and 10 lease contracts. They stand in for real documents, which owners will not hand over before they buy (your decision, 16 December 2026).

- Every name, number and date is invented. Deed numbers and Ejar numbers start with 999. Tenants are invented firms.
- Each image has a red "test sample" banner, a TEST SAMPLE watermark and a footer saying it is not an official document. There is no official logo, seal or emblem.
- `invented-documents.json` is the answer key: for each document, the value a correct reading gives for every field the AI reader asks for. `alsoCorrect` lists other answers a reviewer should accept.
- Rebuild the images and the key with `node tests/fixtures/intake/make-invented-documents.mjs`.

## What each document tests

| Id  | File            | Tests                                                                    |
| --- | --------------- | ------------------------------------------------------------------------ |
| D01 | `d01-deed.jpg`  | Clean, plain layout.                                                     |
| D02 | `d02-deed.jpg`  | Number and area in Arabic-Indic digits.                                  |
| D03 | `d03-deed.jpg`  | Area with thousands separators.                                          |
| D04 | `d04-deed.jpg`  | Area in Arabic-Indic digits with an Arabic thousands mark and the unit.  |
| D05 | `d05-deed.jpg`  | Photographed at a slight angle.                                          |
| D06 | `d06-deed.jpg`  | Faded, low-contrast copy.                                                |
| D07 | `d07-deed.jpg`  | District written with the word حي in front.                              |
| D08 | `d08-deed.jpg`  | Deed date in Hijri only; the date is not one of the fields read.         |
| D09 | `d09-deed.jpg`  | Small print on a grey photographed background.                           |
| D10 | `d10-deed.jpg`  | Boundary lengths printed beside the total area, to tempt a wrong number. |
| L01 | `l01-lease.jpg` | Annual rent stated, paid once a year.                                    |
| L02 | `l02-lease.jpg` | Only the monthly rent is stated; the annual rent follows from it.        |
| L03 | `l03-lease.jpg` | Dates in Hijri only; the reading must convert them.                      |
| L04 | `l04-lease.jpg` | Two-year contract; only the total value is stated.                       |
| L05 | `l05-lease.jpg` | Arabic-Indic digits throughout; quarterly payments.                      |
| L06 | `l06-lease.jpg` | A paper contract with no Ejar number.                                    |
| L07 | `l07-lease.jpg` | Rent with separators and halalas.                                        |
| L08 | `l08-lease.jpg` | Photographed at an angle.                                                |
| L09 | `l09-lease.jpg` | Gregorian dates written day/month/year.                                  |
| L10 | `l10-lease.jpg` | Both Hijri and Gregorian dates shown; faded copy.                        |

## How they are sent

Each of the 10 test assets gets one deed and one lease, as an agent would send them from the phone.

| Asset code  | Type       | Deed | Lease |
| ----------- | ---------- | ---- | ----- |
| TEST-DOC-01 | LAND       | D01  | L01   |
| TEST-DOC-02 | LAND       | D02  | L02   |
| TEST-DOC-03 | WAREHOUSE  | D03  | L03   |
| TEST-DOC-04 | WAREHOUSE  | D04  | L04   |
| TEST-DOC-05 | BUILDING   | D05  | L05   |
| TEST-DOC-06 | BUILDING   | D06  | L06   |
| TEST-DOC-07 | REST_HOUSE | D07  | L07   |
| TEST-DOC-08 | LAND       | D08  | L08   |
| TEST-DOC-09 | WAREHOUSE  | D09  | L09   |
| TEST-DOC-10 | REST_HOUSE | D10  | L10   |

The browser test `tests/e2e/intake-documents.spec.ts` sends all 20 through the phone form and checks they reach the review queue. With AI reading on, the same answer key can be used to check the reviewer's marks.
