import { describe, expect, it } from 'vitest';
import { createAdminNetworkPolicy } from './admin-network.ts';

// These exercise address matching only, not the provenance of a proxy header.
const approved = '115.91.92.252';

describe('exact administrator network policy (not connected to runtime)', () => {
  it('allows only the configured IPv4 host, without a subnet or loopback fallback', () => {
    const policy = createAdminNetworkPolicy([approved]);
    expect(policy.valid).toBe(true);
    expect(policy.evaluate(approved).outcome).toBe('ALLOWED');
    for (const address of ['115.91.92.251', '115.91.92.253', '115.91.92.25', '115.91.92.2520', '127.0.0.1', '::1']) {
      expect(policy.evaluate(address).outcome).not.toBe('ALLOWED');
    }
  });

  it.each(['::ffff:115.91.92.252', '::FFFF:735b:5cfc', '0:0:0:0:0:ffff:735b:5cfc'])(
    'recognizes a native IPv4-mapped representation of the same address: %s', address => {
      expect(createAdminNetworkPolicy([approved]).evaluate(address).outcome).toBe('ALLOWED');
      expect(createAdminNetworkPolicy([address]).evaluate(approved).outcome).toBe('ALLOWED');
    },
  );

  it('does not confuse IPv4-compatible or NAT64 addresses with mapped IPv4', () => {
    const policy = createAdminNetworkPolicy([approved]);
    for (const address of ['::115.91.92.252', '64:ff9b::735b:5cfc', '::ffff:115.91.92.251']) {
      expect(policy.evaluate(address).outcome).toBe('DENIED');
    }
  });

  it('matches exact IPv6 independently of case and compression', () => {
    const policy = createAdminNetworkPolicy(['2001:db8::abcd']);
    expect(policy.evaluate('2001:0DB8:0:0:0:0:0:ABCD').outcome).toBe('ALLOWED');
    expect(policy.evaluate('2001:db8::abce').outcome).toBe('DENIED');
    expect(policy.evaluate(approved).outcome).toBe('DENIED');
  });

  it('adds future exact addresses only through a new policy', () => {
    const addresses = [approved];
    const original = createAdminNetworkPolicy(addresses);
    addresses.push('192.0.2.10');
    expect(original.evaluate('192.0.2.10').outcome).toBe('DENIED');
    const updated = createAdminNetworkPolicy(addresses);
    expect(updated.evaluate('192.0.2.10').outcome).toBe('ALLOWED');
    expect(updated.evaluate(approved).outcome).toBe('ALLOWED');
    expect(updated.revision).not.toBe(original.revision);
  });

  it('uses one stable revision for equivalent exact address sets', () => {
    const a = createAdminNetworkPolicy([approved, '2001:db8::abcd']);
    const b = createAdminNetworkPolicy(['2001:0DB8:0:0:0:0:0:ABCD', '::ffff:735b:5cfc']);
    expect(a.revision).toMatch(/^admin-network-v1:[a-f0-9]{64}$/);
    expect(a.revision).toBe(b.revision);
    for (const outcome of [a.evaluate(approved), a.evaluate('192.0.2.1'), a.evaluate(undefined)]) {
      expect(outcome.policyRevision).toBe(a.revision);
    }
    expect(Object.isFrozen(a)).toBe(true);
  });

  it.each([
    undefined, null, [], approved, {}, [null], [42], [approved, 'bad'],
    [approved, approved], [approved, '::ffff:735b:5cfc'], ['2001:db8::1', '2001:0db8:0:0:0:0:0:1'],
    ['115.91.92.252/32'], ['115.91.92.0/24'], ['0.0.0.0/0'], ['2001:db8::1/128'], ['::/0'],
    ['115.91.92.252:443'], ['[2001:db8::1]'], ['fe80::1%en0'], [' 115.91.92.252'],
    ['115.91.92.252\n'], ['115.091.92.252'], ['0x735b5cfc'], ['1935367420'],
    ['115.91.92.252, 192.0.2.1'], ['https://115.91.92.252'],
  ])('denies all addresses for invalid or ambiguous configuration %#', input => {
    const policy = createAdminNetworkPolicy(input);
    expect(policy.valid).toBe(false);
    expect(policy.revision).toBeNull();
    expect(policy.evaluate(approved)).toEqual({ outcome: 'DENIED', policyRevision: null });
    expect(policy.evaluate(undefined).outcome).toBe('DENIED');
  });

  it.each([
    undefined, null, 42, {}, ['115.91.92.252'], '', 'unknown', 'localhost',
    ' 115.91.92.252', '115.91.92.252 ', '115.91.92.252\n', '115.91.92.252:443',
    '115.91.92.252/32', '115.091.92.252', '[::ffff:115.91.92.252]', 'fe80::1%en0',
    '115.91.92.252, 192.0.2.1', 'for=115.91.92.252', 'CF-Connecting-IP: 115.91.92.252',
    { 'cf-connecting-ip': '115.91.92.252' },
  ])('does not extract a trusted client address from malformed values or headers %#', address => {
    expect(createAdminNetworkPolicy([approved]).evaluate(address).outcome).toBe('UNKNOWN');
  });
});
