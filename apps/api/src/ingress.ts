/** Explicit HTTPS transport policy, not proof that a request came through an edge. */
export type IngressPolicy = Readonly<{ mode: 'fixed-https'; origin: string }>;
export type IngressMode = 'direct' | 'fixed-https';
type Decision = { allowed: true; url?: string } | { allowed: false; status: 400 | 403 | 404 | 405; code: 'VALIDATION_ERROR' | 'ORIGIN_NOT_ALLOWED' | 'NOT_FOUND' | 'METHOD_NOT_ALLOWED' };
const configError = () => Error('INGRESS_CONFIG_INVALID');
export function readIngressMode(value: string | undefined): IngressMode {
 if (value === undefined || value === 'direct') return 'direct';
 if (value === 'fixed-https') return value;
 throw configError();
}
export function validateIngressPolicy(value: IngressPolicy): IngressPolicy {
 try {
  const u = new URL(value.origin);
  if (value.mode !== 'fixed-https' || u.protocol !== 'https:' || u.origin !== value.origin || u.username || u.password ||
   !/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(u.hostname) || u.hostname.includes('..')) throw configError();
  return Object.freeze({ mode: 'fixed-https', origin: u.origin });
 } catch { throw configError(); }
}
export function createIngressPolicy(mode: IngressMode, input: { appEnv: string; authOrigin?: string; authConfigured: boolean; allowedOrigins?: string }): IngressPolicy | undefined {
 if (mode === 'direct') return undefined;
 const origins = input.allowedOrigins?.split(',').map(v => v.trim());
 if (mode !== 'fixed-https' || !['staging','production'].includes(input.appEnv) || !input.authConfigured || !input.authOrigin || origins?.length !== 1 || origins[0] !== input.authOrigin) throw configError();
 return validateIngressPolicy({ mode, origin: input.authOrigin });
}
export function isNodeLegacyPath(target: string): boolean {
 const path = target.split('?')[0]!;
 return path === '/functions/v1' || path.startsWith('/functions/v1/');
}
function targetUrl(target: string, origin: string): string | undefined {
 try {
  // Reject before WHATWG parsing can erase dot segments, fragments or authority syntax.
  if (!target.startsWith('/') || target.startsWith('//') || /[^\x21-\x7e]|[\\#]/.test(target) || /%(?![a-f0-9]{2})/i.test(target)) return;
  const question = target.indexOf('?'), path = question < 0 ? target : target.slice(0, question), query = question < 0 ? '' : target.slice(question + 1);
  if (path.includes('//') || /%(?:2f|5c|3f|23|25)/i.test(path)) return;
  const decodedPath = decodeURIComponent(path), decodedQuery = decodeURIComponent(query);
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(decodedPath + decodedQuery) || decodedPath.split('/').some(p => p.startsWith('.'))) return;
  const url = new URL(origin + target);
  if (url.origin !== origin || url.href !== origin + target) return;
  return url.href;
 } catch { return; }
}
const singleton = new Set(['host', 'origin', 'authorization', 'cookie', 'sec-fetch-site', 'x-outfoot-session', 'content-length', 'transfer-encoding', 'expect', 'forwarded', 'x-real-ip', 'cf-connecting-ip', 'true-client-ip']);
export function inspectIngress(method: string, target: string, rawHeaders: readonly string[], policy: IngressPolicy): Decision {
 const url = targetUrl(target, policy.origin);
 if (!url) return { allowed: false, status: 400, code: 'VALIDATION_ERROR' };
 const values = new Map<string, string>();
 for (let i = 0; i < rawHeaders.length; i += 2) {
  const name = rawHeaders[i]!.toLowerCase(), value = rawHeaders[i + 1];
  if (value === undefined || values.has(name) && (singleton.has(name) || name.startsWith('x-forwarded-'))) return { allowed: false, status: 400, code: 'VALIDATION_ERROR' };
  values.set(name, value);
 }
 if (!values.get('host')) return { allowed: false, status: 400, code: 'VALIDATION_ERROR' };
 if (method === 'GET' && target === '/api/v1/live') return { allowed: true };
 if (isNodeLegacyPath(target)) return { allowed: false, status: 404, code: 'NOT_FOUND' };
 const authority = new URL(policy.origin).host;
 if (values.get('host') !== authority || values.get('x-forwarded-host') !== authority || values.get('x-forwarded-proto') !== 'https' || values.has('forwarded')) return { allowed: false, status: 403, code: 'ORIGIN_NOT_ALLOWED' };
 // Fetch Request forbids TRACE/TRACK. Reject before constructing it; CONNECT is closed by the Node listener.
 if (method === 'TRACE' || method === 'TRACK') return { allowed: false, status: 405, code: 'METHOD_NOT_ALLOWED' };
 return { allowed: true, url };
}
export function normalizeIngressRequest(request: Request, url: string): Request {
 const headers = new Headers(request.headers);
 for (const name of [...headers.keys()]) {
  if (name === 'forwarded' || name.startsWith('x-forwarded-') || ['x-real-ip', 'cf-connecting-ip', 'cf-connecting-ipv6', 'true-client-ip'].includes(name)) headers.delete(name);
 }
 const init: RequestInit & { duplex?: 'half' } = { method: request.method, headers, signal: request.signal };
 if (request.method !== 'GET' && request.method !== 'HEAD') { init.body = request.body; init.duplex = 'half'; }
 return new Request(url, init);
}
