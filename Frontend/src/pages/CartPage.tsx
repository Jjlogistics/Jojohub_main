import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { apiRequest } from '../lib/api'
import { usePricing } from '../pricing/usePricing'
import { useStore } from '../store/useStore'

type PaymentMethod = 'paystack' | 'stripe' | 'bank_transfer'

interface CheckoutForm {
  name: string
  email: string
  phone: string
  address: string
  city: string
  postalCode: string
  country: string
  method: PaymentMethod
}

interface CheckoutResponse {
  data: {
    reference: string
    checkoutUrl?: string
    paymentStatus: string
    amountMinor: number
    currency: string
    bankTransfer?: {
      bankName: string
      accountName: string
      accountNumber: string
      instructions: string
    }
  }
}

const methodLabels: Record<PaymentMethod, string> = {
  paystack: 'Paystack',
  stripe: 'Stripe',
  bank_transfer: 'Bank transfer',
}

export function CartPage() {
  const { cart, subtotal, setQuantity, removeFromCart } = useStore()
  const { config, error: pricingError, formatPrice } = usePricing()
  const [checkoutError, setCheckoutError] = useState('')
  const [bankOrder, setBankOrder] = useState<CheckoutResponse['data'] | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const { register, handleSubmit, setValue, formState: { errors } } = useForm<CheckoutForm>({
    defaultValues: { country: 'Nigeria', method: 'paystack' },
  })

  useEffect(() => {
    if (!config) return
    const firstAvailable = (['paystack', 'stripe', 'bank_transfer'] as const)
      .find((method) => config.methods[method === 'bank_transfer' ? 'bankTransfer' : method])
    if (firstAvailable) setValue('method', firstAvailable)
  }, [config, setValue])

  if (cart.length === 0 && !bankOrder) {
    return <section className="empty-state page-empty"><span className="empty-bag"><Icon name="bag" /></span><p className="eyebrow">Room for a good find</p><h1>Your bag is taking a little breather.</h1><p>Whenever you're ready, we'll have something lovely waiting.</p><Link className="button button--dark" to="/">Explore the collection <Icon name="arrow" /></Link></section>
  }

  const submitCheckout = async (form: CheckoutForm) => {
    setCheckoutError('')
    setBankOrder(null)
    setSubmitting(true)
    try {
      const response = await apiRequest<CheckoutResponse>('/payments/checkout', {
        method: 'POST',
        body: JSON.stringify({
          method: form.method,
          customer: {
            name: form.name,
            email: form.email,
            phone: form.phone,
            address: form.address,
            city: form.city,
            postalCode: form.postalCode,
            country: form.country,
          },
          items: cart.map(({ product, quantity, color }) => ({
            productId: product.id,
            slug: product.slug,
            quantity,
            color,
          })),
        }),
      })
      if (response.data.checkoutUrl) {
        window.location.assign(response.data.checkoutUrl)
        return
      }
      setBankOrder(response.data)
    } catch (cause) {
      setCheckoutError(cause instanceof Error ? cause.message : 'Unable to start checkout. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const methodAvailable = (method: PaymentMethod) => Boolean(config?.methods[
    method === 'bank_transfer' ? 'bankTransfer' : method
  ])

  return (
    <section className="cart-page content-width">
      <div className="cart-heading"><div><p className="eyebrow">Your considered picks</p><h1>Your bag<span>.</span></h1></div><Link className="text-link" to="/">Keep exploring <Icon name="arrow" /></Link></div>
      <div className="shipping-progress" aria-live="polite">
        <div className="shipping-progress__copy"><strong>Secure checkout.</strong> Prices and payment totals are confirmed by the server before you pay; delivery and tax charges are not included.</div>
      </div>
      <div className="cart-layout">
        <div className="cart-lines">
          {cart.map(({ product, quantity, color, variantKey }) => (
            <article className="cart-line" key={variantKey}>
              <Link className="cart-line__image" to={`/product/${product.slug}`}><img src={product.image} alt={product.name} /></Link>
              <div className="cart-line__details"><p className="eyebrow">{product.category}</p><Link className="cart-line__name" to={`/product/${product.slug}`}>{product.name}</Link><span className="cart-line__color">{color}</span><button className="remove-link" type="button" onClick={() => removeFromCart(variantKey)}>Remove</button></div>
              <div className="cart-line__controls"><div className="quantity-control" aria-label={`Quantity for ${product.name}`}><button type="button" aria-label="Decrease quantity" onClick={() => quantity === 1 ? removeFromCart(variantKey) : setQuantity(variantKey, quantity - 1)}><Icon name="minus" /></button><span aria-live="polite">{quantity}</span><button type="button" aria-label="Increase quantity" onClick={() => setQuantity(variantKey, quantity + 1)}><Icon name="plus" /></button></div><strong>{formatPrice(product.price * quantity)}</strong></div>
            </article>
          ))}
          {bankOrder?.bankTransfer && (
            <section className="transfer-instructions" role="status">
              <p className="eyebrow">Bank transfer instructions</p>
              <h2>Order {bankOrder.reference}</h2>
              <p>Transfer <strong>{new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' }).format(bankOrder.amountMinor / 100)}</strong> to:</p>
              <dl>
                <div><dt>Bank</dt><dd>{bankOrder.bankTransfer.bankName}</dd></div>
                <div><dt>Account name</dt><dd>{bankOrder.bankTransfer.accountName}</dd></div>
                <div><dt>Account number</dt><dd>{bankOrder.bankTransfer.accountNumber}</dd></div>
              </dl>
              {bankOrder.bankTransfer.instructions && <p>{bankOrder.bankTransfer.instructions}</p>}
              <p>We’ll confirm your order after the transfer is reconciled. Keep this reference for support.</p>
            </section>
          )}
        </div>
        <aside className="order-summary">
          <p className="eyebrow">A quick recap</p><h2>Order summary</h2>
          <div className="summary-row"><span>Estimated subtotal</span><span>{formatPrice(subtotal)}</span></div>
          <div className="summary-row"><span>Shipping & taxes</span><span>Not included</span></div>
          <div className="summary-row summary-row--total"><strong>Items subtotal</strong><strong>{formatPrice(subtotal)}</strong></div>
          {pricingError && <p className="error-state" role="alert">{pricingError}</p>}
          {config && !config.fxRate && <p className="checkout-note" role="status">{config.message || 'NGN pricing is unavailable. Checkout is paused until a valid exchange rate is available.'}</p>}
          {checkoutError && <p className="error-state" role="alert">{checkoutError}</p>}
          {bankOrder ? (
            <p className="checkout-note">This order is awaiting a bank transfer. Payment will not be marked complete until it is reconciled.</p>
          ) : (
            <form className="checkout-form" onSubmit={handleSubmit(submitCheckout)}>
              <h3>Delivery details</h3>
              <label>Full name<input autoComplete="name" {...register('name', { required: 'Enter your name.', maxLength: 120 })} /></label>
              {errors.name && <span className="field-error">{errors.name.message}</span>}
              <label>Email<input type="email" autoComplete="email" {...register('email', { required: 'Enter a valid email address.', maxLength: 254 })} /></label>
              {errors.email && <span className="field-error">{errors.email.message}</span>}
              <label>Phone<input type="tel" autoComplete="tel" {...register('phone', { required: 'Enter a phone number.', maxLength: 40 })} /></label>
              {errors.phone && <span className="field-error">{errors.phone.message}</span>}
              <label>Street address<input autoComplete="street-address" {...register('address', { required: 'Enter a delivery address.', maxLength: 240 })} /></label>
              {errors.address && <span className="field-error">{errors.address.message}</span>}
              <div className="checkout-form__row">
                <label>City<input autoComplete="address-level2" {...register('city', { required: 'Enter a city.', maxLength: 100 })} /></label>
                <label>Postal code<input autoComplete="postal-code" {...register('postalCode', { required: 'Enter a postal code.', maxLength: 30 })} /></label>
              </div>
              {(errors.city || errors.postalCode) && <span className="field-error">Enter your city and postal code.</span>}
              <label>Country<input autoComplete="country-name" {...register('country', { required: 'Enter a country.', maxLength: 80 })} /></label>
              <h3>Payment method</h3>
              <div className="payment-methods">
                {(['paystack', 'stripe', 'bank_transfer'] as const).map((method) => (
                  <label className="payment-method" key={method}>
                    <input type="radio" value={method} disabled={!methodAvailable(method)} {...register('method', { required: 'Choose a payment method.' })} />
                    <span><strong>{methodLabels[method]}</strong>{!methodAvailable(method) && <small>Not configured</small>}</span>
                  </label>
                ))}
              </div>
              {!config && <p className="checkout-note">Checking NGN pricing and payment availability…</p>}
              {config && !Object.values(config.methods).some(Boolean) && <p className="checkout-note">Payment methods are not configured yet. Add provider keys or bank details in the backend environment to enable checkout.</p>}
              <button className="button button--dark button--wide" type="submit" disabled={submitting || !config?.fxRate || !Object.values(config.methods).some(Boolean)}>
                {submitting ? 'Preparing secure checkout…' : 'Continue to payment'}
              </button>
            </form>
          )}
          <div className="summary-assurance"><Icon name="shield" /><span>Card details are handled by your selected payment provider.</span></div>
        </aside>
      </div>
    </section>
  )
}
