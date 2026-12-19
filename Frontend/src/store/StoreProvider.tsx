import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Product } from '../types'
import type { CartLine, StoreContextValue } from './storeContext'
import { StoreContext } from './storeContext'

function readStorage<T>(key: string, fallback: T): T {
  try {
    const stored = localStorage.getItem(key)
    return stored ? JSON.parse(stored) as T : fallback
  } catch (error) {
    console.error(`Unable to read ${key} from browser storage.`, error)
    return fallback
  }
}

function isStoredProduct(value: unknown): value is Product {
  if (!value || typeof value !== 'object') return false
  return 'id' in value && typeof value.id === 'string'
    && 'slug' in value && typeof value.slug === 'string'
    && 'name' in value && typeof value.name === 'string'
    && 'category' in value && typeof value.category === 'string'
    && 'description' in value && typeof value.description === 'string'
    && 'price' in value && typeof value.price === 'number' && Number.isFinite(value.price)
    && 'compareAtPrice' in value && typeof value.compareAtPrice === 'number'
    && 'rating' in value && typeof value.rating === 'number'
    && 'reviewCount' in value && typeof value.reviewCount === 'number'
    && 'badge' in value && typeof value.badge === 'string'
    && 'image' in value && typeof value.image === 'string'
    && 'colors' in value && Array.isArray(value.colors) && value.colors.every((color) => typeof color === 'string')
    && 'inStock' in value && typeof value.inStock === 'boolean'
}

function readCart(): CartLine[] {
  const stored = readStorage<unknown>('morrow-cart', [])
  if (!Array.isArray(stored)) return []

  return stored.flatMap((entry): CartLine[] => {
    if (!entry || typeof entry !== 'object' || !('product' in entry)) return []
    const product = entry.product
    if (!isStoredProduct(product)) return []
    const quantity = 'quantity' in entry && typeof entry.quantity === 'number' ? entry.quantity : 0
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) return []
    const color = 'color' in entry && typeof entry.color === 'string' && product.colors.includes(entry.color)
      ? entry.color
      : product.colors[0] || ''

    return [{
      product,
      quantity,
      color,
      variantKey: `${product.id}:${color}`,
    }]
  })
}

function readSavedIds(): string[] {
  const stored = readStorage<unknown>('morrow-saved', [])
  return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : []
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartLine[]>(readCart)
  const [savedIds, setSavedIds] = useState<string[]>(readSavedIds)
  const clearCart = useCallback(() => setCart([]), [])

  useEffect(() => {
    try {
      localStorage.setItem('morrow-cart', JSON.stringify(cart))
    } catch (error) {
      console.error('Unable to save the cart in browser storage.', error)
    }
  }, [cart])

  useEffect(() => {
    try {
      localStorage.setItem('morrow-saved', JSON.stringify(savedIds))
    } catch (error) {
      console.error('Unable to save favorites in browser storage.', error)
    }
  }, [savedIds])

  const value = useMemo<StoreContextValue>(() => {
    const addToCart = (product: Product, quantity = 1, color = product.colors[0] || '') => {
      const variantKey = `${product.id}:${color}`
      setCart((current) => {
        const existing = current.find((line) => line.variantKey === variantKey)
        if (existing) {
          return current.map((line) => line.variantKey === variantKey
            ? { ...line, product, quantity: Math.min(99, line.quantity + quantity) }
            : line)
        }
        return [...current, { product, quantity: Math.min(99, quantity), color, variantKey }]
      })
    }

    return {
      cart,
      savedIds,
      cartCount: cart.reduce((total, line) => total + line.quantity, 0),
      subtotal: cart.reduce((total, line) => total + line.product.price * line.quantity, 0),
      addToCart,
      setQuantity: (variantKey, quantity) => {
        if (quantity < 1) return
        setCart((current) => current.map((line) => line.variantKey === variantKey
          ? { ...line, quantity: Math.min(quantity, 99) }
          : line))
      },
      removeFromCart: (variantKey) => setCart((current) => current.filter((line) => line.variantKey !== variantKey)),
      clearCart,
      toggleSaved: (productId) => setSavedIds((current) => current.includes(productId)
        ? current.filter((id) => id !== productId)
        : [...current, productId]),
      isSaved: (productId) => savedIds.includes(productId),
    }
  }, [cart, savedIds, clearCart])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}
