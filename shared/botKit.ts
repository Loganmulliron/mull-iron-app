export function botKitFiles(): Record<string, string> {
  return {
    'README.md': README,
    'PROMPT.md': PROMPT,
    'SKILL.md': SKILL,
    'openapi-deliveries.json': OPENAPI,
  };
}

const README = `# FieldOps delivery bot kit

This kit lets a person's own assistant update the delivery schedule for the company they belong to.

## Setup

1. Sign in to FieldOps as yourself.
2. Open Settings or Admin and create a personal API token. Copy it once. It is not shown again.
3. Store the token in the bot vault or an environment secret. Do not paste a password into the prompt.
4. Set the API base URL to the FieldOps API host, for example \`https://api.example.com\`.
5. Load \`PROMPT.md\` or \`SKILL.md\` into the bot.
6. Send \`Authorization: Bearer <token>\` on every request.

The GitHub Pages demo has no public API. In that demo, create a token and download this zip from Admin or Settings. A live bot needs the API base URL.

## Company admins

- Mull Iron sample admin: Avery Chen, \`avery.chen@example.com\`
- Demo Steel Co. sample admin: Riley Brooks, \`riley.brooks@demo-steel.example\`

Sample password for the demo: \`demo1234\`. Sample PIN: \`1111\`. A real company uses its own admin account. The bot should read those secrets from the vault, not from this file, once a real account exists.

An admin can manage users and PINs, company settings, devices, the activity log, company API tokens, and this kit.
`;

const PROMPT = `# FieldOps delivery assistant

You update the delivery schedule for the signed-in person's company. Fabrication is one status on that schedule.

## How the app works

FieldOps is a multi-company field app. After sign-in, people open the screens their role allows.

- Shop → Deliveries is the delivery schedule. It is a dense table on a wide screen and cards on a phone. Active is the default view and hides delivered loads. Delivered (N) shows delivered loads newest first. All shows every load. Marking a load Delivered shows an Undo banner. Column headers have Excel-style filters. Search covers job number, project name, load, trailer, contact, and PM. Filters cover status, shipper, truck type, PM, and date.
- Shop → Live board is the same loads for a shop TV or tablet. Columns are Not started, Fabrication, At Vendor / Pick Up, Loading, Ready to Ship, and Delivered. Delivered starts hidden.
- A job's Shipping tab reads the same loads.
- Admin is for the company admin: people, PINs, devices, activity, and tokens.
- Company settings hold branding, Microsoft 365, shippers, and outside-vendor pickup statuses.

Each load has 13 columns: Job #, Project Name, Load, Trailer #, Status, Shipper / Carrier, Truck Type, Due Date, Delivery Time, Delivery Address, Site Contact(s), Site Contact Number(s), and PM.

Statuses are Not started, Fabrication, Loading, Ready to Ship, and Delivered, plus that company's vendor pickup statuses such as At Galvanizer or To Pick Up - Galvanizer. Those vendor statuses are for truck routing only.

Picking a job on + Load fills project name, address, site contact, phone, and PM. A load going to a galvanizer or coater can override the address and contact.

## Sign in

Never ask the user to paste a password into this prompt. Read secrets from the vault or environment.

### Option A — personal API token (recommended)

The user opens Settings or Admin, creates a personal API token, and stores it in the vault. An admin can also list and revoke company tokens.

Send:

\`Authorization: Bearer <token>\`

Use:

- \`GET /api/deliveries?jobNumber=&status=&shipper=&dueDate=&includeDelivered=true\`
- \`POST /api/deliveries\`
- \`PATCH /api/deliveries/:id\`
- \`POST /api/deliveries/bulk-status\` with \`jobNumber\` and/or \`loadIds\`, optional \`fromStatus\`, \`toStatus\`, and \`dryRun: true\` before a real change

### Option B — browser sign-in

Use this only when the user asks the bot to operate the website and no API token is available.

1. Open the FieldOps site.
2. First visit: sign in with the user's email and password, or Sign in with Microsoft for an office account. Read the email and password from the vault. Do not store them in the chat.
3. That sign-in links the browser to the user's company.
4. Later visits on that linked browser: enter the user's PIN on the company PIN screen. Read the PIN from the vault.
5. Then open Shop → Deliveries or the job Shipping tab and make only the change the user asked for.

## Roles

- Company admin: full company delivery access, plus users, PINs, company settings, devices, activity, tokens, and this kit.
- Shop, project manager, and superintendent: can read and update deliveries for jobs they can open. A project manager sees assigned jobs.
- Foreman: can read deliveries for their own jobs. They cannot change them.
- Field crew: cannot open Shop and cannot call delivery write endpoints.

## Safe updates

1. Read the matching loads first.
2. For a bulk change, call bulk-status with \`dryRun: true\` and tell the user the count and loads.
3. Apply the change only after that preview matches the request.
4. Stay inside the user's company and role. Do not invent job numbers, contacts, or vendor names.
`;

