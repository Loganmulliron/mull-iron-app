# Smart Import

A company admin can open **Import** and upload an `.xlsx` or `.csv` file. The app reads the sheet, maps columns, and shows a preview before anything is saved.

Delivery sheets become Shop deliveries. Missing jobs are added for that company. Master Gantt sheets and Vertex42 Gantt Chart Pro workbooks become Schedule rows. The importer prefers the `GanttChart` sheet, reads multiline headers such as `Start Date` and `Assign To`, and keeps the first Start Date, End Date, and Work Days columns when later baseline copies exist. Color-code letters and Excel fill colors map onto the company Gantt colors. Hidden Excel rows stay skipped unless Skip hidden Excel rows is turned off.

Preview lasts 15 minutes and stays inside the signed-in company. Confirm writes the rows. Add & update existing keeps other jobs. Replace existing swaps the imported deliveries or schedule.

Ask can point an admin to Import when they ask how to upload a schedule, delivery sheet, or Excel file.
