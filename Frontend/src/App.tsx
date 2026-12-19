import { lazy, Suspense } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { StoreShell } from './components/StoreShell'
import { StoreProvider } from './store/StoreProvider'
import { HomePage } from './pages/HomePage'
import { ProductPage } from './pages/ProductPage'
import { CartPage } from './pages/CartPage'
import { SavedPage } from './pages/SavedPage'
import { ThemeProvider } from './theme/ThemeProvider'
import { PricingProvider } from './pricing/PricingProvider'
import { CheckoutReturnPage } from './pages/CheckoutReturnPage'
import { AuthProvider } from './auth/AuthProvider'
import { SignInPage } from './pages/SignInPage'
import { SignUpPage } from './pages/SignUpPage'
import { VerifyEmailPage } from './pages/VerifyEmailPage'

const AdminPage = lazy(() => import('./pages/AdminPage').then(({ AdminPage }) => ({ default: AdminPage })))

function NotFound() {
  return (
    <section className="empty-state page-empty">
      <p className="eyebrow">That page wandered off</p>
      <h1>We can help you find your way.</h1>
      <Link className="button button--dark" to="/">Back to the shop</Link>
    </section>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <StoreProvider>
        <PricingProvider>
          <BrowserRouter>
            <AuthProvider>
              <Routes>
                <Route element={<StoreShell />}>
                  <Route index element={<HomePage />} />
                  <Route path="product/:slug" element={<ProductPage />} />
                  <Route path="cart" element={<CartPage />} />
                  <Route path="saved" element={<SavedPage />} />
                  <Route path="checkout/return" element={<CheckoutReturnPage />} />
                  <Route path="sign-in" element={<SignInPage />} />
                  <Route path="sign-up" element={<SignUpPage />} />
                  <Route path="verify-email/:token" element={<VerifyEmailPage />} />
                  <Route path="*" element={<NotFound />} />
                </Route>
                <Route path="/admin/*" element={<Suspense fallback={<div className="loading-state" role="status">Opening store administration…</div>}><AdminPage /></Suspense>} />
              </Routes>
            </AuthProvider>
          </BrowserRouter>
        </PricingProvider>
      </StoreProvider>
    </ThemeProvider>
  )
}
