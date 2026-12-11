import express from "express";
import cors from "cors";
import "dotenv/config";
import { pool } from "./db.js";
import crypto from "node:crypto";

const app = express();

// CORS: an origin is only the domain (no path, no #, no trailing slash).
// This turns whatever is in CLIENT_URL into a clean origin, so a value like
// "https://wash-track-web-app.vercel.app/#/dashboard" still works.
// You can list several URLs in CLIENT_URL, separated by commas.
const toOrigin = (value) => {
  try {
    return new URL(value.trim()).origin;
  } catch {
    return null;
  }
};
const allowedOrigins = [
  ...String(process.env.CLIENT_URL || "").split(","),
  "http://localhost:5173",
]
  .map(toOrigin)
  .filter(Boolean);

app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ limit: "100kb" }));

const asyncRoute = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);
const positiveId = (value) => /^\d+$/.test(String(value)) && Number(value) > 0;
const requiredText = (value, max) =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  value.trim().length <= max;

// Root route, so opening the plain backend link shows something friendly.
app.get("/", (_req, res) => res.json({ message: "WashTrack API is running" }));

app.get(
  "/api/health",
  asyncRoute(async (_req, res) => {
    await pool.query("SELECT 1");
    res.json({ ok: true, service: "WashTrack API" });
  }),
);

// ===== STAFF ACCESS =====
// The secret lives in the STAFF_CODE environment variable (set it on Vercel), never in the code.
const sha = (value) =>
  crypto.createHash("sha256").update(String(value)).digest();
const hasStaffCode = (req) => {
  const expected = process.env.STAFF_CODE;
  const given = req.get("x-staff-code");
  if (!expected || !given) return false;
  return crypto.timingSafeEqual(sha(given), sha(expected));
};
const requireStaff = (req, res, next) => {
  if (!process.env.STAFF_CODE)
    return res
      .status(503)
      .json({ error: "Staff access isn't set up on the server." });
  if (!hasStaffCode(req))
    return res.status(401).json({ error: "Staff access required." });
  next();
};

// Lets the website test a typed code. A wrong guess waits a moment before answering.
app.post(
  "/api/staff/verify",
  asyncRoute(async (req, res) => {
    if (!process.env.STAFF_CODE)
      return res
        .status(503)
        .json({ error: "Staff access isn't set up on the server." });
    if (!hasStaffCode(req)) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      return res.status(401).json({ error: "That staff code isn't correct." });
    }
    res.json({ ok: true });
  }),
);

// Customer-facing lookup returns only the supplied pickup code, progress, and dates.
app.get(
  "/api/track/:code",
  asyncRoute(async (req, res) => {
    const code = decodeURIComponent(req.params.code).trim().slice(0, 30);
    const result = await pool.query(
      `SELECT o.order_id, o.pickup_code, o.order_date, o.expected_claim_date,
            s.status_name, s.status_description
       FROM laundry_order o JOIN order_status s ON s.status_id = o.current_status_id
      WHERE lower(o.pickup_code) = lower($1)`,
      [code],
    );
    if (!result.rowCount)
      return res
        .status(404)
        .json({ error: "No order was found for that pickup code." });
    const history = await pool.query(
      `SELECT s.status_name, h.status_datetime, h.status_remarks
       FROM status_history h JOIN order_status s ON s.status_id = h.status_id
      WHERE h.order_id = $1 ORDER BY h.status_datetime, h.status_history_id`,
      [result.rows[0].order_id],
    );
    res.json({ ...result.rows[0], history: history.rows });
  }),
);

// Everything below this line needs the staff code: list, view, add, edit, delete, history, lookups.
app.use("/api", requireStaff);

app.get(
  "/api/lookups",
  asyncRoute(async (_req, res) => {
    const [customers, staff, statuses] = await Promise.all([
      pool.query(
        "SELECT customer_id, customer_name, customer_contact FROM customer ORDER BY customer_name",
      ),
      pool.query("SELECT staff_id, staff_name FROM staff ORDER BY staff_name"),
      pool.query(
        "SELECT status_id, status_name, status_description FROM order_status ORDER BY status_id",
      ),
    ]);
    res.json({
      customers: customers.rows,
      staff: staff.rows,
      statuses: statuses.rows,
    });
  }),
);

