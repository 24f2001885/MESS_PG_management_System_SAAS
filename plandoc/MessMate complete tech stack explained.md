# MessMate: complete tech stack explained

Prepared 23 December 2026 for a two-person team

## How the system fits together

Three clients (mobile app, owner and admin web, public listing pages) talk to one API. The API stores data in PostgreSQL and puts slow work into a queue. A worker picks up that work: bills, reminders, WhatsApp messages and photo reading.

```
Mobile app ─┐
Web ────────┼─> API ─> PostgreSQL
WhatsApp ───┘    │
                 └─> Valkey queue ─> Worker ─> SMS, push, WhatsApp, OCR
```

## Languages and code organisation

| Tool            | What it does                                           | Why MessMate needs it                                                   | Alternative                    |
| --------------- | ------------------------------------------------------ | ----------------------------------------------------------------------- | ------------------------------ |
| TypeScript      | JavaScript with type checks                            | One language for app, web and API, so both developers can work anywhere | Python or Dart for parts of it |
| Node.js 24      | Runs the compiled code on servers                      | Required by the API, worker and build tools                             | Bun                            |
| pnpm workspaces | Installs packages and links projects in one repository | Apps share types and rules                                              | npm workspaces                 |
| Zod             | Checks that data has the right shape                   | The same rules on forms and API requests                                | class-validator                |

## Mobile app

| Tool            | What it does                                           | Why MessMate needs it                                     | Alternative                  |
| --------------- | ------------------------------------------------------ | --------------------------------------------------------- | ---------------------------- |
| React Native    | Builds Android and iOS apps from one codebase          | Two people cannot maintain two native apps easily         | Flutter                      |
| Expo            | Tooling for camera, location, notifications and builds | Register photos, ID uploads, nearby search and push       | Plain React Native           |
| Expo Router     | Screen navigation from files                           | Separate areas for member, owner, cook and delivery staff | React Navigation             |
| TanStack Query  | Loads, caches and retries server data                  | Weak networks are common                                  | SWR                          |
| SQLite          | Database on the phone                                  | Cooks and delivery staff can view lists offline           | Async Storage for small data |
| Zustand         | Small shared app state                                 | Remembers the selected property and role                  | Redux Toolkit                |
| React Hook Form | Form handling                                          | Check-in, menu and payment forms                          | Formik                       |
| i18next         | Translations                                           | Hindi and English first, more languages later             | FormatJS                     |
| SecureStore     | Encrypted storage on the phone                         | Keeps login tokens safe                                   | None recommended             |

## Web

**Next.js** is a React framework. MessMate uses it for the owner billing screens, the admin panel and public mess and PG pages. Rendering listing pages on the server helps them appear in search results. A plain React app built with Vite would suit the private screens, but is weaker for public pages.

## Backend

| Tool              | What it does                         | Why MessMate needs it                            | Alternative              |
| ----------------- | ------------------------------------ | ------------------------------------------------ | ------------------------ |
| NestJS            | Structures the API into modules      | Keeps meals, billing, PG and tickets separate    | Express, Fastify, Django |
| REST with OpenAPI | A standard, documented API           | App, web and webhooks use one contract           | GraphQL                  |
| Worker process    | Runs scheduled and slow jobs         | Monthly bills and reminders must not block users | Cron scripts             |
| BullMQ            | Job queue with retries and schedules | A failed message is retried, not lost            | pg-boss                  |
| jose              | Signs and checks login tokens        | Secure sessions                                  | A hosted login service   |
| argon2            | Hashes passwords                     | Owner and admin accounts                         | bcrypt                   |

## Data and storage

| Tool               | What it does                          | Why MessMate needs it                                     | Alternative                         |
| ------------------ | ------------------------------------- | --------------------------------------------------------- | ----------------------------------- |
| PostgreSQL 17      | Main relational database              | Money needs transactions that fully succeed or fully fail | MySQL                               |
| Row-level security | Database rules on who sees which rows | One owner must never see another owner’s data             | Code filters only, which is riskier |
| PostGIS            | Location queries                      | Finds messes and PGs nearby                               | Distance formulas in code           |
| Prisma             | Typed database access and migrations  | Safer queries and versioned table changes                 | Drizzle                             |
| Valkey or Redis    | In-memory store                       | Queue, rate limits and short-lived data                   | Pick one and use it everywhere      |
| Amazon S3          | File storage                          | ID proofs, photos, receipts and backups                   | Cloudflare R2, MinIO                |

