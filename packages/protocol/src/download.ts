import { z } from "zod";

/**
 * Local models the app can download. This is a fixed list, so a download request
 * can't carry anything else. The courier keeps the address and checksum of each.
 */
export const localModels = ["qwen3-0.6b"] as const;

const bytes = z.int().nonnegative();

export const downloadSchema = z.strictObject({
  kind: z.literal("download"),
  id: z.uuidv4(),
  model: z.enum(localModels),
});

export const downloadProgressSchema = z.strictObject({
  kind: z.literal("download-progress"),
  downloadId: z.uuidv4(),
  receivedBytes: bytes,
  totalBytes: bytes,
});

export const downloadDoneSchema = z.strictObject({
  kind: z.literal("download-done"),
  downloadId: z.uuidv4(),
});

export type Download = z.infer<typeof downloadSchema>;
export type DownloadProgress = z.infer<typeof downloadProgressSchema>;
export type DownloadDone = z.infer<typeof downloadDoneSchema>;
