export interface Product {
  id: string
  slug: string
  name: string
  category: string
  description: string
  price: number
  compareAtPrice: number
  rating: number
  reviewCount: number
  badge: string
  image: string
  colors: string[]
  inStock: boolean
  provider?: 'sample' | 'aliexpress' | 'managed'
}

export interface CatalogResponse {
  data: Product[]
  meta: {
    provider: 'sample' | 'aliexpress' | 'mixed' | 'managed'
    page: number
    limit: number
    total: number
    pages: number
    categories: string[]
  }
}
