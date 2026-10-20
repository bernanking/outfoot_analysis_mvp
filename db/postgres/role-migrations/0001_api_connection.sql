-- M02B cluster-level role migration: only the attested local bootstrap runner applies this.
-- Separate from business migrations: outfoot_owner deliberately lacks CREATEROLE.
-- Credentials and LOGIN activation are injected by the private local setup tool, never this file.
create role outfoot_api_connection nologin noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
grant outfoot_api to outfoot_api_connection;
grant connect on database outfoot_m02a to outfoot_api_connection;
grant usage on schema outfoot_control, outfoot_migrations to outfoot_api_connection;
grant select on outfoot_control.target_identity, outfoot_migrations.applied to outfoot_api_connection;
