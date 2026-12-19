import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiRequest } from '../lib/api'
import { useStore } from '../store/useStore'

interface VerificationResponse {
  data: { reference: string; paymentStatus: 'pending' | 'paid' | 'failed' }
}

export function CheckoutReturnPage() {
  const [params] = useSearchParams()
  const { clearCart } = useStore()
  const [result, setResult] = useState<{ status: string; reference: string; error: string }>({
    status: 'checking',
    reference: '',
    error: '',
  })
  const provider = params.get('provider')
  const reference = params.get('reference')
  const sessionId = params.get('session_id')
  const verificationPath = provider === 'paystack' && reference
    ? `/payments/verify/paystack?reference=${encodeURIComponent(reference)}`
    : provider === 'stripe' && sessionId
      ? `/payments/verify/stripe?session_id=${encodeURIComponent(sessionId)}`
      : ''

  useEffect(() => {
    if (!verificationPath) return

    let active = true
    apiRequest<VerificationResponse>(verificationPath)
      .then(({ data }) => {
        if (!active) return
        setResult({ status: data.paymentStatus, reference: data.reference, error: '' })
        if (data.paymentStatus === 'paid') clearCart()
      })
      .catch((cause: unknown) => {
        if (active) setResult({
          status: 'unknown',
          reference: '',
          error: cause instanceof Error ? cause.message : 'Unable to verify this payment.',
        })
      })
    return () => { active = false }
  }, [verificationPath, clearCart])

  const visibleResult = !verificationPath && result.status === 'checking'
    ? { status: 'unknown', reference: '', error: 'The payment return link is incomplete.' }
    : result
  const isPaid = visibleResult.status === 'paid'
  return (
    <section className="empty-state page-empty checkout-result" aria-live="polite">
      <p className="eyebrow">{visibleResult.status === 'checking' ? 'Verifying payment' : isPaid ? 'Payment confirmed' : 'Payment update'}</p>
      <h1>{visibleResult.status === 'checking' ? 'One moment, please.' : isPaid ? 'Thank you for your order.' : visibleResult.status === 'pending' ? 'Your payment is still processing.' : 'We could not confirm payment.'}</h1>
      {visibleResult.status === 'checking' && <p>We’re checking the provider’s confirmation. Please keep this page open.</p>}
      {visibleResult.status === 'pending' && <p>Your order {visibleResult.reference} is not marked paid yet. The status will update once the provider confirms it.</p>}
      {isPaid && <p>Order reference: <strong>{visibleResult.reference}</strong>. The payment has been confirmed by the provider.</p>}
      {visibleResult.status === 'failed' && <p>Your order was not marked as paid. You can return to your bag and try another method.</p>}
      {visibleResult.error && <p className="error-state" role="alert">{visibleResult.error}</p>}
      <Link className="button button--dark" to={isPaid ? '/' : '/cart'}>{isPaid ? 'Continue browsing' : 'Return to your bag'}</Link>
    </section>
  )
}
