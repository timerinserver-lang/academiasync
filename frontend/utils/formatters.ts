export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function isPastDue(iso: string | null | undefined): boolean {
  if (!iso) return false
  return new Date(iso).getTime() < Date.now()
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : plural || singular + 's'}`
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('')
}

export function isUploadedLocalFileUrl(url?: string | null): boolean {
  return Boolean(url && url.includes('/submissions/files/'))
}

export function normalizeExternalUrl(raw?: string | null): string {
  const val = String(raw || '').trim()
  if (!val) return ''
  if (/^(javascript|data|vbscript):/i.test(val)) return ''
  if (/^https?:\/\//i.test(val) || val.startsWith('/')) return val
  if (!/\s/.test(val) && /^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(val)) {
    return `https://${val}`
  }
  return ''
}

export function isExternalLinkUrl(url?: string | null): boolean {
  return Boolean(url) && !isUploadedLocalFileUrl(url) && /^https?:\/\//i.test(normalizeExternalUrl(url))
}

export function tokenizeTextWithUrls(text?: string | null): { text: string; href?: string }[] {
  const raw = String(text || '')
  if (!raw) return []
  const regex = /(https?:\/\/[^\s]+|www\.[^\s]+)/gi
  const tokens: { text: string; href?: string }[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ text: raw.slice(lastIndex, match.index) })
    }
    let matched = match[0]
    let trailing = ''
    while (/[.,);!?]+$/.test(matched)) {
      trailing = matched.slice(-1) + trailing
      matched = matched.slice(0, -1)
    }
    const normalized = normalizeExternalUrl(matched)
    if (normalized && /^https?:\/\//i.test(normalized)) {
      tokens.push({ text: matched, href: normalized })
    } else {
      tokens.push({ text: matched })
    }
    if (trailing) {
      tokens.push({ text: trailing })
    }
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < raw.length) {
    tokens.push({ text: raw.slice(lastIndex) })
  }

  return tokens
}
