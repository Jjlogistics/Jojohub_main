import { createContext } from 'react'
import type { Product } from '../types'

export interface CartLine {
  product: Product
  quantity: number
  color: string
  variantKey: string
}

export interface StoreContextValue {
  cart: CartLine[]
  savedIds: string[]
  cartCount: number
  subtotal: number
  addToCart: (product: Product, quantity?: number, color?: string) => void
  setQuantity: (variantKey: string, quantity: number) => void
  removeFromCart: (variantKey: string) => void
  clearCart: () => void
  toggleSaved: (productId: string) => void
  isSaved: (productId: string) => boolean
}

export const StoreContext = createContext<StoreContextValue | null>(null)
