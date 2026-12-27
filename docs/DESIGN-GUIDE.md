# Design Layout & Look and Feel Guide

**Design Philosophy:** _Quiet Institutional Precision_ — the calm, paper-like legibility of a private-bank ledger paired with the operational clarity of a modern property management console. Every decision is Arabic-first, mirrors cleanly between RTL and LTR, and scales seamlessly from high-density desktop tables down to monochrome office laser prints.

---

## 1. Visual Identity & Design Tokens

### Colour System

Keep **Deep Teal-Navy** as the single institutional anchor, surrounded by warm architectural stone surfaces instead of stark white or cool "tech" greys. Avoid bright greens or royal blues that resemble Saudi government portals, and keep semantic status colours muted so tables stay calm even at high density.

| Token              | Role           | Hex                   | Usage & Notes                                                           |
| :----------------- | :------------- | :-------------------- | :---------------------------------------------------------------------- |
| `--brand-primary`  | Deep Teal-Navy | `#0D2B32`             | Primary logo, sidebar rail, primary CTAs, login panel, PDF accent rules |
| `--brand-hover`    | Slate Teal     | `#17434D`             | Hover states, active borders, secondary emphasis                        |
| `--brand-tint`     | Mist Teal      | `#EBF1F2`             | Selected table rows, subtle icon containers, active filter pills        |
| `--bg-canvas`      | Warm Stone     | `#F7F6F3`             | Main app background, tenant report backdrop, sales deck base            |
| `--bg-surface`     | Crisp Paper    | `#FFFFFF`             | Cards, data tables, modals, input fields, client logo badges            |
| `--bg-subtle`      | Muted Sand     | `#EFECE6`             | Table headers, secondary panels, disabled states                        |
| `--border-default` | Hairline Stone | `#E2DFD9`             | Card edges, table row dividers, input outlines (`1px solid`)            |
| `--border-strong`  | Slate Rule     | `#C9C5BC`             | Input focus rings, total rows, print dividers                           |
| `--ink-primary`    | Charcoal Ink   | `#131D20`             | Primary headings, body copy, financial totals                           |
| `--ink-secondary`  | Muted Slate    | `#526065`             | Subtitles, column headers, helper text                                  |
| `--ink-tertiary`   | Quiet Grey     | `#7D8A8E`             | Timestamps, placeholders, footer metadata                               |
| `--status-settled` | Deep Forest    | `#1F6B4D` / `#EAF4EF` | Paid rent, active lease, completed maintenance (text / fill)            |
| `--status-pending` | Warm Ochre     | `#945D14` / `#FDF5E7` | Due soon, in-progress maintenance, awaiting approval                    |
| `--status-alert`   | Muted Crimson  | `#9E2F2B` / `#FBECEB` | Overdue collection, urgent ticket, expired contract                     |
| `--print-mono`     | Laser Black    | `#000000` / `#4A4A4A` | Mandatory fallback for monochrome unit QR sheets and B&W PDFs           |

### Typography System

Retain **IBM Plex Sans Arabic** as the primary typeface across all Arabic screens, reports, and sales decks, paired with **IBM Plex Sans** for Latin screens and **IBM Plex Mono** for system references (lease numbers, deed/plot IDs, audit hashes, IBANs).

| Role                | Font Family                 | Weight       | Size (Desktop)      | Line Height | Rules                                                     |
| :------------------ | :-------------------------- | :----------- | :------------------ | :---------- | :-------------------------------------------------------- |
| **Page Title**      | IBM Plex Sans Arabic / Sans | 600 SemiBold | `24px` (`1.5rem`)   | `1.35`      | Tight, clear; never all-caps in Latin                     |
| **Section Heading** | IBM Plex Sans Arabic / Sans | 600 SemiBold | `18px` (`1.125rem`) | `1.4`       | Used for card headers and report blocks                   |
| **Body & Forms**    | IBM Plex Sans Arabic / Sans | 400 Regular  | `14px` (`0.875rem`) | `1.65`      | Generous height prevents Arabic dots/hamzas from clipping |
| **Table Cell**      | IBM Plex Sans Arabic / Sans | 400 / 500    | `13.5px`            | `1.5`       | Pair with `font-variant-numeric: tabular-nums`            |
| **Micro / Label**   | IBM Plex Sans Arabic / Sans | 500 Medium   | `12px` (`0.75rem`)  | `1.4`       | Table headers, status pills, audit metadata               |
| **KPI Figure**      | IBM Plex Sans               | 600 SemiBold | `28px` (`1.75rem`)  | `1.2`       | Always Western numerals (`0–9`) with `tabular-nums`       |
| **Reference ID**    | IBM Plex Mono               | 400 Regular  | `12.5px`            | `1.4`       | Unit codes, lease IDs, ticket numbers, timestamps         |

