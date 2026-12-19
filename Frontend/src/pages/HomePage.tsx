import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useForm } from 'react-hook-form'
import { Link, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { ProductGrid } from '../components/ProductCard'
import { getCatalog } from '../lib/catalog'
import type { Product } from '../types'

interface SearchFields {
  search: string
}

const categoryTiles = [
  { title: 'Home & living', subtitle: 'Make your space feel like you', image: 'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=960&q=85' },
  { title: 'Bags & travel', subtitle: 'A little further, a little lighter', image: 'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=960&q=85' },
  { title: 'Tech & accessories', subtitle: 'Good design meets daily life', image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=960&q=85' },
  { title: 'Wellness', subtitle: 'Small rituals, better days', image: 'https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=960&q=85' },
]
const heroSlides = [
  { image: 'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1400&q=90', alt: 'Warm, thoughtfully styled living room with natural textures', caption: 'THE SLOW LIVING EDIT' },
  { image: 'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=1400&q=90', alt: 'Everyday bag styled against a neutral background', caption: 'MADE FOR THE EVERYDAY' },
  { image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1400&q=90', alt: 'Modern headphones in a bright studio setting', caption: 'A LITTLE MORE YOU' },
  { image: 'https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=1400&q=90', alt: 'Reusable water bottle for daily rituals', caption: 'SMALL RITUALS, BETTER DAYS' },
]
const MotionLink = motion.create(Link)

export function HomePage() {
  const reduceMotion = useReducedMotion()
  const [activeHeroSlide, setActiveHeroSlide] = useState(0)
  const [heroPaused, setHeroPaused] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()
  const category = searchParams.get('category') || ''
  const initialSearch = searchParams.get('q') || ''
  const [sort, setSort] = useState('featured')
  const [retryKey, setRetryKey] = useState(0)
  const queryString = searchParams.toString()
  const requestKey = `${queryString}|${sort}`
  const [catalog, setCatalog] = useState<{ key: string; products: Product[]; categories: string[]; provider: 'sample' | 'aliexpress' | 'mixed' | 'managed'; error: string }>({
    key: '',
    products: [],
    categories: [],
    provider: 'sample',
    error: '',
  })
  const { register, handleSubmit } = useForm<SearchFields>({ defaultValues: { search: initialSearch } })
  const products = catalog.key === requestKey ? catalog.products : []
  const categories = catalog.categories
  const provider = catalog.provider
  const loading = catalog.key !== requestKey
  const error = loading ? '' : catalog.error
  const visibleCategory = category

  useEffect(() => {
    const controller = new AbortController()
    const query = new URLSearchParams(queryString)
    if (sort !== 'featured') query.set('sort', sort)

    getCatalog(query, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) {
          setCatalog({
            key: requestKey,
            products: response.data,
            categories: response.meta.categories,
            provider: response.meta.provider,
            error: '',
          })
        }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setCatalog((current) => ({
            ...current,
            key: requestKey,
            error: cause instanceof Error ? cause.message : 'Unable to load products.',
          }))
        }
      })

    return () => controller.abort()
  }, [queryString, requestKey, retryKey, sort])

  useEffect(() => {
    if (reduceMotion || heroPaused) return
    const interval = window.setInterval(() => {
      setActiveHeroSlide((current) => (current + 1) % heroSlides.length)
    }, 6000)
    return () => window.clearInterval(interval)
  }, [heroPaused, reduceMotion])

  const submitSearch = handleSubmit(({ search }) => {
    const next = new URLSearchParams(searchParams)
    if (search.trim()) next.set('q', search.trim())
    else next.delete('q')
    setSearchParams(next)
  })

  return (
    <>
      <motion.section className="hero" initial={reduceMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.5, ease: 'easeOut' }}>
        <div className="hero__copy">
          <p className="eyebrow"><span className="eyebrow-mark" /> Good things, found</p>
          <h1>Make room for<br /><em>everyday wonder.</em></h1>
          <p className="hero__text">Thoughtful objects for slower mornings, lighter travels and all the little moments in between.</p>
          <div className="hero__actions">
            <a className="button button--dark" href="#shop">Explore the collection <Icon name="arrow" /></a>
            <span className="hero__aside">A little more considered.<br />A lot more you.</span>
          </div>
          <div className="hero__proof"><span className="hero__proof-icon"><Icon name="check" /></span><p><strong>Thoughtfully curated.</strong><br />A simple edit for everyday living.</p></div>
        </div>
        <div className="hero__visual" role="region" aria-label="Featured collection images" aria-roledescription="carousel">
          <AnimatePresence initial={false}>
            <motion.img
              key={heroSlides[activeHeroSlide].image}
              src={heroSlides[activeHeroSlide].image}
              alt={heroSlides[activeHeroSlide].alt}
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.7, ease: 'easeInOut' }}
            />
          </AnimatePresence>
          <div className="hero__slide-controls" aria-label="Slideshow controls">
            {heroSlides.map((slide, index) => (
              <button
                className={`hero__slide-dot${activeHeroSlide === index ? ' is-active' : ''}`}
                key={slide.caption}
                type="button"
                aria-label={`Show slide ${index + 1}: ${slide.caption}`}
                aria-pressed={activeHeroSlide === index}
                onClick={() => setActiveHeroSlide(index)}
              >
                <span />
              </button>
            ))}
            {!reduceMotion && (
              <button
                className="hero__slide-toggle"
                type="button"
                aria-label={heroPaused ? 'Resume slideshow' : 'Pause slideshow'}
                aria-pressed={heroPaused}
                onClick={() => setHeroPaused((paused) => !paused)}
              >
                {heroPaused ? 'Play' : 'Pause'}
              </button>
            )}
          </div>
          <div className="hero__image-caption">
            <span>{heroSlides[activeHeroSlide].caption}</span>
            <span>{String(activeHeroSlide + 1).padStart(2, '0')} — {String(heroSlides.length).padStart(2, '0')}</span>
          </div>
          <div className="hero__floating-note"><span className="floating-note__icon"><Icon name="star" /></span><span><strong>Found for your everyday</strong><small>Little details, lasting joy.</small></span></div>
        </div>
      </motion.section>

      <motion.section
        className="category-section content-width"
        aria-labelledby="category-title"
        initial={reduceMotion ? false : { opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.12 }}
        transition={{ duration: reduceMotion ? 0 : 0.45, ease: 'easeOut' }}
      >
        <div className="section-heading section-heading--compact">
          <div><p className="eyebrow">A good place to start</p><h2 id="category-title">Find your kind of good.</h2></div>
          <Link className="text-link" to="#shop">Shop all <Icon name="arrow" /></Link>
        </div>
        <div className="category-grid">
          {categoryTiles.map((tile, index) => (
            <MotionLink
              className="category-tile"
              key={tile.title}
              to={`/?category=${encodeURIComponent(tile.title)}`}
              initial={reduceMotion ? false : { opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              whileHover={reduceMotion ? undefined : { y: -4, scale: 1.01 }}
              viewport={{ once: true, amount: 0.18 }}
              transition={{ duration: reduceMotion ? 0 : 0.38, delay: reduceMotion ? 0 : index * 0.06, ease: 'easeOut' }}
            >
              <img src={tile.image} alt="" loading="lazy" />
              <span className="category-tile__number">0{index + 1}</span>
              <span className="category-tile__copy"><strong>{tile.title}</strong><small>{tile.subtitle}</small></span>
              <span className="category-tile__arrow"><Icon name="arrow" /></span>
            </MotionLink>
          ))}
        </div>
      </motion.section>

      <motion.section
        className="shop-section"
        id="shop"
        initial={reduceMotion ? false : { opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.05 }}
        transition={{ duration: reduceMotion ? 0 : 0.45, ease: 'easeOut' }}
      >
        <div className="content-width">
          <div className="section-heading shop-heading">
            <div><p className="eyebrow">The good stuff</p><h2>{visibleCategory || 'A little of everything.'}</h2><p className="section-subtitle">Useful things, beautiful details, and pieces that feel right at home.</p></div>
            <form className="catalog-search" onSubmit={submitSearch} role="search">
              <Icon name="search" />
              <input aria-label="Search products" placeholder="Find something lovely..." {...register('search')} />
              <button type="submit">Search</button>
            </form>
          </div>
          <div className="catalog-toolbar">
            <div className="category-filters" aria-label="Filter by category">
              <Link className={!visibleCategory ? 'filter-chip is-active' : 'filter-chip'} to="/">All finds</Link>
              {categories.map((item) => (
                <Link className={visibleCategory === item ? 'filter-chip is-active' : 'filter-chip'} key={item} to={`/?category=${encodeURIComponent(item)}`}>{item}</Link>
              ))}
            </div>
            <label className="sort-control">Sort by <select aria-label="Sort products" value={sort} onChange={(event) => setSort(event.target.value)}><option value="featured">Featured</option><option value="rating">Top rated</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option></select></label>
          </div>
          <p className="catalog-note"><span className={`status-dot${provider === 'aliexpress' || provider === 'mixed' ? ' status-dot--live' : ''}`} />{provider === 'aliexpress' ? 'Live supplier catalog' : provider === 'mixed' ? 'Live supplier catalog · store-managed listings' : provider === 'managed' ? 'Store-managed catalog' : 'Catalog preview · supplier feed not connected'}</p>
          {loading && <div className="loading-state" role="status">Finding the good stuff…</div>}
          {!loading && error && <div className="error-state" role="alert"><p>{error}</p>          <button className="text-link" onClick={() => setRetryKey((current) => current + 1)}>Try again</button></div>}
          {!loading && !error && products.length === 0 && <div className="empty-state"><p className="eyebrow">Nothing here yet</p><h3>We couldn’t find that one.</h3><p>Try another search or explore all of our finds.</p><Link className="button button--dark" to="/">Browse everything</Link></div>}
          {!loading && !error && products.length > 0 && <ProductGrid products={products} />}
          {!loading && !error && <div className="catalog-bottom"><span>Showing {products.length} considered finds</span><span>Chosen with care, always.</span></div>}
        </div>
      </motion.section>

      <motion.section
        className="promise-band content-width"
        initial={reduceMotion ? false : { opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.18 }}
        transition={{ duration: reduceMotion ? 0 : 0.45, ease: 'easeOut' }}
      >
        <div className="promise-intro"><p className="eyebrow">The Jojo Global Mart point of view</p><h2>Less noise.<br /><em>More meaning.</em></h2></div>
        <div className="promise-item"><span className="promise-icon"><Icon name="check" /></span><h3>Found with intention</h3><p>We look for pieces that earn their place in your home and your everyday.</p></div>
        <div className="promise-item"><span className="promise-icon"><Icon name="truck" /></span><h3>Made for everyday</h3><p>Explore a considered edit of useful, design-minded finds.</p></div>
        <div className="promise-item"><span className="promise-icon"><Icon name="return" /></span><h3>A work in progress</h3><p>Supplier fulfillment and customer support will follow verified service setup.</p></div>
      </motion.section>
    </>
  )
}