// READ: search, filter, and list Laundry_Order records.
app.get(
  "/api/orders",
  asyncRoute(async (req, res) => {
    const q = String(req.query.q || "")
      .trim()
      .slice(0, 80);
    const status = req.query.status ? Number(req.query.status) : null;
    if (status !== null && !positiveId(status))
      return res.status(400).json({ error: "Choose a valid status." });
    const result = await pool.query(
      `SELECT o.order_id, o.pickup_code, o.order_date, o.expected_claim_date,
            o.current_status_id, s.status_name, o.customer_id, c.customer_name,
            o.staff_id, st.staff_name
       FROM laundry_order o
       JOIN customer c ON c.customer_id = o.customer_id
       JOIN staff st ON st.staff_id = o.staff_id
       JOIN order_status s ON s.status_id = o.current_status_id
      WHERE ($1 = '' OR o.pickup_code ILIKE '%' || $1 || '%' OR c.customer_name ILIKE '%' || $1 || '%')
        AND ($2::int IS NULL OR o.current_status_id = $2)
      ORDER BY o.order_date DESC, o.order_id DESC`,
      [q, status],
    );
    res.json(result.rows);
  }),
);

app.get(
  "/api/history",
  asyncRoute(async (_req, res) => {
    const result = await pool.query(
      `SELECT h.status_history_id, h.order_id, o.pickup_code, c.customer_name,
            h.status_id, s.status_name, h.status_datetime, h.status_remarks, st.staff_name
       FROM status_history h JOIN laundry_order o ON o.order_id = h.order_id
       JOIN customer c ON c.customer_id = o.customer_id
       JOIN order_status s ON s.status_id = h.status_id
       JOIN staff st ON st.staff_id = h.staff_id
      ORDER BY h.status_datetime DESC, h.status_history_id DESC`,
    );
    res.json(result.rows);
  }),
);

// READ: one complete order record and its progress history.
app.get(
  "/api/orders/:id",
  asyncRoute(async (req, res) => {
    if (!positiveId(req.params.id))
      return res.status(400).json({ error: "Invalid order ID." });
    const result = await pool.query(
      `SELECT o.order_id, o.pickup_code, o.order_date, o.expected_claim_date,
            o.current_status_id, s.status_name, o.customer_id, c.customer_name,
            c.customer_contact, o.staff_id, st.staff_name
       FROM laundry_order o JOIN customer c ON c.customer_id = o.customer_id
       JOIN staff st ON st.staff_id = o.staff_id
       JOIN order_status s ON s.status_id = o.current_status_id
      WHERE o.order_id = $1`,
      [Number(req.params.id)],
    );
    if (!result.rowCount)
      return res.status(404).json({ error: "Order not found." });
    const history = await pool.query(
      `SELECT h.status_history_id, h.status_id, s.status_name, h.status_datetime,
            h.status_remarks, st.staff_name
       FROM status_history h JOIN order_status s ON s.status_id = h.status_id
       JOIN staff st ON st.staff_id = h.staff_id
      WHERE h.order_id = $1 ORDER BY h.status_datetime, h.status_history_id`,
      [Number(req.params.id)],
    );
    res.json({ ...result.rows[0], history: history.rows });
  }),
);

const normName = (value) =>
  String(value).trim().replace(/\s+/g, " ").toLowerCase();

// Says which unique rule was hit instead of always blaming the pickup code. Full details go to the Vercel logs.
function duplicateResponse(res, error) {
  console.error("Duplicate value:", error.constraint, error.detail);
  const pickup = /pickup/i.test(
    `${error.constraint || ""} ${error.detail || ""}`,
  );
  const message = pickup
    ? "That pickup code is already in use."
    : `Another saved record already uses one of these values (${error.detail || error.constraint || "unique field"}).`;
  return res.status(409).json({ error: message });
}

