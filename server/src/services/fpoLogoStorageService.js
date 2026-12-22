import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FPO_UPLOADS_DIR = path.resolve(__dirname, '../../uploads/fpos');

export const MAX_FPO_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_MULTIPART_BODY_BYTES = MAX_FPO_LOGO_BYTES + 256 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg']);
const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg']);
const SAFE_STORAGE_KEY_REGEX = /^[a-f0-9-]{20,80}\.(?:png|jpg|jpeg)$/i;

export class FpoLogoUploadError extends Error {
  constructor(message, code = 'INVALID_LOGO_FILE', statusCode = 400) {
    super(message);
    this.name = 'FpoLogoUploadError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export async function ensureFpoUploadsDir() {
  await fs.mkdir(FPO_UPLOADS_DIR, { recursive: true });
}

function detectImageTypeByMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: '.png' };
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: '.jpg' };
  }
  return null;
}

function sanitizeOriginalFileName(rawName, fallbackExt) {
  const base = path.basename(String(rawName || `fpo-logo${fallbackExt}`))
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 140);
  return base || `fpo-logo${fallbackExt}`;
}

export async function saveFpoLogoBuffer({ buffer, mimeType = '', originalName = '' }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new FpoLogoUploadError('Please select a valid non-empty PNG or JPG logo image.', 'EMPTY_LOGO_FILE', 400);
  }
  if (buffer.length > MAX_FPO_LOGO_BYTES) {
    throw new FpoLogoUploadError('FPO logo must not exceed 2 MB in size.', 'LOGO_TOO_LARGE', 400);
  }

  const normalizedMime = String(mimeType || '').trim().toLowerCase();
  const ext = path.extname(String(originalName || '')).toLowerCase();
  if (normalizedMime && !ALLOWED_MIME_TYPES.has(normalizedMime)) {
    throw new FpoLogoUploadError('Only PNG, JPG, and JPEG images are allowed for FPO logo.', 'UNSUPPORTED_LOGO_FORMAT', 400);
  }
  if (ext && !ALLOWED_EXTENSIONS.has(ext)) {
    throw new FpoLogoUploadError('FPO logo filename must end with .png, .jpg, or .jpeg.', 'UNSUPPORTED_LOGO_FORMAT', 400);
  }

  const detected = detectImageTypeByMagicBytes(buffer);
  if (!detected) {
    throw new FpoLogoUploadError(
      'Uploaded file is not a valid PNG or JPEG image. Only PNG, JPG, and JPEG files are supported.',
      'INVALID_IMAGE_CONTENT',
      400
    );
  }

  if (normalizedMime === 'image/png' && detected.mimeType !== 'image/png') {
    throw new FpoLogoUploadError('File content does not match PNG image format.', 'INVALID_IMAGE_CONTENT', 400);
  }
  if ((normalizedMime === 'image/jpeg' || normalizedMime === 'image/jpg') && detected.mimeType !== 'image/jpeg') {
    throw new FpoLogoUploadError('File content does not match JPEG image format.', 'INVALID_IMAGE_CONTENT', 400);
  }

  await ensureFpoUploadsDir();
  const storageExt = ext === '.jpeg' && detected.mimeType === 'image/jpeg' ? '.jpeg' : detected.ext;
  const storageKey = `${crypto.randomUUID()}${storageExt}`;
  const targetPath = path.join(FPO_UPLOADS_DIR, storageKey);
  await fs.writeFile(targetPath, buffer);

  return {
    url: `/api/fpos/logos/${storageKey}`,
    fileName: sanitizeOriginalFileName(originalName, storageExt),
    mimeType: detected.mimeType,
    size: buffer.length,
    storageKey,
    uploadedAt: new Date(),
  };
}

export async function saveFpoLogoFromBase64({ fileName = 'fpo-logo.png', mimeType = '', dataBase64 = '' }) {
  const raw = String(dataBase64 || '').trim();
  if (!raw) {
    throw new FpoLogoUploadError('Logo image data is required.', 'EMPTY_LOGO_FILE', 400);
  }
  const dataUriMatch = raw.match(/^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/i);
  const resolvedMime = dataUriMatch ? dataUriMatch[1].toLowerCase() : String(mimeType || '').trim().toLowerCase();
  const base64Body = (dataUriMatch ? dataUriMatch[2] : raw).replace(/\s+/g, '');

  if (!base64Body || !/^[A-Za-z0-9+/=]+$/.test(base64Body)) {
    throw new FpoLogoUploadError('Invalid base64 image payload.', 'INVALID_IMAGE_CONTENT', 400);
  }

  const estimatedBytes = Math.floor((base64Body.length * 3) / 4);
  if (estimatedBytes > MAX_FPO_LOGO_BYTES + 1024) {
    throw new FpoLogoUploadError('FPO logo must not exceed 2 MB in size.', 'LOGO_TOO_LARGE', 400);
  }

  const buffer = Buffer.from(base64Body, 'base64');
  return saveFpoLogoBuffer({ buffer, mimeType: resolvedMime, originalName: fileName });
}

