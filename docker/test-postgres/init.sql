-- Testdatenbankschema mit 1:n Tabellenkonstellation
-- 2.000 Customers <-> 10.000 Orders

CREATE TABLE IF NOT EXISTS customers (
    id SERIAL PRIMARY KEY,
    customer_number VARCHAR(32) NOT NULL UNIQUE,
    first_name VARCHAR(64) NOT NULL,
    last_name VARCHAR(64) NOT NULL,
    email VARCHAR(128) NOT NULL,
    country VARCHAR(32) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    order_number VARCHAR(32) NOT NULL UNIQUE,
    amount NUMERIC(10, 2) NOT NULL,
    currency VARCHAR(3) NOT NULL DEFAULT 'EUR',
    status VARCHAR(32) NOT NULL,
    order_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexe für performante Joins & Filter
CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_customers_country ON customers(country);

-- 2.000 Kunden generieren
INSERT INTO customers (customer_number, first_name, last_name, email, country, created_at)
SELECT 
    'CUST-' || LPAD(i::text, 6, '0'),
    (ARRAY['Alexander', 'Maximilian', 'Sophia', 'Emma', 'Lukas', 'Leon', 'Mia', 'Hannah', 'Jonas', 'Paul', 'Laura', 'Felix', 'Anna', 'Tim', 'Sarah'])[1 + (i % 15)],
    (ARRAY['Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker', 'Schulz', 'Hoffmann', 'Schäfer', 'Koch', 'Bauer', 'Richter', 'Klein'])[1 + ((i * 7) % 15)],
    'customer_' || i || '@example.com',
    (ARRAY['DE', 'AT', 'CH', 'FR', 'IT', 'NL', 'ES'])[1 + (i % 7)],
    CURRENT_TIMESTAMP - (INTERVAL '1 day' * (i % 365))
FROM generate_series(1, 2000) AS i;

-- 10.000 Bestellungen generieren (1:n zu customers)
INSERT INTO orders (customer_id, order_number, amount, currency, status, order_date)
SELECT 
    1 + (i % 2000),
    'ORD-' || LPAD(i::text, 8, '0'),
    ROUND((10.0 + ((i * 13) % 990) + ((i % 100) * 0.49))::numeric, 2),
    (ARRAY['EUR', 'CHF', 'USD'])[1 + (i % 3)],
    (ARRAY['COMPLETED', 'PENDING', 'SHIPPED', 'CANCELLED', 'PROCESSING'])[1 + (i % 5)],
    CURRENT_TIMESTAMP - (INTERVAL '1 hour' * (i % 720))
FROM generate_series(1, 10000) AS i;
