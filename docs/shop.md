# Shop

Shop is a company feature. When the shop toggle is off, the Shop section is hidden and the delivery APIs refuse the request.

The Shop hub can hold more pages later, such as a cut list, piece status, and shop safety. The page that is built now is Deliveries.

## Deliveries

Outbound loads are the same records as the per-job Shipping tab. The list covers every job the person can open, in sections for today, the rest of this week, later, and past. Past starts collapsed. A control switches to a list grouped by job. Filters cover job, status, and search.

Each row shows the job, load number, pieces, weight, truck or trailer, driver, status, and notes. Status labels are Ready, Loaded, Shipped, and Delivered. A row opens the piece list and the status history. Shop, the field superintendent, the project manager, and admin can add or edit a load and advance its status. A foreman sees only loads for jobs they are assigned to, and cannot edit them. Field crew do not see Shop.

Incoming deliveries are material coming into the shop: supplier, PO, description, expected date, received date, status (Expected, Received, Partial, Issue), and notes.

Export PDF and Export Excel use the same mailer as the other tables. Ask can answer what is shipping this week from the loads that role can see.

A PowerFab shipping import is not built. `ShipmentAdapter` in `shared/fieldOps.ts` is the later hook.
