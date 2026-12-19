import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ProductGrid } from '../components/ProductCard'
import { getCatalog } from '../lib/catalog'
import { useStore } from '../store/useStore'
import type { Product } from '../types'

export function SavedPage() {
  const { savedIds } = useStore()
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    getCatalog(new URLSearchParams(), controller.signal)
      .then((response) => setProducts(response.data.filter((product) => savedIds.includes(product.id))))
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to load saved items.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [savedIds])

  return (
    <section className="saved-page content-width">
      <div className="section-heading"><div><p className="eyebrow">For another day</p><h1>Your saved finds<span>.</span></h1><p className="section-subtitle">Keep the things you love close by.</p></div></div>
      {loading && <div className="loading-state" role="status">Gathering your saved finds…</div>}
      {!loading && error && <p className="error-state" role="alert">{error}</p>}
      {!loading && !error && products.length > 0 && <ProductGrid products={products} />}
      {!loading && !error && products.length === 0 && <div className="empty-state"><p className="eyebrow">A little inspiration</p><h2>Nothing saved just yet.</h2><p>Tap the heart on anything you’d like to come back to.</p><Link className="button button--dark" to="/">Find a good thing <span aria-hidden="true">→</span></Link></div>}
    </section>
  )
}
