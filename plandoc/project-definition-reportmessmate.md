# PROJECT DEFINITION REPORT: MessMate (working name)

**Community-based SaaS for Mess, PG, and Mess-cum-PG operators**
Version 1.3 · 24 December 2026 · Mobile app for all mess/PG operations; minimal Next.js web app strictly for Platform Admin, public read-only discovery, owner subscription checkout & legal pages. Prices, limits and timelines marked _(proposed)_ are assumptions to test.

## 1. Executive Summary

MessMate lets an owner run a mess, a PG, or both from one account, replacing paper registers and scattered WhatsApp chats. It handles members, meal attendance, beds, billing, collections, complaints and earnings. Residents and diners (called **members**) can see menus, skip meals, pay, raise tickets, rate, and find places near them. Every action works in the app and, for common tasks, over WhatsApp.

Core problems solved: cooking without knowing the headcount, forgotten or disputed dues, untracked complaints, vacant beds, and members who cannot compare places nearby.

Revenue: owner subscriptions first, ads and partner offers second.

## 2. Project Objectives

### Primary Objectives

1. An owner can onboard and import paper records within 48 hours.
2. The cook knows the confirmed headcount before each meal.
3. Month-end bills are generated automatically, with reminders.
4. Every complaint has a status and an owner reply.
5. PG beds, deposits and rent are tracked without a register.
6. One app on Android and iOS, ready to launch city by city across India.

### Secondary Objectives (not needed for launch)

- Nearby discovery as a lead marketplace
- Offers, referral rewards and ads
- Inventory and grocery cost tracking
- More regional languages and advanced city analytics

## 3. Scope of Work

### In-Scope

- Owner and staff accounts; multiple properties per owner
- Mess: plans, menu, attendance, meal skips, extra boxes, delivery list
- PG: rooms, beds, check-in and check-out, deposit, rent, utilities
- Billing, online and cash payments, reminders, receipts
- Tickets, verified reviews, notices
- WhatsApp bot for common actions
- Location-based listing and search
- Assisted paper-data migration
- Subscription, trial, referrals
- Android and iOS apps for **all** mess and PG operations; minimal web app **only** for Platform Admin, public read-only discovery listings, owner subscription checkout, and legal pages
- Hindi and English at launch, built to add more Indian languages

### Out-of-Scope

- Any mess or PG operational work on the web (no web owner dashboard, staff kitchen/delivery, or member portal — all mess/PG work is mobile-app only)
- Holding members' money in a MessMate wallet
- Food delivery fleet or live rider tracking
- Lending, rent credit, or brokerage on rent
- Transferring or reselling vouchers users received in other apps (Paytm and similar)
- Smart locks, biometric hardware, CCTV
- Separate apps for owners and members (one app, role-based screens)

## 4. User Personas

| Persona                                    | Needs                                   | Goal in system                            |
| ------------------------------------------ | --------------------------------------- | ----------------------------------------- |
| **Owner** (often phone-only, limited time) | Headcount, dues, vacancies, profit      | Run the business in a few minutes a day   |
| **Staff** (cook, manager, delivery person) | Today's count, delivery addresses       | Do the day's work without seeing finances |
| **Member** (student or worker)             | Menu, skip meal, fair bill, quick fixes | Pay only what is owed and be heard        |
| **Seeker**                                 | Nearby options, price, food, reviews    | Choose a mess or PG                       |
| **Platform Admin**                         | Verification, billing, abuse control    | Keep the network trustworthy              |

Parents of members under 18 give consent and may receive bills.

## 5. Functional Requirements

### 5.1 Admin Control Panel (Priority #1)

- Verify owners and listings; manage plans, trials, suspensions and refunds.
- Moderate reviews and ads; review referral fraud flags.
- Audit log of every admin action. Support access to owner data is logged and time-limited.
- Non-production environments pre-seed idempotent demo Platform Admin accounts (`+916394843151` and `+917987491495`, password `demo@123`) for local/staging admin login; never seeded in production.