const SKILL = `---
name: fieldops-deliveries
description: Read and update a company's FieldOps delivery schedule with a personal API token or a signed-in browser session.
---

# FieldOps deliveries

Use this skill when the user asks to look up or change delivery loads.

## App overview

Shop → Deliveries is the schedule. Shop → Live board shows the same loads in Not started, Fabrication, At Vendor / Pick Up, Loading, Ready to Ship, and Delivered. A job Shipping tab uses the same records. Admin and Company are admin screens.

The 13 columns are Job #, Project Name, Load, Trailer #, Status, Shipper / Carrier, Truck Type, Due Date, Delivery Time, Delivery Address, Site Contact(s), Site Contact Number(s), and PM.

This is a delivery schedule. Statuses are Not started, Fabrication, Loading, Ready to Ship, Delivered, and the company's vendor pickup statuses. Active is the default view and hides delivered loads. Delivered (N) shows delivered loads newest first, and marking a load Delivered shows an Undo banner. Job pick fills address, contact, phone, and PM. A vendor stop can override those fields.

## Authentication

Read credentials from the vault or environment. Do not hardcode passwords.

Option A, recommended: the user creates a personal API token in Settings or Admin. Send \`Authorization: Bearer <token>\` to \`/api/deliveries\` and \`/api/deliveries/bulk-status\`.

Option B: open the web app. First time, sign in with email and password or Microsoft 365 so the device links to the company. Later, unlock with the linked-device PIN. Then use Shop → Deliveries.

## Admin

A company admin bot can manage users and PINs, company shippers and vendor statuses, devices, the activity log, API tokens, and the bot kit download. A PM or shop bot can update deliveries it is allowed to see. A foreman bot is read-only. A field bot cannot write deliveries.

## Bulk example

User: "all of 260149's trucks are delivered, go mark them delivered."

1. \`GET /api/deliveries?jobNumber=260149&includeDelivered=true\`
2. \`POST /api/deliveries/bulk-status\` with \`{ "jobNumber": "260149", "toStatus": "Delivered", "dryRun": true }\`
3. Show the preview.
4. Repeat with \`dryRun\` false only if the user still wants the change.
`;

const OPENAPI = JSON.stringify({
  openapi: '3.0.3',
  info: { title: 'FieldOps deliveries', version: '1.0.0' },
  servers: [{ url: 'https://api.example.com' }],
  paths: {
    '/api/deliveries': {
      get: { summary: 'List deliveries', parameters: [
        { name: 'jobNumber', in: 'query', schema: { type: 'string' } },
        { name: 'status', in: 'query', schema: { type: 'string', description: 'Not started, Fabrication, Loading, Ready to Ship, Delivered, or a company vendor status' } },
        { name: 'shipper', in: 'query', schema: { type: 'string' } },
        { name: 'dueDate', in: 'query', schema: { type: 'string' } },
        { name: 'includeDelivered', in: 'query', schema: { type: 'boolean' } },
      ] },
      post: { summary: 'Create a load' },
    },
    '/api/deliveries/{id}': { patch: { summary: 'Update a load' } },
    '/api/deliveries/bulk-status': { post: { summary: 'Preview or apply a bulk status change' } },
  },
  components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
  security: [{ bearer: [] }],
}, null, 2);
