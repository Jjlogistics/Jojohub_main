import { createContext } from 'react'

export interface PaymentConfig {
  currency: 'NGN'
  fxRate: number | null
  fxSource: string | null
  checkoutAvailable: boolean
  methods: { paystack: boolean; stripe: boolean; bankTransfer: boolean }
  message?: string
}

export interface PricingContextValue {
  config: PaymentConfig | null
  error: string
  formatPrice: (usdAmount: number) => string
}

export const PricingContext = createContext<PricingContextValue | null>(null)
