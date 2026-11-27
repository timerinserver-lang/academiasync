export function extractApiError(err: unknown): string[] {
  if (!err) return ['An unexpected error occurred.']
  const anyErr = err as any
  const data = anyErr?.data?.data || anyErr?.data || anyErr?.response?._data?.data || anyErr?.response?._data

  if (data?.message) {
    return Array.isArray(data.message) ? data.message : [String(data.message)]
  }
  if (anyErr?.statusCode === 0 || anyErr?.message?.includes('Failed to fetch')) {
    return ['Cannot reach the server. Please check your connection and try again.']
  }
  if (anyErr?.message) {
    return [String(anyErr.message)]
  }
  return ['An unexpected error occurred. Please try again.']
}
