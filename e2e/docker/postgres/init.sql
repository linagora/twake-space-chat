-- Synapse needs a database with the C collation
CREATE DATABASE synapse
  ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0;
CREATE DATABASE tom;
CREATE DATABASE meet;
CREATE DATABASE side_service;
-- A plain role: row-level security does not hold for a superuser
CREATE ROLE harness LOGIN PASSWORD 'e2e-db-password';
CREATE DATABASE harness OWNER harness;
