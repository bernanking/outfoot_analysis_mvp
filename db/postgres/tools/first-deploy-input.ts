import { z } from 'zod';
import postgres from 'postgres';
import { checkServerIdentity, type PeerCertificate } from 'node:tls';
import { loginIdSchema, temporaryPasswordSchema } from '@outfoot/contracts';

export const loginRoles = {
  outfoot_migrator: 'outfoot_owner',
  outfoot_api_connection: 'outfoot_api',
  outfoot_auth_connection: 'outfoot_auth',
  outfoot_auth_collector_connection: 'outfoot_auth_collector',
  outfoot_storage_connection: 'outfoot_storage_verifier',
  outfoot_worker_connection: 'outfoot_worker',
} as const;
export type LoginRole = keyof typeof loginRoles;
export const loginNames = Object.keys(loginRoles) as LoginRole[];
const dnsLabel = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const password = z.string().min(1).max(1024).refine(value => !value.includes(String.fromCharCode(0)));
const inputSchema = z.strictObject({
  host: z.string().max(253).regex(new RegExp('^' + dnsLabel + '(?:\\.' + dnsLabel + ')*$')),
  port: z.number().int().min(1024).max(65535), database: z.literal('outfoot_m02a'),
  databaseOid: z.number().int().positive().max(4294967295),
  systemId: z.string().regex(/^[1-9][0-9]{0,19}$/), identityToken: z.uuid(),
  ca: z.string().min(1).max(32768).includes('-----BEGIN CERTIFICATE-----').includes('-----END CERTIFICATE-----'),
  username: z.string().max(63).regex(/^[a-z_][a-z0-9_]*$/),
  password, passwords: z.record(z.enum(loginNames), z.string().regex(/^[a-f0-9]{64}$/)),
  storage: z.strictObject({
    configurationId: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/),
    finalBucket: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/),
  }),
  admin: z.strictObject({
    loginId: loginIdSchema, password: temporaryPasswordSchema,
    organizationName: z.string().trim().min(1).max(100), displayName: z.string().trim().min(1).max(100),
  }),
});
export type BootstrapInput = z.infer<typeof inputSchema>;

export function parseBootstrapInput(raw: unknown): BootstrapInput {
  const result = inputSchema.safeParse(raw);
  if (!result.success) throw Error('BOOTSTRAP_INPUT');
  const config = result.data;
  const secrets = [config.password, config.admin.password, ...Object.values(config.passwords)];
  if (new Set(secrets).size !== secrets.length) throw Error('BOOTSTRAP_INPUT');
  return config;
}

export function connectBootstrap(c: BootstrapInput, user?: LoginRole) {
  return postgres({
    host: c.host, port: c.port, database: c.database, username: user ?? c.username,
    password: user ? c.passwords[user] : c.password,
    ssl: { ca: c.ca, rejectUnauthorized: true, checkServerIdentity: (_: string, cert: PeerCertificate) => checkServerIdentity(c.host, cert) },
    prepare: false, max: 1, connect_timeout: 5, onnotice: () => {},
    connection: { application_name: 'outfoot-first-deploy', search_path: 'pg_catalog', statement_timeout: 60000,
      lock_timeout: 3000, idle_in_transaction_session_timeout: 30000 },
  });
}
