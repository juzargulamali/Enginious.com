import "server-only";
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { EXTENSION, MAX_IMAGE_PIXELS, SMALL_UPLOAD_BYTES, sniffType, type SniffedType } from "@/lib/upload";

/** Files sent through the app itself (larger ones go straight to storage: see lib/upload.ts for every limit). */
export const MAX_UPLOAD_BYTES = SMALL_UPLOAD_BYTES;
export const VARIANT_WIDTHS = [480, 960, 1600] as const;
const MAX_PIXELS = MAX_IMAGE_PIXELS;
/** Animated WebP (for the showroom): kept animated, at most this wide, this long and this big after processing. */
export const ANIMATED_MAX_WIDTH = 1200, ANIMATED_MAX_FRAMES = 240, ANIMATED_MAX_BYTES = 3_500_000;

export interface ProcessedImage {
  uuid: string;
  animated?: boolean;
  width: number;
  height: number;
  variants: { width: number; data: Buffer }[];
  original: { data: Buffer; type: SniffedType; ext: string };
}

export class UploadError extends Error {}

/** Fingerprint of the file exactly as it was uploaded (sha-256, hex). Two uploads of the same file share it, whatever they are called. */
export const contentHash = (buf: Buffer): string => createHash("sha256").update(buf).digest("hex");

/** Decode, auto-rotate, strip metadata and re-encode as WebP at several widths. Never upscales. Throws UploadError with a user-safe message. */
/** A logo may be a long, thin wordmark or a small mark, so its shortest side may be smaller than a photograph's (still never upscaled). */
export const MIN_EDGE_PHOTO = 200, MIN_EDGE_LOGO = 32;
export async function processImage(buf: Buffer, limits: { minEdge?: number } = {}): Promise<ProcessedImage> {
  const type = sniffType(buf);
  if (!type || type === "application/pdf") throw new UploadError("Only JPEG, PNG and WebP images are accepted. SVG and other formats are not allowed.");
  let meta;
  try { meta = await sharp(buf, { limitInputPixels: MAX_PIXELS, animated: true }).metadata(); } catch { throw new UploadError("This image could not be read. It may be corrupt or too large (maximum 40 megapixels)."); }
  if (!meta.width || !meta.height) throw new UploadError("This image has no readable dimensions.");
  const animated = type === "image/webp" && (meta.pages ?? 1) > 1;
  const rotated = (meta.orientation ?? 1) >= 5; // EXIF orientation swaps width and height
  const width = rotated ? meta.height : meta.width;
  const height = animated ? (meta.pageHeight ?? Math.round(meta.height / (meta.pages ?? 1))) : rotated ? meta.width : meta.height;
  const minEdge = limits.minEdge ?? MIN_EDGE_PHOTO;
  if (width < minEdge || height < minEdge) throw new UploadError(`The image is too small (minimum ${minEdge} x ${minEdge} pixels${minEdge < MIN_EDGE_PHOTO ? " for a logo" : ""}).`);
  const variants: ProcessedImage["variants"] = [];
  if (animated) {
    // An animated WebP must stay animated: decode every frame (animated: true), never flatten, keep the alpha channel.
    if ((meta.pages ?? 0) > ANIMATED_MAX_FRAMES) throw new UploadError(`This animation has ${meta.pages} frames. The limit is ${ANIMATED_MAX_FRAMES}.`);
    const w = Math.min(width, ANIMATED_MAX_WIDTH);
    let data: Buffer;
    try { data = await sharp(buf, { limitInputPixels: MAX_PIXELS, animated: true }).resize({ width: w, withoutEnlargement: true }).webp({ quality: 82, alphaQuality: 100, effort: 4 }).toBuffer(); } catch { throw new UploadError("This animation could not be processed."); }
    if (data.length > ANIMATED_MAX_BYTES) throw new UploadError(`This animation is ${(data.length / 1048576).toFixed(1)} MB after processing. The limit is ${(ANIMATED_MAX_BYTES / 1048576).toFixed(1)} MB. Use fewer frames, a smaller size or a shorter loop.`);
    variants.push({ width: w, data });
    return { uuid: randomUUID(), animated: true, width, height, variants, original: { data: buf, type, ext: EXTENSION[type] } };
  }
  const targets = [...new Set([...VARIANT_WIDTHS.filter((w) => w < width), width <= VARIANT_WIDTHS[2] ? width : VARIANT_WIDTHS[2]])].sort((a, b) => a - b);
  // Transparent images (cut-outs) keep a full-quality alpha channel; nothing is flattened onto a background colour.
  const opts = meta.hasAlpha ? { quality: 88, alphaQuality: 100 } : { quality: 80 };
  try {
    for (const w of targets) {
      const data = await sharp(buf, { limitInputPixels: MAX_PIXELS }).rotate().resize({ width: w, withoutEnlargement: true }).webp(opts).toBuffer();
      variants.push({ width: w, data });
    }
  } catch { throw new UploadError("This image could not be processed."); }
  return { uuid: randomUUID(), width, height, variants, original: { data: buf, type, ext: EXTENSION[type] } };
}

/** PDFs are stored as supplied after a signature check and a refusal of obviously active content. */
export function checkPdf(buf: Buffer): void {
  if (sniffType(buf) !== "application/pdf") throw new UploadError("This is not a PDF file.");
  const head = buf.subarray(0, Math.min(buf.length, 2_000_000)).toString("latin1");
  if (/\/(JavaScript|JS|Launch|RichMedia)\b/.test(head)) throw new UploadError("This PDF contains scripts or launch actions and was refused. Re-export it as a plain PDF.");
}
