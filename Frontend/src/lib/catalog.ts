import type { CatalogResponse, Product } from '../types'
import { apiBase } from './api'

async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, { signal })
  const payload = await response.json() as { message?: string }

  if (!response.ok) {
    throw new Error(payload.message || 'The store could not load this information.')
  }

  return payload as T
}

export function getCatalog(query: URLSearchParams, signal?: AbortSignal) {
  const suffix = query.size ? `?${query.toString()}` : ''
  return request<CatalogResponse>(`/products${suffix}`, signal)
}

export async function getProduct(slug: string, signal?: AbortSignal) {
  const response = await request<{ data: Product; meta?: { provider?: Product['provider'] } }>(`/products/${encodeURIComponent(slug)}`, signal)
  return { ...response.data, provider: response.meta?.provider }
}