### 5.2 Authentication & Role Access

- Phone number with OTP; optional password for owners.
- One person can hold several roles and belong to several places.
- Members join by invite link, QR code or request; the owner approves.
- Staff permissions are set by the owner.

### 5.3 Owner Onboarding & Paper Data Migration (free after sign-in)

- Flow: sign up → verify phone → add business (Mess / PG / Both) → add UPI or bank details → set plans → import records.
- Import options: Excel/CSV upload, photos of register pages, or a request for assisted entry.
- Photos are read by OCR, then checked by a person, then **approved by the owner** before going live.
- Opening dues and deposits are marked "carried forward" and shown to each member to confirm or dispute.
- Free up to 150 member records per owner _(proposed)_.
- A "Contact us / call me back" button lets owners request help.

### 5.4 Meal Management

- Weekly menu with breakfast, lunch, dinner and dabba (tiffin) options.
- Meals are "on" by default. Members skip before a cutoff (e.g. lunch by 9 AM, dinner by 4 PM; owner-configurable).
- Extra box and guest meal orders, priced by the owner.
- **Cooking view:** confirmed count per meal and item. **Delivery view:** name, address, box count, delivered tick.
- Pause for holidays; owner sets the credit rule (e.g. credit only for 3 or more consecutive days).

### 5.5 PG Management

- Property → floor → room → bed, with status: vacant, reserved, occupied, on notice.
- Check-in: ID proof, emergency contact, agreement acceptance, deposit, joining date, inventory handed over.
- Tenant police-verification status tracked, as local rules require.
- Rent cycle, pro-rata first and last month, electricity split by meter or equal share.
- Notice period, check-out checklist, itemised deductions, deposit refund record.
- Rent receipts, visitor/late-entry notes, house rules, maintenance requests.
- Mess-cum-PG: one bill combines rent, meals, utilities and extras.

### 5.6 Billing & Collections (member → owner)

- Month-end draft bill per member; the owner can review before it is sent.
- UPI link or QR pays **the owner directly**, or through a licensed payment aggregator with split settlement. MessMate does not pool funds.
- Optional UPI Autopay mandate chosen by the member.
- Cash: the member chooses "pay cash", the owner gets a collect reminder and marks it received, the member gets a receipt.
- Reminders _(proposed)_: 3 days before, on the due date, then days 3 and 7. After that the member appears in an "ignored" list for the owner to call.
- Partial payments, advance balance, adjustments and disputes. Payment records are never deleted; corrections are new entries.

### 5.7 Join, Leave and Multiple Places

- A member can join several places and view others nearby.
- Leaving notifies the owner and starts final settlement.
- Exit cannot erase unpaid dues; a dispute can be raised.

### 5.8 Tickets

- Categories: food, hygiene, room, electricity/water, billing, safety.
- States: Open → Acknowledged → Resolved → Closed; member can reopen.
- Owner gets a dedicated ticket page; safety tickets are flagged urgent.
- The member confirms resolution; auto-close after 7 days of silence.

### 5.9 Ratings & Community

- Only current or past members with at least 14 days can review. One review per person per place, editable.
- Separate scores: food, hygiene, value, behaviour, facilities.
- Owners can reply and report abuse, but cannot delete reviews.
- Notice board per property; optional meal polls.

### 5.10 WhatsApp Assistant

- Member commands: menu, skip, extra box, bill, pay, ticket, leave.
- Owner commands: today's count, pending dues, open tickets.
- Each message updates the same database as the dashboards.
- Buttons instead of free text where possible; changes are confirmed; opt-in and opt-out recorded.
- App notifications are the default to control cost (see 9 and 12).

### 5.11 Discovery (Find Near Me)

- Uses location with permission, or a typed area.
- Filters: distance, price, veg/non-veg, dabba, PG gender preference, sharing type, vacancy.
- Listing is opt-in by the owner. Exact address and member data stay private.
- "Contact owner" creates a lead; numbers are shared with consent.
- Paid placements are labelled "Sponsored" and do not change ratings.

