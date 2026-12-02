import { useState } from 'react'
import { ArrowLeft, Spade, Gift, UserRound, Loader2 } from 'lucide-react'

import { googleSignInAvailable, signInWithGoogle, useAccount } from '../account/accountStore'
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

// First screen of Rummy for a new player: Google account or guest.
export default function SignInScreen({ onBack, onGuest }) {
  const account = useAccount()
  const [error, setError] = useState('')
  const canUseGoogle = googleSignInAvailable()

  const handleGoogle = async () => {
    setError('')
    const result = await signInWithGoogle()
    if (!result.ok && result.message) setError(result.message)
  }

  return (
    <main className="rummy-profile-screen">
      <section className="rummy-profile-card rummy-signin-card">
        <button type="button" className="rummy-profile-back" onClick={onBack}>
          <ArrowLeft size={18} />
          Back
        </button>

        <div className="rummy-profile-heading">
          <div className="rummy-profile-main-avatar">
            <Spade size={36} />
          </div>
          <h1>Welcome to GameScore Rummy</h1>
          <p>Sign in to keep your coins and stats on every device.</p>
        </div>

        <div className="rummy-signin-gift">
          <Gift size={20} />
          <span>
            New players get <strong>1000 free coins</strong> to play with
          </span>
        </div>

        {canUseGoogle && (
          <button
            type="button"
            className="rummy-google-button"
            onClick={handleGoogle}
            disabled={account.busy}
          >
            {account.busy ? <Loader2 size={18} className="rummy-spin" /> : <GoogleLogo />}
            <span>{account.busy ? 'Signing in…' : 'Continue with Google'}</span>
          </button>
        )}

        {error && <p className="rummy-lobby-error rummy-signin-error">{error}</p>}

        <div className="rummy-signin-divider">
          <span>{canUseGoogle ? 'or' : 'Google sign-in is coming soon'}</span>
        </div>

        <button type="button" className="rummy-guest-button" onClick={onGuest} disabled={account.busy}>
          <UserRound size={18} />
          <span>Play as Guest</span>
        </button>

        <p className="rummy-profile-note">
          Guest coins and stats stay on this device. Sign in with Google later to take them with you.
        </p>
      </section>
    </main>
  )
}
