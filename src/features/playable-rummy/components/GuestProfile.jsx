import { useState } from 'react'
import { User, ArrowLeft, CheckCircle2 } from 'lucide-react'

const avatars = ['😀', '😎', '🦊', '🐯', '🐼', '🦁']

export default function GuestProfile({ initialProfile, onBack, onContinue }) {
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
      avatar: selectedAvatar,
      accountType: 'guest'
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

          <h1>Create Your Profile</h1>

          <p>Choose your identity at the GameScore table.</p>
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

        <div className="rummy-guest-option">
          <CheckCircle2 size={19} />
          <span>Continue as Guest Player</span>
        </div>

        <button
          type="button"
          className="rummy-continue-button rummy-profile-continue"
          disabled={!playerName.trim()}
          onClick={handleContinue}
        >
          Continue
        </button>

        <p className="rummy-profile-note">
          Your profile will be used for your GameScore experience.
        </p>

      </section>
    </main>
  )
}