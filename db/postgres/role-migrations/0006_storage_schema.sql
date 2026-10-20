-- Named schema bootstrap, without granting the migrator database-wide CREATE.
create schema file_storage authorization outfoot_owner;
revoke all on schema file_storage from public;
grant connect on database outfoot_m02a to outfoot_storage_connection;
grant usage on schema outfoot_control,outfoot_migrations to outfoot_storage_connection;
grant select on outfoot_control.target_identity,outfoot_migrations.applied to outfoot_storage_connection;