- **Currency & Numeral Standard:** Use Western Arabic numerals (`0–9`) consistently across Arabic and English interfaces for financial clarity and CSV/PDF parity. Render currency cleanly in tabular alignment (`145,000 ر.س` in Arabic; `SAR 145,000` in English) and keep currency symbols at 85% opacity (`--ink-secondary`) so numbers stand out first.

### Surfaces, Geometry & Iconography

- **Borders over Shadows:** Define hierarchy with `1px solid #E2DFD9` hairlines and subtle background contrast (`#FFFFFF` cards on `#F7F6F3` canvas). Reserve soft elevation (`0 8px 24px rgba(13, 43, 50, 0.08)`) exclusively for popovers, dropdowns, and slide-over drawers.
- **Corner Radii:** Keep geometry crisp and architectural: `6px` for cards and drawers, `4px` for buttons, inputs, and status badges, `2px` for table checkboxes. Avoid pill-shaped buttons or oversized rounded cards.
- **Iconography:** Use a single geometric outline icon family (`1.5px` uniform stroke, square or `1px` rounded caps—such as **IBM Carbon** or **Lucide**). Use concrete property/operations metaphors (parcel grid, warehouse, key, ledger, wrench, audit clock). Never use clouds, circuits, rockets, or abstract swooshes.
- **RTL / LTR Engineering Rules:** Author all layout CSS exclusively with logical properties (`margin-inline-start`, `padding-inline-end`, `border-inline-start`, `inset-inline-end`). Mirror directional icons (chevrons, back arrows, indent icons, sidebar collapse); never mirror universal icons (checkmarks, clocks, magnifying glasses, keys, QR codes).

---

## 2. Brand Co-Existence Architecture (Platform vs. Client)

Because management companies run portfolios for multiple owners under their own name inside the app, the platform identity must stay distinct without fighting the client's logo or colour palette.

| Surface                   | Primary Brand (Leads)               | Secondary Brand (Supports)                     | Visual Rule                                                                                                                                                                                    |
| :------------------------ | :---------------------------------- | :--------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Login Page**            | **Platform** (100%)                 | None                                           | Full platform identity, stacked logo, deep teal-navy architectural panel                                                                                                                       |
| **App Shell (Sidebar)**   | **Client** (Top Workspace Header)   | **Platform** (Sidebar Footer)                  | Client logo sits inside a standardized white `36px` container so any client colour works cleanly on the dark teal-navy rail; platform monochrome mark + subtle wordmark anchor the bottom edge |
| **Tenant Report Page**    | **Client** (Header + Property Name) | **Platform** (Footer Seal)                     | Tenants immediately trust they are messaging their landlord/manager; platform sits calmly at the bottom                                                                                        |
| **Printed Unit QR Sheet** | **Client** (Top Inline-Start)       | **Platform** (Top Inline-End or Bottom Corner) | Client owns the sheet header; standalone monochrome platform emblem (`12mm`) sits like a quality/verification seal                                                                             |
| **PDF Reports**           | **Client** (Letterhead)             | **Platform** (Verification Footer)             | Client letterhead leads; platform emblem + generated timestamp + user ID close each page                                                                                                       |
| **Sales Decks & Demo**    | **Platform** (100%)                 | Sample Client inside Demo UI                   | Platform brand owns slides; demo screen explicitly demonstrates how a prospect's own logo plugs into the top corner                                                                            |

- **Strict Colour Isolation:** Never let a client's brand colour re-skin the platform's buttons, tables, or status indicators. Client branding is contained strictly to their logo slot, workspace name, and PDF/QR headers so the product retains its calm, unmistakable visual signature.

---

## 3. Surface-by-Surface Layout Blueprints

### 1) Login Page

