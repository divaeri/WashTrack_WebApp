-- WashTrack PostgreSQL schema for Supabase.
-- The original MySQL schema.sql is kept as the source project reference.

CREATE TABLE customer (
  customer_id SERIAL PRIMARY KEY,
  customer_name VARCHAR(100) NOT NULL,
  customer_contact VARCHAR(20) NOT NULL,
  customer_email VARCHAR(100) UNIQUE,
  customer_address VARCHAR(255) NOT NULL
);

CREATE TABLE staff (
  staff_id SERIAL PRIMARY KEY,
  staff_name VARCHAR(100) NOT NULL,
  staff_contact VARCHAR(20) NOT NULL,
  staff_position VARCHAR(50) NOT NULL,
  staff_username VARCHAR(50) NOT NULL UNIQUE
);

CREATE TABLE order_status (
  status_id SERIAL PRIMARY KEY,
  status_name VARCHAR(50) NOT NULL UNIQUE,
  status_description VARCHAR(255)
);

CREATE TABLE laundry_service (
  service_id SERIAL PRIMARY KEY,
  service_name VARCHAR(100) NOT NULL UNIQUE,
  service_description VARCHAR(255),
  service_price_per_kg NUMERIC(10,2) NOT NULL CHECK (service_price_per_kg > 0)
);

CREATE TABLE laundry_order (
  order_id SERIAL PRIMARY KEY,
  pickup_code VARCHAR(30) NOT NULL UNIQUE,
  order_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expected_claim_date DATE NOT NULL,
  current_status_id INTEGER NOT NULL REFERENCES order_status(status_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  customer_id INTEGER NOT NULL REFERENCES customer(customer_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  staff_id INTEGER NOT NULL REFERENCES staff(staff_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (expected_claim_date >= order_date::date)
);

CREATE INDEX idx_laundry_order_customer ON laundry_order(customer_id);
CREATE INDEX idx_laundry_order_status ON laundry_order(current_status_id);
CREATE INDEX idx_laundry_order_date ON laundry_order(order_date);

CREATE TABLE laundry_item (
  item_id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES laundry_order(order_id) ON DELETE CASCADE ON UPDATE CASCADE,
  item_description VARCHAR(255) NOT NULL,
  item_quantity INTEGER NOT NULL CHECK (item_quantity > 0),
  item_weight NUMERIC(6,2) NOT NULL CHECK (item_weight > 0)
);

CREATE TABLE order_service (
  order_id INTEGER NOT NULL REFERENCES laundry_order(order_id) ON DELETE CASCADE ON UPDATE CASCADE,
  service_id INTEGER NOT NULL REFERENCES laundry_service(service_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  service_price NUMERIC(10,2) NOT NULL CHECK (service_price > 0),
  PRIMARY KEY (order_id, service_id)
);

CREATE TABLE status_history (
  status_history_id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES laundry_order(order_id) ON DELETE CASCADE ON UPDATE CASCADE,
  status_id INTEGER NOT NULL REFERENCES order_status(status_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  staff_id INTEGER NOT NULL REFERENCES staff(staff_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  status_datetime TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status_remarks VARCHAR(255)
);

CREATE TABLE payment (
  payment_id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES laundry_order(order_id) ON DELETE CASCADE ON UPDATE CASCADE,
  payment_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  payment_amount NUMERIC(10,2) NOT NULL CHECK (payment_amount > 0),
  payment_method VARCHAR(30) NOT NULL,
  payment_status VARCHAR(30) NOT NULL CHECK (payment_status IN ('Pending', 'Paid', 'Failed', 'Refunded'))
);

CREATE TABLE notification (
  notification_id SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customer(customer_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  order_id INTEGER NOT NULL REFERENCES laundry_order(order_id) ON DELETE CASCADE ON UPDATE CASCADE,
  notification_message VARCHAR(500) NOT NULL,
  notification_datetime TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notification_status VARCHAR(30) NOT NULL CHECK (notification_status IN ('Unread', 'Read'))
);

CREATE TABLE claim (
  claim_id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES laundry_order(order_id) ON DELETE CASCADE ON UPDATE CASCADE,
  customer_id INTEGER NOT NULL REFERENCES customer(customer_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  claim_datetime TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  verified_by_staff_id INTEGER NOT NULL REFERENCES staff(staff_id) ON DELETE RESTRICT ON UPDATE CASCADE
);
