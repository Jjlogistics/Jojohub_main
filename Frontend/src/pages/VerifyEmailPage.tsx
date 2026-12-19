import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { apiRequest } from '../lib/api'

interface VerificationResponse {
  message: string
}

export function VerifyEmailPage() {
  const { token = '' } = useParams()
  const [result, setResult] = useState<{ status: 'checking' | 'success' | 'error'; message: string }>({
    status: 'checking',
    message: '',
  })

  useEffect(() => {
    if (!token) return
    let active = true
    apiRequest<VerificationResponse>(`/user/verify-email/${encodeURIComponent(token)}`)
      .then((response) => {
        if (active) setResult({ status: 'success', message: response.message })
      })
      .catch((cause: unknown) => {
        if (active) setResult({
          status: 'error',
          message: cause instanceof Error ? cause.message : 'Unable to verify your email address.',
        })
      })
    return () => { active = false }
  }, [token])

  const message = token ? result.message : 'This verification link is incomplete.'
  return (
    <section className="auth-page content-width">
      <div className="auth-card auth-card--notice" aria-live="polite">
        <p className="eyebrow">{result.status === 'checking' && token ? 'Verifying your email' : result.status === 'success' ? 'Email verified' : 'Verification update'}</p>
        <h1>{result.status === 'checking' && token ? 'One moment.' : result.status === 'success' ? 'You’re all set.' : 'We couldn’t verify that link.'}</h1>
        {result.status === 'checking' && token && <p className="auth-card__intro">We’re confirming your email address.</p>}
        {message && <p className={result.status === 'error' || !token ? 'error-state auth-error' : 'auth-card__intro'} role={result.status === 'error' ? 'alert' : 'status'}>{message}</p>}
        <Link className="button button--dark button--wide" to="/sign-in">Go to sign in</Link>
      </div>
    </section>
  )
}
