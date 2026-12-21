# Who sees what

This page describes the Mull Iron example company. Another company sees the same roles with its own people and jobs.

Each company starts with the built-in role permissions below. The company admin can change a role on Admin → Permissions, or override one person. A company feature toggle still wins: if Shop or Schedule is off, nobody sees it. After that, a person's override wins, then the company's role setting, then the built-in default. The API uses the same order. Only an admin can change permissions, the last admin cannot be removed, and each change is written to Activity.

Roles are assigned by an admin. Choosing a role tile only lists people who already hold that role. The API checks the role on every request, including the view sent as `x-view-as`. One person can hold more than one role and uses **Switch role**. The line **Viewing as** shows the active one.

Demo PIN for every sample person: `1111`. Password: `demo1234`.

| Role | Demo person | Sees |
| --- | --- | --- |
| Field | Marcus Hale | Safety, own timesheets, toolbox sign-off, JHA acknowledge and photo proof for their jobs, near miss, nonconformance, own certs, contacts. No job hours, budgets, or other people's data. |
| Shop | Parker Singh | The field list, plus shipping loads. |
| Foreman | Dana Okonkwo | Field items, the crew's timesheets, toolbox talks, daily reports, inspections, and job hours for Dana's jobs (used and remaining). No field/shop split editor. |
| Field Superintendent | Morgan Blake | Every active job: hours allotted, used, and remaining, a date range, All jobs weather, daily compliance, tagged-out equipment, near misses, WorkMax injury statements, T&M tickets, and Ask Mull Iron. |
| Project Manager | Jordan Reyes | Assigned jobs (260149 and 260152): hours vs budget, custom range, edit hours allotted, nonconformances, shipping, daily reports, JHAs, T&M tickets, and Ask Mull Iron. |
| Safety Coordinator | Avery Chen | Expiring certs, near misses, WorkMax injury statements, onboarding-incomplete flags, inspections, JHAs, toolbox records, and Ask Mull Iron. |
| Office / Admin | Avery Chen | Everything, plus assigning roles. |

Job 260155 is active and has no project manager, so it shows on the field superintendent and admin lists and not on Jordan's.

On a wide browser (about 1024px and up) the project manager, field superintendent, safety coordinator, and admin get the office dashboard. Field, shop, and foreman keep their limited links. See [desktop.md](desktop.md).

Ask Mull Iron is read-only. In the browser demo it answers from sample data. On the server, `POST /api/assistant` calls the model in `ASSISTANT_MODEL` with `ASSISTANT_API_KEY` and only offers tools that role may use.

Hour alerts go to the assigned project manager and the field superintendent. Field, shop, and foreman do not receive them. See [hour-alerts.md](hour-alerts.md).

A photo or screenshot of a finished JHA can be submitted from the JHA screen. It is stored with source `photo` and counts as a completed JHA for that job and date. Field and foreman see proof for their jobs. A project manager sees assigned jobs. The field superintendent, safety coordinator, and admin see every job.

WorkMax time entries count toward job hours used, the 90% and 100% alerts, and whether a timesheet is in. T&M tickets on a job are read-only for the project manager, field superintendent, and admin. Injury statements sit next to near misses for the safety coordinator, field superintendent, and admin. Field, shop, and foreman never see them. The onboarding-incomplete flag is for the safety coordinator and admin. Office / Admin opens Integrations to sync or import a CSV. See [workmax-integration.md](workmax-integration.md).

Ask Mull Iron can email a PDF or Excel report only to the signed-in person's own address. T&M and injury-statement exports follow the same role checks. A project manager's file includes only their jobs. The field superintendent can export every job, daily compliance, and weather. The safety coordinator can export expiring certifications. Field, shop, and foreman cannot export those reports. See [report-exports.md](report-exports.md).
