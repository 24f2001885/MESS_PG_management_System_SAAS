-- Enable required PostgreSQL extensions (TDR 1.2 Sections 4 & 14)
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS btree_gist;
