---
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

Option A, recommended: the user creates a personal API token in Settings or Admin. Send `Authorization: Bearer <token>` to `/api/deliveries` and `/api/deliveries/bulk-status`.

Option B: open the web app. First time, sign in with email and password or Microsoft 365 so the device links to the company. Later, unlock with the linked-device PIN. Then use Shop → Deliveries.

## Admin

A company admin bot can manage users and PINs, company shippers and vendor statuses, devices, the activity log, API tokens, and the bot kit download. A PM or shop bot can update deliveries it is allowed to see. A foreman bot is read-only. A field bot cannot write deliveries.

## Bulk example

User: "all of 260149's trucks are delivered, go mark them delivered."

1. `GET /api/deliveries?jobNumber=260149&includeDelivered=true`
2. `POST /api/deliveries/bulk-status` with `{ "jobNumber": "260149", "toStatus": "Delivered", "dryRun": true }`
3. Show the preview.
4. Repeat with `dryRun` false only if the user still wants the change.