// Finds the customer by typed name (ignoring capitals and extra spaces) or adds a new one.
async function resolveCustomer(client, name, contact) {
  const cleanName = String(name).trim().replace(/\s+/g, " ");
  const found = await client.query(
    "SELECT customer_id FROM customer WHERE lower(regexp_replace(trim(customer_name), '\\s+', ' ', 'g')) = lower($1) ORDER BY customer_id LIMIT 1",
    [cleanName],
  );
  if (found.rowCount) return Number(found.rows[0].customer_id);
  const created = await client.query(
    "INSERT INTO customer (customer_name, customer_contact) VALUES ($1, $2) RETURNING customer_id",
    [
      cleanName,
      String(contact || "")
        .trim()
        .slice(0, 30),
    ],
  );
  return Number(created.rows[0].customer_id);
}

// CREATE: validate the submitted values and record the starting status.
app.post(
  "/api/orders",
  asyncRoute(async (req, res) => {
    const {
      pickup_code,
      expected_claim_date,
      current_status_id,
      customer_name,
      customer_contact,
      staff_id,
    } = req.body || {};
    if (
      !requiredText(pickup_code, 30) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(String(expected_claim_date || "")) ||
      !requiredText(customer_name, 100) ||
      !positiveId(current_status_id) ||
      !positiveId(staff_id)
    ) {
      return res
        .status(400)
        .json({
          error:
            "Enter a pickup code, expected claim date, customer, staff member, and status.",
        });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const customerId = await resolveCustomer(
        client,
        customer_name,
        customer_contact,
      );
      const inserted = await client.query(
        `INSERT INTO laundry_order (pickup_code, expected_claim_date, current_status_id, customer_id, staff_id)
       VALUES ($1, $2, $3, $4, $5) RETURNING order_id`,
        [
          pickup_code.trim(),
          expected_claim_date,
          Number(current_status_id),
          customerId,
          Number(staff_id),
        ],
      );
      const orderId = inserted.rows[0].order_id;
      await client.query(
        "INSERT INTO status_history (order_id, status_id, staff_id, status_remarks) VALUES ($1, $2, $3, 'Order created')",
        [orderId, Number(current_status_id), Number(staff_id)],
      );
      const statusName = await client.query(
        "SELECT status_name FROM order_status WHERE status_id = $1",
        [Number(current_status_id)],
      );
      if (
        /^ready( for pickup)?$/i.test(statusName.rows[0]?.status_name || "")
      ) {
        await client.query(
          "INSERT INTO notification (customer_id, order_id, notification_message, notification_status) VALUES ($1, $2, $3, 'Unread')",
          [
            customerId,
            orderId,
            `Your laundry order ${pickup_code.trim()} is ready for pickup.`,
          ],
        );
      }
      if (/^claimed$/i.test(statusName.rows[0]?.status_name || "")) {
        await client.query(
          "INSERT INTO claim (order_id, customer_id, verified_by_staff_id) SELECT $1, $2, $3 WHERE NOT EXISTS (SELECT 1 FROM claim WHERE order_id = $1)",
          [orderId, customerId, Number(staff_id)],
        );
      }
      await client.query("COMMIT");
      res.status(201).json({ order_id: orderId });
    } catch (error) {
      await client.query("ROLLBACK");
      if (error.code === "23505") return duplicateResponse(res, error);
      if (error.code === "22001")
        return res
          .status(400)
          .json({ error: "That customer name or contact number is too long." });
      if (error.code === "23503" || error.code === "23514")
        return res
          .status(400)
          .json({
            error: "Choose a valid customer, staff member, status, and date.",
          });
      throw error;
    } finally {
      client.release();
    }
  }),
);

