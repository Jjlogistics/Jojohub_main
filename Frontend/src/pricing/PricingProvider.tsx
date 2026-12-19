import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { apiBase } from '../lib/api'
import { PricingContext, type PaymentConfig } from './pricingContext'
const usdFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const ngnFormat = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 2 })

export function PricingProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<PaymentConfig | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    fetch(`${apiBase}/payments/config`)
      .then(async (response) => {
        const payload = await response.json() as { data?: PaymentConfig; message?: string }
        if (!response.ok || !payload.data) throw new Error(payload.message || 'Unable to load current pricing.')
        if (active) setConfig(payload.data)
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Unable to load current pricing.')
      })
    return () => { active = false }
  }, [])

  const formatPrice = useCallback((usdAmount: number) => (
    config?.fxRate ? ngnFormat.format(usdAmount * config.fxRate) : usdFormat.format(usdAmount)
  ), [config])

  const value = useMemo(() => ({ config, error, formatPrice }), [config, error, formatPrice])
  return <PricingContext.Provider value={value}>{children}</PricingContext.Provider>
}
