-- Credentials are injected only by the owned local preparation tool.
create role outfoot_worker_connection nologin noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
grant outfoot_worker to outfoot_worker_connection;
grant connect on database outfoot_m02a to outfoot_worker_connection;
grant usage on schema outfoot_control, outfoot_migrations to outfoot_worker_connection;
grant select on outfoot_control.target_identity, outfoot_migrations.applied to outfoot_worker_connection;
