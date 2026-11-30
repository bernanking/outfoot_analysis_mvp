-- One-time bootstrap on a new, independently identified PostgreSQL 17 database.
-- The seven original role migrations grant CONNECT on this exact database.
create role outfoot_owner nologin noinherit;
create role outfoot_migrator nologin noinherit;
create role outfoot_api nologin noinherit;
create role outfoot_auth nologin noinherit;
create role outfoot_worker nologin noinherit;
grant outfoot_owner to outfoot_migrator;
revoke all on database outfoot_m02a from public;
grant connect on database outfoot_m02a to outfoot_migrator;
alter schema public owner to outfoot_owner;
revoke all on schema public from public;

create schema outfoot_control;
revoke all on schema outfoot_control from public;
create table outfoot_control.target_identity(token uuid primary key, system_id text not null);
create table outfoot_control.role_migrations (
  name text primary key, sha256 text not null check(length(sha256)=64),
  applied_at timestamptz not null default clock_timestamp()
);
-- Separate receipt distinguishes a completed first deployment from local, legacy and partial targets.
create table outfoot_control.first_deploy (
  singleton boolean primary key check(singleton), foundation_sha256 text not null,
  seed_plan_sha256 text not null, organization_id uuid not null, administrator_id uuid not null,
  auth_id uuid not null
);
revoke all on all tables in schema outfoot_control from public;
grant usage on schema outfoot_control to outfoot_migrator;
grant select on outfoot_control.target_identity to outfoot_migrator;

create schema outfoot_migrations authorization outfoot_owner;
set local role outfoot_owner;
revoke all on schema outfoot_migrations from public;
alter default privileges revoke execute on functions from public;
alter default privileges revoke all on tables from public;
alter default privileges revoke all on sequences from public;
create table outfoot_migrations.applied (
  name text primary key, sha256 text not null check(length(sha256)=64),
  applied_at timestamptz not null default clock_timestamp()
);
reset role;
