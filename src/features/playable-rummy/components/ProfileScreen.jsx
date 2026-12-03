import { useState } from 'react'
import { ArrowLeft, Pencil, LogOut, Gamepad2, Trophy, Percent, Coins, Loader2, Smartphone } from 'lucide-react'

import { googleSignInAvailable, signInWithGoogle, signOut, useAccount, winRate } from '../account/accountStore'
import { GoogleLogo } from './SignInScreen'
import '../styles/account.css'

// The player's profile: who they are, their coins and their game stats.
export default function ProfileScreen({ onBack, onEdit }) {
  const account = useAccount()
  const [error, setError] = useState('')
  const { profile, stats, wallet } = account
  const rate = winRate(stats)
  const isGoogle = account.kind === 'google'

  const handleGoogle = async () => {
    setError('')
    const result = await signInWithGoogle()
    if (!result.ok && result.message) setError(result.message)
  }

  const handleSignOut = async () => {
    await signOut()
    onBack?.()
  }

  return (
    <main className="rummy-profile-screen">
      <section className="rummy-profile-card rummy-account-card">
        <button type="button" className="rummy-profile-back" onClick={onBack}>
          <ArrowLeft size={18} />
          Back
        </button>

        <div className="rummy-account-head">
          <div className="rummy-account-avatar">{profile?.avatar ?? '😀'}</div>
          <h1>{profile?.name ?? 'Player'}</h1>
          <span className={`rummy-account-badge ${isGoogle ? 'is-google' : ''}`}>
            {isGoogle ? <GoogleLogo size={14} /> : <Smartphone size={14} />}
            {isGoogle ? account.email ?? 'Signed in' : 'Guest · saved on this device'}
          </span>
        </div>

        <div className="rummy-stats-grid">
          <div className="rummy-stat">
            <Gamepad2 size={20} />
            <strong>{stats.games}</strong>
            <span>Games played</span>
          </div>
          <div className="rummy-stat">
            <Trophy size={20} />
            <strong>{stats.wins}</strong>
            <span>Wins</span>
          </div>
          <div className="rummy-stat">
            <Percent size={20} />
            <strong>{rate}%</strong>
            <span>Win rate</span>
          </div>
          <div className="rummy-stat">
            <Coins size={20} />
            <strong>{wallet.balance.toLocaleString('en-IN')}</strong>
            <span>Coins</span>
          </div>
        </div>

        <div className="rummy-winrate" aria-label={`Win rate ${rate} percent`}>
          <div className="rummy-winrate-bar">
            <i style={{ width: `${rate}%` }} />
          </div>
          <small>
            {stats.games === 0
              ? 'Play your first match to start your stats.'
              : `${stats.wins} win${stats.wins === 1 ? '' : 's'} from ${stats.games} match${stats.games === 1 ? '' : 'es'}`}
          </small>
        </div>

        {!isGoogle && googleSignInAvailable() && (
          <div className="rummy-account-upgrade">
            <p>Create an account or sign in with Google to keep your coins and stats on every device.</p>
            <button type="button" className="rummy-google-button" onClick={handleGoogle} disabled={account.busy}>
              {account.busy ? <Loader2 size={18} className="rummy-spin" /> : <GoogleLogo />}
              <span>{account.busy ? 'Signing in…' : 'Sign in with Google'}</span>
            </button>
          </div>
        )}
        {error && <p className="rummy-lobby-error rummy-signin-error">{error}</p>}

        <div className="rummy-account-actions">
          <button type="button" className="rummy-guest-button" onClick={onEdit}>
            <Pencil size={17} />
            <span>Edit name &amp; avatar</span>
          </button>
          <button type="button" className="rummy-guest-button is-subtle" onClick={handleSignOut}>
            <LogOut size={17} />
            <span>{isGoogle ? 'Sign out' : 'Log in or sign up'}</span>
          </button>
        </div>
      </section>
    </main>
  )
}
