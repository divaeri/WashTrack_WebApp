-- Optional starter lookup records. Run once after supabase_schema.sql.
-- You may replace these sample names with your group's approved sample data.
INSERT INTO order_status (status_name, status_description) VALUES
  ('Received', 'Laundry order has been received'),
  ('Washing', 'Laundry is currently being washed'),
  ('Drying', 'Laundry is currently being dried'),
  ('Ready for Pickup', 'Laundry is ready for claiming'),
  ('Claimed', 'Laundry has been claimed by the customer')
ON CONFLICT (status_name) DO NOTHING;

INSERT INTO staff (staff_name, staff_contact, staff_position, staff_username) VALUES
  ('WashTrack Staff', '09000000000', 'Staff', 'washtrack-staff')
ON CONFLICT (staff_username) DO NOTHING;

INSERT INTO customer (customer_name, customer_contact, customer_email, customer_address) VALUES
  ('Sample Customer', '09170000000', NULL, 'Sample address')
ON CONFLICT DO NOTHING;

INSERT INTO laundry_service (service_name, service_description, service_price_per_kg) VALUES
  ('Wash and Fold', 'Standard washing and folding service', 60.00),
  ('Wash and Dry', 'Washing and machine drying service', 80.00),
  ('Dry Cleaning', 'Dry cleaning service for delicate clothes', 150.00),
  ('Ironing', 'Clothes ironing service', 40.00),
  ('Express Laundry', 'Fast laundry service', 100.00)
ON CONFLICT (service_name) DO NOTHING;
