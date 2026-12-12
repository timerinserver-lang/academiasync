import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { getDb } from '~/server/utils/db'

export interface StoredUploadFile {
  fileName: string
  mimeType: string
  data: Buffer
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
}

function resolveUploadsDir(): string {
  const candidates = [
    path.resolve(process.cwd(), '.uploads', 'submissions'),
    path.resolve(os.tmpdir(), 'academiasync-uploads', 'submissions'),
  ]
  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true })
      return dir
    } catch {
      // try fallback
    }
  }
  return candidates[0]
}

function escapePdfText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

/**
 * Generates a valid minimal PDF-1.4 document with readable text so seeded
 * sample attachments open cleanly in browsers and PDF viewers.
 */
function buildSamplePdf(title: string, lines: string[]): Buffer {
  const contentOps: string[] = [
    'BT',
    '/F1 14 Tf',
    '50 750 Td',
    `(${escapePdfText(title)}) Tj`,
    '/F1 10 Tf',
    '0 -24 Td',
  ]
  for (const line of lines) {
    contentOps.push(`(${escapePdfText(line)}) Tj`)
    contentOps.push('0 -16 Td')
  }
  contentOps.push('ET')
  const streamContent = contentOps.join('\n')

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ]

  let body = '%PDF-1.4\n'
  const offsets: number[] = [0]
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'utf8'))
    body += obj
  }

  const xrefOffset = Buffer.byteLength(body, 'utf8')
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i < offsets.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return Buffer.from(body + xref + trailer, 'utf8')
}

function seedSampleFiles(store: Map<string, StoredUploadFile>, uploadsDir: string) {
  const samples: Record<string, StoredUploadFile> = {
    'seed-erd-14tables.pdf': {
      fileName: 'academiasync-erd-14tables.pdf',
      mimeType: 'application/pdf',
      data: buildSamplePdf('AcademiaSync - 14-Table Normalized ERD (ITE 18)', [
        'Student: Jane Doe (2024-01042) | Course: ITE-18-AIEM1 | Outcome: CO1',
        '1. Users, Profiles & RefreshTokens normalized to 3NF with FK integrity.',
        '2. Courses <-> Instructors M:N bridging table (course_instructors).',
        '3. CourseOutcomes, CourseModules, CourseAnnouncements, and Enrollments.',
        '4. Assignments, AssignmentRubrics, Submissions, Attachments, Histories.',
        '5. Messages table supporting Student-Instructor-Admin communication.',
      ]),
    },
    'seed-rbac-postman.json': {
      fileName: 'rbac-postman-collection-v2.json',
      mimeType: 'application/json',
      data: Buffer.from(
        JSON.stringify(
          {
            info: {
              name: 'AcademiaSync RBAC & JWT Collection v2',
              course: 'ITE-18-AIEM1',
              student: 'Jane Doe (2024-01042)',
            },
            requests: [
              { name: 'Login Student', method: 'POST', url: '/api/v1/auth/login', status: 200 },
              { name: 'Submit Assignment', method: 'POST', url: '/api/v1/assignments/502/submissions', status: 200 },
              { name: 'Student Blocked from Grading', method: 'PATCH', url: '/api/v1/submissions/902/grade', expectedStatus: 403 },
            ],
          },
          null,
          2
        ),
        'utf8'
      ),
    },
    'seed-jwt-guard-demo.pdf': {
      fileName: 'jwt-guard-demo-screenshots.pdf',
      mimeType: 'application/pdf',
      data: buildSamplePdf('JWT & RBAC Guards Demonstration (Lab 2)', [
        'Student: Mark Santos (2024-01088) | Course: ITE-18-AIEM1 | Outcome: CO2',
        'Verified Endpoints:',
        '- POST /api/v1/auth/login -> returns signed JWT access & refresh token.',
        '- POST /api/v1/auth/refresh -> rotates refresh token hash in DB.',
        '- RolesGuard enforces ADMIN, INSTRUCTOR, and STUDENT permissions.',
      ]),
    },
    'seed-it108-sql-joins.sql': {
      fileName: 'it108-activity1-sql-joins.sql',
      mimeType: 'text/plain; charset=utf-8',
      data: Buffer.from(
        [
          '-- IT 108: Advanced Database Management Systems (Caraga State University - CCIS)',
          '-- Activity Sheet #1: Basic SQL Joins & Aggregate Functions (CO1)',
          '-- Student: Jane Doe (2024-01042)',
          '',
          'SELECT c.course_code, co.co_code, COUNT(a.id) AS total_tasks, AVG(s.percentage_score) AS avg_score',
          'FROM courses c',
          'JOIN course_outcomes co ON co.course_id = c.id',
          'JOIN assignments a ON a.co_id = co.id',
          'LEFT JOIN submissions s ON s.assignment_id = a.id AND s.submission_status = \'GRADED\'',
          'WHERE c.course_code = \'IT 108\'',
          'GROUP BY c.course_code, co.co_code',
          'HAVING COUNT(a.id) >= 1',
          'ORDER BY co.co_code ASC;',
          '',
        ].join('\n'),
        'utf8'
      ),
    },
    'seed-it108-mco1-paper.pdf': {
      fileName: 'it108-mco1-organization-db-model.pdf',
      mimeType: 'application/pdf',
      data: buildSamplePdf('IT 108 - MCO1 Technical Paper: Organization DB Model', [
        'Caraga State University - College of Computing and Information Sciences',
        'Course: IT 108 - Advanced Database Management Systems (CO1 / CO2)',
        'Student: Jane Doe (2024-01042)',
        '1. Analyzed existing organizational process flow for academic deliverables.',
        '2. Normalized schema through 1NF, 2NF, 3NF, and Boyce-Codd Normal Form.',
        '3. Implemented PostgreSQL views, indexing, and role-based access privileges.',
      ]),
    },
    'seed-student-cor.pdf': {
      fileName: 'carlo-mendoza-cor-2026.pdf',
      mimeType: 'application/pdf',
      data: buildSamplePdf('Caraga State University - Certificate of Registration (AY 2025-2026)', [
        'Student Name: Carlo Mendoza',
        'Student ID: 2026-01409 | Program: BSIT - 3A | College: CCIS',
        'Enrollment Status: Officially Enrolled (2nd Semester AY 2025-2026)',
        'Subjects: ITE-18-AIEM1, IT 108, IT-101',
        'Registrar Verification Stamp: CSU-REG-2026-01409',
      ]),
    },
  }

  for (const [key, item] of Object.entries(samples)) {
    if (!store.has(key)) {
      store.set(key, item)
    }
    try {
      const diskPath = path.join(uploadsDir, key)
      if (!fs.existsSync(diskPath)) {
        fs.writeFileSync(diskPath, item.data)
      }
    } catch {
      // memory store remains available
    }
  }
}

