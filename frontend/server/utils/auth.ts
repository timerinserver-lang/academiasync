import crypto from 'node:crypto'
import type { H3Event } from 'h3'
import { createError, getHeader } from 'h3'
import { getDb, hashToken, nextId } from './db'
import type { Role } from '~/types'

const JWT_SECRET = 'academiasync-super-secret-jwt-key-2026'

interface TokenPayload {
  sub: number
  email: string
  role: Role
  exp: number
}

function base64UrlEncode(str: string): string {
  return Buffer.from(str).toString('base64url')
}

function base64UrlDecode(str: string): string {
  return Buffer.from(str, 'base64url').toString('utf-8')
}

export function signAccessToken(user: { id: number; email: string; role: Role }): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload: TokenPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 8, // 8 hours
  }
  const body = base64UrlEncode(JSON.stringify(payload))
  const sig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url')
  return `${header}.${body}.${sig}`
}

export function verifyAccessToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const [header, body, sig] = parts
    const expected = crypto
      .createHmac('sha256', JWT_SECRET)
      .update(`${header}.${body}`)
      .digest('base64url')
    if (sig !== expected) return null
    const payload = JSON.parse(base64UrlDecode(body)) as TokenPayload
    if (payload.exp < Math.floor(Date.now() / 1000)) return null
    return payload
  } catch {
    return null
  }
}

export function issueRefreshToken(userId: number): string {
  const db = getDb()
  const rawToken = crypto.randomBytes(32).toString('hex')
  const now = new Date()
  const expires = new Date(now.getTime() + 7 * 86400000) // 7 days
  db.refresh_tokens.push({
    id: nextId('refresh_tokens'),
    user_id: userId,
    token_hash: hashToken(rawToken),
    expires_at: expires.toISOString(),
    revoked_at: null,
    created_at: now.toISOString(),
  })
  return rawToken
}

export function requireAuth(
  event: H3Event,
  allowedRoles?: Role[],
  opts?: { allowUnverified?: boolean }
) {
  const authHeader = getHeader(event, 'authorization') || ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  if (!token) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
      data: {
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Missing or invalid authorization token.',
        timestamp: new Date().toISOString(),
      },
    })
  }

  const payload = verifyAccessToken(token)
  if (!payload) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
      data: {
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Your session has expired. Please sign in again.',
        timestamp: new Date().toISOString(),
      },
    })
  }

  const db = getDb()
  const user = db.users.find((u) => u.id === payload.sub && u.is_active)
  if (!user) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
      data: {
        statusCode: 401,
        error: 'Unauthorized',
        message: 'User account is inactive or no longer exists.',
        timestamp: new Date().toISOString(),
      },
    })
  }

  if (
    !opts?.allowUnverified &&
    user.role === 'STUDENT' &&
    user.verification_status !== 'VERIFIED'
  ) {
    throw forbidden(
      'Account verification pending. Please wait for an administrator to verify your student identity.'
    )
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Forbidden',
      data: {
        statusCode: 403,
        error: 'Forbidden',
        message: 'You do not have permission to perform this action.',
        timestamp: new Date().toISOString(),
      },
    })
  }

  return user
}

export function badRequest(message: string | string[]) {
  return createError({
    statusCode: 400,
    statusMessage: 'Bad Request',
    data: {
      statusCode: 400,
      error: 'Bad Request',
      message,
      timestamp: new Date().toISOString(),
    },
  })
}

export function forbidden(message: string) {
  return createError({
    statusCode: 403,
    statusMessage: 'Forbidden',
    data: {
      statusCode: 403,
      error: 'Forbidden',
      message,
      timestamp: new Date().toISOString(),
    },
  })
}

export function notFound(message: string) {
  return createError({
    statusCode: 404,
    statusMessage: 'Not Found',
    data: {
      statusCode: 404,
      error: 'Not Found',
      message,
      timestamp: new Date().toISOString(),
    },
  })
}

export function conflict(message: string) {
  return createError({
    statusCode: 409,
    statusMessage: 'Conflict',
    data: {
      statusCode: 409,
      error: 'Conflict',
      message,
      timestamp: new Date().toISOString(),
    },
  })
}
