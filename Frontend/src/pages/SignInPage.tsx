import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'

interface SignInFields {
  email: string
  password: string
}

function getReturnPath(state: unknown) {
  if (!state || typeof state !== 'object' || !('from' in state) || typeof state.from !== 'string') return '/'
  return state.from.startsWith('/') && !state.from.startsWith('//') ? state.from : '/'
}

export function SignInPage() {
  const { signIn } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<SignInFields>()

  const submit = async ({ email, password }: SignInFields) => {
    setError('')
    try {
      await signIn(email, password)
      reset()
      navigate(getReturnPath(location.state), { replace: true })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to sign in. Please try again.')
    }
  }

  return (
    <section className="auth-page content-width">
      <div className="auth-card">
        <p className="eyebrow">Welcome back</p>
        <h1>Sign in<span>.</span></h1>
        <p className="auth-card__intro">Sign in to your Jojo Global Mart account to continue.</p>
        {error && <p className="error-state auth-error" role="alert">{error}</p>}
        <form className="auth-form" onSubmit={handleSubmit(submit)} noValidate>
          <label>Email address<input type="email" autoComplete="email" {...register('email', {
            required: 'Enter your email address.',
            maxLength: { value: 254, message: 'Email address is too long.' },
            pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address.' },
          })} /></label>
          {errors.email && <span className="field-error">{errors.email.message}</span>}
          <label>Password<input type="password" autoComplete="current-password" {...register('password', {
            required: 'Enter your password.',
          })} /></label>
          {errors.password && <span className="field-error">{errors.password.message}</span>}
          <button className="button button--dark button--wide" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="auth-card__switch">New to Jojo Global Mart? <Link to="/sign-up" state={location.state}>Create an account</Link></p>
      </div>
    </section>
  )
}