// UPDATE: changing status also appends an audit row to Status_History.
app.put(
  "/api/orders/:id",
  asyncRoute(async (req, res) => {
    if (!positiveId(req.params.id))
      return res.status(400).json({ error: "Invalid order ID." });
    const {
      pickup_code,
      expected_claim_date,
      current_status_id,
      customer_name,
      customer_contact,
      staff_id,
    } = req.body || {};
    if (
      !requiredText(pickup_code, 30) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(String(expected_claim_date || "")) ||
      !requiredText(customer_name, 100) ||
      !positiveId(current_status_id) ||
      !positiveId(staff_id)
    ) {
      return res
        .status(400)
        .json({
          error:
            "Enter a pickup code, expected claim date, customer, staff member, and status.",
        });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const before = await client.query(
        "SELECT o.current_status_id, o.customer_id, c.customer_name FROM laundry_order o JOIN customer c ON c.customer_id = o.customer_id WHERE o.order_id = $1 FOR UPDATE OF o",
        [Number(req.params.id)],
      );
      if (!before.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Order not found." });
      }
      // Same customer name as before: keep the linked customer and leave the customer table alone.
      const customerId =
        normName(before.rows[0].customer_name) === normName(customer_name)
          ? Number(before.rows[0].customer_id)
          : await resolveCustomer(client, customer_name, customer_contact);
      const updated = await client.query(
        `UPDATE laundry_order SET pickup_code = $1, expected_claim_date = $2,
              current_status_id = $3, customer_id = $4, staff_id = $5
        WHERE order_id = $6 RETURNING order_id`,
        [
          pickup_code.trim(),
          expected_claim_date,
          Number(current_status_id),
          customerId,
          Number(staff_id),
          Number(req.params.id),
        ],
      );
      if (
        Number(before.rows[0].current_status_id) !== Number(current_status_id)
      ) {
        await client.query(
          "INSERT INTO status_history (order_id, status_id, staff_id, status_remarks) VALUES ($1, $2, $3, 'Status updated')",
          [Number(req.params.id), Number(current_status_id), Number(staff_id)],
        );
        const statusName = await client.query(
          "SELECT status_name FROM order_status WHERE status_id = $1",
          [Number(current_status_id)],
        );
        if (
          /^ready( for pickup)?$/i.test(statusName.rows[0]?.status_name || "")
        ) {
          await client.query(
            "INSERT INTO notification (customer_id, order_id, notification_message, notification_status) VALUES ($1, $2, $3, 'Unread')",
            [
              customerId,
              Number(req.params.id),
              `Your laundry order ${pickup_code.trim()} is ready for pickup.`,
            ],
          );
        }
        if (/^claimed$/i.test(statusName.rows[0]?.status_name || "")) {
          await client.query(
            "INSERT INTO claim (order_id, customer_id, verified_by_staff_id) SELECT $1, $2, $3 WHERE NOT EXISTS (SELECT 1 FROM claim WHERE order_id = $1)",
            [Number(req.params.id), customerId, Number(staff_id)],
          );
        }
      }
      await client.query("COMMIT");
      res.json(updated.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK");
      if (error.code === "23505") return duplicateResponse(res, error);
      if (error.code === "22001")
        return res
          .status(400)
          .json({ error: "That customer name or contact number is too long." });
      if (error.code === "23503" || error.code === "23514")
        return res
          .status(400)
          .json({
            error: "Choose a valid customer, staff member, status, and date.",
          });
      throw error;
    } finally {
      client.release();
    }
  }),
);

// DELETE: child rows use ON DELETE CASCADE in the supplied database design.
app.delete(
  "/api/orders/:id",
  asyncRoute(async (req, res) => {
    if (!positiveId(req.params.id))
      return res.status(400).json({ error: "Invalid order ID." });
    const result = await pool.query(
      "DELETE FROM laundry_order WHERE order_id = $1 RETURNING order_id",
      [Number(req.params.id)],
    );
    if (!result.rowCount)
      return res.status(404).json({ error: "Order not found." });
    res.status(204).end();
  }),
);

// 404 handler: must stay below all routes.
app.use((req, res) => res.status(404).json({ error: "API route not found." }));

// Error handler. The full error always goes to the Vercel Logs.
// To also see it in the browser while debugging, set DEBUG_ERRORS=true on Vercel
// (remove it again before your final demo).
app.use((error, _req, res, _next) => {
  console.error(error);
  const isBadJson = error instanceof SyntaxError;
  const body = {
    error: isBadJson
      ? "Request body must be valid JSON."
      : "The server could not complete that request.",
  };
  if (!isBadJson && process.env.DEBUG_ERRORS === "true")
    body.detail = error.message;
  res.status(isBadJson ? 400 : 500).json(body);
});

if (!process.env.VERCEL) {
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () =>
    console.log(`WashTrack API listening on http://localhost:${port}`),
  );
}

export default app;
