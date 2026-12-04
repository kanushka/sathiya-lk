# Sathiya (සතිය)

[![CI](https://github.com/kanushka/sathiya-lk/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/kanushka/sathiya-lk/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/kanushka/sathiya-lk/badge)](https://scorecard.dev/viewer/?uri=github.com/kanushka/sathiya-lk)
[![License: AGPL-3.0-or-later](https://img.shields.io/badge/license-AGPL--3.0--or--later-blue.svg)](LICENSE)

A free, open-source school timetable app for Sri Lankan schools, in Sinhala and English.

School admins register their school, build class and teacher timetables, print them, and share an invite link with their teachers. Teachers sign in with Google or email, join their school with the link and see their week on their phone. One account can belong to several schools. There are no fees, no paid plans and no ads.

- Website: https://sathiya.kanushka.com
- App: https://app.sathiya.kanushka.com

## Features

- **Class and teacher timetables.** Fill the week from a class grid or a teacher grid; every change shows in both. Per-grade subject plans with periods-per-week targets ("Maths 4/6") and period templates for each class.
- **Pin mode.** Pick a subject and teacher, then click slots to place lessons, with free/busy cells, load limits and suggested slots. Works for groups (e.g. Religion or Aesthetic options taught at the same time, optionally across joined classes) and from the teacher view.
- **Clash detection by clock time.** Teacher and class clashes are found by overlapping clock times, so classes on different period templates are still checked against each other.
- **A/L streams.** A class can override its grade's subject plan with its own plan.
- **Printable timetables** for every class and every teacher.
- **Teacher mobile view.** Teachers see what they teach now and next, and their week.
- **Publishing.** A timetable year stays a draft until the admin publishes it.
- **Super admin.** Moderate school registrations, handle reports of fake or duplicate schools, post announcements, maintain the default subject list and the published terms and privacy policy, and see usage per school.
- **Email.** Admin invites, school registration, verification and password reset emails (sent by a Cloud Function through the Resend API). Teachers who only need a printed timetable never need an account.
- **Bilingual.** Every screen and printout in Sinhala and English; each person picks their own language.
- **Devices.** Admin and super admin screens are made for a laptop or desktop, and tablets work too. Teachers' own timetable, the today view and sign-in work on phones.

## Screenshots

| Class view | Pin mode | Teacher (mobile) |
|---|---|---|
| <img src="docs/images/class-view.png" alt="Class timetable for Grade 6B with the weekly subject plan" width="400"> | <img src="docs/images/pin-mode.png" alt="Pin mode placing Science periods, with free and busy slots marked" width="400"> | <img src="docs/images/teacher-mobile.png" alt="A teacher's day on a phone, showing the current lesson" width="180"> |

## Tech stack

- **Frontend:** React 18, Vite, Tailwind CSS, react-router, i18next (app); Astro (website).
- **Backend:** Firebase Auth, Cloud Firestore, Cloud Storage, Cloud Functions v2 (Node 22), App Check with reCAPTCHA Enterprise / Fraud Defense, Firebase Hosting.
- **Email:** a Firestore-triggered Cloud Function that sends through the Resend HTTP API.
- **Tooling:** pnpm workspaces, TypeScript, Vitest, Testing Library, `@firebase/rules-unit-testing`, Playwright, GitHub Actions.

## Repository layout

```
apps/app                 admin, teacher and super admin app (React + Vite)
apps/web                 public bilingual website (Astro)
functions                Cloud Functions (callables, email)
packages/core            domain logic: clashes, pin mode, plans, publishing
packages/i18n            en and si translations for the app
packages/firebase-config Firebase web configs per environment
tests/rules              Firestore and Storage security rules tests
e2e                      Playwright end-to-end tests
scripts                  local dev, seed data, licence header check
docs                     deploy, email setup, design notes
```

## Quick start

Requirements: Node 22.23.4 or later on the 22 line (see `.nvmrc`), pnpm 9, and Java 21+ for the Firebase emulators.

```bash
pnpm install
pnpm dev:local
```

`pnpm dev:local` builds the functions, starts the Firebase emulators (Auth, Firestore, Storage, Functions), seeds a demo school, then runs the app and the website. Ctrl-C stops everything. It needs ports 4000, 4321, 5001, 5173, 8080, 9099 and 9199 free.

| What | URL |
|---|---|
| App | http://localhost:5173 |
| Website | http://localhost:4321 |
| Emulator UI | http://127.0.0.1:4000 |

Demo logins. These exist only in the local emulators (defined in `scripts/seed.ts`); they are not real accounts.

| Role | Where | Login |
|---|---|---|
| School admin | `/login` | `admin@siripura.example.com` / `admin-pass-1` |
| Teacher (linked) | `/login` | `n.perera@siripura.example.com` / `teach-pass-1` (also `r.silva@…`) |
| Join request (pending) | `/login` | `kumari@siripura.example.com` / `request-pass-1` |
| Super admin | `/login` | `super@sathiya.example.com` / `super-pass-1` |

The other teachers are not linked. The seed prints the school invite link (`/join/<school id>/<token>`); sign up as `bandara@siripura.example.com` and open it to link to that teacher at once, or use any other email to send a join request.

The seeded year is a draft, so teachers see "Not published yet" until the admin publishes it from the dashboard. `pnpm seed` re-seeds running emulators (it wipes their data first).

### Local copy of production data

```bash
pnpm clone:prod       # needs gcloud and firebase CLI logins with access to sathiya-lk
pnpm dev:prod-data
```

`pnpm clone:prod` exports production Firestore and Auth into `.emulator-data/prod` (git-ignored). It only reads the database. The Firestore export goes through a temporary folder in `gs://sathiya-lk-backups/_emulator-clone/` (override with `CLONE_BUCKET`), which it deletes afterwards. Every cloned user can sign in with email and the password `dev-pass-1` (override with `CLONE_PASSWORD`).

`pnpm dev:prod-data` is `pnpm dev:local` with that data imported and no seed. Changes are not saved, so each start begins from the clone again. Run `pnpm clone:prod` again to refresh it. The data holds real names and emails, so keep it on your machine.

## Testing

```bash
pnpm test             # unit tests (Vitest) across all packages
pnpm typecheck
pnpm check:license    # every source file has the SPDX header
pnpm test:emulators   # functions and security rules tests against the emulators (needs Java)
pnpm e2e              # Playwright end-to-end tests against the emulators
```

Before the first `pnpm e2e`, install the browser once:

```bash
pnpm --filter e2e exec playwright install chromium
```

## Deploying

Production and staging are separate Firebase projects. See [docs/deploy.md](docs/deploy.md) for project setup, App Check, manual deploys and the GitHub Actions deploy workflows, and [docs/email/setup.md](docs/email/setup.md) for email.

## Contributing

Contributions are welcome, including Sinhala translation reviews. Read [CONTRIBUTING.md](CONTRIBUTING.md), [docs/design.md](docs/design.md) for how the app is meant to work, and the [Code of Conduct](CODE_OF_CONDUCT.md). To report a security issue, see [SECURITY.md](SECURITY.md).

## Licence

Sathiya is licensed under the [GNU Affero General Public License v3.0 or later](LICENSE) (AGPL-3.0-or-later).

In short: you may use, study, change and share it, including running your own copy for your school or district. If you run a modified version as a service that other people use over a network, you must offer those users the complete source code of your modified version under the same licence. Keep the copyright and licence notices. The software comes with no warranty. The [LICENSE](LICENSE) file is the authoritative text.
