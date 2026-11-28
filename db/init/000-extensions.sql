-- Runs once, on first start of an empty database volume (as the superuser).
-- gen_random_uuid() is built into PostgreSQL 16, so pgcrypto is not needed.
create extension if not exists vector;
