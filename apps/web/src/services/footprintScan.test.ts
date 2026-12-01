import { describe, expect, it } from "vitest";
import { detectPaper, isValidPaper, mapPaper, paperTransform, paperDimensions, type Point } from "./footprintScan";

const width = 180, height = 160;
const sheet: Point[] = [{ x: 27, y: 14 }, { x: 151, y: 32 }, { x: 145, y: 140 }, { x: 14, y: 130 }];
function syntheticPhoto(corners = sheet, outline = false) {
  const gray = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const margins = corners.map((a, i) => {
      const b = corners[(i + 1) % 4]!;
      return ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y);
    });
    const d = Math.min(...margins);
    let tone = d >= 0 ? 212 : outline ? 216 : 70;
    if (outline && d > 0 && d < 3 || ((x - 83) / 20) ** 2 + ((y - 87) / 32) ** 2 < 1) tone = 52;
    gray[y * width + x] = tone + Math.round(x / 14);
  }
  return gray;
}
describe("발도장 용지 보정", () => {
  it.each([false, true])("발자국 바깥의 비스듬한 용지 네 모서리를 찾는다 · 인쇄선 %s", outline => {
    const detected = detectPaper(syntheticPhoto(sheet, outline), width, height);
    expect(detected).not.toBeNull();
    sheet.forEach((p, i) => {
      expect(Math.hypot(detected![i]!.x * (width - 1) - p.x, detected![i]!.y * (height - 1) - p.y)).toBeLessThan(5);
    });
  });
  it("배경과 밝기가 비슷한 종이도 네 변이 이어지면 인식한다", () => {
    const photo = syntheticPhoto();
    for (let i = 0; i < photo.length; i++) photo[i] = 170 + Math.round(photo[i]! * .105);
    const corners = detectPaper(photo, width, height);
    expect(corners).not.toBeNull();
    expect(Math.abs(corners![0]!.x * (width - 1) - sheet[0]!.x)).toBeLessThan(5);
  });
  it("빈 화면이나 가장자리가 잘려 확인할 수 없는 용지를 자동 선택하지 않는다", () => {
    expect(detectPaper(new Uint8Array(width * height), width, height)).toBeNull();
    const clipped = sheet.map(p => ({ x: p.x - 45, y: p.y }));
    expect(detectPaper(syntheticPhoto(clipped), width, height)).toBeNull();
  });
  it("두 방향으로 기울어진 용지는 사진상 변의 길이 대신 원래 가로세로 비율을 복원한다", () => {
    const corners = [[-70, -100], [70, -100], [70, 100], [-70, 100]].map(([x, y]) => {
      const x1 = x! * Math.cos(.55), z1 = -x! * Math.sin(.55);
      const y1 = y! * Math.cos(.38) - z1 * Math.sin(.38);
      const z = 550 + y! * Math.sin(.38) + z1 * Math.cos(.38);
      return { x: 400 + 600 * x1 / z, y: 300 + 600 * y1 / z };
    });
    const size = paperDimensions(corners, 801, 601);
    expect(size.width / size.height).toBeCloseTo(.7, 2);
  });
  it("서로 교차하는 모서리를 거부하고 직사각형의 네 꼭짓점을 원래 좌표에 대응시킨다", () => {
    const points = sheet.map(p => ({ x: p.x / (width - 1), y: p.y / (height - 1) }));
    expect(isValidPaper([points[0]!, points[2]!, points[1]!, points[3]!])).toBe(false);
    expect(isValidPaper(points)).toBe(true);
    const transform = paperTransform(sheet);
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
      const actual = mapPaper(transform, u!, v!);
      expect(actual.x).toBeCloseTo(sheet[i]!.x); expect(actual.y).toBeCloseTo(sheet[i]!.y);
    });
    // A projective mapping sends the rectangle's center to the intersection of its diagonals.
    const center = mapPaper(transform, .5, .5);
    for (const [i, j] of [[0, 2], [1, 3]]) {
      const a = sheet[i!]!, b = sheet[j!]!;
      expect((center.x - a.x) * (b.y - a.y) - (center.y - a.y) * (b.x - a.x)).toBeCloseTo(0, 6);
    }
  });
});
