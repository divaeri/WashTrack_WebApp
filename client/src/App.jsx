import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { api, clearStaffCode, getStaffCode, setStaffCode } from "./api.js";

const routeNow = () => decodeURI(window.location.hash.replace(/^#\/?/, ""));
const go = (path) => {
  window.location.hash = `/${path}`;
};
const dateText = (value) =>
  value
    ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString(
        undefined,
        { year: "numeric", month: "short", day: "numeric" },
      )
    : "—";
const timeText = (value) => (value ? new Date(value).toLocaleString() : "—");

// Shared staff state: customers only see the tracking page; staff unlock the rest with the staff code.
const StaffContext = createContext({
  staff: false,
  setStaff: () => {},
  lock: () => {},
});

// Ring logo with two layers of water that drift sideways. Change WATER to recolor it.
const WATER = "#4392a9";
function Logo() {
  const wave = "M0 24 q7.5 -5 15 0 t15 0 t15 0 t15 0 t15 0 t15 0 V44 H0 Z";
  return (
    <svg
      width="44"
      height="44"
      viewBox="0 0 44 44"
      aria-hidden="true"
      focusable="false"
      style={{ flexShrink: 0 }}
    >
      <style>{`
      .wash-wave-back { animation: wash-slide 3.6s linear infinite reverse; }
      .wash-wave-front { animation: wash-slide 2.4s linear infinite; }
      @keyframes wash-slide { from { transform: translateX(0); } to { transform: translateX(-30px); } }
      @media (prefers-reduced-motion: reduce) { .wash-wave-back, .wash-wave-front { animation: none; } }
    `}</style>
      <defs>
        <clipPath id="wash-logo-clip">
          <circle cx="22" cy="22" r="15" />
        </clipPath>
      </defs>
      <circle
        cx="22"
        cy="22"
        r="18.5"
        fill="none"
        stroke={WATER}
        strokeWidth="7"
      />
      <g clipPath="url(#wash-logo-clip)">
        <g className="wash-wave-back">
          <path
            d={wave}
            fill={WATER}
            opacity="0.35"
            transform="translate(0 -2)"
          />
        </g>
        <g className="wash-wave-front">
          <path d={wave} fill={WATER} />
        </g>
      </g>
    </svg>
  );
}

function Shell({ children, current }) {
  const { staff, lock } = useContext(StaffContext);
  return (
    <>
      <header className="topbar">
        <a className="brand" href={staff ? "#/dashboard" : "#/track"}>
          <Logo />
          <span>
            <b>WashTrack</b>
            <small>Laundry order tracking</small>
          </span>
        </a>
        <nav aria-label="Main navigation">
          {staff && (
            <>
              <a
                className={current === "dashboard" ? "active" : ""}
                href="#/dashboard"
              >
                Dashboard
              </a>
              <a
                className={current === "orders" ? "active" : ""}
                href="#/orders"
              >
                Orders
              </a>
              <a
                className={current === "customers" ? "active" : ""}
                href="#/customers"
              >
                Customers
              </a>
            </>
          )}
          <a className={current === "track" ? "active" : ""} href="#/track">
            Track an order
          </a>
        </nav>
      </header>
      <main>{children}</main>
      <footer>
        WashTrack · Laundry order tracking ·{" "}
        {staff ? (
          <button className="text-link" onClick={lock}>
            Lock staff access
          </button>
        ) : (
          <a className="text-link" href="#/staff">
            Staff access
          </a>
        )}
      </footer>
    </>
  );
}

function Alert({ message, error, onClose }) {
  if (!message) return null;
  return (
    <div className={`alert ${error ? "alert-error" : ""}`} role="status">
      {message}
      <button onClick={onClose} aria-label="Dismiss">
        ×
      </button>
    </div>
  );
}

function Status({ children }) {
  const className = /ready/i.test(children)
    ? "ready"
    : /claim/i.test(children)
      ? "claimed"
      : /wash|dry/i.test(children)
        ? "working"
        : "";
  return <span className={`status ${className}`}>{children}</span>;
}

function HistoryTable({ query, statusFilter, onView, onError }) {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(true);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    let alive = true;
    api("/history")
      .then((data) => {
        if (alive) setRows(data);
      })
      .catch((error) => {
        if (alive) setLoadError(error.message);
      })
      .finally(() => {
        if (alive) setBusy(false);
      });
    return () => {
      alive = false;
    };
  }, []);
  const filtered = rows.filter(
    (row) =>
      (!statusFilter || String(row.status_id) === statusFilter) &&
      (!query.trim() ||
        `${row.pickup_code} ${row.customer_name}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())),
  );
  return (
    <div className="table-wrap">
      {loadError && <div className="alert alert-error">{loadError}</div>}
      <table>
        <thead>
          <tr>
            <th>Pickup code</th>
            <th>Customer</th>
            <th>Status</th>
            <th>Updated</th>
            <th>Staff</th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((row) => (
            <tr key={row.status_history_id}>
              <td>
                <button
                  className="text-link code"
                  onClick={() => onView(row.order_id)}
                >
                  {row.pickup_code}
                </button>
              </td>
              <td>{row.customer_name}</td>
              <td>
                <Status>{row.status_name}</Status>
              </td>
              <td>{timeText(row.status_datetime)}</td>
              <td>{row.staff_name}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {busy && <div className="empty">Loading order history…</div>}
      {!busy && !loadError && !filtered.length && (
        <div className="empty">No history records match your search.</div>
      )}
    </div>
  );
}

function AppRoutes() {
  const { staff } = useContext(StaffContext);
  const [route, setRoute] = useState(routeNow());
  const [lookups, setLookups] = useState({
    customers: [],
    staff: [],
    statuses: [],
  });
  const [orders, setOrders] = useState([]);
  const [alert, setAlert] = useState({ message: "", error: false });
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [listRows, setListRows] = useState([]);

  useEffect(() => {
    const change = () => {
      setRoute(routeNow());
      setAlert({ message: "", error: false });
    };
    window.addEventListener("hashchange", change);
    if (!window.location.hash) go(getStaffCode() ? "dashboard" : "track");
    return () => window.removeEventListener("hashchange", change);
  }, []);

  const loadLookups = useCallback(async () => {
    try {
      setLookups(await api("/lookups"));
    } catch (error) {
      setAlert({ message: error.message, error: true });
    }
  }, []);
  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      setOrders(await api("/orders"));
    } catch (error) {
      setAlert({ message: error.message, error: true });
    } finally {
      setLoading(false);
    }
  }, []);

  // Staff data only loads after the code is accepted; locking clears it from memory.
  useEffect(() => {
    if (staff) {
      loadLookups();
      loadOrders();
    } else {
      setLookups({ customers: [], staff: [], statuses: [] });
      setOrders([]);
      setListRows([]);
    }
  }, [staff, loadLookups, loadOrders]);

  const parts = route.split("/").filter(Boolean);
  const section = parts[0] || "dashboard";
  const notify = (message, error = false) => setAlert({ message, error });

  // Customers can only reach the tracking page (and the staff unlock page).
  useEffect(() => {
    if (!staff && section !== "track" && section !== "staff") go("track");
  }, [staff, section]);

  useEffect(() => {
    if (section !== "orders" || parts[1] || parts[2]) return;
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (statusFilter) params.set("status", statusFilter);
    let alive = true;
    setLoading(true);
    api(`/orders?${params}`)
      .then((data) => {
        if (alive) setListRows(data);
      })
      .catch((error) => {
        if (alive) notify(error.message, true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [route, section, query, statusFilter, orders]);

  const list = listRows;

  async function removeOrder(order) {
    if (
      !window.confirm(
        `Delete order ${order.pickup_code}? Its linked items, services, status history, payments, notifications, and claim records will also be deleted.`,
      )
    )
      return false;
    try {
      await api(`/orders/${order.order_id}`, { method: "DELETE" });
      await loadOrders();
      notify("Order deleted.");
      return true;
    } catch (error) {
      notify(error.message, true);
      return false;
    }
  }

  const ordersPage = (history = false) => (
    <Shell current="orders">
      <div className="page-head">
        <div>
          <p className="eyebrow">STAFF DESK</p>
          <h1>{history ? "Order history" : "Laundry orders"}</h1>
          <p className="muted">Search and manage laundry orders.</p>
        </div>
        <div className="button-row">
          <button
            className={`button ${history ? "button-outline" : "button-primary"}`}
            onClick={() => go("orders")}
          >
            Active orders
          </button>
          <button
            className={`button ${history ? "button-primary" : "button-outline"}`}
            onClick={() => go("history")}
          >
            Order history
          </button>
          <button
            className="button button-primary"
            onClick={() => go("orders/new")}
          >
            ＋ New order
          </button>
        </div>
      </div>
      <Alert {...alert} onClose={() => notify("")} />
      <div className="toolbar">
        <label className="search">
          <span aria-hidden="true">⌕</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search pickup code or customer"
            aria-label="Search pickup code or customer"
          />
        </label>
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          {lookups.statuses.map((s) => (
            <option key={s.status_id} value={s.status_id}>
              {s.status_name}
            </option>
          ))}
        </select>
      </div>
      {history ? (
        <HistoryTable
          query={query}
          statusFilter={statusFilter}
          onView={(id) => go(`orders/${id}`)}
        />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Pickup code</th>
                <th>Customer</th>
                <th>Status</th>
                <th>Expected claim</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.map((order) => (
                <tr key={order.order_id}>
                  <td>
                    <button
                      className="text-link code"
                      onClick={() => go(`orders/${order.order_id}`)}
                    >
                      {order.pickup_code}
                    </button>
                  </td>
                  <td>{order.customer_name}</td>
                  <td>
                    <Status>{order.status_name}</Status>
                  </td>
                  <td>{dateText(order.expected_claim_date)}</td>
                  <td>
                    <div className="row-actions">
                      <button
                        className="button button-small"
                        onClick={() => go(`orders/${order.order_id}`)}
                      >
                        View
                      </button>
                      <button
                        className="button button-small"
                        onClick={() => go(`orders/${order.order_id}/edit`)}
                      >
                        Edit
                      </button>
                      <button
                        className="button button-small button-danger"
                        onClick={() => removeOrder(order)}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {loading && <div className="empty">Loading orders…</div>}
          {!loading && !list.length && (
            <div className="empty">
              <b>
                {orders.length
                  ? "No orders match those filters."
                  : "No orders yet."}
              </b>
              <p>
                {orders.length
                  ? "Try a different search or status."
                  : "Create your first laundry order to get started."}
              </p>
              {!orders.length && (
                <button
                  className="button button-primary"
                  onClick={() => go("orders/new")}
                >
                  Create an order
                </button>
              )}
            </div>
          )}
        </div>
      )}
      <p className="table-count">
        Showing {list.length}
        {query || statusFilter ? " matching" : ""} orders
      </p>
    </Shell>
  );

  if (section === "track") return <TrackPage />;
  if (!staff) return section === "staff" ? <StaffUnlock /> : <TrackPage />;
  if (section === "orders" && (parts[1] === "new" || parts[2] === "edit")) {
    const id = parts[2] === "edit" ? parts[1] : null;
    return (
      <OrderForm
        key={id || "new"}
        id={id}
        lookups={lookups}
        onCancel={() => go("orders")}
        onSaved={async (message) => {
          await loadOrders();
          notify(message);
          go("orders");
        }}
      />
    );
  }
  if (section === "orders" && parts[1] && parts[1] !== "new") {
    return (
      <OrderDetail
        id={parts[1]}
        onBack={() => go("orders")}
        onEdit={() => go(`orders/${parts[1]}/edit`)}
        onDelete={async (order) => {
          if (await removeOrder(order)) go("orders");
        }}
      />
    );
  }
  if (section === "history") return ordersPage(true);
  if (section === "orders") return ordersPage(false);
  if (section === "customers")
    return <CustomersPage customers={lookups.customers} />;
  return (
    <Shell current="dashboard">
      <Alert {...alert} onClose={() => notify("")} />
      <div className="hero">
        <div>
          <p className="eyebrow">WASHTRACK STAFF DESK</p>
          <h1>Keep every order moving.</h1>
          <p>Track laundry from drop-off to pickup in one simple place.</p>
          <button
            className="button button-primary"
            onClick={() => go("orders/new")}
          >
            ＋ Create new order
          </button>
        </div>
        <div className="hero-mark" aria-hidden="true">
          W
        </div>
      </div>
      <section className="stats">
        <article className="stat-card">
          <span>All orders</span>
          <b>{orders.length}</b>
          <small>Recorded in WashTrack</small>
        </article>
        <article className="stat-card">
          <span>In progress</span>
          <b>
            {orders.filter((o) => !/ready|claim/i.test(o.status_name)).length}
          </b>
          <small>Currently being processed</small>
        </article>
        <article className="stat-card">
          <span>Ready for pickup</span>
          <b>{orders.filter((o) => /ready/i.test(o.status_name)).length}</b>
          <small>Waiting for customers</small>
        </article>
      </section>
      <div className="section-head">
        <div>
          <h2>Recent orders</h2>
          <p className="muted">The latest laundry activity.</p>
        </div>
        <button className="text-link" onClick={() => go("orders")}>
          View all orders →
        </button>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Pickup code</th>
              <th>Customer</th>
              <th>Status</th>
              <th>Expected claim</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {orders.slice(0, 5).map((o) => (
              <tr key={o.order_id}>
                <td className="code">{o.pickup_code}</td>
                <td>{o.customer_name}</td>
                <td>
                  <Status>{o.status_name}</Status>
                </td>
                <td>{dateText(o.expected_claim_date)}</td>
                <td>
                  <button
                    className="text-link"
                    onClick={() => go(`orders/${o.order_id}`)}
                  >
                    View →
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!orders.length && (
          <div className="empty">
            Your orders will appear here after you add them.
          </div>
        )}
      </div>
      <p className="hint">
        Ready notifications are recorded when an order moves to Ready for
        Pickup.
      </p>
    </Shell>
  );
}

function OrderForm({ id, lookups, onCancel, onSaved }) {
  const [form, setForm] = useState({
    pickup_code: "",
    expected_claim_date: "",
    current_status_id: "",
    customer_name: "",
    customer_contact: "",
    staff_id: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The error shows just above the Save button; scroll it into view so it is easy to see.
  const errorRef = useRef(null);
  useEffect(() => {
    if (error)
      errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [error]);
  useEffect(() => {
    if (id)
      api(`/orders/${id}`)
        .then((order) =>
          setForm({
            pickup_code: order.pickup_code,
            expected_claim_date: String(order.expected_claim_date).slice(0, 10),
            current_status_id: String(order.current_status_id),
            customer_name: order.customer_name,
            customer_contact: order.customer_contact || "",
            staff_id: String(order.staff_id),
          }),
        )
        .catch((e) => setError(e.message));
  }, [id]);

  const update = (event) =>
    setForm({ ...form, [event.target.name]: event.target.value });

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(id ? `/orders/${id}` : "/orders", {
        method: id ? "PUT" : "POST",
        body: JSON.stringify(form),
      });
      await onSaved(id ? "Order changes saved." : "New order created.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Shell current="orders">
      <div className="form-shell">
        <button className="back-link" onClick={onCancel}>
          ← Back to orders
        </button>
        <form className="panel form-panel" onSubmit={submit}>
          <p className="eyebrow">{id ? "UPDATE RECORD" : "NEW RECORD"}</p>
          <h1>{id ? "Edit laundry order" : "Create a laundry order"}</h1>
          <p className="muted">
            Fields marked * are required. The order date is added automatically.
          </p>
          <label>
            Pickup code *
            <input
              name="pickup_code"
              value={form.pickup_code}
              onChange={update}
              maxLength="30"
              placeholder="e.g. WT-1001"
              required
            />
          </label>
          <label>
            Customer name *
            <input
              name="customer_name"
              value={form.customer_name}
              onChange={update}
              maxLength="100"
              placeholder="e.g. Maria Santos"
              autoComplete="off"
              required
            />
          </label>
          <label>
            Contact number (new customers only)
            <input
              name="customer_contact"
              value={form.customer_contact}
              onChange={update}
              maxLength="30"
              placeholder="e.g. 09171234567"
              autoComplete="off"
            />
          </label>
          <label>
            Expected claim date *
            <input
              type="date"
              name="expected_claim_date"
              value={form.expected_claim_date}
              onChange={update}
              required
            />
          </label>
          <label>
            Order status *
            <select
              name="current_status_id"
              value={form.current_status_id}
              onChange={update}
              required
            >
              <option value="">Choose a status</option>
              {lookups.statuses.map((s) => (
                <option key={s.status_id} value={s.status_id}>
                  {s.status_name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Handled by staff *
            <select
              name="staff_id"
              value={form.staff_id}
              onChange={update}
              required
            >
              <option value="">Choose a staff member</option>
              {lookups.staff.map((s) => (
                <option
                  key={s.staff_id}
                  value={s.staff_id}
                >{`ID ${s.staff_id} · ${s.staff_name}`}</option>
              ))}
            </select>
          </label>
          {error && (
            <div ref={errorRef} className="alert alert-error" role="alert">
              {error}
            </div>
          )}
          <div className="form-actions">
            <button className="button button-primary" disabled={busy}>
              {busy ? "Saving…" : "Save order"}
            </button>
            <button
              type="button"
              className="button button-outline"
              onClick={onCancel}
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </Shell>
  );
}

function OrderDetail({ id, onBack, onEdit, onDelete }) {
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api(`/orders/${id}`)
      .then(setOrder)
      .catch((e) => setError(e.message));
  }, [id]);
  return (
    <Shell current="orders">
      <button className="back-link" onClick={onBack}>
        ← Back to orders
      </button>
      {error && <Alert message={error} error />}
      {!order ? (
        <div className="empty">Loading order…</div>
      ) : (
        <>
          <div className="page-head">
            <div>
              <p className="eyebrow">ORDER DETAILS</p>
              <h1>{order.pickup_code}</h1>
              <p className="muted">Created {timeText(order.order_date)}</p>
            </div>
            <div className="button-row">
              <button className="button button-outline" onClick={onEdit}>
                Edit order
              </button>
              <button
                className="button button-danger"
                onClick={() => onDelete(order)}
              >
                Delete order
              </button>
            </div>
          </div>
          <div className="detail-grid">
            <section className="panel">
              <h2>Order information</h2>
              <dl>
                <dt>Customer</dt>
                <dd>{order.customer_name}</dd>
                <dt>Contact</dt>
                <dd>{order.customer_contact}</dd>
                <dt>Current status</dt>
                <dd>
                  <Status>{order.status_name}</Status>
                </dd>
                <dt>Expected claim</dt>
                <dd>{dateText(order.expected_claim_date)}</dd>
                <dt>Handled by</dt>
                <dd>
                  {order.staff_name} (ID {order.staff_id})
                </dd>
              </dl>
            </section>
            <section className="panel">
              <h2>Progress history</h2>
              {order.history.length ? (
                <ol className="timeline">
                  {order.history.map((item) => (
                    <li key={item.status_history_id}>
                      <span className="timeline-dot" />
                      <div>
                        <b>{item.status_name}</b>
                        <small>
                          {timeText(item.status_datetime)} · {item.staff_name}
                        </small>
                        {item.status_remarks && <p>{item.status_remarks}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="muted">No progress updates yet.</p>
              )}
            </section>
          </div>
        </>
      )}
    </Shell>
  );
}

function TrackPage() {
  const [code, setCode] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      setResult(await api(`/track/${encodeURIComponent(code.trim())}`));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Shell current="track">
      <div className="track-layout">
        <section className="track-copy">
          <p className="eyebrow">CUSTOMER ORDER LOOKUP</p>
          <h1>
            Your laundry,
            <br />
            easy to follow.
          </h1>
          <p>
            Enter the pickup code from your receipt to see the latest order
            status and expected claim date.
          </p>
          <form className="track-form" onSubmit={submit}>
            <label htmlFor="pickup">Pickup code</label>
            <div>
              <input
                id="pickup"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. WT-1001"
                required
                maxLength="30"
              />
              <button className="button button-primary" disabled={busy}>
                {busy ? "Checking…" : "Track order"}
              </button>
            </div>
          </form>
          {error && <div className="alert alert-error">{error}</div>}
        </section>
        <section className="track-result panel">
          {!result ? (
            <div className="track-empty">
              <span className="track-icon">⌕</span>
              <h2>Order updates appear here</h2>
              <p>Use the pickup code provided by the laundry shop.</p>
            </div>
          ) : (
            <>
              <p className="eyebrow">PICKUP CODE</p>
              <h2>{result.pickup_code}</h2>
              <Status>{result.status_name}</Status>
              <p className="muted">
                Expected claim: <b>{dateText(result.expected_claim_date)}</b>
              </p>
              {/^ready( for pickup)?$/i.test(result.status_name) && (
                <div className="alert">
                  WashTrack update: your laundry is ready for pickup.
                </div>
              )}
              <p>{result.status_description}</p>
              <h3>Progress</h3>
              <ol className="timeline">
                {result.history.map((item, i) => (
                  <li key={`${item.status_name}-${i}`}>
                    <span className="timeline-dot" />
                    <div>
                      <b>{item.status_name}</b>
                      <small>{timeText(item.status_datetime)}</small>
                      {item.status_remarks && <p>{item.status_remarks}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
      </div>
    </Shell>
  );
}

function CustomersPage({ customers }) {
  const [q, setQ] = useState("");
  const filtered = customers.filter((c) =>
    `${c.customer_name} ${c.customer_contact}`
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  return (
    <Shell current="customers">
      <div className="page-head">
        <div>
          <p className="eyebrow">CUSTOMER DIRECTORY</p>
          <h1>Customers</h1>
          <p className="muted">Customer records linked to laundry orders.</p>
        </div>
      </div>
      <label className="search customer-search">
        <span aria-hidden="true">⌕</span>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name or contact"
          aria-label="Search customers"
        />
      </label>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Customer</th>
              <th>Contact number</th>
              <th>Orders</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => (
              <tr key={c.customer_id}>
                <td>{c.customer_name}</td>
                <td>{c.customer_contact}</td>
                <td>
                  <button
                    className="text-link"
                    onClick={() => {
                      setQ(c.customer_name);
                      window.location.hash = "/orders";
                    }}
                  >
                    View orders
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length && (
          <div className="empty">No matching customers found.</div>
        )}
      </div>
      <p className="hint">
        Customer records are used when creating orders. Customer editing is
        outside this project’s selected CRUD table.
      </p>
    </Shell>
  );
}

export default function App() {
  const [staff, setStaff] = useState(() => Boolean(getStaffCode()));
  useEffect(() => {
    const locked = () => setStaff(false);
    window.addEventListener("staff-locked", locked);
    return () => window.removeEventListener("staff-locked", locked);
  }, []);
  const lock = () => {
    clearStaffCode();
    go("track");
  };
  return (
    <StaffContext.Provider value={{ staff, setStaff, lock }}>
      <AppRoutes />
    </StaffContext.Provider>
  );
}

function StaffUnlock() {
  const { setStaff } = useContext(StaffContext);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/staff/verify", {
        method: "POST",
        headers: { "x-staff-code": code.trim() },
      });
      setStaffCode(code.trim());
      setStaff(true);
      go("dashboard");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Shell current="staff">
      <div className="form-shell">
        <form className="panel form-panel" onSubmit={submit}>
          <p className="eyebrow">STAFF ONLY</p>
          <h1>Staff access</h1>
          <p className="muted">
            Enter the staff code to manage laundry orders.
          </p>
          {error && <div className="alert alert-error">{error}</div>}
          <label>
            Staff code *
            <input
              type="password"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="off"
              required
            />
          </label>
          <div className="form-actions">
            <button className="button button-primary" disabled={busy}>
              {busy ? "Checking…" : "Unlock"}
            </button>
            <button
              type="button"
              className="button button-outline"
              onClick={() => go("track")}
            >
              Back to tracking
            </button>
          </div>
        </form>
      </div>
    </Shell>
  );
}
