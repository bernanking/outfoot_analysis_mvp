import { mediaLimits, mediaMimeSchema } from "@outfoot/contracts";

export const questionnairePhotoHint = `JPEG·PNG·WebP·HEIC 등 · 최대 ${mediaLimits.perQuestionnaire}장`;

const formats: Readonly<Record<string, string>> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  heic: "image/heic", heif: "image/heif", avif: "image/avif", gif: "image/gif",
  bmp: "image/bmp", tif: "image/tiff", tiff: "image/tiff", jxl: "image/jxl",
};
const mimeTypes = new Set(Object.values(formats));
export const questionnairePhotoAccept = [...mimeTypes, ...Object.keys(formats).map(extension => `.${extension}`)].join(",");

export function questionnairePhotoType(file: File): string | null {
  const type = file.type.toLowerCase();
  if (mimeTypes.has(type)) return type;
  if (type === "image/x-ms-bmp") return "image/bmp";
  if (type === "image/jpg") return "image/jpeg";
  if (type && type !== "application/octet-stream") return null;
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  return Object.hasOwn(formats, extension) ? formats[extension]! : null;
}

export async function prepareQuestionnairePhoto(file: File): Promise<File> {
  const type = questionnairePhotoType(file);
  if (!type || !file.size) throw new Error("지원되는 이미지 파일을 선택해 주세요.");
  const source = type === file.type ? file : new File([file], file.name, { type });
  const url = URL.createObjectURL(source);
  const image = new Image();

  try {
    image.src = url;
    await image.decode().catch(() => { throw new Error("이 브라우저에서 사진을 열 수 없습니다. 다른 사진을 선택해 주세요."); });
    const { naturalWidth: width, naturalHeight: height } = image;
    if (mediaMimeSchema.safeParse(type).success && source.size <= mediaLimits.maxBytes && width * height <= mediaLimits.maxPixels) return source;

    const canvas = document.createElement("canvas");
    try {
      const scale = Math.min(1, 8192 / Math.max(width, height), Math.sqrt(mediaLimits.maxPixels / (width * height)));
      for (const factor of [1, 0.8, 0.65, 0.5]) {
        canvas.width = Math.max(1, Math.floor(width * scale * factor));
        canvas.height = Math.max(1, Math.floor(height * scale * factor));
        const context = canvas.getContext("2d");
        if (!context) continue;
        context.fillStyle = "white";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const jpeg = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.92)).catch(() => null);
        if (jpeg && jpeg.type === "image/jpeg" && jpeg.size > 0 && jpeg.size <= mediaLimits.maxBytes) {
          return new File([jpeg], "photo.jpg", { type: jpeg.type });
        }
      }
    } finally {
      canvas.width = canvas.height = 0;
    }
    throw new Error("사진을 변환하지 못했습니다. 다른 사진을 선택해 주세요.");
  } finally {
    image.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}
