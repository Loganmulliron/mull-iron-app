# Assistant report exports

Ask Mull Iron can turn a report answer into a PDF or an Excel workbook and email it. The message always goes to the signed-in user's email address on file. A question that names some other address does not change that.

Reports:

| Report | Who can export it |
| --- | --- |
| Hours for one job, including a date range | Admin, field superintendent (any active job), project manager (assigned jobs only) |
| Hours for every job they can see | Admin and field superintendent see every job. A project manager's file lists only their jobs. |
| Daily compliance | Admin and field superintendent |
| Expiring certifications | Admin and safety coordinator |
| Weather summary | Admin and field superintendent |

Field, shop, and foreman cannot export these reports. Under each eligible answer there are **Email PDF** and **Email Excel (.xlsx)** buttons. In the browser demo there is also **Download**, so the file can be opened immediately. Asking "email me an Excel report of hours on job 260149" sends it without an extra tap and confirms the address and filename.

`POST /api/assistant/export` builds the file. The assistant tool `email_report` does the same when a model is configured. Files are attached through `EmailSender` (`console`, `resend`, `sendgrid`, `graph`, or `smtp`). Keys stay in server environment variables. The email is Mull Iron blue `#2A3E8E` with a plain-text fallback. The PDF has a blue header, the Mull Iron mark when the logo file is available, the title, the date range, who asked, when it was generated, summary figures, and the table. The workbook has a blue header row, numeric hour and percent cells, and a totals row on the all-jobs sheet.

In the GitHub Pages demo the files are built in the browser. The email is logged, not delivered. Sign in as Jordan Reyes (project manager, PIN 1111), open Ask Mull Iron, and ask "How many hours are used to date on job 260149?" Then tap Email PDF or Email Excel.
