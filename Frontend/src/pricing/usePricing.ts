import { useContext } from 'react'
import { PricingContext } from './pricingContext'

export function usePricing() {
  const value = useContext(PricingContext)
  if (!value) throw new Error('usePricing must be used within PricingProvider.')
  return value
}
