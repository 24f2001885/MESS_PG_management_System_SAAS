# UI/UX DESIGN PLAN: MessMate

Version 1.2 · 24 December 2026 · Based on PDR 1.3 and TDR 1.2 (all mess/PG operations in the mobile app; minimal web app strictly for Platform Admin, public read-only discovery, owner subscription checkout & legal pages)

## 1. Design Principles

1. **Today first.** Owners see headcount, dues and open complaints without scrolling or searching.
2. **Two taps for daily jobs.** Skipping a meal, ticking a delivery and marking cash received are all quick.
3. **Plain words, two languages.** "Money due", not "accounts receivable". Hindi and English; layouts allow 30% longer text.
4. **Money is always explained.** Every bill line opens to show how it was worked out.
5. **Honest under weak network.** Cached screens show "last updated"; nothing claims success until the server confirms.

## 2. Wireframe Reference

| User                             | Pattern                                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Owner (app)                      | Bottom tabs: Home · Meals · Members · Money · More. PG businesses add Rooms under Members                    |
| Staff (app)                      | Bottom tabs: Kitchen · Delivery · Profile                                                                    |
| Member (app)                     | Bottom tabs: Home · Meals · Bills · Help · Profile                                                           |
| Seeker (app)                     | Search bar with list/map switch, then property detail                                                        |
| Platform Admin (web)             | Left sidebar, data tables, detail drawer                                                                     |
| Public Discovery & Billing (web) | Top navigation, read-only listing cards, pricing & owner subscription checkout only (no mess/PG work on web) |

A role switcher sits at the top of Home in the mobile app for people with more than one role or property. All mess and PG operational screens exist **only** in the mobile app.

## 3. Information Architecture (Sitemap)

### 3.1 Public / Shared

- Welcome and language
- Phone, OTP, password sign-in
- Role choice: run a business, join one, or find one
- Find Near Me → property detail → reviews → contact owner
- Profile, notification settings, privacy and consents, delete account
- Web (platform-only — NO mess/PG ops): public read-only listings, pricing & owner subscription checkout, privacy, terms, account deletion URL

### 3.2 Admin

- Dashboard
- Businesses → detail (verify, suspend)
- Referrals · Reviews · Ads · Plans
- Support tickets
- Audit log

### 3.3 Staff / Employee (business owner and staff)

The template has no separate owner branch, so owner and staff share this one. Items marked * are owner-only.

- Home
- Meals: kitchen count, delivery, menu, plans*, cutoffs, closures
- Members: list, detail, invite, join requests, documents
- Rooms: rooms and beds, check-in, check-out, utilities
- Money*: invoices, cash and confirmations, ledger, expenses, reports
- Tickets and notices
- More*: business, properties, staff, listing, leads, reviews, import, subscription, referrals

Staff see only what their permissions allow.

### 3.4 User / Customer (member and seeker)

- Home: today's menu, amount due, notices
- Meals: calendar, skip, extra order
- Bills: invoice, pay, history, ledger, dispute
- Help: tickets
- My stay (PG): bed, rent, deposit, documents, give notice
- Memberships: join, leave, review
- Refer and rewards

## 4. Key User Flows

### 4.1 Registration, Login & Password Reset

1. Choose language → enter phone → enter OTP.
2. New user: enter name, accept the privacy notice, pick a role. Under 18: guardian consent step.
3. **Owner:** business type → property and location → UPI → first plan or room → import or invite → 15-day trial starts.
4. **Platform Admin (`A01 Sign-in` on web):** phone + password login (`POST /auth/password-sessions`). Non-production environments pre-seed `+916394843151` and `+917987491495` / `demo@123` (never seeded in production).
5. **Member:** open invite link or scan QR → confirm property and plan → join, or wait for approval.
6. **Forgot password:** sign in by OTP → set a new password in Profile.
7. **Errors:** wrong or expired OTP shows attempts left and a resend timer.

_Gap:_ a user who lost the old number needs admin help. The TDR has no endpoint for this yet.

### 4.2 Core Transaction Flow: meal to money

1. Owner publishes the menu.
2. Member opens Meals; each day shows the menu and "Skip before 4:00 PM".
3. Member taps Skip. The chip changes only after the server confirms. A late skip says the time has passed.
4. Staff open Kitchen: regular − skipped + extra = **cook for N**.
5. Delivery list: tap to mark delivered; offline ticks show "waiting to sync".
6. On the 1st, draft bills appear. Owner reviews exceptions first, then issues.
7. Member opens the bill, expands lines and chooses a way to pay:
   - Gateway: checkout → "Confirming" until the webhook arrives.
   - Direct UPI: open UPI app → "Waiting for owner to confirm".
   - Cash: owner is reminded → marks received.
8. Both sides see the receipt and updated balance.

### 4.3 Ticket Handling / Support

1. Member picks a category, writes a short description, adds a photo if wanted.
2. Safety tickets are pinned as urgent for the owner.
3. Owner acknowledges → replies → marks resolved.
4. Member confirms (closed) or reopens. No response for 7 days closes it.

### 4.4 PG Check-in and Check-out

- **In:** pick a vacant bed → member → rent and start date → deposit → ID (masked) → agreement → verification status.
- **Out:** notice date → checklist → deductions with reasons → final bill → refund recorded → bed becomes vacant.

