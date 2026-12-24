# Schedule

Schedule is a company Gantt. It is separate from Shop deliveries. Shop stays a delivery schedule.

The Schedule feature toggle is on Company settings and starts on in the demo. Admin, project manager, and field superintendent can edit. A project manager sees assigned jobs. A foreman sees their own jobs and cannot edit. Field crew and Shop do not see Schedule.

Each company keeps its own tasks, holidays, and Gantt colors. On an editable row, Start, Days, and End edit in place: Start or Days recalculates End from working days, and End recalculates Days. Click PM to pick an existing name or add a new one. A sticky timeline slider under the Gantt scrubs the chart and can jump to Today. The default color key is G Drawings `#92D050`, O Shop `#FFC000`, K Sub Fab `#1F2937`, R Field - Structural `#E52521`, B Field - Misc. Metal `#0070C0`, and P Delivery `#7030A0`. Excel import also reads Y as Shop, M as a milestone, and X as neutral gray. Level 1 job bars use the Sub Fab charcoal. Hide takes a job or line off the active chart without deleting it. Hidden (N) lists those rows so they can be unhidden, and permanent delete stays in that list. Active exports leave hidden rows out. Level 1 rows roll up the job. Level 2 rows are the tasks. End dates skip weekends and company holidays. A predecessor sets the next start, plus lead or lag in workdays.

Ask can answer overdue tasks, shop tons this month, and the schedule for one job, using the same role and company limits.

A company admin can upload a Master Gantt workbook from **Import**. The preview maps Job #, dates, and color-code letters or Excel fill colors onto the company Gantt. See [import.md](import.md).
