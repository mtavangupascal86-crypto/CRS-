import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Express } from "express";
import multer from "multer";
import { prisma } from "../lib/prisma.js";
import { ApiError } from "../middleware/errors.js";

export const uploadDirectory = path.resolve(process.env.UPLOAD_DIR ?? "uploads");

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_request, file, callback) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      callback(new ApiError(415, "UNSUPPORTED_IMAGE", "Upload a JPEG, PNG, or WebP image."));
      return;
    }
    callback(null, true);
  },
});

function identifyImage(buffer: Buffer): { extension: string; mimeType: string } | null {
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { extension: "png", mimeType: "image/png" };
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { extension: "jpg", mimeType: "image/jpeg" };
  }
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return { extension: "webp", mimeType: "image/webp" };
  }
  return null;
}

export async function saveUploadedImage(file: Express.Multer.File, uploaderId: string): Promise<string> {
  const image = identifyImage(file.buffer);
  if (!image || image.mimeType !== file.mimetype) {
    throw new ApiError(415, "INVALID_IMAGE_CONTENT", "The uploaded file is not a valid image of the declared type.");
  }

  await mkdir(uploadDirectory, { recursive: true });
  const filename = `${randomUUID()}.${image.extension}`;
  const url = `/uploads/${filename}`;
  await writeFile(path.join(uploadDirectory, filename), file.buffer, { flag: "wx" });
  try {
    await prisma.uploadedMedia.create({ data: { url, uploaderId } });
  } catch (error) {
    await unlink(path.join(uploadDirectory, filename));
    throw error;
  }
  return url;
}

export async function removeUploadedImage(url: string): Promise<void> {
  const filename = path.basename(url);
  if (filename === url || !/^[a-f0-9-]+\.(?:jpg|png|webp)$/i.test(filename)) {
    throw new Error("Invalid uploaded image URL.");
  }
  await unlink(path.join(uploadDirectory, filename));
  await prisma.uploadedMedia.delete({ where: { url } });
}
