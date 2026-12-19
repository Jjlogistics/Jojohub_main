import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useLocation } from 'react-router-dom'
import { apiRequest } from '../lib/api'

interface SignUpFields {
  userName: string
  email: string
  password: string
  confirmPassword: string
}

interface RegistrationResponse {
  message: string
  data: {
    id: string
    userName: string
    email: string
    role: 'user'
    requiresVerification: true
  }
}

export function SignUpPage() {
  const location = useLocation()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const { register, handleSubmit, control, reset, formState: { errors, isSubmitting } } = useForm<SignUpFields>()
  const password = useWatch({ control, name: 'password' })

  const submit = async ({ userName, email, password: submittedPassword, confirmPassword }: SignUpFields) => {
    setError('')
    setNotice('')
    try {
      const result = await apiRequest<RegistrationResponse>('/user/register', {
        method: 'POST',
        body: JSON.stringify({
          userName: userName.trim(),
          email: email.trim().toLowerCase(),
          password: submittedPassword,
          confirmPassword,
        }),
      })
      reset()
      setNotice(result.message || 'Account created. Check your email and verify your address before signing in.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create your account. Please try again.')
    }
  }

  return (
    <section className="auth-page content-width">
      <div className="auth-card">
        <p className="eyebrow">A little more personal</p>
        <h1>Create an account<span>.</span></h1>
        <p className="auth-card__intro">Save your details for a smoother checkout and keep your Jojo Global Mart account close.</p>
        {error && <p className="error-state auth-error" role="alert">{error}</p>}
        {notice && <p className="auth-success" role="status">{notice}</p>}
        <form className="auth-form" onSubmit={handleSubmit(submit)} noValidate>
          <label>Your name<input autoComplete="name" {...register('userName', {
            required: 'Enter your name.',
            maxLength: { value: 80, message: 'Name must be 80 characters or fewer.' },
          })} /></label>
          {errors.userName && <span className="field-error">{errors.userName.message}</span>}
          <label>Email address<input type="email" autoComplete="email" {...register('email', {
            required: 'Enter your email address.',
            maxLength: { value: 254, message: 'Email address is too long.' },
            pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address.' },
          })} /></label>
          {errors.email && <span className="field-error">{errors.email.message}</span>}
          <label>Password<input type="password" autoComplete="new-password" {...register('password', {
            required: 'Create a password.',
            minLength: { value: 8, message: 'Use at least 8 characters.' },
            validate: (value) => /[a-z]/.test(value) && /[A-Z]/.test(value)
              && /\d/.test(value) && /[^A-Za-z0-9]/.test(value)
              ? true
              : 'Include an uppercase letter, lowercase letter, number, and symbol.',
          })} /></label>
          {errors.password && <span className="field-error">{errors.password.message}</span>}
          <label>Confirm password<input type="password" autoComplete="new-password" {...register('confirmPassword', {
            required: 'Confirm your password.',
            validate: (value) => value === password || 'Passwords do not match.',
          })} /></label>
          {errors.confirmPassword && <span className="field-error">{errors.confirmPassword.message}</span>}
          <button className="button button--dark button--wide" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Creating your account…' : 'Create account'}
          </button>
        </form>
        <p className="auth-card__switch">Already have an account? <Link to="/sign-in" state={location.state}>Sign in</Link></p>
      </div>
    </section>
  )
}
