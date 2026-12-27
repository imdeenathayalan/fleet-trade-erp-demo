import { getSupabase } from "@/lib/supabase/browser";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateUploadFile(file: File): string | null {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return "Only JPG, PNG, WebP, or PDF files are allowed.";
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return "File size must be 5 MB or less.";
  }
  return null;
}

export async function uploadTenantDocument(params: {
  bucket: "delivery-documents" | "expense-receipts" | "vehicle-documents" | "employee-documents";
  organizationId: string;
  folder: string;
  file: File;
}): Promise<{ path: string; error: string | null }> {
  const validationErr = validateUploadFile(params.file);
  if (validationErr) {
    return { path: "", error: validationErr };
  }

  const safeName = params.file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
  const path = `${params.organizationId}/${params.folder}/${crypto.randomUUID()}-${safeName}`;

  const { error } = await getSupabase().storage.from(params.bucket).upload(path, params.file, {
    contentType: params.file.type,
    upsert: false,
  });

  if (error) {
    return { path: "", error: error.message };
  }

  return { path, error: null };
}
