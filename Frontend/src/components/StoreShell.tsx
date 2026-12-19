import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useStore } from '../store/useStore'
import { useTheme } from '../theme/useTheme'
import { Icon } from './Icon'
import { usePricing } from '../pricing/usePricing'
import { useAuth } from '../auth/useAuth'

const categories = ['Home & living', 'Bags & travel', 'Tech & accessories', 'Wellness']

export function StoreShell() {
  const { cartCount, savedIds } = useStore()
  const { theme, toggleTheme } = useTheme()
  const { config } = usePricing()
  const { user, signOut } = useAuth()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const returnLocation = `${location.pathname}${location.search}`
  const logoUrl = theme === 'dark'
    ? 'https://res.cloudinary.com/tjmnkfwb/image/upload/v1797587691/site-image1.png'
    : 'https://res.cloudinary.com/tjmnkfwb/image/upload/v1797588037/site-image2.png'

  return (
    <>
      <div className="site-chrome">
        <div className="announcement">
          <span>Curated finds · catalog availability may change</span>
          <span className="announcement__divider" aria-hidden="true" />
          <span>{config?.fxRate ? 'Prices shown in NGN' : 'NGN pricing temporarily unavailable'}</span>
        </div>
        <header className="site-header">
          <button className="icon-button mobile-menu-trigger" type="button" aria-label="Toggle navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
            <Icon name={menuOpen ? 'close' : 'menu'} />
          </button>
          <Link className="wordmark" to="/" aria-label="Jojo Global Mart home"><img src={logoUrl} alt="Jojo Global Mart" /></Link>
          <nav className={`main-nav${menuOpen ? ' is-open' : ''}`} aria-label="Main navigation">
            <NavLink to="/" end onClick={() => setMenuOpen(false)}>Discover</NavLink>
            {categories.map((category) => (
              <NavLink key={category} to={`/?category=${encodeURIComponent(category)}`} onClick={() => setMenuOpen(false)}>
                {category}
              </NavLink>
            ))}
            <div className="main-nav__account">
              {user ? (
                <>
                  <span>Signed in as {user.userName}</span>
                  {user.role === 'admin' && <Link to="/admin" onClick={() => setMenuOpen(false)}>Admin dashboard</Link>}
                  <button type="button" onClick={() => { signOut(); setMenuOpen(false) }}>Sign out</button>
                </>
              ) : (
                <>
                  <Link to="/sign-in" state={{ from: returnLocation }} onClick={() => setMenuOpen(false)}>Sign in</Link>
                  <Link to="/sign-up" state={{ from: returnLocation }} onClick={() => setMenuOpen(false)}>Create account</Link>
                </>
              )}
            </div>
          </nav>
          <div className="header-actions">
            <div className="account-actions">
              {user ? (
                <>
                  {user.role === 'admin' && <Link className="account-actions__admin" to="/admin">Admin</Link>}
                  <span className="account-actions__name" title={user.email}>{user.userName}</span>
                  <button type="button" onClick={signOut}>Sign out</button>
                </>
              ) : (
                <>
                  <Link to="/sign-in" state={{ from: returnLocation }}>Sign in</Link>
                  <Link className="account-actions__signup" to="/sign-up" state={{ from: returnLocation }}>Sign up</Link>
                </>
              )}
            </div>
            <button className="icon-button theme-toggle" type="button" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} aria-pressed={theme === 'dark'} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
            </button>
            <Link className="icon-button" to="/saved" aria-label={`Saved items, ${savedIds.length} items`}>
              <Icon name="heart" />
              {savedIds.length > 0 && <span className="icon-count">{savedIds.length}</span>}
            </Link>
            <Link className="icon-button" to="/cart" aria-label={`Shopping bag, ${cartCount} items`}>
              <Icon name="bag" />
              <span className="icon-count">{cartCount}</span>
            </Link>
          </div>
        </header>
      </div>
      <main className="store-main">
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="footer-main">
          <div className="footer-brand">
            <Link className="wordmark wordmark--footer" to="/" aria-label="Jojo Global Mart home"><img src={logoUrl} alt="Jojo Global Mart" /></Link>
            <p>Everyday objects, chosen with care. Make a little room for the things that make life feel good.</p>
          </div>
          <div className="footer-links">
            <div><p className="footer-heading">Explore</p><Link to="/">New & notable</Link><Link to="/?category=Home%20%26%20living">Home & living</Link><Link to="/?category=Bags%20%26%20travel">Bags & travel</Link></div>
            <div><p className="footer-heading">Store information</p><span>Customer support</span><span>Shipping & returns</span><span>Payments & orders</span></div>
          </div>
          <div className="footer-note"><Icon name="shield" /><span>Secure provider checkout<br />with verified payment status.</span></div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Jojo Global Mart</span>
          <span>{config?.fxRate ? 'Prices shown in NGN' : 'Prices shown in USD while NGN pricing is unavailable'}</span>
          <span>Catalog data is provided for preview</span>
        </div>
      </footer>
    </>
  )
}
