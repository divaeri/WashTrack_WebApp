# WashTrack

WashTrack is a laundry order tracking app based on the group proposal and wireframes. Staff can search, view, add, edit, and delete laundry orders. Customers can check an order by pickup code. Order status changes are kept in `status_history`; setting an order to Ready for Pickup records a customer notification, and setting it to Claimed records a claim.

## Project layout

- `client/` — React and Vite app
- `server/` — Express API; every database operation happens here through `pg`
- `database/schema.sql` — original MySQL project schema (reference)
- `database/supabase_schema.sql` — PostgreSQL schema to run in Supabase
- `database/supabase_seed.sql` — optional starting lookup records
- `docs/` and `prototype/` — original proposal support materials and design references

The main CRUD table for the final project is `laundry_order`. Deleting an order also deletes its dependent items, services, progress history, payments, notifications, and claim rows according to the database foreign-key rules. The app asks for confirmation before deletion.

## Run locally

You need Node.js 20 or newer and a Supabase project.

1. In Supabase, open **SQL Editor**, run `database/supabase_schema.sql`, then optionally run `database/supabase_seed.sql` to add the statuses, sample customer, sample staff member, and services.
2. In `server/`, copy `.env.example` to `.env`. Set `DATABASE_URL` to the Supabase **Transaction pooler** connection string (port `6543`), including your database password. Keep this value private.
3. Open one terminal in `server/` and run:

   ```sh
   npm install
   npm run dev
   ```

4. Open another terminal in `client/`, copy `.env.example` to `.env`, and run:

   ```sh
   npm install
   npm run dev
   ```

5. Open the local URL printed by Vite, usually `http://localhost:5173`. The API runs at `http://localhost:3000`; `http://localhost:3000/api/health` should return `{ "ok": true, ... }` when the database connection works.

If you are importing your existing MySQL records, export the tables as CSV and import lookup tables before `laundry_order`. Make sure CSV column headers match the lowercase PostgreSQL names. Do not run the original MySQL `schema.sql` or `seed.sql` in Supabase.

After importing CSV files that contain IDs, reset the affected serial counters so newly added rows receive unused IDs. Run one statement per imported table in Supabase SQL Editor, using the matching table and ID names. For example:

```sql
SELECT setval(pg_get_serial_sequence('customer', 'customer_id'), COALESCE(MAX(customer_id), 1), COUNT(*) > 0) FROM customer;
SELECT setval(pg_get_serial_sequence('staff', 'staff_id'), COALESCE(MAX(staff_id), 1), COUNT(*) > 0) FROM staff;
SELECT setval(pg_get_serial_sequence('order_status', 'status_id'), COALESCE(MAX(status_id), 1), COUNT(*) > 0) FROM order_status;
SELECT setval(pg_get_serial_sequence('laundry_service', 'service_id'), COALESCE(MAX(service_id), 1), COUNT(*) > 0) FROM laundry_service;
SELECT setval(pg_get_serial_sequence('laundry_order', 'order_id'), COALESCE(MAX(order_id), 1), COUNT(*) > 0) FROM laundry_order;
SELECT setval(pg_get_serial_sequence('laundry_item', 'item_id'), COALESCE(MAX(item_id), 1), COUNT(*) > 0) FROM laundry_item;
SELECT setval(pg_get_serial_sequence('status_history', 'status_history_id'), COALESCE(MAX(status_history_id), 1), COUNT(*) > 0) FROM status_history;
SELECT setval(pg_get_serial_sequence('payment', 'payment_id'), COALESCE(MAX(payment_id), 1), COUNT(*) > 0) FROM payment;
SELECT setval(pg_get_serial_sequence('notification', 'notification_id'), COALESCE(MAX(notification_id), 1), COUNT(*) > 0) FROM notification;
SELECT setval(pg_get_serial_sequence('claim', 'claim_id'), COALESCE(MAX(claim_id), 1), COUNT(*) > 0) FROM claim;
```

## API routes

All routes are served from `/api`.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/lookups` | List customers, staff, and statuses for forms |
| GET | `/orders?q=&status=` | Search/filter laundry orders |
| GET | `/orders/:id` | View one order and its status history |
| POST | `/orders` | Create an order and its first history row |
| PUT | `/orders/:id` | Edit an order; status changes add history |
| DELETE | `/orders/:id` | Delete an order and its dependent rows |
| GET | `/history` | List order status history |
| GET | `/track/:code` | Customer pickup-code lookup |
| GET | `/health` | Check API/database connection |

The API validates input, uses parameterized SQL, and returns JSON errors. Supabase is only the database; the React app does not use `supabase-js` or connect to PostgreSQL directly.

## Deploy using Section 6

Push this project to your group's GitHub repository. Do not commit either `.env` file or place database passwords in React code.

### 1. Deploy the API

1. In Vercel, import the repository as a project and set **Root Directory** to `server`.
2. Add `DATABASE_URL` using the Supabase Transaction pooler URI. Add `CLIENT_URL` using the deployed React site URL (you can update it after deploying the client).
3. Deploy. The API base URL is the Vercel project URL, and `/api/health` should show the health response.

### 2. Deploy the React app

1. Import the same repository as a second Vercel project and set **Root Directory** to `client`.
2. Add `VITE_API_URL` set to the API Vercel URL, without a trailing slash and without `/api`.
3. Deploy. In the API Vercel project, set `CLIENT_URL` to the client URL and redeploy the API.
4. Open the client URL and try searching, viewing, creating, editing, deleting, and tracking an order.

The API has no staff sign-in yet. Keep this as a classroom demo with sample data; do not put real customer contact details in the public deployment.
