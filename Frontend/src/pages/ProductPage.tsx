import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Link, useParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { getProduct } from '../lib/catalog'
import { useStore } from '../store/useStore'
import type { Product } from '../types'
import { usePricing } from '../pricing/usePricing'

export function ProductPage() {
  const reduceMotion = useReducedMotion()
  const { slug = '' } = useParams()
  const [result, setResult] = useState<{ slug: string; product: Product | null; error: string }>({ slug: '', product: null, error: '' })
  const product = result.slug === slug ? result.product : null
  const loading = result.slug !== slug
  const error = loading ? '' : result.error
  const [selectedColor, setSelectedColor] = useState('')
  const [added, setAdded] = useState(false)
  const { addToCart, toggleSaved, isSaved } = useStore()
  const { formatPrice } = usePricing()

  useEffect(() => {
    const controller = new AbortController()
    getProduct(slug, controller.signal)
      .then((result) => {
        setResult({ slug, product: result, error: '' })
        setSelectedColor(result.colors[0] || '')
        setAdded(false)
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setResult({ slug, product: null, error: cause instanceof Error ? cause.message : 'Unable to load this product.' })
        }
      })
    return () => controller.abort()
  }, [slug])

  if (loading) return <div className="loading-state product-loading" role="status">Finding your good thing…</div>
  if (error || !product) {
    return <section className="empty-state page-empty" role="alert"><p className="eyebrow">A little detour</p><h1>{error || 'That find is no longer here.'}</h1><Link className="button button--dark" to="/">Back to the shop</Link></section>
  }

  const saved = isSaved(product.id)

  return (
    <motion.section
      className="product-detail content-width"
      initial={reduceMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.35, ease: 'easeOut' }}
    >
      <nav className="breadcrumbs" aria-label="Breadcrumb"><Link to="/">Discover</Link><span>/</span><Link to={`/?category=${encodeURIComponent(product.category)}`}>{product.category}</Link><span>/</span><span aria-current="page">{product.name}</span></nav>
      <div className="product-detail__layout">
        <div className="product-detail__visual"><img src={product.image} alt={product.name} /><span className="product-detail__image-note">A LITTLE MORE CONSIDERED</span></div>
        <div className="product-detail__info">
          <p className="eyebrow">{product.category}{product.badge ? ` · ${product.badge}` : ''}</p>
          <h1>{product.name}</h1>
          {product.rating > 0 && <div className="detail-rating"><span className="rating"><Icon name="star" /> {product.rating.toFixed(1)}</span>{product.reviewCount > 0 && <span>{product.reviewCount} reviews</span>}</div>}
          <div className="detail-price"><strong>{formatPrice(product.price)}</strong>{product.compareAtPrice > product.price && <del>{formatPrice(product.compareAtPrice)}</del>}<span className="detail-price__save">A lovely find</span></div>
          <p className="product-detail__description">{product.description}</p>
          {product.colors.length > 0 && <fieldset className="color-options"><legend>Color <strong>{selectedColor}</strong></legend><div>{product.colors.map((color, index) => <button key={color} type="button" className={`color-option${selectedColor === color ? ' is-selected' : ''}`} onClick={() => setSelectedColor(color)} aria-pressed={selectedColor === color}><span className={`color-swatch color-swatch--${index % 4}`} />{color}</button>)}</div></fieldset>}
          <div className="detail-actions"><button className="button button--dark button--wide" type="button" disabled={!product.inStock} onClick={() => { addToCart(product, 1, selectedColor); setAdded(true) }}>{!product.inStock ? 'Currently unavailable' : added ? <><Icon name="check" /> Added to your bag</> : <>Add to bag <Icon name="bag" /></>}</button><button className={`icon-button detail-save${saved ? ' is-saved' : ''}`} type="button" aria-label={saved ? 'Remove from saved items' : 'Save item'} aria-pressed={saved} onClick={() => toggleSaved(product.id)}><Icon name="heart" /></button></div>
          {added && <p className="added-note" role="status">A good choice. <Link to="/cart">View your bag</Link></p>}
          <div className="product-assurances"><div><Icon name="truck" /><span><strong>Delivery details</strong><small>Shipping charges and delivery times are not configured yet.</small></span></div><div><Icon name="shield" /><span><strong>Secure payment</strong><small>Card payments are handled by the selected payment provider.</small></span></div></div>
          <details className="detail-disclosure"><summary>A note on shipping & returns</summary><p>Shipping, duties, taxes, and return terms are not yet configured. They are not included in the item subtotal.</p></details>
          <p className="provider-disclaimer">{product.provider === 'aliexpress' ? 'Live AliExpress catalog · availability and supplier prices may change.' : product.provider === 'managed' ? 'Store-managed product listing.' : 'Catalog preview · supplier feed not connected'}</p>
        </div>
      </div>
    </motion.section>
  )
}
