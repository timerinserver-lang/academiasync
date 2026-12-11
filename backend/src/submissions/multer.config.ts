import { BadRequestException } from '@nestjs/common';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { diskStorage } from 'multer';
import * as fs from 'fs';
import * as path from 'path';

export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads', 'submissions');
export const LEGACY_UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export const MIME_MAP: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json',
  '.sql': 'text/plain; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.ts': 'text/plain; charset=utf-8',
  '.vue': 'text/plain; charset=utf-8',
  '.py': 'text/plain; charset=utf-8',
  '.java': 'text/plain; charset=utf-8',
  '.c': 'text/plain; charset=utf-8',
  '.cpp': 'text/plain; charset=utf-8',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
};

export const ALLOWED_EXTENSIONS = new Set(Object.keys(MIME_MAP));

export const submissionMulterOptions: MulterOptions = {
  storage: diskStorage({
    destination: (_req, _file, cb) => {
      if (!fs.existsSync(UPLOADS_DIR)) {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      }
      cb(null, UPLOADS_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const base = path
        .basename(file.originalname || 'submission', ext)
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 60);
      const unique = `${Date.now()}-${Math.round(Math.random() * 1e6)}-${base}${ext}`;
      cb(null, unique);
    },
  }),
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
      return cb(
        new BadRequestException(
          `File type "${ext || 'unknown'}" is not allowed. Allowed types: PDF, Office docs, images, SQL/JSON/code, and ZIP/RAR/7z archives.`,
        ),
        false,
      );
    }
    cb(null, true);
  },
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB per file
  },
};

export const verificationProofMulterOptions: MulterOptions = {
  storage: submissionMulterOptions.storage,
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!['.pdf', '.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
      return cb(
        new BadRequestException(
          'Verification proof must be a PDF or image file (PDF, PNG, JPG, JPEG, WEBP).',
        ),
        false,
      );
    }
    cb(null, true);
  },
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB max
  },
};

export function toUploadedFileMeta(file: Express.Multer.File) {
  const ext = path.extname(file.originalname || '').replace('.', '').toUpperCase() || 'FILE';
  return {
    file_name: file.originalname,
    saved_name: file.filename,
    file_url: `/api/v1/submissions/files/${encodeURIComponent(file.filename)}`,
    file_type: ext.slice(0, 12),
    mime_type: file.mimetype || MIME_MAP[path.extname(file.originalname || '').toLowerCase()] || 'application/octet-stream',
    size: file.size,
  };
}
