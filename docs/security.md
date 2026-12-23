# Security

## Two-stage device pairing

The first time a device opens FieldOps, it asks for an email and password, or Sign in with Microsoft for an office account. It does not show a company list, and a short company code alone does not open a company's people. A successful sign-in links the device to that user's company and stores the company branding.

After the device is linked, the next open shows that company's PIN screen for the person who linked it. Field, shop, and foreman use that PIN every day. On a phone, Face ID or fingerprint can unlock when the device supports it. The web demo falls back to the PIN. On a desktop browser, the number row and the number pad both enter digits without clicking a field first. Backspace or Delete removes the last digit, Escape clears the PIN, and Enter submits a full PIN. The on-screen keypad still works. Switch company / Unlink device clears the link.

Admin, Devices, Sign out everywhere revokes that person's sessions and unlinks their paired devices. The next check on the phone returns to the first sign-in screen.

The browser demo keeps the pairing in this browser. Demo credentials are listed on the first sign-in screen only when the demo build is on.

## Microsoft 365 for office roles

Company settings has a Microsoft 365 / Entra ID section: enable, tenant ID, client ID, allowed email domains, and Require Microsoft 365 for office roles. Field, shop, and foreman keep the PIN.

IT registration, about five minutes:

1. In Microsoft Entra admin center, open App registrations and create an app for this company.
2. Add a Web redirect URI of `https://YOUR-API-HOST/api/auth/microsoft/callback`. For a local API that is `http://localhost:4000/api/auth/microsoft/callback`.
3. Under Token configuration, the ID token needs the email claim. API permissions stay at the default `openid`, `profile`, and `email`.
4. Copy the Directory (tenant) ID and the Application (client) ID into Company settings. Add the email domain if only company addresses should sign in. For a Web app registration, create a client secret under Certificates & secrets and set `MICROSOFT_CLIENT_SECRET` on the API server.
5. Set `APP_ORIGIN` on the API to the site people open, so the callback can return there. When the API is on its own host, also set `API_ORIGIN` to that API host. The Microsoft redirect URI must match `API_ORIGIN`, and the browser returns to `APP_ORIGIN` with a one-time code rather than a session token. A Web redirect also needs `MICROSOFT_CLIENT_SECRET` on the API.

The API starts the sign-in with PKCE, checks the ID token against that tenant's signing keys, and matches an existing user in the same company. It does not create an account. A token for another tenant, app, or domain is rejected.

The GitHub Pages demo uses a Microsoft simulator for Avery Chen, Jordan Reyes, Morgan Blake, and Riley Brooks. It is off when demo mode is off.

## Production mode

Demo shortcuts, seeded sample companies, and the Microsoft simulator stay off when `DEMO_MODE=false`, or when `NODE_ENV=production` unless `DEMO_MODE=true`.

Before a production start, the API stops if any of these are missing or still the development default:

- `DATABASE_URL`
- `JWT_SECRET` of at least 32 characters, not `mull-iron-dev-only-change-me`
- `APP_ORIGIN`
- `CORS_ORIGINS` for the browser origins that may call the API

The GitHub Pages build sets `EXPO_PUBLIC_DEMO=1`, so the public demo keeps both sample companies.

These controls run in the API. The browser demo uses the same rules in localStorage. A few pieces stay simulated there, and this page says which ones.

## Lockouts

Five failed PIN or password attempts in 15 minutes lock that account for 15 minutes. The next lock doubles, up to 24 hours. The message is `This account is locked. Try again at HH:MM`. A wrong password and an unknown account both return `Those credentials were not recognized.` until the attempt key itself is locked, so the reply does not say whether the account exists.

A company admin unlocks an account from Admin with the email or the user id. Unlock is written to the audit log.

In the demo, the lock lives in this browser's store for that company. It is not shared with the server.

## Rate limits

Defaults, overridable with environment variables:

| Limit | Default | Variable |
| --- | --- | --- |
| Sign-in per IP | 10 per minute | `RATE_IP_PER_MIN` |
| Sign-in per account | 20 per 15 minutes | `RATE_ACCOUNT_PER_15MIN` |
| Exports | 10 per minute per IP | `RATE_EXPORT_PER_MIN` |
| Assistant | 10 per minute per IP | `RATE_ASSISTANT_PER_MIN` |
| PIN reset | 5 per 15 minutes per IP | `RATE_PIN_RESET_PER_15MIN` |
| Photo upload | 10 per minute per IP | `RATE_PHOTO_PER_MIN` |

A limited request returns 429 and a `Retry-After` header. Tests raise the ceiling unless `SECURITY_LIMITS=strict`.

The demo counts attempts in memory for that browser tab. It returns 429. It does not send an HTTP `Retry-After` header, because there is no HTTP response.

## Audit log

`audit_events` is append-only and filtered by `company_id`. Each row stores the actor, role, action, target, IP, device, user agent, time, and outcome. The app records sign-in success and failure, lockouts, unlocks, logouts, PIN resets, role changes, company settings, exports, load status changes, and NCR status changes. The detail text does not keep passwords, PINs, or long tokens.

Admin, and only admin, opens Activity under Admin. Filters cover person, action, job, and search. Export downloads the rows on screen as CSV. Unusual activity is an in-app `security.alert` row: a burst of failed sign-ins, a large or frequent export, or a sign-in from a new device for an admin or project manager.

The demo keeps the same rows in localStorage for that company.

## Sessions

Access tokens last 15 minutes. A refresh token rotates on each refresh. Idle time is 12 hours for field, shop, and foreman, and 8 hours for office roles (project manager, superintendent, admin, safety). A remembered device ends after 30 days. Company settings can change the idle hours, the day cap, and how long until a sensitive action asks for the PIN again. The PIN step-up default is 15 minutes and covers company settings and PIN reset. When that window has passed, the app asks for the PIN again on the same keypad, including keyboard and number-pad entry.

Sign out everywhere, and an admin sign-out of another person, revokes those sessions. The next request returns 401 and the device clears its token and offline cache.

The demo issues `demo.<user>.<session>` tokens and checks them the same way. Web storage is not a secure cookie. On a phone build, the token is in SecureStore. The web demo cannot use SecureStore, so the token stays in local storage and is wiped on sign-out or revocation.

## Headers and input

The API sets HSTS, a strict `Content-Security-Policy` with `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and a Permissions-Policy that turns the camera, microphone, and location off. JSON bodies are limited to 1 MB. `CORS_ORIGINS` is a comma-separated allowlist. When it is empty, local development reflects the request origin. Set it before go-live. The app uses Authorization headers, not cookies. Passwords are bcrypt. Existing demo PINs stay salted SHA-256 so the sample PIN still works. A PIN reset stores a bcrypt hash. Queries use parameters. Secrets are not written to the audit detail.

GitHub Pages gets a meta Content-Security-Policy for the static demo: scripts and styles from the site, images and fonts, and Open-Meteo for the shop board. `frame-ancestors` is not honored in a meta tag. The host header has to carry that at go-live.

## What is still required at go-live

- Cloudflare, or something like it, for WAF and DDoS in front of the API.
- A private network for the database and file storage. The demo database is local PGlite and is not a production store.
- Managed secrets for `JWT_SECRET`, mail, and `CORS_ORIGINS`. The dev JWT secret is a placeholder.
- Backups with point-in-time recovery.
- Microsoft sign-in or another second factor for office roles. PIN and password are the only factors today.
- Keep Dependabot and the npm audit workflow. Review high findings before release.
- Make the repository private.