### 4.5 Paper Data Import

Upload photos or CSV → progress → review rows with the photo beside the fields → fix highlighted errors → owner approves → members confirm opening balances.

### 4.6 Owner Subscription

The mobile app shows plan and status only, with no buy button or purchase link. Purchase happens on the MessMate subscription web page (`W04–W06`). A suspended account shows a read-only banner and keeps export available; its wording on iOS must be checked against store rules.

## 5. Screen Inventory

**Shared (app):** S01 Language · S02 Phone · S03 OTP · S04 Password sign-in · S05 Name and consent · S06 Role choice · S07 Profile · S08 Notification settings · S09 Privacy and consents · S10 Delete account · S11 Role switcher

**Seeker:** F01 Search list · F02 Map · F03 Filters · F04 Property detail · F05 Reviews · F06 Contact owner

**Member:** M01 Home · M02 Meal calendar · M03 Extra order · M04 Bills · M05 Invoice detail · M06 Pay · M07 Payment status · M08 Ledger · M09 Dispute · M10 Tickets · M11 New ticket · M12 Ticket thread · M13 My stay · M14 Give notice · M15 Documents · M16 Join by invite · M17 Leave · M18 Write review · M19 Refer and rewards · M20 Spin · M21 Notices

**Owner and staff (mobile app ONLY):** O01 Setup wizard · O02 Home · O03 Kitchen · O04 Delivery · O05 Menu editor · O06 Meal plans · O07 Cutoffs and closures · O08 Members · O09 Member detail · O10 Invite · O11 Join requests · O12 Rooms and beds · O13 Add room or bed · O14 Check-in · O15 Check-out · O16 Utility bill · O17 Billing run · O18 Invoices · O19 Invoice review and adjustment · O20 Record cash · O21 Confirm payments · O22 Expenses · O23 Reports and export · O24 Tickets · O25 Ticket thread · O26 Notices · O27 Business and properties · O28 Staff permissions · O29 Listing editor · O30 Leads · O31 Review replies · O32 Import upload · O33 Import review · O34 Subscription status · O35 Referrals

**Admin (web):** A01 Sign-in · A02 Dashboard · A03 Businesses · A04 Business detail · A05 Referrals · A06 Reviews · A07 Ads · A08 Plans · A09 Tickets · A10 Audit log

**Public discovery, billing & legal (web — NO mess/PG operational screens):** W01 Home · W02 Listings (read-only) · W03 Property (read-only) · W04 Pricing · W05 Owner sign-in (billing only) · W06 Subscription checkout · W07 Privacy · W08 Terms & Account deletion URL

## 6. Status Badge Convention

Every badge has text and an icon, never colour alone.

| Colour | Meaning                    | States                                                                              |
| ------ | -------------------------- | ----------------------------------------------------------------------------------- |
| Green  | Done or healthy            | paid, confirmed, verified, resolved, active, vacant (bed), delivered                |
| Yellow | Waiting                    | pending, issued, trial, submitted, on_notice, queued, in_review, awaiting_owner     |
| Orange | Needs attention            | partially_paid, overdue, warned, open, reported                                     |
| Red    | Failed or blocked          | failed, rejected, disputed, suspended, urgent                                       |
| Blue   | In progress or information | acknowledged, reserved, invited, extracted, new, contacted                          |
| Grey   | Finished or inactive       | draft, closed, void, reversed, left, cancelled, occupied, removed, expired, skipped |

## 7. Style Guide Basics

The TDR uses React Native (mess/PG app) and Next.js (platform web only), so Bootstrap does not apply. These tokens live in `packages/shared` and are shared by app and web.

| Token              | Light   | Dark    |
| ------------------ | ------- | ------- |
| Primary            | #0F6B5C | #5FD0B8 |
| Secondary (accent) | #B45309 | #F5B455 |
| Background         | #FAFAF7 | #121615 |
| Surface            | #FFFFFF | #1C2220 |
| Text               | #1C2321 | #EDF2F0 |
| Muted text         | #55615D | #A7B4AF |
| Success            | #1B6E34 | #6FD08C |
| Warning            | #7A5800 | #EBC45A |
| Attention          | #A84300 | #FF9B5C |
| Error              | #B3261E | #FF8A80 |
| Info               | #1D5FA8 | #85BBF5 |

- **Fonts:** Noto Sans and Noto Sans Devanagari; tabular figures for money.
- **Sizes:** body 16, secondary 14, headings 20 and 24, headcount 48.
- **Spacing:** 4-point grid; corner radius 8 (controls) and 12 (cards).
- **Money:** Indian grouping (₹1,25,000).

## 8. Accessibility & Responsiveness

- WCAG 2.1 AA; verify contrast of each token pair during design.
- Touch targets at least 48 × 48; text scales to 200% without losing actions.
- TalkBack and VoiceOver labels on icons, badges and charts.
- Errors appear beside the field with a fix.
- **Phones (under 600):** one column, bottom tabs. **Tablets (600–1023):** list and detail side by side. **Web (1024+, admin/discovery/billing only):** 12-column grid, sidebar for Admin; tables scroll inside their own container.
- Every list has loading, empty, error and offline states.