## Outside services

Most of these charge by use or per transaction. Check current prices before launch.

| Service                  | Why it is needed                     | Prepare early                               | Alternative                                     |
| ------------------------ | ------------------------------------ | ------------------------------------------- | ----------------------------------------------- |
| Razorpay                 | UPI and card payments, subscriptions | Business verification                       | Cashfree                                        |
| WhatsApp Cloud API       | Skip meals and get reminders in chat | Business verification and message templates | A WhatsApp solution provider                    |
| MSG91                    | Login codes by SMS                   | DLT registration                            | Other Indian SMS providers                      |
| Firebase Cloud Messaging | Push notifications                   | Apple push key for iOS                      | Expo push service                               |
| Google Cloud Vision      | Reads paper registers from photos    | A screen to correct mistakes                | Amazon Textract, after testing language support |
| Google Maps              | Address and location picking         | API key restrictions and budget alert       | Mappls, OpenStreetMap services                  |
| Amazon SES               | Optional email receipts              | Domain verification                         | Other email services                            |

## Servers and delivery

| Tool               | What it does                            | Where used                                             |
| ------------------ | --------------------------------------- | ------------------------------------------------------ |
| Docker             | Packages the code with its dependencies | Everywhere on the server side                          |
| Docker Compose     | Runs several containers together        | Local and your staging server                          |
| Caddy              | Web server with automatic HTTPS         | Your staging server                                    |
| GitHub             | Code, issues and pull reviews           | Daily work                                             |
| GitHub Actions     | Automatic tests and deployment          | Every pull request and release                         |
| Container Registry | Stores built images                     | GitHub’s registry, copied to Amazon ECR for production |
| EAS                | Builds, submits and updates the apps    | Mobile releases                                        |

## Production on AWS

| Service                   | Why it is needed                                          |
| ------------------------- | --------------------------------------------------------- |
| ECS Fargate               | Runs containers without managing servers                  |
| RDS for PostgreSQL        | Managed database with backups and point-in-time recovery  |
| ElastiCache               | Managed Valkey                                            |
| Application Load Balancer | Shares traffic between API copies and checks their health |
| CloudFront and WAF        | Faster delivery and filtering of harmful requests         |
| Secrets Manager and KMS   | Protect passwords, keys and sensitive data                |
| CloudWatch                | Logs, metrics and alarms                                  |
| Terraform                 | Describes the AWS setup as code, so it can be rebuilt     |

Mumbai is the main region and Hyderabad holds backup copies. This costs more than one server, so set a budget alert from the first day. Docker Compose on your own server also works for a small start, but you would handle backups, failover and security updates yourselves.

## Quality, testing and monitoring

| Tool                | What it checks                         |
| ------------------- | -------------------------------------- |
| Make                | One short command for each common task |
| ESLint and Prettier | Code mistakes and formatting           |
| tsc                 | Type errors                            |
| Ruff                | Python scripts only, if you add any    |
| Jest and Supertest  | Business rules and API endpoints       |
| Playwright          | Web journeys                           |
| Maestro             | Mobile app journeys                    |
| k6                  | Behaviour with many users at once      |
| Trivy and gitleaks  | Vulnerable packages and leaked secrets |
| Sentry              | Crashes and errors in live apps        |
| Pino                | Structured server logs                 |

## Accounts and equipment

- Two computers. A Mac is optional because EAS can build the iOS app.
- At least one low-cost Android phone and one iPhone.
- Apple Developer Program (US$99 a year) and Google Play developer account (US$25 once).
- A domain name, a GitHub account, an Expo account and an AWS account.

## Order to set up and learn

1. TypeScript, Git and Docker Compose.
2. PostgreSQL, Prisma and NestJS, then login.
3. React Native with Expo, and Next.js.
4. BullMQ, payments and notifications.
5. AWS, Terraform, load testing and monitoring before launch.
