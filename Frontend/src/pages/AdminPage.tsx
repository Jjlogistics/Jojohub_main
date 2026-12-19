import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { apiBase } from '../lib/api'

type AdminSection = 'overview' | 'products' | 'orders' | 'users'

interface AdminUser {
  _id: string
  userName: string
  email: string
  role: 'admin' | 'user'
  isVerified: boolean
  createdAt: string
}

interface AdminProduct {
  id: string
  recordId: string
  source: 'local' | 'aliexpress'
  sourceProductId: string
  slug: string
  name: string
  category: string
  description: string
  priceUsd: number
  compareAtPriceUsd: number
  rating: number
  reviewCount: number
  badge: string
  image: string
  colors: string[]
  inStock: boolean
  isActive: boolean
}

interface AdminOrder {
  _id: string
  reference: string
  customer: { name: string; email: string; phone: string }
  items: Array<{ name: string; quantity: number }>
  amountMinor: number
  currency: string
  paymentMethod: 'paystack' | 'stripe' | 'bank_transfer'
  paymentStatus: 'pending' | 'paid' | 'failed' | 'refunded'
  status: 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled'
  createdAt: string
}

interface AdminOverview {
  products: number
  activeProducts: number
  orders: number
  users: number
  pendingPayments: number
  paidRevenueMinor: number
}

interface ProductForm {
  slug: string
  name: string
  category: string
  description: string
  priceUsd: number
  compareAtPriceUsd: number
  rating: number
  reviewCount: number
  badge: string
  image: string
  colors: string
  inStock: boolean
  isActive: boolean
}

interface Envelope<T> {
  data: T
  token?: string
  message?: string
  status?: string
}

const TOKEN_KEY = 'morrow-admin-token'
const adminApi = async <T,>(path: string, token: string, options: RequestInit = {}) => {
  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  })
  const result = await response.json() as Envelope<T>
  if (!response.ok) throw new Error(result.message || 'This admin request could not be completed.')
  return result
}

