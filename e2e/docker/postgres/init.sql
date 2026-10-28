-- Synapse needs a database with the C collation
CREATE DATABASE synapse
  ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0;
CREATE DATABASE tom;
CREATE DATABASE meet;
CREATE DATABASE side_service;
