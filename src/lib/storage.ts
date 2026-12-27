import "server-only";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomToken } from "./crypto";
import { env } from "./env";
import { FILE_KINDS, type FileKind } from "./forms/questions";

/**
 * Local-disk storage outside the web root. Files are stored under random keys and only ever
 * served through the authorised /api/files route. Swap this module for S3/R2 in production.
 */
const root = path.resolve(/*turbopackIgnore: true*/ process.cwd(), env.UPLOAD_DIR);

function keyPath(storageKey: string): string {
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(storageKey)) throw new Error("invalid storage key");
  const p = path.join(/*turbopackIgnore: true*/ root, storageKey);
  if (!p.startsWith(root + path.sep)) throw new Error("path traversal");
  return p;
}

export async function putObject(data: Buffer): Promise<string> {
  await mkdir(root, { recursive: true, mode: 0o700 });
  const storageKey = randomToken(24);
  await writeFile(keyPath(storageKey), data, { mode: 0o600, flag: "wx" });
  return storageKey;
}

export async function getObject(storageKey: string): Promise<Buffer> {
  return readFile(keyPath(storageKey));
}

export async function deleteObject(storageKey: string): Promise<void> {
  await unlink(keyPath(storageKey)).catch(() => {});
}

/** Identify a file by its magic bytes — never trust the browser-supplied MIME type or extension. */
export function sniffKind(buf: Buffer): FileKind | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  // DOCX is a ZIP container that must contain word/document.xml
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
    const head = buf.subarray(0, Math.min(buf.length, 64 * 1024)).toString("latin1");
    if (head.includes("word/") || head.includes("[Content_Types].xml")) return "docx";
  }
  return null;
}

export function mimeFor(kind: FileKind): string {
  return FILE_KINDS[kind].mime[0];
}

export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  const cleaned = base.normalize("NFKC").replace(/[^\w.\- ()]+/g, "_").replace(/\s+/g, " ").trim();
  return (cleaned || "file").slice(0, 120);
}
