# Shop

Shop is a company feature. When the shop toggle is off, the Shop section is hidden and the delivery APIs refuse the request.

The Shop hub can hold more pages later, such as a cut list, piece status, and shop safety. The pages that are built now are Deliveries and the Live board.

## Deliveries

Outbound loads are the same records as the per-job Shipping tab. The list covers every job the person can open, in sections for today, the rest of this week, later, and past. Past starts collapsed. A control switches to a list grouped by job. Filters cover job, status, and search.

Each row shows the job, load number, pieces, weight, truck or trailer, driver, status, and notes. Status labels are Ready, Loaded, Shipped, and Delivered. A row opens the piece list and the status history. Shop, the field superintendent, the project manager, and admin can add or edit a load and advance its status. A foreman sees only loads for jobs they are assigned to, and cannot edit them. Field crew do not see Shop.

Incoming deliveries are material coming into the shop: supplier, PO, description, expected date, received date, status (Expected, Received, Partial, Issue), and notes.

Export PDF and Export Excel use the same mailer as the other tables. Ask can answer what is shipping this week from the loads that role can see.

## Live board

The live board is the same loads and the same incoming deliveries, laid out for a shop TV or tablet. Columns are Ready, Loaded, Shipped, and Delivered. A card shows the job, load, piece count, weight, truck, driver, planned time, and a short note. A load that is still in the shop after its planned time is marked late.

Today is the default date. Tomorrow and This week are the other choices. Today also keeps loads from earlier dates that have not shipped. Full screen hides the office navigation. Display mode is read-only, for a wall TV that should not be edited.

Shop, the field superintendent, the project manager, and admin can drag a card, tap Advance, or tap a field to change the truck, driver, time, notes, pieces, or weight. + Load adds a load with the selected date. A foreman sees only their jobs and cannot edit. Field crew do not see Shop. Every save records who made it and when, on the load history.

The board refreshes about every 20 seconds. In the browser demo, a save writes that company's localStorage key, and another open tab reloads from the storage event. If the browser is offline, the header says so and the last cards stay on screen. A failed save puts the card back and shows the error.

A PowerFab shipping import is not built. `ShipmentAdapter` in `shared/fieldOps.ts` is the later hook.
