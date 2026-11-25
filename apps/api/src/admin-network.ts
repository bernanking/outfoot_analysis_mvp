import { createHash } from 'node:crypto';
import { isIP, SocketAddress } from 'node:net';

export type AdminNetworkDecision = Readonly<{
  outcome: 'ALLOWED' | 'DENIED' | 'UNKNOWN';
  policyRevision: string | null;
}>;

export type AdminNetworkPolicy = Readonly<{
  valid: boolean;
  revision: string | null;
  evaluate: (clientAddress: unknown) => AdminNetworkDecision;
}>;

function canonicalAddress(input: unknown): string | undefined {
  // This accepts one IP literal, never CIDRs, authority syntax, zones or header chains.
  if (typeof input !== 'string' || !/^[0-9a-fA-F:.]{2,45}$/.test(input)) return;
  const family = isIP(input);
  if (family === 4) return input;
  if (family !== 6) return;
  const address = new SocketAddress({ address: input, family: 'ipv6' }).address;
  // Normalize the OS IPv4-mapped form only, not IPv4-compatible or NAT64 ranges.
  if (address.startsWith('::ffff:') && isIP(address.slice(7)) === 4) return address.slice(7);
  return address;
}

/**
 * Pure, dormant matcher: importing this does not change a running service.
 * It does not authenticate an IP's source, inspect headers, load environment
 * settings, or grant a role. A future trusted-ingress adapter must establish
 * clientAddress independently; ADMIN authorization must deny UNKNOWN as well
 * as DENIED and recheck the current role/policy on every protected request.
 * A revision identifies this address set, not approval or trusted provenance.
 */
export function createAdminNetworkPolicy(input: unknown): AdminNetworkPolicy {
  const invalid: AdminNetworkPolicy = Object.freeze({
    valid: false,
    revision: null,
    evaluate: (): AdminNetworkDecision => ({ outcome: 'DENIED', policyRevision: null }),
  });
  if (!Array.isArray(input) || input.length === 0) return invalid;
  const addresses = new Set<string>();
  for (const value of input) {
    const address = canonicalAddress(value);
    if (!address || addresses.has(address)) return invalid;
    addresses.add(address);
  }
  const revision = 'admin-network-v1:' + createHash('sha256')
    .update(JSON.stringify([...addresses].sort())).digest('hex');
  return Object.freeze({
    valid: true,
    revision,
    evaluate: (clientAddress: unknown): AdminNetworkDecision => {
      const address = canonicalAddress(clientAddress);
      return {
        outcome: address === undefined ? 'UNKNOWN' : addresses.has(address) ? 'ALLOWED' : 'DENIED',
        policyRevision: revision,
      };
    },
  });
}
