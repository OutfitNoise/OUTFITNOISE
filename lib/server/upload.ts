import "server-only";
import { BadImageError, MAX_UPLOAD_BYTES } from "@/lib/media/process";
import { StorageFullError } from "@/lib/media/store";
import { problem } from "@/lib/server/guard";

/** Refuses oversized bodies before they are read into memory. */
export async function readForm(request: Request): Promise<{ form: FormData; photo: Buffer | null } | Response> {
  const length = Number(request.headers.get("content-length"));
  if (!length) return problem(411, "errors.photoSizeMissing");
  if (length > MAX_UPLOAD_BYTES + 64 * 1024) return problem(413, "errors.photoTooLarge", { max: 8 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("photo");
  if (!form) return problem(400, "errors.incomplete");
  return { form, photo: file instanceof File ? Buffer.from(await file.arrayBuffer()) : null };
}
export async function readUpload(request: Request): Promise<{ form: FormData; photo: Buffer } | Response> {
  const upload = await readForm(request);
  if (upload instanceof Response) return upload;
  return upload.photo ? { form: upload.form, photo: upload.photo } : problem(400, "errors.photoMissing");
}

export function uploadProblem(error: unknown): Promise<Response> {
  if (error instanceof BadImageError) return problem(422, "errors.photoUnreadable");
  if (error instanceof StorageFullError) return problem(507, "errors.storageFull");
  console.error("upload failed", { name: (error as Error).name });
  return problem(500, "errors.photoNotSaved");
}
