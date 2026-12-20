# Booking calendars

After-pilot item 14, route 3 (calendar links), chosen 20 December 2026. Built on the branch claude/after-pilot-build; it is not part of the pilot copy. The code is in src/lib/calendar; the tests are tests/unit/calendar.test.ts, tests/integration/calendar.test.ts and tests/e2e/calendar.spec.ts.

## The idea

Each booking app gives a host a calendar link for a listing (an address ending in .ics on most apps). The link shows which nights the app counts as taken. The manager pastes the link against the short-term unit. The platform downloads it every few hours and shows the taken nights for all units and apps on one page.

A calendar link carries dates only. It has no prices and no payouts, so income, commission and the official occupancy figure still come from the monthly booking statement (docs/short-term-rentals.md). The calendar adds what the statement cannot: what is booked from today onward.

## Where it shows

- Booking calendars (/short-term/calendar), in the menu under Finance after short-term rentals.
- Three figures: units with a calendar, nights taken in the next 30 days, possible double bookings.
- Possible double bookings: nights that two apps both show as a booking for the same unit.
- Current and coming nights: unit, app, from, until, nights, and how the app shows them (booked, closed, taken).
- Calendar links: app, last read, state, and for the manager "Read now" and "Remove".
- Add a calendar link (manager only).

## Who does what

| Role                           | Sees                                        | Can do                         |
| ------------------------------ | ------------------------------------------- | ------------------------------ |
| Portfolio manager              | Every calendar of the company               | Add, remove and read links now |
| Owner                          | Calendars of their own properties, no links | Read only                      |
| Finance                        | Every calendar of the company, no links     | Read only                      |
| Agent, reviewer, administrator | Nothing                                     | Nothing (the page is refused)  |

Another company's links and nights are never found, whatever the role.

## Rules

1. Only a unit that is let by the night now can take a link. At most 8 links per unit.
2. A link must be https and on an app in the allowed list: airbnb.com, booking.com, gathern.co, agoda.com, expedia.com, vrbo.com, almosafer.com, or their sub-domains. The list can be replaced with CALENDAR_ALLOWED_HOSTS. A link with a user name, a password or a port is refused.
3. Links are read again when the page is opened and the last try is older than CALENDAR_REFRESH_MINUTES (180 unless set, never under 15). The page waits up to 8 seconds; slower downloads finish behind it. "Read now" reads one link at once, but not twice within a minute.
4. On each read, the current and coming nights of the link are replaced by what the app shows. Nights that already ended are kept as last read.
5. If a read fails, the nights already held stay, and the link shows a short reason: link refused, app not reachable, file too large, link no longer works, not a calendar file.
6. How a night is shown comes from the entry's title: "booked" when the app says reserved, "closed" when it says not available, otherwise "taken". Some apps (Booking.com is one) show their own bookings as closed days.
7. A possible double booking is counted only when two different links both show "booked" on the same night of the same unit. Closed days are left out, because an app that copies another app's calendar shows its bookings that way. A stay that ends the day another begins is not a clash.
8. Nights taken in the next 30 days: each night of a unit counts once, whichever apps show it, booked or closed.

## Privacy and safety

- No guest names or phone numbers are stored. An entry's title and notes are read once to tell booked from closed and are then dropped. Only the dates, the app's entry id and the kind are kept.
- The link itself is private: whoever holds it can see the unit's taken dates. It is shown only to the manager, with its private part hidden, and it is masked in the audit log.
- Adding and removing a link is in the audit log. The repeated reads are not, since they only copy what the app shows.
- The server makes one kind of outside call for this feature: a plain download of the link from the app. Nothing about the portfolio is sent. Each address is checked again on every redirect, addresses inside the machine or the office network are never fetched, the download is limited to 2 MB and 15 seconds.
- The server needs to reach the apps over the internet for this to work. On the office network without internet, links show "app not reachable" and the last nights read stay.

## The demo and the tests

With CALENDAR_SOURCE=sample nothing is downloaded: an invented calendar is made from the link itself. The demo profile and the browser tests use it. The demo data adds sample links to its short-term units, with one night booked twice on the first unit so the alert shows. Never set it on a server with real data.

## Not done, and open points

- Whether Gathern gives hosts a calendar link is not confirmed. Its address is on the allowed list so a link can be tried; a Gathern host needs to check.
- No money, no guest data, no booking reference: those need a channel manager or a client's own system (routes 1 and 2 in docs/PROGRESS.md).
- Reads happen when someone opens the page, not on a timer. A timer would need a scheduled job on the server.
- No comparison yet between calendar nights and statement bookings for past months.
- No email or message when a possible double booking appears.
