# FieldOps

FieldOps is field-operations software for a contractor. One Expo / React Native codebase covers the phone, tablet, and desktop browser, plus an API and Postgres database. Each customer is a company (a tenant) with its own name, logo, colors, and data.

Mull Iron, a structural steel contractor in Cleveland, is the first company and the example used below. Demo Steel Co. (company code 2020) is a second sample company. See [docs/multi-tenant.md](docs/multi-tenant.md).

The injury guide is a **draft**. It is bundled in the app and works with no signal. It is not for use on a live job until Mull Iron's safety manager and a licensed physician sign off. The app keeps that banner on every safety screen.

## Try it in a browser

Public demo (no install, no server):

https://loganmulliron.github.io/mull-iron-app/

Open that link. The first screen is FieldOps and asks for a company code. Mull Iron's code is **1717**. Demo Steel Co. is **2020**. Then pick a role and a name. Password for every sample account: `demo1234`. PIN: `1111`. After the first sign-in, the app asks for that PIN each time it opens, and again after it has been in the background for 5 minutes. Five wrong tries, or Forgot PIN, signs you out. Call 911 and the generic first-aid steps stay available from the lock screen. Job contacts, addresses, and who to notify stay behind the PIN.

| Role | Name | Email |
| --- | --- | --- |
| Admin (safety manager) | Avery Chen | avery.chen@example.com |
| Foreman | Dana Okonkwo | dana.okonkwo@example.com |
| Worker | Marcus Hale | marcus.hale@example.com |
| Shop | Parker Singh | parker.singh@example.com |

Safety, timesheets, and contacts all work in the browser. Hours, contacts, and site plans stay in that browser (they are not sent to Mull Iron). A push to `main` rebuilds this page through GitHub Actions and publishes it to that link.

The phone app still talks to the API. Only the GitHub Pages build keeps the data in the browser.

Pages is set to build from GitHub Actions (`.github/workflows/pages.yml`). If the link is ever a 404, check **Settings → Pages → Build and deployment** and set **Source** back to **GitHub Actions**.

## What the first version does