const loginRequest = async (email: string, password: string) => {
  const response = await fetch(`${apiBase}/user/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const result = await response.json() as { token?: string; data?: AdminUser; message?: string }
  if (!response.ok) throw new Error(result.message || 'Unable to sign in.')
  if (!result.token || !result.data) throw new Error('The server returned an invalid sign-in response.')
  if (result.data.role !== 'admin') throw new Error('This account does not have administrator access.')
  return { token: result.token, user: result.data }
}

const blankProduct: ProductForm = {
  slug: '',
  name: '',
  category: '',
  description: '',
  priceUsd: 0,
  compareAtPriceUsd: 0,
  rating: 0,
  reviewCount: 0,
  badge: '',
  image: '',
  colors: '',
  inStock: true,
  isActive: true,
}

const formatNgn = (minor: number) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' }).format(minor / 100)

export function AdminPage() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '')
  const [section, setSection] = useState<AdminSection>('overview')
  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [products, setProducts] = useState<AdminProduct[]>([])
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [users, setUsers] = useState<AdminUser[]>([])
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showProductForm, setShowProductForm] = useState(false)
  const [editingProduct, setEditingProduct] = useState<AdminProduct | null>(null)
  const [importId, setImportId] = useState('')
  const { register: registerLogin, handleSubmit: handleLogin, formState: { errors: loginErrors } } = useForm<{ email: string; password: string }>()
  const { register: registerProduct, handleSubmit: handleProductSubmit, reset: resetProduct, formState: { errors: productErrors } } = useForm<ProductForm>({ defaultValues: blankProduct })

  const loadOverview = async (accessToken: string) => {
    const result = await adminApi<AdminOverview>('/admin/overview', accessToken)
    setOverview(result.data)
  }

  const loadSection = async (name: AdminSection, accessToken: string) => {
    setError('')
    if (name === 'products') setProducts((await adminApi<AdminProduct[]>('/admin/products', accessToken)).data)
    if (name === 'orders') setOrders((await adminApi<AdminOrder[]>('/admin/orders', accessToken)).data)
    if (name === 'users') setUsers((await adminApi<AdminUser[]>('/admin/users', accessToken)).data)
  }

  useEffect(() => {
    if (!token) return
    let active = true
    Promise.all([
      adminApi<AdminOverview>('/admin/overview', token),
      section === 'products' ? adminApi<AdminProduct[]>('/admin/products', token) : Promise.resolve(null),
      section === 'orders' ? adminApi<AdminOrder[]>('/admin/orders', token) : Promise.resolve(null),
      section === 'users' ? adminApi<AdminUser[]>('/admin/users', token) : Promise.resolve(null),
    ]).then(([overviewResult, productResult, orderResult, userResult]) => {
      if (!active) return
      setOverview(overviewResult.data)
      if (productResult) setProducts(productResult.data)
      if (orderResult) setOrders(orderResult.data)
      if (userResult) setUsers(userResult.data)
    }).catch((cause: unknown) => {
      if (!active) return
      if (cause instanceof Error && /authorization|expired|admin/i.test(cause.message)) {
        sessionStorage.removeItem(TOKEN_KEY)
        setToken('')
      }
      setError(cause instanceof Error ? cause.message : 'Unable to load admin data.')
    })
    return () => { active = false }
  }, [token, section])

  useEffect(() => {
    if (!showProductForm) return
    resetProduct(editingProduct ? {
      ...editingProduct,
      colors: editingProduct.colors.join(', '),
    } : blankProduct)
  }, [editingProduct, resetProduct, showProductForm])

  const signIn = async (values: { email: string; password: string }) => {
    setBusy(true)
    setError('')
    try {
      const result = await loginRequest(values.email, values.password)
      sessionStorage.setItem(TOKEN_KEY, result.token)
      setToken(result.token)
      setSection('overview')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to sign in.')
    } finally {
      setBusy(false)
    }
  }

  const selectSection = async (name: AdminSection) => {
    setSection(name)
    setNotice('')
    setError('')
    try {
      await loadSection(name, token)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load this section.')
    }
  }

  const saveProduct = async (values: ProductForm) => {
    setBusy(true)
    setError('')
    try {
      const payload = {
        ...values,
        colors: values.colors.split(',').map((color) => color.trim()).filter(Boolean),
      }
      const result = await adminApi<AdminProduct>(
        editingProduct ? `/admin/products/${editingProduct.recordId}` : '/admin/products',
        token,
        { method: editingProduct ? 'PATCH' : 'POST', body: JSON.stringify(payload) },
      )
      setProducts((current) => editingProduct
        ? current.map((product) => product.recordId === result.data.recordId ? result.data : product)
        : [result.data, ...current])
      setShowProductForm(false)
      setEditingProduct(null)
      setNotice(editingProduct ? 'Product changes saved.' : 'Product created.')
      await loadOverview(token)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save product.')
    } finally {
      setBusy(false)
    }
  }

  const importProduct = async (event: import('react').FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await adminApi<AdminProduct>('/admin/products/import', token, {
        method: 'POST',
        body: JSON.stringify({ sourceProductId: importId }),
      })
      setProducts((current) => [result.data, ...current.filter((product) => product.recordId !== result.data.recordId)])
      setImportId('')
      setNotice('AliExpress listing imported. Retail price and visibility are now managed by your store.')
      await loadOverview(token)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to import this product.')
    } finally {
      setBusy(false)
    }
  }

  const updateOrder = async (order: AdminOrder, changes: Partial<Pick<AdminOrder, 'status' | 'paymentStatus'>>) => {
    setError('')
    try {
      const result = await adminApi<AdminOrder>(`/admin/orders/${order._id}`, token, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      })
      setOrders((current) => current.map((item) => item._id === order._id ? result.data : item))
      setNotice(`Order ${order.reference} updated.`)
      await loadOverview(token)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update order.')
    }
  }

  const updateUser = async (user: AdminUser, changes: Partial<Pick<AdminUser, 'role' | 'isVerified'>>) => {
    setError('')
    try {
      const result = await adminApi<AdminUser>(`/admin/users/${user._id}`, token, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      })
      setUsers((current) => current.map((item) => item._id === user._id ? result.data : item))
      setNotice(`Account ${user.email} updated.`)
      await loadOverview(token)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update account.')
    }
  }

  const deleteProduct = async (product: AdminProduct) => {
    const action = product.source === 'aliexpress' ? 'Hide' : 'Permanently delete'
    if (!window.confirm(`${action} ${product.name}?`)) return
    try {
      await adminApi(`/admin/products/${product.recordId}`, token, { method: 'DELETE' })
      setProducts((current) => product.source === 'aliexpress'
        ? current.map((item) => item.recordId === product.recordId ? { ...item, isActive: false } : item)
        : current.filter((item) => item.recordId !== product.recordId))
      setNotice(product.source === 'aliexpress' ? 'Imported listing hidden from the storefront.' : 'Product deleted.')
      await loadOverview(token)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to delete product.')
    }
  }

  const deleteUser = async (user: AdminUser) => {
    if (!window.confirm(`Delete the account for ${user.email}? This cannot be undone.`)) return
    try {
      await adminApi(`/admin/users/${user._id}`, token, { method: 'DELETE' })
      setUsers((current) => current.filter((item) => item._id !== user._id))
      setNotice('User deleted.')
      await loadOverview(token)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to delete user.')
    }
  }

  const signOut = () => {
    sessionStorage.removeItem(TOKEN_KEY)
    sessionStorage.removeItem('morrow-access-token')
    setToken('')
    setOverview(null)
    setSection('overview')
    window.location.assign('/')
  }

  if (!token) {
    return (
      <main className="admin-login">
        <Link className="wordmark" to="/">Jojo Global Mart</Link>
        <section className="admin-login__card">
          <p className="eyebrow">Jojo Global Mart · Administration</p>
          <h1>Welcome back.</h1>
          <p>Sign in with an administrator account to manage the store.</p>
          {error && <p className="error-state" role="alert">{error}</p>}
          <form onSubmit={handleLogin(signIn)}>
            <label>Email<input type="email" autoComplete="username" {...registerLogin('email', { required: 'Enter your email.' })} /></label>
            {loginErrors.email && <span className="field-error">{loginErrors.email.message}</span>}
            <label>Password<input type="password" autoComplete="current-password" {...registerLogin('password', { required: 'Enter your password.' })} /></label>
            {loginErrors.password && <span className="field-error">{loginErrors.password.message}</span>}
            <button className="button button--dark button--wide" disabled={busy}>{busy ? 'Signing in…' : 'Sign in securely'}</button>
          </form>
          <Link className="text-link" to="/">Return to the storefront</Link>
        </section>
      </main>
    )
  }

  return (
    <main className="admin-app">
      <aside className="admin-sidebar">
        <Link className="wordmark" to="/">Jojo Global Mart</Link>
        <p className="admin-sidebar__label">Store management</p>
        <nav aria-label="Admin sections">
          {(['overview', 'products', 'orders', 'users'] as const).map((name) => (
            <button key={name} className={section === name ? 'is-active' : ''} onClick={() => selectSection(name)}>
              {name === 'overview' ? 'Overview' : name[0].toUpperCase() + name.slice(1)}
            </button>
          ))}
        </nav>
        <button className="admin-signout" onClick={signOut}>Sign out</button>
      </aside>
      <section className="admin-main">
        <header className="admin-topbar"><div><p className="eyebrow">Jojo Global Mart</p><h1>{section === 'overview' ? 'Store overview' : section[0].toUpperCase() + section.slice(1)}</h1></div><Link className="text-link" to="/">View storefront ↗</Link></header>
        {error && <p className="error-state admin-message" role="alert">{error}</p>}
        {notice && <p className="admin-success" role="status">{notice}</p>}

        {section === 'overview' && overview && (
          <div className="admin-stats">
            <article><span>Managed products</span><strong>{overview.products}</strong><small>{overview.activeProducts} visible in store</small></article>
            <article><span>Total orders</span><strong>{overview.orders}</strong><small>{overview.pendingPayments} awaiting payment</small></article>
            <article><span>Customers</span><strong>{overview.users}</strong><small>Registered accounts</small></article>
            <article><span>Confirmed revenue</span><strong>{formatNgn(overview.paidRevenueMinor)}</strong><small>Paid orders only</small></article>
            <button className="button button--dark" onClick={() => selectSection('orders')}>Review recent orders</button>
          </div>
        )}

        {section === 'products' && (
          <div className="admin-panel">
            <div className="admin-panel__heading"><div><p className="eyebrow">Catalog control</p><h2>Products</h2><p>AliExpress imports become store-managed snapshots; your changes never edit the supplier listing.</p></div><button className="button button--dark" onClick={() => { setEditingProduct(null); setShowProductForm(true) }}>Add product</button></div>
            <form className="admin-import" onSubmit={importProduct}>
              <label>Import AliExpress product ID<input value={importId} onChange={(event) => setImportId(event.target.value)} placeholder="Supplier product ID" inputMode="numeric" /></label>
              <button className="button" disabled={busy || !importId.trim()}>Import listing</button>
            </form>
            {showProductForm && (
              <form className="admin-product-form" onSubmit={handleProductSubmit(saveProduct)}>
                <h3>{editingProduct ? 'Edit product' : 'Create local product'}</h3>
                <div className="admin-form-grid">
                  <label>Name<input {...registerProduct('name', { required: 'Required', maxLength: 160 })} /></label>
                  <label>Slug<input {...registerProduct('slug', { required: 'Required', pattern: { value: /^[a-z0-9]+(?:-[a-z0-9]+)*$/, message: 'Use lowercase words with hyphens.' } })} /></label>
                  <label>Category<input {...registerProduct('category', { required: 'Required' })} /></label>
                  <label>Retail price (USD)<input type="number" step="0.01" min="0.01" {...registerProduct('priceUsd', { valueAsNumber: true, required: true, min: 0.01 })} /></label>
                  <label>Compare-at price (USD)<input type="number" step="0.01" min="0" {...registerProduct('compareAtPriceUsd', { valueAsNumber: true })} /></label>
                  <label>Rating<input type="number" step="0.1" min="0" max="5" {...registerProduct('rating', { valueAsNumber: true })} /></label>
                  <label>Review count<input type="number" min="0" {...registerProduct('reviewCount', { valueAsNumber: true })} /></label>
                  <label>Badge<input {...registerProduct('badge')} /></label>
                  <label className="admin-form-grid__wide">Image URL (HTTPS)<input {...registerProduct('image', { required: 'Required' })} /></label>
                  <label className="admin-form-grid__wide">Description<textarea rows={3} {...registerProduct('description', { required: 'Required', maxLength: 3000 })} /></label>
                  <label className="admin-form-grid__wide">Options, comma separated<input {...registerProduct('colors')} /></label>
                </div>
                {(productErrors.name || productErrors.slug || productErrors.category || productErrors.priceUsd || productErrors.image || productErrors.description) && <p className="field-error">Complete the required fields with valid values.</p>}
                <div className="admin-checkboxes"><label><input type="checkbox" {...registerProduct('inStock')} /> In stock</label><label><input type="checkbox" {...registerProduct('isActive')} /> Visible in storefront</label></div>
                <div className="admin-form-actions"><button className="button button--dark" disabled={busy}>{busy ? 'Saving…' : 'Save product'}</button><button type="button" className="button" onClick={() => { setShowProductForm(false); setEditingProduct(null) }}>Cancel</button></div>
              </form>
            )}
            <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Product</th><th>Retail price</th><th>Source</th><th>Visibility</th><th>Actions</th></tr></thead><tbody>
              {products.map((product) => <tr key={product.recordId}><td><strong>{product.name}</strong><small>/{product.slug}</small></td><td>${product.priceUsd.toFixed(2)}</td><td>{product.source === 'aliexpress' ? 'AliExpress' : 'Local'}</td><td>{product.isActive ? 'Published' : 'Hidden'}</td><td className="admin-row-actions"><button onClick={() => { setEditingProduct(product); setShowProductForm(true) }}>Edit</button><button onClick={() => deleteProduct(product)}>{product.source === 'aliexpress' ? 'Hide' : 'Delete'}</button></td></tr>)}
              {!products.length && <tr><td colSpan={5}>No managed products yet.</td></tr>}
            </tbody></table></div>
          </div>
        )}

        {section === 'orders' && (
          <div className="admin-panel">
            <div className="admin-panel__heading"><div><p className="eyebrow">Fulfillment & reconciliation</p><h2>Orders</h2><p>Provider payments update only after provider verification. Bank transfers require manual reconciliation.</p></div></div>
            <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Payment</th><th>Fulfillment</th><th>Update</th></tr></thead><tbody>
              {orders.map((order) => <tr key={order._id}>
                <td><strong>{order.reference}</strong><small>{new Date(order.createdAt).toLocaleString()}</small></td>
                <td>{order.customer.name}<small>{order.customer.email}</small><small>{order.items.length} line item(s)</small></td>
                <td>{formatNgn(order.amountMinor)}</td>
                <td><strong>{order.paymentStatus}</strong><small>{order.paymentMethod.replace('_', ' ')}</small>{order.paymentMethod === 'bank_transfer' && order.paymentStatus === 'pending' && <button className="admin-inline-action" onClick={() => updateOrder(order, { paymentStatus: 'paid' })}>Confirm transfer</button>}</td>
                <td><select value={order.status} onChange={(event) => updateOrder(order, { status: event.target.value as AdminOrder['status'] })}><option value="pending">Pending</option><option value="processing">Processing</option><option value="shipped">Shipped</option><option value="delivered">Delivered</option><option value="cancelled">Cancelled</option></select></td>
                <td>{order.paymentStatus === 'paid' ? 'Payment verified' : 'Awaiting payment'}</td>
              </tr>)}
              {!orders.length && <tr><td colSpan={6}>No orders yet.</td></tr>}
            </tbody></table></div>
          </div>
        )}

        {section === 'users' && (
          <div className="admin-panel">
            <div className="admin-panel__heading"><div><p className="eyebrow">Account management</p><h2>Users</h2><p>Passwords and verification tokens are never returned to the dashboard.</p></div></div>
            <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Account</th><th>Joined</th><th>Verification</th><th>Role</th><th>Actions</th></tr></thead><tbody>
              {users.map((user) => <tr key={user._id}><td><strong>{user.userName}</strong><small>{user.email}</small></td><td>{new Date(user.createdAt).toLocaleDateString()}</td><td>{user.isVerified ? 'Verified' : 'Unverified'}</td><td><select value={user.role} onChange={(event) => updateUser(user, { role: event.target.value as AdminUser['role'] })}><option value="user">User</option><option value="admin">Admin</option></select></td><td className="admin-row-actions"><button onClick={() => updateUser(user, { isVerified: !user.isVerified })}>{user.isVerified ? 'Unverify' : 'Verify'}</button><button onClick={() => deleteUser(user)}>Delete</button></td></tr>)}
              {!users.length && <tr><td colSpan={5}>No user accounts found.</td></tr>}
            </tbody></table></div>
          </div>
        )}
      </section>
    </main>
  )
}
