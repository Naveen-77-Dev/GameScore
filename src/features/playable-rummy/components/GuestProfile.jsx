import { useState } from 'react'
import { User, ArrowLeft, CheckCircle2 } from 'lucide-react'

const avatars = ['😀', '😎', '🦊', '🐯', '🐼', '🦁']

// Name and avatar form: used when starting as a guest and when editing any profile.
export default function GuestProfile({ initialProfile, onBack, onContinue, editing = false }) {
  const [playerName, setPlayerName] = useState(initialProfile?.name ?? '')
  const [selectedAvatar, setSelectedAvatar] = useState(
    initialProfile?.avatar && avatars.includes(initialProfile.avatar)
      ? initialProfile.avatar
      : avatars[0]
  )

  const handleContinue = () => {
    if (!playerName.trim()) return

    const profile = {
      name: playerName.trim(),
      avatar: selectedAvatar
    }

    onContinue?.(profile)
  }

  return (
    <main className="rummy-profile-screen">
      <section className="rummy-profile-card">

        <button
          type="button"
          className="rummy-profile-back"
          onClick={onBack}
        >
          <ArrowLeft size={18} />
          Back
        </button>

        <div className="rummy-profile-heading">
          <div className="rummy-profile-main-avatar">
            <User size={36} />
          </div>

          <h1>{editing ? 'Edit Your Profile' : 'Play as a Guest'}</h1>

          <p>
            {editing
              ? 'Change how other players see you at the table.'
              : 'Pick a name and avatar. You get 1000 free coins to start.'}
          </p>
        </div>

        <div className="rummy-avatar-section">
          <h2>Choose Your Avatar</h2>

          <div className="rummy-avatar-grid">
            {avatars.map((avatar) => (
              <button
                type="button"
                key={avatar}
                className={`rummy-avatar-option ${
                  selectedAvatar === avatar ? 'selected' : ''
                }`}
                onClick={() => setSelectedAvatar(avatar)}
                aria-label={`Select avatar ${avatar}`}
                aria-pressed={selectedAvatar === avatar}
              >
                {avatar}
              </button>
            ))}
          </div>
        </div>

        <div className="rummy-profile-field">
          <label htmlFor="guest-player-name">
            Player Name
          </label>

          <input
            id="guest-player-name"
            type="text"
            placeholder="Enter your name"
            value={playerName}
            maxLength={20}
            autoComplete="off"
            onChange={(e) => setPlayerName(e.target.value)}
          />
        </div>

        {!editing && (
          <div className="rummy-guest-option">
            <CheckCircle2 size={19} />
            <span>Guest coins and stats are saved on this device</span>
          </div>
        )}

        <button
          type="button"
          className="rummy-continue-button rummy-profile-continue"
          disabled={!playerName.trim()}
          onClick={handleContinue}
        >
          {editing ? 'Save' : 'Start Playing'}
        </button>

        {!editing && (
          <p className="rummy-profile-note">
            Sign in with Google any time from your profile to keep your coins on every device.
          </p>
        )}

      </section>
    </main>
  )
}