### 5.12 Owner Reports

Collections, dues, expenses, net earnings, occupancy, meals served and skipped, members joined and left, ticket resolution time. Excel and PDF export.

### 5.13 Platform Subscription, Trial and Suspension (owner → MessMate)

15-day ad-free trial, then the plans below. Paid plans are bought on the MessMate subscription web page (see 9.2):

| Plan _(proposed)_ | Active members | Price/month | Ads | WhatsApp messages included |
| ----------------- | -------------- | ----------- | --- | -------------------------- |
| Lite              | up to 25       | ₹0          | Yes | None (app only)            |
| Starter           | up to 30       | ₹199        | No  | 300                        |
| Growth            | 31–75          | ₹399        | No  | 900                        |
| Pro               | 76–150         | ₹699        | No  | 2,000                      |
| Large             | 151–300        | ₹1,199      | No  | 4,000                      |
| Custom            | 300+           | Quote       | No  | Quote                      |

- **Why slabs:** predictable for owners. Per-student pricing changes every month and invites under-reporting. A single flat fee overcharges small messes.
- A member who is both PG resident and diner counts once.
- Prices exclude GST where applicable. Extra WhatsApp packs are sold at cost plus margin.
- Autopay is offered, with manual UPI as a fallback.

**Non-payment rule** (from the notes, interpreted):

| When                  | Effect                                                      |
| --------------------- | ----------------------------------------------------------- |
| Due date to day 14    | Gentle reminders, full access                               |
| Day 15                | Formal warning                                              |
| Day 22 (7 days later) | Suspended: owner is read-only, listing hidden, WhatsApp off |

Suspension never deletes data. Members can still see bills, receipts and tickets, and the owner can export. Payment restores access at once.

### 5.14 Referrals, Ads and Offers

- Free users and owners see ads. No ads on payment, ticket or safety screens.
- A user who refers a mess or PG gets: ad-free access, one spin voucher, and ₹300 cashback.
- Cashback is released only after the referred owner has **paid for 2 months**. _(Proposed cap: 30% of fees received, maximum ₹300.)_ At ₹199, two months earn ₹398, so a flat ₹300 would give away about 75%.
- Anti-fraud: no self-referrals; unique phone, UPI and address; manual review of clusters.
- Spin rewards cost nothing to enter and use a published prize list.
- Coupons come only from partners who issue codes to MessMate. Users' vouchers from other apps are not transferred, as their terms commonly make them personal or single-account.

### Password Reset & Notifications

OTP-based recovery, with an admin-assisted flow for a changed number. Members choose channels and quiet hours.

### Support

In-app tickets to MessMate, a WhatsApp help number and callback requests. Billing disputes get priority.

## 6. Non-Functional Requirements

