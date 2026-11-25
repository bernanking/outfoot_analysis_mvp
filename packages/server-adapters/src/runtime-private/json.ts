/** Pure bounded decoder. No files, environment, logs or network are read. */
export const PRIVATE_JSON_MAX_BYTES = 262_144;
export const PRIVATE_JSON_MAX_DEPTH = 32;

export function parsePrivateJson(bytes: Uint8Array): unknown {
 try {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > PRIVATE_JSON_MAX_BYTES) throw Error();
  // Keep a BOM visible so it is rejected by the JSON grammar, not silently removed.
  const source = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes);
  let position = 0;
  const whitespace = () => { while (/[\t\r\n ]/.test(source[position] ?? '') && position < source.length) position++; };
  const string = (): string => {
   if (source[position] !== '"') throw Error();
   const start = position++;
   while (position < source.length) {
    const char = source[position++];
    if (char === '\\') { position++; continue; }
    if (char !== '"') continue;
    const result: string = JSON.parse(source.slice(start, position));
    for (let i = 0; i < result.length; i++) {
     const code = result.charCodeAt(i);
     if (code >= 0xd800 && code <= 0xdbff) {
      const low = result.charCodeAt(++i);
      if (!(low >= 0xdc00 && low <= 0xdfff)) throw Error();
     } else if (code >= 0xdc00 && code <= 0xdfff) throw Error();
    }
    return result;
   }
   throw Error();
  };
  const value = (depth: number): unknown => {
   whitespace();
   const char = source[position];
   if (char === '"') return string();
   if (char === '{' || char === '[') {
    if (depth >= PRIVATE_JSON_MAX_DEPTH) throw Error();
    position++; whitespace();
    if (char === '[') {
     const result: unknown[] = [];
     if (source[position] === ']') { position++; return result; }
     for (;;) {
      result.push(value(depth + 1)); whitespace();
      if (source[position] === ']') { position++; return result; }
      if (source[position++] !== ',') throw Error();
     }
    }
    const result: Record<string, unknown> = Object.create(null);
    const keys = new Set<string>();
    if (source[position] === '}') { position++; return result; }
    for (;;) {
     whitespace(); const key = string();
     if (keys.has(key) || ['__proto__', 'constructor', 'prototype'].includes(key)) throw Error();
     keys.add(key); whitespace();
     if (source[position++] !== ':') throw Error();
     result[key] = value(depth + 1); whitespace();
     if (source[position] === '}') { position++; return result; }
     if (source[position++] !== ',') throw Error();
    }
   }
   for (const [token, result] of [['true', true], ['false', false], ['null', null]] as const) {
    if (source.startsWith(token, position)) { position += token.length; return result; }
   }
   const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(source.slice(position));
   if (!match) throw Error();
   position += match[0].length;
   const number = Number(match[0]);
   if (!Number.isFinite(number)) throw Error();
   return number;
  };
  const result = value(0); whitespace();
  if (position !== source.length) throw Error();
  return result;
 } catch { throw Error('PRIVATE_JSON_INVALID'); }
}