- **Structure (Desktop):** 55 / 45 split screen (`100vh`, zero scroll).
  - **Form Side (Right in RTL / Left in LTR):** Pure `#FFFFFF` canvas. Top inline-end holds a quiet `العربية / EN` toggle. Centered form block (`max-width: 380px`): stacked Platform logo, clear heading (`تسجيل الدخول إلى محفظتك`), Email/Phone + Password or OTP fields (`42px` height), single full-width `#0D2B32` submit button, and subtle support link below.
  - **Brand Side (Left in RTL / Right in LTR):** Solid Deep Teal-Navy (`#0D2B32`) panel overlaid with a faint drawn district plan (streets, blocks and plots in thin white lines, one plot filled; the same drawing sits behind the side menu's brand mark and behind page titles). Bottom inline-start carries one restrained value line (`إدارة أصولك وعقودك وتحصيلك في سجل واحد موثوق`)—zero stock photos of glass towers or Riyadh skylines.
- **Mobile:** Drops the teal side panel into a compact `6px` top accent bar above the stacked logo and form.

### 2) App Shell, Side Menu & Core Workspace

- **Layout Grid:** `248px` fixed collapsible sidebar (`#0D2B32`) + fluid main workspace (`#F7F6F3` canvas, `24px` outer padding, `12-column` grid with `16px` gutters, max content width `1440px`).
- **Side Menu Anatomy (Top to Bottom):**
  1. **Client Workspace Header:** White rounded square (`36×36px`) housing the client's logo + client name (`14px Medium`, `#FFFFFF`) + owner/portfolio switcher if managing multiple owners.
  2. **Operational Groups (separated by subtle `rgba(255,255,255,0.1)` rules):**
     - _النظرة العامة_ (Overview — unified KPI strip + upcoming collections + open tickets)
     - _الأصول_ (Portfolio — segmented cleanly by Land, Warehouses, Buildings, Rest Houses, and Units)
     - _العقود والمستأجرون_ (Leases & Tenants)
     - _المالية_ (Collections, Fees, Expenses, Owner Statements)
     - _الصيانة والعمليات_ (Maintenance Requests, Field Tasks, Unit QR Codes)
     - _الحوكمة_ (Audit Log / _سجل العمليات_ — immutable record of who did what)
  3. **Sidebar Footer:** User profile chip + quiet `45%` opacity monochrome Platform mark and wordmark (`منصة [الاسم]`).
- **Active Navigation State:** `3px` crisp off-white/stone vertical bar on the inline-start edge (`border-inline-start`) + `rgba(255,255,255,0.09)` row fill. Calm and unambiguous.
- **Tables & Slide-Over Inspection Pattern:**
  - Table headers sit on `#EFECE6` with sticky positioning; rows are `44px` tall on `#FFFFFF` with `1px` `#E2DFD9` bottom dividers.
  - Clicking any asset, lease, expense, or maintenance ticket opens a **`520px` slide-over drawer** from the inline-end edge (Left in RTL / Right in LTR), preserving filter state and table scroll position.
- **The "Who Did What" Audit Pattern:**
  - Every major record (asset, lease, payment, expense, ticket) includes a collapsible **Activity Log (_سجل التغييرات_)** tab displaying a crisp vertical hairline timeline: `[YYYY-MM-DD HH:MM]` in monospace · `User Name (Role)` · `Action` · `Old Value → New Value` (e.g., `تم تعديل قيمة الإيجار من 48,000 إلى 52,000 ر.س`).

### 3) Tenant Report Page (QR Mobile Flow)

- **Goal:** A tenant or warehouse supervisor scanning a wall sticker should file a clear report in under 30 seconds without logging in.
- **Structure:** Mobile-first single column (`max-width: 480px`, centered on `#F7F6F3`, `16px` padding).
  1. **Context Header Card (`#FFFFFF`):** Client logo + locked, pre-filled unit identifier derived from the QR token (e.g., `مستودع السلي رقم 4 · وحدة B2`) + subtle `AR / EN` toggle so non-Arabic field workers or tenants can submit accurately.
  2. **Guided Form:**
     - _Category Selector:_ Clean `2×3` grid of bordered geometric tiles (Electrical, Plumbing, AC/HVAC, Structural/Gate, Cleanliness, Other)—selected state switches to `#0D2B32` border and `#EBF1F2` fill.
     - _Details:_ Short description box + single tap-to-camera photo uploader (up to 3 thumbnails).
     - _Contact:_ Reporter name & mobile number.
     - _Primary CTA:_ Full-width `48px` `#0D2B32` submit button (`إرسال البلاغ`).
  3. **Confirmation Screen:** Clean check icon, large monospace ticket number (`#MT-2026-0841`), timestamp, and a button to save/share the reference.
  4. **Footer:** Compact monochrome Platform emblem + `مدار عبر [الاسم]`.

### 4) Printed Unit QR Sheet (A5 Standard / A4 Optional)

- **Print Constraint:** Engineered **black-first** (`#000000` on white stock) so it prints razor-sharp on any standard office laser printer or laminated sheet, and stays legible in dusty warehouses or bright rest houses.
- **Layout Blueprint (A5 Portrait — `148 × 210 mm`, `14mm` margins):**
  - **Outer Frame:** Single crisp `1pt` solid black border rule (`inset 10mm`).
  - **Header Row:** Client logo (`max-height 14mm`) + Client Name (inline-start) | Standalone Platform emblem (`10×10mm`, inline-end). Separated from body by a `0.75pt` rule.
  - **Unit Identification Block:** Asset Type label (`10pt Medium`, e.g., `مستودع` / `شقة سكنية` / `استراحة`) above large Asset & Unit Name (`22pt Bold`, e.g., `عمارة الياسمين — شقة 14`).
  - **QR Focal Zone (Centered):** `50×50mm` QR code generated at **Error Correction Level H (30%)** with `4mm` mandatory quiet zone, framed by subtle corner crop marks. Directly below: crisp two-line instruction in Arabic (`امسح الرمز للإبلاغ عن الصيانة أو الاستفسار عن الوحدة`) and one compact English line (`Scan to report maintenance or view unit info`).
  - **Footer Strip:** Fallback short URL in `IBM Plex Mono` (inline-start) + Management emergency phone number (inline-end) + tiny unit serial code (`UNIT-00412`).

### 5) PDF Reports (Owner Statements, Expense Ledgers & Audit Exports)

- **Format:** A4 Portrait (`210 × 297 mm`) for statements and summaries; A4 Landscape for wide multi-column rent rolls. Margins: `16mm` all sides.
- **Ink-Light Principle:** Never use large dark-filled header banners that waste toner or smudge. Lead with a clean `2.5pt` `#0D2B32` top rule across the page width.
- **Page 1 Structure:**
  1. **Letterhead:** Client logo + company name (inline-start) | Document title (`كشف حساب المالك`), reporting period (`01 يناير – 31 مارس 2026`), and document reference number in monospace (inline-end).
  2. **Executive KPI Strip:** 4 equal bordered metric cells (`إجمالي المستحق`, `المحصّل فعلياً`, `المصروفات والرسوم`, `صافي المستحق للمالك`) with `tabular-nums` right-aligned.
  3. **Itemized Ledger Tables:** Crisp `#EFECE6` header row (`9pt Bold`), `0.5pt` horizontal row dividers only (no vertical grid cages), `8.5pt` cell copy, and a `1.5pt` top-bordered summary footer row.
  4. **Running Footer (Every Page):** Left-to-right/RTL balanced metadata: `أُصدر بواسطة: [اسم المستخدم] · [التاريخ والوقت]` + `صفحة X من Y` + small monochrome Platform mark (`6mm`).

### 6) Sales Decks & Live Demo

- **Slide Architecture:** `16:9` (`1920 × 1080px`), `80px` safe margins, 12-column grid, minimum 35% open whitespace per slide.
- **Visual Rhythm:**
  - **Cover & Section Dividers:** Deep Teal-Navy (`#0D2B32`) background, subtle geometric parcel-grid linework, crisp white IBM Plex Sans Arabic headline, Platform wordmark in top corner.
  - **Content & Data Slides:** Warm Stone (`#F7F6F3`) canvas with `#FFFFFF` structured comparison cards and maximum 3 takeaways per slide.
  - **Product Previews:** Present live UI captures strictly flat inside minimal `1px` `#C9C5BC` browser frames—never tilted 3D renders, floating glass cards, or hands holding phones.
- **Live Demo Hygiene:** Pre-load a realistic, clean multi-asset demo portfolio (e.g., 1 commercial/residential building, 1 industrial warehouse, 2 raw land plots, 1 rest house—spread across Riyadh, Jeddah, and Dammam to visually prove national scalability without tying the brand to one city). Pre-populate a clean client logo in the sidebar header and show a real-time maintenance ticket flowing from the Tenant QR page straight into the Audit Log.

---

## 4. Guardrails for Designers & Developers

- **Do** treat whitespace and horizontal hairlines as primary layout tools; property owners equate calm spacing with financial accuracy.
- **Do** test every screen and print template at both 100% Arabic (RTL) and 100% English (LTR), plus in greyscale print preview before shipping.
- **Do** preserve client branding strictly in designated header slots so switching between portfolios never alters UI predictability.
- **Do not** use pure `#000000` for body copy on screen (use `#131D20`), heavy drop shadows, neon accent colours, gradients, or glassmorphism.
- **Do not** introduce decorative real-estate clichés (silhouettes of Riyadh landmarks, shaking hands, coins/money bags, or 3D house icons).
