import { describe, expect, it } from "vitest";
import { inspectImage, inspectMediaImage, verifyMediaImage } from "./image.ts";
// 합성 2×3 PNG(표준 zlib)/JPEG(sips)와 1×1 WebP. 환자 파일이 아닙니다.
const bytes = (encoded: string) => Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
const png = bytes("iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAEElEQVR4nGMQMgkDIgYUCgAk4QOpnrITeQAAAABJRU5ErkJggg==");
const jpeg = bytes("/9j/4AAQSkZJRgABAQAASABIAAD/4QBMRXhpZgAATU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAAAqADAAQAAAABAAAAAwAAAAD/7QA4UGhvdG9zaG9wIDMuMAA4QklNBAQAAAAAAAA4QklNBCUAAAAAABDUHYzZjwCyBOmACZjs+EJ+/8AAEQgAAwACAwEiAAIRAQMRAf/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/EAB8BAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKC//EALURAAIBAgQEAwQHBQQEAAECdwABAgMRBAUhMQYSQVEHYXETIjKBCBRCkaGxwQkjM1LwFWJy0QoWJDThJfEXGBkaJicoKSo1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoKDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uLj5OXm5+jp6vLz9PX29/j5+v/bAEMAAgICAgICAwICAwUDAwMFBgUFBQUGCAYGBgYGCAoICAgICAgKCgoKCgoKCgwMDAwMDA4ODg4ODw8PDw8PDw8PD//bAEMBAgICBAQEBwQEBxALCQsQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEP/dAAQAAf/aAAwDAQACEQMRAD8A/Leiiiv1w/Lz/9k=");
const webp = bytes("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA");
describe("T09 이미지 실제 구조·크기·해시 검사", () => {
  it("합성 PNG/JPEG/WebP의 실제 유형·가로세로를 읽는다", () => {
    expect(inspectImage(png)).toEqual({ mime: "image/png", width: 2, height: 3 });
    expect(inspectImage(jpeg)).toEqual({ mime: "image/jpeg", width: 2, height: 3 });
    expect(inspectImage(webp)).toEqual({ mime: "image/webp", width: 1, height: 1 });
  });
  it("확장자·MIME 주장으로 다른 형식을 받지 않는다", () => {
    expect(() => inspectMediaImage(png, "image/jpeg")).toThrow();
    expect(() => inspectImage(new TextEncoder().encode("<svg>합성</svg>"))).toThrow();
  });
  it("각 형식의 signature만·잘린 본문·끝의 추가 데이터는 거부한다", () => {
    for (const b of [png, jpeg, webp]) {
      for (const cut of [8, 12, b.length - 1]) expect(() => inspectImage(b.subarray(0, cut))).toThrow();
      expect(() => inspectImage(Uint8Array.from([...b, 0]))).toThrow();
    }
  });
  it("PNG CRC와 WebP RIFF 크기 손상을 거부한다", () => {
    const p = png.slice(); p[45] ^= 1; expect(() => inspectImage(p)).toThrow();
    const w = webp.slice(); w[4] += 2; expect(() => inspectImage(w)).toThrow();
  });
  it("JPEG 세그먼트 길이와 EOI 누락을 거부한다", () => {
    const j = jpeg.slice(); j[4] = 255; j[5] = 255; expect(() => inspectImage(j)).toThrow();
    expect(() => inspectImage(jpeg.subarray(0, jpeg.length - 2))).toThrow();
  });
  it("40M pixel 초과와 10MiB 초과를 거부한다", () => {
    const j = jpeg.slice(); let pos = 2;
    while (pos < j.length - 9) {
      const marker = j[pos + 1];
      if ([0xc0, 0xc1, 0xc2].includes(marker)) { j[pos + 5] = 255; j[pos + 6] = 255; j[pos + 7] = 255; j[pos + 8] = 255; break; }
      pos += 2 + j[pos + 2] * 256 + j[pos + 3];
    }
    expect(() => inspectImage(j)).toThrow("media:dimensions");
    expect(() => inspectMediaImage(new Uint8Array(10 * 1024 * 1024 + 1), "image/png")).toThrow("media:size");
  });
  it("선언 크기·sha256 일치를 검사한다", async () => {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", png));
    const sha256 = [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
    await expect(verifyMediaImage(png, { size: png.length, mime: "image/png", sha256 })).resolves.toEqual({ width: 2, height: 3 });
    await expect(verifyMediaImage(png, { size: png.length - 1, mime: "image/png", sha256 })).rejects.toThrow("media:size");
    await expect(verifyMediaImage(png, { size: png.length, mime: "image/png", sha256: "0".repeat(64) })).rejects.toThrow("media:hash");
  });
});
