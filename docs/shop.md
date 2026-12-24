# Shop

Shop is a company feature. When the shop toggle is off, the Shop section is hidden and the delivery APIs refuse the request.

Shop is a delivery schedule. Fabrication is a status on that schedule, matching the delivery sheet.

## Deliveries

Outbound loads are the same records as the per-job Shipping tab and the live board. The toolbar starts on **Active**, which hides delivered loads. **Delivered (N)** shows only delivered loads, newest mark first, so a load just marked delivered is the first row and can be unchecked in one click. **All** shows both. Marking a load Delivered shows an Undo banner. Each column header has an Excel-style filter for sort, search, and value checkboxes. Search covers job number, project name, load, trailer, contact, and PM. Filters cover status, shipper, truck type, and PM.

Each load has 13 columns: Job #, Project Name, Load, Trailer #, Status, Shipper / Carrier, Truck Type, Due Date, Delivery Time, Delivery Address, Site Contact(s), Site Contact Number(s), and PM. Pieces, weight, and notes stay optional. Status, Truck Type, Shipper, and PM show as color-coded pills in the list, the column filter, and the inline picker. Shipper and PM colors come from a hash of the name, so each company keeps its own labels. The table header is a dark brand-blue bar with a filter button beside every column label.

Core statuses are Not started, Fabrication, Loading, Ready to Ship, and Delivered. Company settings can add outside-vendor pickup statuses, such as At Galvanizer or To Pick Up - Galvanizer, and the shipper list. Truck type is Trailer, Stake Bed, Pickup, or Boom Truck.

+ Load fills project name, address, site contact, phone, and PM from the job. Those fields stay editable, so a load going to a vendor can use that vendor's address.

Export CSV and Export Excel use the same 13 columns. Import from Excel/CSV reads those columns for admin, shop, project manager, and superintendent, and stays inside the company. A company admin can also use **Import** to map a delivery spreadsheet, preview it, and write the loads. See [import.md](import.md).

Shop, the field superintendent, the project manager, and admin can add or edit a load. A foreman sees only loads for jobs they are assigned to, and cannot edit them. Field crew do not see Shop.

Incoming deliveries are material coming into the shop.

## Live board

Columns are Not started, Fabrication, At Vendor / Pick Up, Loading, and Ready to Ship. Delivered stays hidden until Show delivered. Drag, Advance, undo, inline edits, + Load, incoming receipts, full screen, Display mode, and the 20-second refresh stay in place.

## Bot access

A signed-in person can create a personal API token and download the bot kit from Settings or Admin. The kit is in `docs/bot-kit/`. Delivery writes are audited with device `API / Bot`.

A PowerFab shipping import is not built. `ShipmentAdapter` in `shared/fieldOps.ts` is the later hook.
