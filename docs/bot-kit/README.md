# FieldOps delivery bot kit

This kit lets a person's own assistant update the delivery schedule for the company they belong to.

## Setup

1. Sign in to FieldOps as yourself.
2. Open Settings or Admin and create a personal API token. Copy it once. It is not shown again.
3. Store the token in the bot vault or an environment secret. Do not paste a password into the prompt.
4. Set the API base URL to the FieldOps API host, for example `https://api.example.com`.
5. Load `PROMPT.md` or `SKILL.md` into the bot.
6. Send `Authorization: Bearer <token>` on every request.

The GitHub Pages demo has no public API. In that demo, create a token and download this zip from Admin or Settings. A live bot needs the API base URL.

## Company admins

- Mull Iron sample admin: Avery Chen, `avery.chen@example.com`
- Demo Steel Co. sample admin: Riley Brooks, `riley.brooks@demo-steel.example`

Sample password for the demo: `demo1234`. Sample PIN: `1111`. A real company uses its own admin account. The bot should read those secrets from the vault, not from this file, once a real account exists.

An admin can manage users and PINs, company settings, devices, the activity log, company API tokens, and this kit.
