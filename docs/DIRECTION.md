# Product direction

Recorded 15 December 2026 at the request of Abdulrahman Alsharif.

This document holds who the product is for beyond the pilot and what each client segment needs. It does not change the pilot scope: docs/BRIEF.md still governs the first version, and nothing in the backlog below is built before the pilot ends unless it is agreed and recorded in docs/PROGRESS.md first.

## Client segments (as written by Abdulrahman Alsharif)

**العملاء:**

**شركات ومكاتب إدارة الأملاك**
التوسع بعدد وحدات أكبر بنفس الفريق، تقليل تسرب الإيرادات، والاحتفاظ بالملاك.
توحيد التحصيل والصيانة والامتثال، بوابة شفافية للملاك، وتجهيز منظم لملفات المتابعة والتعثر لرفع الإنتاجية وحماية السمعة.

**الملاك الأفراد**
دخل منتظم، راحة بال، وضبط للصيانة والتكاليف دون مطاردة أو فوضى.
متابعة التحصيل والمصروفات وصافي العائد في صورة مبسطة، وتوثيق الصيانة، وتنبيهات استباقية للمواعيد والالتزامات.

**المستثمرون والصناديق**
رؤية موحدة لأداء المحفظة، مقارنة الأصول والمشغلين، وتقليل المخاطر وتعظيم العائد.
مؤشرات موحدة لصافي الدخل التشغيلي والإشغال والتكاليف، رصد مبكر للتعثر أو تراجع الأداء، ومقارنة سيناريوهات التحسين.

**المطورون العقاريون**
إدارة ما بعد التسليم، الضمانات، واتحاد الملاك دون تآكل السمعة.
ربط بيانات الأصول والضمانات والملاحظات بالتشغيل المستمر، ومتابعة الالتزامات ،والرسوم والخدمات.

**مشغلو الإيجار قصير المدى** (added 16 December 2026 from a prospect: one owner, 62 apartments across Riyadh, rented short term)
Oversight: every unit in one place (map, deeds, photos), which units earn and which sit empty, revenue per unit per month, nightly occupancy, average nightly rate and revenue per available night, platform commissions and cleaning costs.
Operations: a booking calendar per unit, check-in and check-out, cleaning and maintenance tasks between stays, and bookings from the platforms (Gathern, Airbnb, Booking). Airbnb opens its connection only to approved partners and channel managers; the terms of Gathern and Booking are not yet checked. A platform link may need an outside paid service, which needs your approval first.

## What the first version already covers

| Need                                                | Segments                                | Where in the build                                                        |
| --------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------- |
| Collection tracking, less lost revenue              | Management companies, individual owners | Phase 4: payment schedule, collections, arrears ageing, uncollected units |
| Early warning of payment default                    | Management companies, investors         | Phase 4 arrears bands; Phase 7 "collection-distressed" status             |
| Alerts ahead of dates and obligations               | Individual owners, developers           | Phase 4 lease expiry alerts; Phase 7 white land and vacant property fees  |
| A clear view for owners                             | Management companies, individual owners | Owner role limited to its own assets; Phase 8 owner dashboard             |
| Several owners under one management company         | Management companies                    | Phase 1: organization, then owner, then asset                             |
| Occupancy figures                                   | Investors                               | Phase 4 (from leases); Phase 8 dashboard                                  |
| Comparing operators                                 | Investors                               | Phase 8 agent scorecards: collection, vacancy, data completeness          |
| Asset data ready for operations later               | Developers                              | Phase 2: building main systems (HVAC, lifts, fire)                        |
| One verified register, imported from existing files | All                                     | Phases 2, 3 and 5                                                         |

## After-pilot backlog

Ordered by how many segments ask for it. Each item is estimated, and the brief's out-of-scope list is reviewed, only when it is picked up.

| #   | Item                                                                                                                                                                                                                  | Segments                                            | Note                                                                                                                                                       |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Maintenance: requests, work orders, documentation, linked to assets and units                                                                                                                                         | Management companies, individual owners, developers | The brief's third stage ("facility management"); out of the first version                                                                                  |
| 2   | Expenses and costs per asset, net yield and net operating income (NOI)                                                                                                                                                | Individual owners, investors                        | Needs an expense record; keep it short of general accounting, which the brief rules out                                                                    |
| 3   | Default and follow-up case files: tenant history, contacts made, next step                                                                                                                                            | Management companies                                | Builds on Phase 4 arrears; legal representation stays out                                                                                                  |
| 4   | Owner portal for a management company's clients: read-only view of their assets, collection and reports                                                                                                               | Management companies                                | Builds on the owner role and the Phase 8 dashboard                                                                                                         |
| 5   | Compliance obligations beyond fees: licences, certificates, renewal dates, with alerts                                                                                                                                | Management companies, developers                    | Same alert pattern as lease expiry                                                                                                                         |
| 6   | Comparing assets with each other, and performance decline alerts                                                                                                                                                      | Investors                                           | Within the client's own portfolio; outside benchmarks stay out until agreed                                                                                |
| 7   | Improvement scenarios: compare options per asset (for example lease, develop, sell)                                                                                                                                   | Investors                                           | Linked to the ranking model the brief plans to replace after the pilot                                                                                     |
| 8   | Post-handover for developers: warranties per unit and system, owners' association, service charges                                                                                                                    | Developers                                          | New area; Phase 2 building systems are the starting point                                                                                                  |
| 9   | Online rent collection and Ejar integration                                                                                                                                                                           | Management companies, individual owners             | Out of the first version in the brief; only through an approved integration route                                                                          |
| 10  | Business intelligence: monthly snapshots of the key figures, trends, filters by district, owner, asset type and agent, drill-down to the assets and payments behind a figure, targets with alerts                     | All segments                                        | Decided 16 Dec 2026: after the pilot. Built inside the app first (data stays in Saudi Arabia); an outside BI tool only with your approval. Overlaps item 6 |
| 11  | Short-term rental oversight: an apartment asset type, platform statements imported monthly, revenue, nightly occupancy, average nightly rate and revenue per available night per unit, commissions and cleaning costs | Short-term rental operators                         | Asked for 16 Dec 2026 (oversight and operations). Timing not yet decided                                                                                   |
| 12  | Short-term rental operations: booking calendar per unit, check-in and check-out, cleaning and maintenance tasks, bookings from the platforms                                                                          | Short-term rental operators                         | Asked for 16 Dec 2026. A different kind of product (a property management system); platform links depend on access the platforms grant                     |

## How this is used

- During the pilot, these segments guide naming and structure where a choice costs nothing extra (for example keeping per-asset figures easy to add up later). They never add scope on their own.
- At the end of the pilot, this backlog is reviewed with the pilot's results, and items are chosen, estimated and added to docs/PROGRESS.md as new phases.
