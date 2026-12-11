# Job hour alerts

When used hours cross a threshold of allotted hours, Mull Iron emails the project manager assigned to that job and every field superintendent. It also puts the same note in their in-app alert list. Field hands, shop, and foremen are not recipients. A person who is a foreman and also the field superintendent (Morgan Blake in the demo) does receive it.

Defaults are 90% and 100%. Each threshold sends once per job. If allotted hours are raised and the percent falls back under a threshold, that threshold is cleared and can send again. Turn alerts off, change the percents, or add CC addresses under Operations (`PUT /api/settings/operations`: `alertEnabled`, `alertThresholds`, `alertCc`). Only an admin can save that.

The check runs when a timesheet is submitted or approved, when allotted hours change, when a daily report is saved, and from `GET /api/reports/job-hour-alerts` (admin or field superintendent). That GET is the scheduler stub.

Email uses `EmailSender`. `EMAIL_PROVIDER` picks `console` (the default; it logs the message), `resend`, `sendgrid`, `graph`, or `smtp`. `EMAIL_API_KEY` is the provider token. SMTP uses `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, and `SMTP_PASSWORD`. `EMAIL_FROM` is the from address. `APP_PUBLIC_URL` is the link in the message. `EMAIL_LOGO_URL` is the logo. None of these belong in the client.

The message is Mull Iron blue `#2A3E8E`, with the logo, allotted, used, remaining, percent, the last seven days, a projected date to 100% when the recent burn is enough to compute one, and a link to the job hours screen. A plain-text copy is included.

In the browser demo, job 260152 is already over budget, so its 100% alert is already in Jordan Reyes and Morgan Blake’s alert list. Job 260149 is about 85%. Open that job and tap **Log 56 hours (demo)**. The screen shows “Email sent to Jordan Reyes, Morgan Blake” and the email preview. The Alerts control on the project manager and field superintendent home lists it.