- **Performance:** p95 API response under 400 ms; dashboard usable within 3 s on 4G and low-end Android.
- **Availability:** 99.5% monthly, with priority around meal cutoffs.
- **Security:** TLS, encryption at rest, per-owner data isolation, rate limits, audit logs, signed payment webhooks.
- **Privacy:** Design for the DPDP Rules, whose main obligations (notice, consent, security, breach reporting, children's data) apply from May 2027. Collect the minimum; do not store full Aadhaar numbers; define retention and deletion.
- **Backups:** daily, 30-day retention, monthly restore test.
- **Accessibility:** WCAG 2.1 AA, TalkBack and VoiceOver, large tap targets.
- **Devices:** Android 8+ _(proposed)_ and iOS versions supported by the chosen Expo release; small download size for low-end phones.
- **Scale target** _(proposed, 2 years)_: 10,000 businesses, 5 lakh members, 10 times normal load at meal cutoffs and month start.
- **Localisation:** all text in translation files; add Marathi, Telugu, Tamil, Kannada, Bengali and Gujarati as cities open. Times in IST.
- **Weak network:** cooking and delivery views cached offline.

## 7. System Architecture (Overview)

Android and iOS apps (for all mess/PG work), the WhatsApp assistant, and a minimal web app (Platform Admin, public discovery listings, owner subscription checkout & legal pages only) share one API. The backend is a **modular monolith** with background workers, which a small team can run and which scales by adding instances. Modules (messaging, discovery, billing) can be split out when load requires it.

- Primary region AWS Mumbai (ap-south-1); encrypted backups copied to Hyderabad (ap-south-2) for disaster recovery.
- Stateless API behind a load balancer with auto-scaling; database read replica when needed.
- Every record carries business and city; nearby search uses a geographic index.
- Queues spread out bill runs and reminders so the 1st of the month does not overload the system.
- A minimum-supported-version check lets old app builds be asked to update.

## 8. Database Schema (Summary)

- **User** has many **Memberships** (role) in a **Business**, which has many **Properties**.
- Property has **Rooms → Beds**; a **Stay** links a member to a bed.
- **MealPlan**, **Menu**, **MealOrder/Skip** link to Membership.
- **Invoice** has **InvoiceLines**; **Payment** and **LedgerEntry** are append-only.
- **Ticket** has **TicketMessages**; **Review** requires a verified Membership.
- **Listing** (with geolocation) and **Lead** support discovery.
- **Subscription**, **Referral**, **Reward**, **Consent**, **ImportJob**, **AuditLog**.

## 9. Technology Stack

### 9.1 Selected stack

| Layer                                      | Choice                                                                |
| ------------------------------------------ | --------------------------------------------------------------------- |
| Android + iOS                              | React Native with Expo (TypeScript), Expo Router                      |
| App data and offline                       | TanStack Query, SQLite cache                                          |
| Web (admin, discovery, owner billing ONLY) | Next.js (no mess/PG operational screens)                              |
| Backend                                    | NestJS (TypeScript), REST                                             |
| Database                                   | PostgreSQL + PostGIS; Redis + BullMQ                                  |
| Files and OCR                              | Amazon S3; Google Cloud Vision plus human review                      |
| Payments                                   | Razorpay                                                              |
| Messaging                                  | Firebase Cloud Messaging (with APNs), WhatsApp Cloud API, MSG91       |
| Maps                                       | Google Maps Platform                                                  |
| Release and monitoring                     | EAS Build and Update, GitHub Actions, Docker, AWS ECS and RDS, Sentry |

**Why React Native:** one codebase for both phones, and one language (TypeScript) across mobile app, platform web and backend, which suits a small team. Flutter is a sound alternative if your developers already know Dart. Two separate native apps would roughly duplicate the app work.

### 9.2 App store rules that shape the design

- Mess fees and rent pay for real-world services, so members can pay by UPI or cash rather than in-app purchase.
- Owner subscriptions are digital. **Plan:** sell them on the MessMate subscription web page; the mobile apps only let owners sign in and use what they bought, with no buy button or link prompting purchase.
- **iOS risk:** Apple's exemption for companion apps lists specific service types, and reviewers have read it narrowly. Keep Apple In-App Purchase as a fallback and budget its commission.
- Google Play offers alternative billing in India at 4 points below its normal service fee, so selling inside the app still carries a fee.
- Both apps need in-app account deletion, a privacy policy URL (hosted on the minimal web app), data-safety declarations and a demo login for reviewers (non-production builds pre-seed Platform Admins `+916394843151` and `+917987491495` / `demo@123`; production never seeds demo credentials). Ask for location and camera only when used; iOS ad tracking needs permission.
- Publish from an organisation account on both stores.

### 9.3 Cost note

WhatsApp utility messages in India are reported at ₹0.115 each before GST since 1 October 2026, with 1,000 free service (free-form) replies per number per month. One paid message daily to 100 members is about ₹345 a month before GST, more than the ₹199 plan. Use push notifications first.

## 10. Development Phases & Timeline

Assumes 2–3 developers; about 26 weeks to the first public release.

| Phase | Weeks | Goal           | Delivers                                                                                        |
| ----- | ----- | -------------- | ----------------------------------------------------------------------------------------------- |
| M0    | 1–2   | Validate       | Owner and member interviews, pricing test, designs, store accounts                              |
| M1    | 3–5   | Foundation     | Auth, roles, app shell on both platforms, admin web shell, CSV import                           |
| M2    | 6–9   | Mess core      | Menu, skips, headcount, delivery, push, tickets                                                 |
| M3    | 10–13 | Money          | Invoices, UPI, cash, reminders, ledger, reports                                                 |
| M4    | 14–17 | PG core        | Beds, check-in/out, deposit, utilities, combined bill                                           |
| M5    | 18–21 | Pilot          | WhatsApp, photo import, web subscription checkout; TestFlight and Play testing with 5–10 owners |
| M6    | 22–26 | Public release | Discovery, reviews, referrals, ads, load test, store review                                     |

**All-India rollout** (the apps are downloadable nationally; sales and support expand in stages):

1. One pilot city until owners renew.
2. 3–5 cities with many students and workers.
3. National, adding languages and local support where demand appears.

## 11. Admin & Permission Model

| Permission                     | Platform Admin | Owner       | Staff      | Member   | Seeker |
| ------------------------------ | -------------- | ----------- | ---------- | -------- | ------ |
| Manage plans, suspend accounts | Yes            | No          | No         | No       | No     |
| Manage property, menu, prices  | Support only   | Yes         | If granted | No       | No     |
| View headcount and delivery    | Support only   | Yes         | Yes        | Own      | No     |
| View finances                  | Support only   | Yes         | No         | Own      | No     |
| Record cash                    | No             | Yes         | If granted | No       | No     |
| Raise ticket                   | No             | To platform | To owner   | Yes      | No     |
| Write review                   | No             | No          | No         | Verified | No     |
| View public listings           | Yes            | Yes         | Yes        | Yes      | Yes    |

## 12. Risk Analysis & Mitigation

| Risk                                   | Mitigation                                                                                                        |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Owners do not adopt                    | Assisted migration, Hindi, WhatsApp, a daily screen with 3 numbers                                                |
| WhatsApp cost exceeds revenue          | Plan quotas, app notifications first, daily digests                                                               |
| Skip arrives near cutoff or twice      | Server timestamp, one record per member per meal, confirmation reply                                              |
| Duplicate or missed payment webhooks   | Idempotency keys, daily reconciliation                                                                            |
| Cash disputes                          | Instant receipt to member, dispute button                                                                         |
| OCR errors in old registers            | Human check and owner approval                                                                                    |
| Fake reviews or retaliation            | Verified members, moderation, reviewer contact details hidden                                                     |
| Referral abuse                         | Delayed release, caps, duplicate checks                                                                           |
| ID and location data leaks             | Minimal collection, encryption, restricted access                                                                 |
| Safety of residents in public listings | Never show residents or room occupancy by person                                                                  |
| Payment or regulatory issues           | Licensed aggregator; legal and CA review of payments, GST, rewards, KYC; owners confirm food registration (FSSAI) |
| App store rejects the billing flow     | Web-only owner subscription checkout (no purchase prompts in app), Apple IAP fallback, submit early               |
| Empty listings in new cities           | Open a city only after onboarding a cluster of owners                                                             |
| Local rules differ by state            | Per-state checklist for tenant verification and registrations                                                     |
| Ads annoy users or pay little          | Treat as minor revenue; limit placement                                                                           |

## 13. Success Metrics _(proposed targets for 6 months after launch)_

### Technical KPIs

99.5% uptime; 99.9% of payments reconciled within 24 hours; bill run completes within 30 minutes.

### Business KPIs

50 paying owners; 35% trial-to-paid; monthly churn under 5%; gross margin above 70%.

### User Adoption KPIs

60% of members active weekly; meal skip in under 15 seconds; 80% of tickets resolved within 48 hours; dues collected by day 7 up 20% from each owner's baseline.

## 14. Appendices

### 14.1 API Endpoint Summary

| Method and path                     | Purpose             |
| ----------------------------------- | ------------------- |
| POST /auth/otp, POST /auth/verify   | Sign in             |
| POST /businesses, /properties       | Set up business     |
| POST /imports                       | Upload records      |
| GET, PUT /menus                     | Menu                |
| POST /meal-skips, /extra-orders     | Change meals        |
| GET /kitchen/headcount, /deliveries | Daily work          |
| POST /stays, /stays/{id}/checkout   | PG stay             |
| POST /billing-runs; GET /invoices   | Billing             |
| POST /payments, /webhooks/payments  | Collect and confirm |
| POST, PATCH /tickets                | Complaints          |
| POST /reviews                       | Verified review     |
| GET /listings/nearby; POST /leads   | Discovery           |
| POST /subscriptions, /referrals     | Platform revenue    |
| POST /webhooks/whatsapp             | Bot messages        |

### 14.2 Notification Templates

| Name                               | Trigger and content                         |
| ---------------------------------- | ------------------------------------------- |
| Invite                             | Owner adds member; join link and consent    |
| Meal cutoff                        | Before cutoff, opt-in; menu and skip button |
| Bill ready                         | Month end; amount, breakup, pay link        |
| Due reminder                       | Schedule in 5.6; amount and date            |
| Cash collect                       | Member picks cash; owner reminder           |
| Receipt                            | Payment recorded; amount and reference      |
| Ticket update                      | Status or reply                             |
| Join or leave                      | Owner informed; settlement link             |
| Trial ending / warning / suspended | Subscription state                          |

### 14.3 Glossary

- **PG:** paying guest accommodation
- **Mess:** regular meal service on a plan
- **Dabba:** packed tiffin box
- **Member:** resident or diner
- **Meal skip:** advance notice not to prepare a meal

### 14.4 Source of Requirements

**From the founder's notes:** owner onboarding and old data; cooking count; delivery; month-end automatic bills and reminders; cash collection; tickets; earnings and join/leave records; menu, extra box, skip; join/leave notifications; ratings; app and WhatsApp; multiple messes; location search; PG extension; paper-data transfer; referrals, spin, cashback; ads; 15-day trial; ₹199 minimum and slabs; warning and suspension; coupon idea.

**Added in version 1.1:** Android and iOS apps, stack selection, all-India rollout.

**Updated in version 1.2 (24 Dec 2026):** Temporarily evaluated app-only architecture.

**Updated in version 1.3 (24 Dec 2026):** Final split — **all mess and PG operations live exclusively in the mobile app** (no web owner/staff/member workspace). A minimal Next.js web app (`apps/web`) handles **only** the Platform Admin Control Panel, public read-only discovery listings, owner subscription checkout (web-only billing per 9.2), and legal pages.

**Added in this report:** meal cutoffs and holiday credit; bed, deposit, notice and check-out flow; verification and consent; staff role; no pooled funds; dispute handling; verified reviews; free Lite limit; message quotas; data protection on suspension; referral safeguards; reports; performance, risks, milestones and metrics.

### 14.5 Open Questions

1. Should the ad version be free (assumed here) or a cheaper paid plan?
2. Does "15 + 7 days" count from the due date (assumed)?
3. Who gets the ₹300: the referrer (assumed) or the new owner?
4. Which pilot city, and how many owners for the pilot?
5. What are the team size and budget?

### 14.6 References

- Google Play in India: https://support.google.com/googleplay/android-developer/answer/13306652?hl=en
- Apple App Review Guidelines: https://developer.apple.com/app-store/review/guidelines/
- WhatsApp pricing: https://www.business-standard.com/amp/world-news/whatsapp-business-pricing-changes-from-today-what-indian-firms-should-know-126100100165_1.html
- RBI e-mandate framework 2026: https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=13374
- DPDP timeline: https://www.barandbench.com/news/centre-notifies-digital-personal-data-protection-rules-2025-how-different-are-they-from-the-draft-rules
