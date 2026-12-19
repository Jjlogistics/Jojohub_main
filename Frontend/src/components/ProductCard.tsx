import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { useStore } from '../store/useStore'
import type { Product } from '../types'
import { Icon } from './Icon'
import { usePricing } from '../pricing/usePricing'

export function ProductCard({ product, index = 0 }: { product: Product; index?: number }) {
  const { addToCart, toggleSaved, isSaved } = useStore()
  const saved = isSaved(product.id)
  const reduceMotion = useReducedMotion()
  const { formatPrice } = usePricing()
  const [added, setAdded] = useState(false)

  return (
    <motion.article
      className="product-card"
      initial={reduceMotion ? false : { opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.18 }}
      whileHover={reduceMotion ? undefined : { y: -6, scale: 1.012 }}
      transition={{ duration: reduceMotion ? 0 : 0.4, delay: reduceMotion ? 0 : (index % 4) * 0.055, ease: 'easeOut' }}
    >
      <div className="product-card__image-wrap">
        <Link className="product-card__image-link" to={`/product/${product.slug}`} aria-label={`View ${product.name}`}>
          <img className="product-card__image" src={product.image} alt={product.name} loading="lazy" />
        </Link>
        {product.badge && <span className="product-card__badge">{product.badge}</span>}
        <button
          className={`icon-button product-card__favorite${saved ? ' is-saved' : ''}`}
          type="button"
          aria-label={saved ? `Remove ${product.name} from saved items` : `Save ${product.name}`}
          aria-pressed={saved}
          onClick={() => toggleSaved(product.id)}
        >
          <Icon name="heart" />
        </button>
        <div className="product-card__cart-overlay">
          <button
            className="button button--dark product-card__add"
            type="button"
            disabled={!product.inStock}
            aria-label={`${added ? 'Added' : 'Add'} ${product.name} to your bag`}
            onClick={() => {
              addToCart(product)
              setAdded(true)
            }}
          >
            <Icon name={added ? 'check' : 'bag'} />
            {!product.inStock ? 'Out of stock' : added ? 'Added to bag' : 'Add to bag'}
          </button>
        </div>
      </div>
      <div className="product-card__details">
        <p className="eyebrow">{product.category}</p>
        <Link className="product-card__name" to={`/product/${product.slug}`}>{product.name}</Link>
        <div className="product-card__meta">
          <div className="product-card__price">
            <span>{formatPrice(product.price)}</span>
            {product.compareAtPrice > product.price && <del>{formatPrice(product.compareAtPrice)}</del>}
          </div>
          {product.rating > 0 && <span className="rating"><Icon name="star" /> {product.rating.toFixed(1)} {product.reviewCount > 0 && <span>({product.reviewCount})</span>}</span>}
        </div>
      </div>
    </motion.article>
  )
}

export function ProductGrid({ products }: { products: Product[] }) {
  return (
    <div className="product-grid">
      {products.map((product, index) => <ProductCard key={product.id} product={product} index={index} />)}
    </div>
  )
}
