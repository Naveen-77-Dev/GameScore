import { useState } from 'react'
import { ArrowLeft, Spade, Gift, UserRound, Loader2, Mail, Lock, User, Eye, EyeOff } from 'lucide-react'

import {
  googleSignInAvailable,
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  resetPassword,
  useAccount
} from '../account/accountStore'
import '../styles/account.css'

export function GoogleLogo({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

// First screen of Rummy for a player who isn't signed in: log in, sign up
// (email or Google), or play as a guest.
export default function SignInScreen({ onBack, onGuest }) {
  const account = useAccount()
  const accountsOn = googleSignInAvailable()
  const [mode, setMode] = useState('login') // 'login' | 'signup'
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  const switchMode = (next) => {
    setMode(next)
    setError('')
    setInfo('')
  }

  const handleGoogle = async () => {
    setError('')
    setInfo('')
    const result = await signInWithGoogle()
    if (!result.ok && result.message) setError(result.message)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setInfo('')
    const result =
      mode === 'signup'
        ? await signUpWithEmail({ name, email, password })
        : await signInWithEmail({ email, password })
    if (!result.ok && result.message) setError(result.message)
  }

  const handleReset = async () => {
    setError('')
    setInfo('')
    const result = await resetPassword(email)
    if (result.ok) setInfo(result.message)
    else setError(result.message)
  }

  const busy = account.busy
  const isSignup = mode === 'signup'

  return (
    <main className="rummy-profile-screen">
      <section className="rummy-profile-card rummy-signin-card">
        <button type="button" className="rummy-profile-back" onClick={onBack}>
          <ArrowLeft size={18} />
          Back
        </button>

        <div className="rummy-profile-heading">
          <div className="rummy-profile-main-avatar">
            <Spade size={32} />
          </div>
          <h1>{isSignup ? 'Create your account' : 'Welcome back'}</h1>
          <p>
            {isSignup
              ? 'Sign up to keep your coins and stats on every device.'
              : 'Log in to play GameScore Rummy with your coins and stats.'}
          </p>
        </div>

        {accountsOn ? (
          <>
            <div className="rummy-auth-tabs" role="tablist" aria-label="Log in or sign up">
              <button
                type="button"
                role="tab"
                aria-selected={!isSignup}
                className={!isSignup ? 'active' : ''}
                onClick={() => switchMode('login')}
              >
                Log in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={isSignup}
                className={isSignup ? 'active' : ''}
                onClick={() => switchMode('signup')}
              >
                Sign up
              </button>
            </div>

            {isSignup && (
              <div className="rummy-signin-gift">
                <Gift size={20} />
                <span>
                  New players get <strong>1,000 free coins</strong> to play with
                </span>
              </div>
            )}

            <form className="rummy-auth-form" onSubmit={handleSubmit} noValidate>
              {isSignup && (
                <label className="rummy-auth-field">
                  <span>Player name</span>
                  <div>
                    <User size={17} />
                    <input
                      type="text"
                      value={name}
                      maxLength={20}
                      autoComplete="nickname"
                      placeholder="How others see you"
                      onChange={(event) => setName(event.target.value)}
                    />
                  </div>
                </label>
              )}

              <label className="rummy-auth-field">
                <span>Email</span>
                <div>
                  <Mail size={17} />
                  <input
                    type="email"
                    value={email}
                    autoComplete="email"
                    inputMode="email"
                    placeholder="you@example.com"
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </div>
              </label>

              <label className="rummy-auth-field">
                <span>Password</span>
                <div>
                  <Lock size={17} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    autoComplete={isSignup ? 'new-password' : 'current-password'}
                    placeholder={isSignup ? 'At least 6 characters' : 'Your password'}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <button
                    type="button"
                    className="rummy-auth-eye"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </label>

              {!isSignup && (
                <button type="button" className="rummy-auth-link" onClick={handleReset} disabled={busy}>
                  Forgot password?
                </button>
              )}

              {error && <p className="rummy-lobby-error rummy-signin-error" role="alert">{error}</p>}
              {info && <p className="rummy-auth-info" role="status">{info}</p>}

              <button
                type="submit"
                className="rummy-continue-button rummy-auth-submit"
                disabled={busy || !email.trim() || !password || (isSignup && !name.trim())}
              >
                {busy && <Loader2 size={18} className="rummy-spin" />}
                {busy ? 'Please wait…' : isSignup ? 'Create account' : 'Log in'}
              </button>
            </form>

            <div className="rummy-signin-divider">
              <span>or</span>
            </div>

            <button type="button" className="rummy-google-button" onClick={handleGoogle} disabled={busy}>
              <GoogleLogo />
              <span>{isSignup ? 'Sign up with Google' : 'Continue with Google'}</span>
            </button>

            <p className="rummy-auth-switch">
              {isSignup ? 'Already have an account?' : 'New to GameScore?'}{' '}
              <button type="button" onClick={() => switchMode(isSignup ? 'login' : 'signup')}>
                {isSignup ? 'Log in' : 'Create an account'}
              </button>
            </p>
          </>
        ) : (
          <div className="rummy-signin-gift">
            <Gift size={20} />
            <span>
              Accounts are coming soon. Play as a guest and get <strong>1,000 free coins</strong>.
            </span>
          </div>
        )}

        <button type="button" className="rummy-guest-button" onClick={onGuest} disabled={busy}>
          <UserRound size={18} />
          <span>Play as Guest</span>
        </button>

        <p className="rummy-profile-note">
          Guest coins and stats stay on this device. Create an account later to take them with you.
        </p>
      </section>
    </main>
  )
}
