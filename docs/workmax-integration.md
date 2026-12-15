# WorkMax integration

This note uses only public pages. If a capability is not on those pages, it is marked as not publicly documented.

## What WorkMax publishes

WorkMax, now part of Foundation Software, documents a REST API and a desktop export tool.

### REST API

Source: [About WorkMax & Public APIs](https://developerdocs-sdbx.workmax.com/workmax/) (page says last updated 2026, copyright 2026 Foundation Software).

- The API is REST and is described as access to employees, locations, tasks, time records, assets, and forms.
- The portal currently groups “all 5 of our apis” in one WorkMax product. The five names are not listed on that page.
- Calls are path-versioned. The employees example is `../platform/v1/employees`.
- Authentication is a bearer token from `POST https://api.workmax.com/workmax/platform/v1/login` with JSON `UserName` and `Password`, plus the header `Ocp-Apim-Subscription-Key`.
- Later calls send `Authorization: Bearer {token}` and the same subscription-key header. A documented call is `GET https://api.workmax.com/workmax/platform/v1/me`.
- Subscription keys are issued by the API Support team during onboarding. Sandbox and production need different keys. A primary and a secondary key are provided.
- OpenAPI files are not on the public web. During a commercial evaluation, someone at the customer is given the Developer Portal and can download the spec from the API details page.
- Rate limit on that page: 500 requests per minute per client. A 429 is returned when the limit is hit. Headers named there: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and after the limit `X-RateLimit-Reset`.
- Support address on that page: support@WorkMax.com.

Source: [Workmax concepts](https://developerdocs-sdbx.workmax.com/workmax/concepts.html).

- Record ids are dashless GUID strings.
- List calls are paged with `pageNumber` and `pageSize`.
- `GET https://api.workmax.com/workmax/platform/v1/employees` is documented. The sample employee includes name, email, phones, hire date, termination date, occupation, department, cost-related fields such as `certifiedClass`, and custom fields. The sample does not include an onboarding-complete flag.

Source: [FAQ](https://developerdocs-sdbx.workmax.com/workmax/faq.html).

- Access tokens expire after 90 minutes.
- Sandbox and production credentials are different.
- Rate-limit tiers are listed as standard 500/minute, professional 2,000/minute, and enterprise custom. The FAQ says the tier is communicated during onboarding.
- A sandbox with test data is part of onboarding.
- “How do I get API credentials?” points to the onboarding guide. It does not say a customer admin can self-serve a production key.

Source: [API/Integration Onboarding Guide](https://developerdocs-sdbx.workmax.com/workmax/integration-onboarding.html).

- Access starts with a commercial evaluation. Foundation reviews the project. Approval assigns an IT account manager.
- Sandbox, subscription keys, and Developer Portal access are provisioned by Foundation, not generated in the product by the customer alone.
- Production keys are issued at a launch meeting after their review.

Source: [Azure APIM subscription keys](https://developerdocs-sdbx.workmax.com/workmax/subscription-keys.html).

- The gateway is Azure API Management. Portal listed: https://workmax.developer.azure-api.net.
- Every request needs a subscription key. The recommended place is the `Ocp-Apim-Subscription-Key` header.
- Named products include WorkMax Platform APIs, WorkMax APIs, TheEdge APIs, and P4C APIs.

An older public Postman collection, [WorkMax API](https://documenter.getpostman.com/view/9955549/UVeMJPjD), says it replaces older docs, that a previous custom integration token still works for reads, and that many calls use OData. It does not list T&M, injury, or onboarding resources in the public excerpt. Treat it as a second, older public description, not the current portal spec.

### CSV / file export

Source: [ConnectMax File Export Tool](https://support.workmax.com/portal/en/kb/articles/connectmax-file-export-tool) and [Setting Up Export Forms Template in ConnectMax](https://support.workmax.com/portal/en/kb/articles/setting-up-export-forms-template).

- ConnectMax can export forms to a CSV file on a computer. The admin picks the form, a date range, the columns, comma delimiter, and a folder path.
- Column layout is chosen per template. There is no single public CSV schema for time, T&M, or injuries.
- A customer onboarding outline, [New Customer Onboarding Outline](https://support.workmax.com/portal/api/kbArticles/121078000019693115/locale/en/attachments/trnwz50b8f44576f64d06a1836522ddcd4eeb/content?inline=true&portalId=edbsn7691d34c79a51e7bbbb7a35cb30b8fd6703df4760a4f2379d0ef7e3e77ca9349), says payroll export is set up in ConnectMax and then imported into accounting. It does not publish the file columns.

### What the marketing site says the API can send

Source: [Integrations](https://workmax.com/solutions/integrations/).

- WorkMax says field time, location, and forms are pushed by API to an ERP.
- It says the data can include hours, overtime, unit tracking, cost codes, equipment usage, and productivity.
- Listed partners include Acumatica, FOUNDATION, Sage 300 CRE, QuickBooks, Viewpoint, and Payroll4Construction.
- A system that is not listed can still be connected by their integration team. That is a services offer, not a self-serve API catalog.

## Not publicly documented

These were not found on the pages above:

- Webhooks.
- SFTP delivery.
- A published REST path or field list for T&M tickets.
- A published REST path or field list for injury or incident statements.
- An onboarding-status field on the employee payload.
- A time-record response example (time records are named as available data; the employee call is the one with a sample body).

## What Mull Iron would ask AOD / WorkMax for

1. Commercial evaluation and an IT account manager, using the onboarding guide.
2. A sandbox, a sandbox subscription key, a sandbox user, and Developer Portal access.
3. The OpenAPI file for the WorkMax product, including time records and forms.
4. Confirmation of which form or endpoint holds T&M tickets and injury statements, and the field names.
5. Whether employee onboarding status is a standard field, a custom field, or only a form.
6. Production keys after their review, kept separate from sandbox keys.
7. The rate-limit tier for this client.

Until that spec is in hand, Mull Iron’s live adapter stays a stub. The app can sync a demo sample or a CSV whose columns are defined by Mull Iron, not by a published WorkMax file layout.