export async function parseMultipartLogoRequest(req) {
  const contentType = String(req.headers['content-type'] || '');
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!boundaryMatch) {
    throw new FpoLogoUploadError('Multipart boundary is missing in upload request.', 'INVALID_MULTIPART_REQUEST', 400);
  }
  const boundary = boundaryMatch[1] || boundaryMatch[2];

  const chunks = [];
  let totalBytes = 0;

  await new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_MULTIPART_BODY_BYTES) {
        req.pause();
        fail(new FpoLogoUploadError('FPO logo must not exceed 2 MB in size.', 'LOGO_TOO_LARGE', 400));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    });
    req.on('error', (err) => fail(err));
  });

  const bodyBuffer = Buffer.concat(chunks);
  const boundaryBuffer = Buffer.from(`--${boundary}`);
  const headerSep = Buffer.from('\r\n\r\n');

  let pos = bodyBuffer.indexOf(boundaryBuffer);
  while (pos !== -1) {
    const partStart = pos + boundaryBuffer.length;
    if (bodyBuffer.subarray(partStart, partStart + 2).toString() === '--') break;
    const headerStart =
      bodyBuffer.subarray(partStart, partStart + 2).toString() === '\r\n' ? partStart + 2 : partStart;
    const headerEnd = bodyBuffer.indexOf(headerSep, headerStart);
    if (headerEnd === -1) break;

    const rawHeaders = bodyBuffer.subarray(headerStart, headerEnd).toString('utf8');
    const contentStart = headerEnd + headerSep.length;
    const nextBoundary = bodyBuffer.indexOf(boundaryBuffer, contentStart);
    if (nextBoundary === -1) break;

    // Strip trailing \r\n right before next boundary
    let contentEnd = nextBoundary;
    if (contentEnd >= 2 && bodyBuffer[contentEnd - 2] === 0x0d && bodyBuffer[contentEnd - 1] === 0x0a) {
      contentEnd -= 2;
    }

    const nameMatch = rawHeaders.match(/name="([^"]+)"/i);
    const fileMatch = rawHeaders.match(/filename="([^"]*)"/i);
    const typeMatch = rawHeaders.match(/content-type:\s*([^\r\n;]+)/i);

    if (fileMatch && (nameMatch?.[1] === 'logo' || nameMatch?.[1] === 'file' || !nameMatch)) {
      return {
        buffer: bodyBuffer.subarray(contentStart, contentEnd),
        originalName: fileMatch[1],
        mimeType: typeMatch ? typeMatch[1].trim().toLowerCase() : '',
      };
    }

    pos = nextBoundary;
  }

  throw new FpoLogoUploadError('No logo file field found in multipart upload.', 'EMPTY_LOGO_FILE', 400);
}

export function resolveFpoLogoFilePath(storageKey) {
  const cleanKey = String(storageKey || '').trim();
  if (!SAFE_STORAGE_KEY_REGEX.test(cleanKey)) {
    return null;
  }
  const resolved = path.resolve(FPO_UPLOADS_DIR, cleanKey);
  if (!resolved.startsWith(FPO_UPLOADS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

export async function removeStoredFpoLogo(storageKey) {
  const filePath = resolveFpoLogoFilePath(storageKey);
  if (!filePath) return;
  try {
    await fs.unlink(filePath);
  } catch {
    // Ignore missing files on cleanup
  }
}

export function validateFpoLogoMetadata(rawLogo) {
  if (rawLogo === null || rawLogo === undefined || rawLogo === '') {
    return null;
  }
  if (typeof rawLogo !== 'object' || Array.isArray(rawLogo)) {
    throw new FpoLogoUploadError('Logo metadata must be an object or null.', 'INVALID_LOGO_METADATA', 400);
  }

  const url = String(rawLogo.url || '').trim();
  const storageKey = String(rawLogo.storageKey || '').trim();
  const fileName = String(rawLogo.fileName || '').trim();
  const mimeType = String(rawLogo.mimeType || '').trim().toLowerCase();
  const size = Number(rawLogo.size || 0);

  if (!url && !storageKey) {
    return null;
  }

  if (url.startsWith('data:')) {
    throw new FpoLogoUploadError(
      'Inline base64 binary images cannot be stored in MongoDB. Upload via the FPO logo upload endpoint first.',
      'BINARY_DATA_NOT_ALLOWED',
      400
    );
  }

  if (!SAFE_STORAGE_KEY_REGEX.test(storageKey) || url !== `/api/fpos/logos/${storageKey}`) {
    throw new FpoLogoUploadError('Invalid FPO logo storage reference.', 'INVALID_LOGO_METADATA', 400);
  }
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new FpoLogoUploadError('Only PNG, JPG, and JPEG logo metadata is supported.', 'UNSUPPORTED_LOGO_FORMAT', 400);
  }
  if (!Number.isFinite(size) || size <= 0 || size > MAX_FPO_LOGO_BYTES) {
    throw new FpoLogoUploadError('Invalid FPO logo size metadata.', 'LOGO_TOO_LARGE', 400);
  }

  return {
    url,
    fileName: fileName.slice(0, 200) || storageKey,
    mimeType,
    size,
    storageKey,
    uploadedAt: rawLogo.uploadedAt ? new Date(rawLogo.uploadedAt) : new Date(),
  };
}
