/** 런타임 중립 구조 검사. 압축 영상 전체 디코딩·임상 품질 판정은 하지 않습니다. */
import { mediaLimits } from "@outfoot/contracts";
import { MediaValidationError, type MediaMime } from "../../mediaPorts.ts";
export interface ImageDimensions { width: number; height: number }
const bad = (): never => { throw new MediaValidationError("STRUCTURE"); };
const ascii = (bytes: Uint8Array, start: number, count: number) => String.fromCharCode(...bytes.subarray(start, start + count));
function dimensions(width: number, height: number): ImageDimensions {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > mediaLimits.maxPixels) throw new MediaValidationError("DIMENSIONS");
  return { width, height };
}
const be16 = (b: Uint8Array, p: number) => b[p]! * 256 + b[p + 1]!;
const be32 = (b: Uint8Array, p: number) => b[p]! * 0x1000000 + b[p + 1]! * 0x10000 + b[p + 2]! * 256 + b[p + 3]!;
const le24 = (b: Uint8Array, p: number) => b[p]! + b[p + 1]! * 256 + b[p + 2]! * 65536;
const le32 = (b: Uint8Array, p: number) => le24(b, p) + b[p + 3]! * 0x1000000;
function crc32(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  }
  return (value ^ 0xffffffff) >>> 0;
}
function png(b: Uint8Array): ImageDimensions {
  if (b.length < 57 || [137, 80, 78, 71, 13, 10, 26, 10].some((n, i) => b[i] !== n)) return bad();
  let size: ImageDimensions | null = null;
  let imageBytes = 0;
  let imageEnded = false;
  let palette = false;
  let colorType = 0;
  const zlibHeader: number[] = [];
  for (let offset = 8; offset < b.length;) {
    if (offset + 12 > b.length) return bad();
    const length = be32(b, offset);
    const type = ascii(b, offset + 4, 4);
    const data = offset + 8;
    const end = data + length;
    if (end + 4 > b.length || !/^[A-Za-z]{4}$/.test(type) || crc32(b.subarray(offset + 4, end)) !== be32(b, end)) return bad();
    if (!size && type !== "IHDR") return bad();
    if (type === "IHDR") {
      if (size || length !== 13) return bad();
      size = dimensions(be32(b, data), be32(b, data + 4));
      const depth = b[data + 8]!;
      colorType = b[data + 9]!;
      const depths: Record<number, number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
      if (!depths[colorType]?.includes(depth) || b[data + 10] !== 0 || b[data + 11] !== 0 || b[data + 12]! > 1) return bad();
    } else if (type === "PLTE") {
      if (palette || imageBytes || length < 3 || length > 768 || length % 3 || colorType === 0 || colorType === 4) return bad();
      palette = true;
    } else if (type === "IDAT") {
      if (imageEnded || colorType === 3 && !palette) return bad();
      for (let p = data; p < end && zlibHeader.length < 2; p++) zlibHeader.push(b[p]!);
      imageBytes += length;
    } else if (type === "IEND") {
      if (length || imageBytes < 6 || end + 4 !== b.length) return bad();
      const [cmf, flags] = zlibHeader;
      if (cmf === undefined || flags === undefined || (cmf & 15) !== 8 || cmf >>> 4 > 7 || flags & 32 || (cmf * 256 + flags) % 31) return bad();
      return size!;
    } else {
      if (imageBytes) imageEnded = true;
      // APNG 및 정의되지 않은 critical chunk를 정적 이미지로 받지 않습니다.
      if (type === "acTL" || type === "fcTL" || type === "fdAT" || type[0] === type[0]!.toUpperCase()) return bad();
    }
    offset = end + 4;
  }
  return bad();
}
function jpeg(b: Uint8Array): ImageDimensions {
  if (b.length < 16 || b[0] !== 0xff || b[1] !== 0xd8) return bad();
  let offset = 2;
  let size: ImageDimensions | null = null;
  let scan = false;
  let quantization = false;
  let huffman = false;
  let entropy = 0;
  while (offset < b.length) {
    if (b[offset++] !== 0xff) return bad();
    while (b[offset] === 0xff) offset++;
    const marker = b[offset++];
    if (marker === 0xd9) {
      if (!size || !scan || !quantization || !huffman || entropy === 0 || offset !== b.length) return bad();
      return size;
    }
    if (marker === undefined || marker === 0 || marker === 0xd8 || marker === 1 || marker >= 0xd0 && marker <= 0xd7 || offset + 2 > b.length) return bad();
    const length = be16(b, offset);
    if (length < 2 || offset + length > b.length) return bad();
    const start = offset + 2;
    const end = offset + length;
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (size || length < 11 || b[start] !== 8) return bad();
      const components = b[start + 5]!;
      if (![1, 3, 4].includes(components) || length !== 8 + 3 * components) return bad();
      size = dimensions(be16(b, start + 3), be16(b, start + 1));
    } else if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return bad();
    else if (marker === 0xdb) {
      let p = start;
      while (p < end) {
        const table = b[p++]!;
        if (table >> 4 > 1 || (table & 15) > 3) return bad();
        p += table >> 4 ? 128 : 64;
      }
      if (p !== end || p === start) return bad();
      quantization = true;
    } else if (marker === 0xc4) {
      let p = start;
      while (p < end) {
        const table = b[p++]!;
        if (table >> 4 > 1 || (table & 15) > 3 || p + 16 > end) return bad();
        let count = 0;
        for (let i = 0; i < 16; i++) count += b[p++]!;
        if (count < 1 || count > 256) return bad();
        p += count;
      }
      if (p !== end || p === start) return bad();
      huffman = true;
    } else if (marker === 0xda) {
      if (!size || !quantization || !huffman || length < 8 || length !== 6 + 2 * b[start]!) return bad();
      scan = true;
      offset = end;
      for (; offset < b.length; offset++) {
        if (b[offset] !== 0xff) { entropy++; continue; }
        const next = b[offset + 1];
        if (next === 0 || next !== undefined && next >= 0xd0 && next <= 0xd7) { entropy++; offset++; continue; }
        break;
      }
      continue;
    }
    offset = end;
  }
  return bad();
}
function webp(b: Uint8Array): ImageDimensions {
  if (b.length < 26 || ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 4) !== "WEBP" || le32(b, 4) !== b.length - 8) return bad();
  let image: ImageDimensions | null = null;
  let canvas: ImageDimensions | null = null;
  for (let offset = 12; offset < b.length;) {
    if (offset + 8 > b.length) return bad();
    const type = ascii(b, offset, 4);
    const length = le32(b, offset + 4);
    const start = offset + 8;
    const end = start + length;
    if (end + (length % 2) > b.length || length % 2 && b[end] !== 0) return bad();
    if (type === "VP8X") {
      if (canvas || image || offset !== 12 || length !== 10 || (b[start]! & 0xc3) !== 0 || b[start + 1] || b[start + 2] || b[start + 3]) return bad();
      canvas = dimensions(le24(b, start + 4) + 1, le24(b, start + 7) + 1);
    } else if (type === "VP8 ") {
      if (image || length < 11 || b[start]! & 1 || ((b[start]! >>> 1) & 7) > 3 || !(b[start]! & 16) || ascii(b, start + 3, 3) !== "\x9d\x01\x2a") return bad();
      const partitionSize = le24(b, start) >>> 5;
      if (partitionSize < 1 || partitionSize + 10 > length) return bad();
      image = dimensions((b[start + 6]! + b[start + 7]! * 256) & 0x3fff, (b[start + 8]! + b[start + 9]! * 256) & 0x3fff);
    } else if (type === "VP8L") {
      if (image || length < 6 || b[start] !== 0x2f || (b[start + 4]! >>> 5) !== 0) return bad();
      const bits = le32(b, start + 1);
      image = dimensions((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    } else if (["ANIM", "ANMF"].includes(type) || !["ALPH", "ICCP", "EXIF", "XMP "].includes(type) || !canvas) return bad();
    offset = end + length % 2;
  }
  if (!image || canvas && (image.width !== canvas.width || image.height !== canvas.height)) return bad();
  return image;
}
export function inspectMediaImage(bytes: Uint8Array, mime: MediaMime): ImageDimensions {
  if (bytes.byteLength < 1 || bytes.byteLength > mediaLimits.maxBytes) throw new MediaValidationError("SIZE");
  if (mime === "image/png") return png(bytes);
  if (mime === "image/jpeg") return jpeg(bytes);
  if (mime === "image/webp") return webp(bytes);
  throw new MediaValidationError("MIME");
}
export async function verifyMediaImage(bytes: Uint8Array, expected: { size: number; mime: MediaMime; sha256: string }): Promise<ImageDimensions> {
  if (bytes.byteLength !== expected.size) throw new MediaValidationError("SIZE");
  const size = inspectMediaImage(bytes, expected.mime);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", Uint8Array.from(bytes)));
  const checksum = [...digest].map((v) => v.toString(16).padStart(2, "0")).join("");
  if (checksum !== expected.sha256) throw new MediaValidationError("HASH");
  return size;
}
/** 공급자 adapter에서 실제 signature로 MIME을 판별한 뒤 구조를 검증합니다. */
export function inspectImage(bytes: Uint8Array): ImageDimensions & { mime: MediaMime } {
  const mime: MediaMime | null = bytes[0] === 0xff && bytes[1] === 0xd8 ? "image/jpeg"
    : bytes[0] === 137 && ascii(bytes, 1, 3) === "PNG" ? "image/png"
      : ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP" ? "image/webp" : null;
  if (!mime) throw new MediaValidationError("MIME");
  return { ...inspectMediaImage(bytes, mime), mime };
}
