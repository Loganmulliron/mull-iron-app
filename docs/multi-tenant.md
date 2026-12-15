# Companies

FieldOps is the product. A company is a tenant. Mull Iron is the first company and the example in these docs. Demo Steel Co. is a second sample company used to show that data stays separate.

Platform-level company creation, billing, and self sign-up are not built. A company record is seeded or added by someone who operates the product. A company admin edits only their own company.

## What a company stores

Each company has an id, display name, short name, company code, full logo, mark, primary color, accent color, timezone, address, assistant name, email from-name, reply-to, and feature toggles for weather, WorkMax, and shop. The assistant name defaults to Ask plus the short name.

Mull Iron uses code 1717, blue `#2A3E8E`, the Indian head mark, `America/New_York`, and Ask Mull Iron. Demo Steel Co. uses code 2020, a different color, and a plain placeholder mark. Its sample people use PIN `1111`.

## Sign-in

The screen before a company code uses the product name only. Entering a code loads that company's name, colors, and logo. After that, the app reads branding from the signed-in user's company.

## Isolation

People, jobs, assignments, reports, JHAs, certifications, nonconformances, T&M, shipping, alerts, settings, and WorkMax rows carry `company_id`. API calls and assistant tools use the company on the session. A person at Demo Steel Co. cannot read or change Mull Iron records, and the reverse is also blocked. The browser demo keeps each company in its own local store.