- **Home.** Mull Iron wordmark and logo slot, a red SAFETY button that stays on screen, and tiles for Timesheets and Contacts. Announcements, Documents, and Jobs are labeled coming soon.
- **Safety.** The red button asks where you are working: each large GC job, the shop, or "Other / no site plan". The phone remembers the last pick. The injury page is one numbered list: the first-aid steps for that injury, with that site's calls in order (911, then the GC, medic, Mull Iron safety manager, steward, and anyone else on the plan). Each person is a tap-to-call and tap-to-text button. The address, hospital, and gate or muster notes are on the same screen. Call 911 is never listed under a GC or OSHA call for a serious injury. Admins add and edit plans. The seeded jobs are marked "Example - replace with the GC's real plan". Shop staff (Parker Singh) open on the Shop plan. The plans are saved on the phone after the first load, so a later loss of signal still shows the last copy. The 14-scenario guide, draft banner, and emergency card are still there.
- **Timesheets.** A foreman enters regular and overtime hours for themselves and the crew by job and day, with an optional cost code and notes. They save a draft and submit the week. An admin approves or rejects, and downloads a CSV for a week, a job, or both. A worker can read the hours entered for them.
- **Contacts.** Searchable directory with tap-to-call, tap-to-text, and email. Admins add and edit. The seeded people are examples (`@example.com`, 555 numbers), not real employees.
- **Nonconformances.** Field, shop, and foreman log a job, a description, who reported it, the date, and an optional photo. The list stays in the browser demo. Notifying the job's project manager is marked "coming later" and does not send email.
- **Toolbox talks.** A foreman or the safety manager (the admin login) picks the job, topic, and date, taps who attended, and saves. **Add employee to this job** searches the directory, or adds a new name and trade, and puts that person on the crew for the attendance list. History stays on that job. The demo crew is already filled in.
- **JHAs.** The safety manager writes the job, date, tasks, hazards, controls, PPE, tie-off plan, competent person, and sign-off. Crew assigned to the job can acknowledge they reviewed it. Each JHA has a `source` of `app` or `import`. Import from an emailed PDF or another safety system is not built; `JhaImporter` in `shared/fieldOps.ts` is the place that would plug in.
- **Shipping.** Shop (or admin) records a load: number, pieces, truck, driver, ship date, and status (Not started, Fabrication, Loading, Ready to Ship, Delivered). Field users confirm delivery. Each load has a `source` of `demo` or `import`. A future `ShipmentAdapter.pull` in `shared/fieldOps.ts` is where Tekla PowerFab, FabSuite, or StruMIS would sync. Nothing calls those systems now.
- **Certifications.** CPR / First Aid / AED, OSHA 10, OSHA 30, rigger, signal person, fall protection, welder, aerial lift, forklift, and other. Each card has issue and expiry dates and an optional photo. A worker sees only their own. The safety coordinator (Avery, and anyone an admin assigns) sees the expiring report at 30, 60, and 90 days, grouped by person, and can mark a renewal scheduled. `GET /api/reports/expiring-certs` returns that report plus a `notifySafetyCoordinator` stub (`sent: false`). Nothing is emailed.
- **Daily report.** A foreman picks the job and day, enters crew hours (or copies yesterday's crew), work completed, delays and weather, deliveries, visitors, notes, and photos. History stays on the job.
- **Equipment inspections.** Harness, lanyard / SRL, aerial or scissor lift, rigging, and welder. Each item is pass or fail, with notes and an optional photo. A fail shows "Tagged out - do not use" on that job until a foreman or the safety coordinator clears it.
- **Near misses.** Anyone signed in can file a job, what happened, what could have happened, an optional photo, and an anonymous flag. The list is visible to the safety coordinator and admin, next to nonconformances.
- **Wind.** Each job with coordinates shows today's Open-Meteo forecast (no API key): temperature, sustained wind, and gusts. The day's maximum chance of rain sits beside the wind, for example `Rain 40%`, or `Rain —` when the forecast is missing. Caution is 20 mph and stop is 30 mph, using the higher of sustained and gust. Amber and red flags say to follow the site wind policy and the competent person. There is no separate rain alert. If the phone is offline the forecast is left blank and the rain line stays `Rain —`.
- **All jobs weather.** The field superintendent (Morgan Blake in the demo; Avery can open it because admins can) sees every active job: high and low, the day's max sustained wind and gusts with the hour they occur, the rain chance beside that wind, the same wind flags, and a short heads-up when erection is likely to stop. Tomorrow uses the next day's precipitation probability where a view looks ahead. `GET /api/reports/morning-weather` returns that digest. `notifyFieldSuperintendent` is a stub for an Expo push and an optional email. The default schedule is 5:30 AM `America/New_York`. An admin can change the time and the wind limits under `PUT /api/settings/operations`. Nothing is sent.
- **Daily compliance stub.** `GET /api/reports/daily-compliance?date=YYYY-MM-DD` lists each foreman and whether that day has a toolbox talk and a daily report, plus open JHA acknowledgements. It does not send reminders.

The brand blue is `#2A3E8E`, sampled from the Mull Iron letterhead. Safety red stays on 911 and the Safety button.

## Demo logins

Password for every sample account: `demo1234`

| Role | Name | Email |
| --- | --- | --- |
| Admin (safety coordinator) | Avery Chen | avery.chen@example.com |
| Foreman | Dana Okonkwo | dana.okonkwo@example.com |
| Field superintendent | Morgan Blake | morgan.blake@example.com |
| Project manager | Jordan Reyes | jordan.reyes@example.com |
| Worker | Marcus Hale | marcus.hale@example.com |
| Shop | Parker Singh | parker.singh@example.com |

Priya Shah (`priya.shah@example.com`) and Luis Romero (`luis.romero@example.com`) are also worker logins with the same password, so they show up on the crew list. Parker is the shop login. Morgan is the field superintendent. Jordan Reyes is the project manager for jobs 260149 and 260152. Avery is the admin and the safety coordinator. After the company code, the start screen lists roles. The demo PIN for every sample person is **1111**. Who sees what is in [docs/roles.md](docs/roles.md).

## Ask Mull Iron

Field superintendent, project manager, safety coordinator, and admin get an Ask bar. `POST /api/assistant` sends the question to an OpenAI-compatible chat API with read-only tools (job hours, daily compliance, expiring certs, weather, nonconformances, near misses, shipping, inspections). The server only offers tools that role may call. Set `ASSISTANT_API_KEY`, optional `ASSISTANT_MODEL` (default `gpt-4o-mini`), and optional `ASSISTANT_BASE_URL` (default `https://api.openai.com/v1`). The key stays on the server. Questions are stored for an admin at `GET /api/assistant/log`.

The browser demo has no key. It answers the sample questions from the demo data and shows "Demo answers — full AI assistant turns on at launch". Eligible answers can be emailed to the signed-in person as a PDF or Excel file. See [docs/report-exports.md](docs/report-exports.md).

## Job hours

Each active job has field erection hours and shop fab hours. Used hours come from submitted and approved timesheets. The bar is amber at 80% and red at 100% or more. Crossing 90% and 100% emails the project manager and the field superintendent once each. The rules and email setup are in [docs/hour-alerts.md](docs/hour-alerts.md). A date range (this week, last week, this month, or custom) breaks the hours down by person and by week, with a budget pace line. Project managers and admins edit the allotted hours. Foremen see used and remaining on their own jobs. The field superintendent sees every active job.

Dana's current week is a draft. The week of Nov 30, 2026 is submitted and waiting on Avery. The week of Nov 23, 2026 is already approved, which is what the CSV export uses when "Approved only" is on.

## Run it on a phone (Expo Go)

You need Node 22 or newer. From this folder:

```bash
npm install --prefix server
npm install --prefix mobile
```

Start the API (leave this running):

```bash
npm run dev
```

That listens on port 4000 and creates a local Postgres-compatible database the first time. The log prints the demo logins.

In a second terminal, start the app:

```bash
npm --prefix mobile start
```

Install **Expo Go** on the phone, join the same Wi-Fi as the computer, and scan the QR code. The phone reaches the API at `http://<your computer's LAN address>:4000` automatically, using the same address Expo uses for the packager. If that hop is blocked, stop Expo and start it with the address printed by `ipconfig` or `ip addr`:

```bash
cd mobile
EXPO_PUBLIC_API_URL=http://192.168.1.20:4000 npx expo start
```

Replace `192.168.1.20` with your computer. Allow inbound TCP 4000 if a firewall prompts.

To click through it in a browser on your own computer, with the API running:

```bash
npm --prefix mobile run web
```

Open http://localhost:8081. That preview talks to http://localhost:4000. The public link above does not need this step.

## Offline safety guide

Scenario wording, the notify page, and hotlines are imported from `content/injuryGuide.ts`. They are in the app binary. Opening SAFETY does not wait on the network. Job-site cards ship with two example sites and are saved on the device after the API has been reached once, so a later loss of signal still shows the last card. Witness notes on Notify & Report stay on the phone.

Edit the guide in `content/injuryGuide.ts`. Keep `[TBC*]` on any line that still needs a physician, and keep a matching note in that scenario's `flags`. Do not delete `DRAFT_BANNER` until the review is done.

## Tests

```bash
npm test
```

That checks week boundaries, hour rules, who may submit or approve, CSV escaping, the 14 scenarios and their flags, and a full API pass: sign-in, save, submit, reject rules, approve, CSV, contacts, and site cards.

## Hosted database

Local development uses [PGlite](https://pglite.dev/) (Postgres in the API process, files under `server/data/`, not committed). For a real host, create a Postgres database (Supabase, Neon, RDS, or similar) and set:

```bash
DATABASE_URL=postgres://USER:PASSWORD@HOST:5432/mulliron
JWT_SECRET=a-long-random-string
PORT=4000
```

See `server/.env.example`. Start the API the same way. Empty databases get the demo seed. Delete `server/data` if you want the local demo to reseed.

Point the app at that host before you build:

```bash
EXPO_PUBLIC_API_URL=https://your-api.example
```

The checked-in `mobile/eas.json` still says `https://REPLACE-WITH-YOUR-API.example` for preview and production. Change that before building a store binary.

## Build with EAS

The native projects are generated by EAS (there is no committed `ios/` or `android/` folder). From `mobile/`:

```bash
npm install -g eas-cli
eas login
eas init
```

`eas init` attaches this project to an Expo account and writes the project id into `app.json`. Then:

```bash
eas build --profile preview --platform android
eas build --profile preview --platform ios
```

Preview builds are for the crew to install directly (Android APK, iOS internal distribution). Store builds:

```bash
eas build --profile production --platform android
eas build --profile production --platform ios
```

Bundle id / package name is `com.mulliron.field`. Change it in `mobile/app.json` if Mull Iron already owns a different id.

## App Store and Google Play

Do this only after the safety guide is approved and the API is on a real URL with real logins. The draft banner is still in the binary until you remove it.

1. Enroll in the [Apple Developer Program](https://developer.apple.com/programs/) and [Google Play Console](https://play.google.com/console).
2. Create the app records with the name **Mull Iron** and the bundle id `com.mulliron.field`.
3. Host `docs/privacy-policy.md` at a public URL and use it in both consoles. It is a draft for counsel.
4. In App Store Connect, set encryption to exempt (the app only uses HTTPS; `ITSAppUsesNonExemptEncryption` is already false). Category: Business. Do not list it as a medical device. Age rating: no restricted content. Privacy nutrition labels: contact info and user content (timesheets), not used for tracking.
5. Play Console: complete the data-safety form the same way, the content-rating questionnaire, and app access instructions using the demo accounts only if a reviewer must sign in. Production should use real accounts by then.
6. Screenshots: phone and tablet. The files in `docs/screenshots/` are a starting set from a web preview at phone (390×844) and tablet (834×1112) sizes. Store listings want device-framed shots from the production build too.
7. Submit:

```bash
cd mobile
eas submit --profile production --platform ios
eas submit --profile production --platform android
```

The first iOS submit needs an App Store Connect app and an Apple team. The first Android submit needs a Play service account JSON key (`eas submit` prompts for it).

## Next steps

- **Hosting.** Put the API on any Node host and Postgres on Supabase, Neon, or RDS. Set `DATABASE_URL`, `JWT_SECRET`, and `EXPO_PUBLIC_API_URL`, then rebuild.
- **Real logins.** Replace the shared demo password. The API uses email and a bcrypt hash today. A company directory (Google Workspace or the union hall's IdP) can sit in front of the same user table later. Shorten the 30-day token when you do.
- **Payroll export.** CSV columns are `week_start, work_date, foreman, worker, job_number, job_name, cost_code, regular_hours, overtime_hours, notes, status`. "Approved only" is the default. That is not a certified payroll or union fringe file. Match the columns to whatever the office actually imports (Foundation, ComputerEase, or the Local 17 report) before anyone pays from it.
- **Store accounts.** Apple Developer and Play Console accounts, a public privacy-policy URL, and a decision that the guide is approved for the field. Until that review, keep the draft banner and do not hand the safety module to a crew as their emergency procedure.
- **Logo.** Replace `LogoSlot` in `mobile/src/components/ui.tsx` and the PNGs in `mobile/assets/` with the real Mull Iron mark.
