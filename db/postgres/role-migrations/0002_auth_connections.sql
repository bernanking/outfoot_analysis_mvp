-- M03B: cluster-role DDL, explicit bootstrap only. Passwords are never in migration files.
create role outfoot_auth_collector nologin noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
create role outfoot_auth_connection nologin noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
create role outfoot_auth_collector_connection nologin noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
grant outfoot_auth to outfoot_auth_connection;
grant outfoot_auth_collector to outfoot_auth_collector_connection;
grant connect on database outfoot_m02a to outfoot_auth_connection,outfoot_auth_collector_connection;
grant usage on schema outfoot_control,outfoot_migrations to outfoot_auth_connection,outfoot_auth_collector_connection;
grant select on outfoot_control.target_identity,outfoot_migrations.applied to outfoot_auth_connection,outfoot_auth_collector_connection;