const globalFiles = globalThis as unknown as {
  __academiasyncUploads?: Map<string, StoredUploadFile>
  __academiasyncUploadsDir?: string
  __academiasyncUploadsSeeded?: boolean
}

export function getUploadsDir(): string {
  if (!globalFiles.__academiasyncUploadsDir) {
    globalFiles.__academiasyncUploadsDir = resolveUploadsDir()
  }
  return globalFiles.__academiasyncUploadsDir
}

export function getUploadStore(): Map<string, StoredUploadFile> {
  if (!globalFiles.__academiasyncUploads) {
    globalFiles.__academiasyncUploads = new Map()
  }
  const dir = getUploadsDir()
  if (!globalFiles.__academiasyncUploadsSeeded) {
    globalFiles.__academiasyncUploadsSeeded = true
    seedSampleFiles(globalFiles.__academiasyncUploads, dir)
  }
  return globalFiles.__academiasyncUploads
}

export function saveUploadedFile(originalName: string, mimeType: string, data: Buffer) {
  const cleanOriginal = path.basename(originalName || 'submission-file.bin')
  const ext = path.extname(cleanOriginal).toLowerCase()
  const base = path
    .basename(cleanOriginal, ext)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 60)
  const savedName = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${base}${ext}`
  const resolvedMime = mimeType || MIME_MAP[ext] || 'application/octet-stream'

  const store = getUploadStore()
  store.set(savedName, {
    fileName: cleanOriginal,
    mimeType: resolvedMime,
    data,
  })

  try {
    const dir = getUploadsDir()
    fs.writeFileSync(path.join(dir, savedName), data)
  } catch {
    // Fallback gracefully to in-memory storage if filesystem is read-only
  }

  // Persist smaller uploaded files in the shared database state so they survive Vercel serverless cold starts
  if (data.length <= 2 * 1024 * 1024) {
    const db = getDb()
    db.uploaded_files = db.uploaded_files || {}
    db.uploaded_files[savedName] = {
      fileName: cleanOriginal,
      mimeType: resolvedMime,
      base64: data.toString('base64'),
    }
  }

  const fileType = (ext ? ext.slice(1) : 'FILE').toUpperCase().slice(0, 12)
  return {
    file_name: cleanOriginal,
    saved_name: savedName,
    file_url: `/api/v1/submissions/files/${encodeURIComponent(savedName)}`,
    file_type: fileType,
    mime_type: resolvedMime,
    size: data.length,
  }
}

export function getUploadedFile(rawFilename: string): StoredUploadFile | null {
  const safeName = path.basename(decodeURIComponent(rawFilename || ''))
  if (!safeName || safeName === '.' || safeName === '..' || safeName.includes('..')) {
    return null
  }

  const store = getUploadStore()
  const cached = store.get(safeName)
  if (cached) return cached

  const persisted = getDb().uploaded_files?.[safeName]
  if (persisted?.base64) {
    const entry: StoredUploadFile = {
      fileName: persisted.fileName || safeName,
      mimeType: persisted.mimeType || 'application/octet-stream',
      data: Buffer.from(persisted.base64, 'base64'),
    }
    store.set(safeName, entry)
    return entry
  }

  const diskDirs = [getUploadsDir(), path.resolve(process.cwd(), 'uploads')]
  for (const dir of diskDirs) {
    const candidate = path.join(dir, safeName)
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        const data = fs.readFileSync(candidate)
        const ext = path.extname(safeName).toLowerCase()
        const entry: StoredUploadFile = {
          fileName: safeName,
          mimeType: MIME_MAP[ext] || 'application/octet-stream',
          data,
        }
        store.set(safeName, entry)
        return entry
      }
    } catch {
      // keep checking
    }
  }

  return null
}
