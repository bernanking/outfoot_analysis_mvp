-- No passwords in migrations. Only the local preparation tool enables its owned connection.
create role outfoot_storage_verifier nologin noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
create role outfoot_storage_connection nologin noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
grant outfoot_storage_verifier to outfoot_storage_connection;
create role outfoot_storage_relocator nologin noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
