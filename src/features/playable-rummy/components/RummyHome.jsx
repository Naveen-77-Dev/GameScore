import { useEffect, useState } from 'react'

import {
  Spade,
  Users,
  Globe,
  ArrowLeft,
  Bot,
  BookOpen,
  UserCog
} from 'lucide-react'

import RummyLobby from './RummyLobby'
import GuestProfile from './GuestProfile'
import Tutorial from './Tutorial'
import RummyWalletButton from './RummyWalletButton'

import { claimWelcomeBonus, spendCoins } from '../engine/walletManager'
import {
  isOnlineAvailable,
  getSavedRoomCode,
  rejoinRoom
} from '../online/onlineClient'

// An invite link looks like …/GameScore/?room=ABC123
function readInviteCode() {
  try {
    const code = new URLSearchParams(window.location.search).get('room')
    return code && /^[A-Za-z0-9]{6}$/.test(code) ? code.toUpperCase() : ''
  } catch {
    return ''
  }
}

const PROFILE_KEY = 'gamescore_rummy_profile'
const TUTORIAL_KEY = 'gamescore_rummy_tutorial_done'

function readStorage(key, fallback) {
  try {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) : fallback
  } catch {
    return fallback
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage may be unavailable (private mode); the game still works.
  }
}

const MODES = [
  {
    id: 'computer',
    icon: Bot,
    title: 'Play vs Computer',
    text: 'Practise against smart computer opponents.',
    tag: 'Solo'
  },
  {
    id: 'local',
    icon: Users,
    title: 'Local Multiplayer',
    text: 'Play with friends on one shared device.',
    tag: 'Pass and Play'
  },
  {
    id: 'online',
    icon: Globe,
    title: 'Online Multiplayer',
    text: 'Create a room and invite friends.',
    tag: isOnlineAvailable() ? 'Play Online' : 'Preview'
  }
]

export default function RummyHome({ onBack, onSelectMode }) {
  const [inviteCode] = useState(readInviteCode)
  const [profile, setProfile] = useState(() => readStorage(PROFILE_KEY, null))
  const [selectedMode, setSelectedMode] = useState(inviteCode ? 'online' : null)
  const [screen, setScreen] = useState(() =>
    inviteCode ? (readStorage(PROFILE_KEY, null) ? 'lobby' : 'profile') : 'modes'
  )
  const [pendingConfig, setPendingConfig] = useState(null)
  const [afterProfile, setAfterProfile] = useState('lobby')
  const [rejoinCode, setRejoinCode] = useState(() =>
    isOnlineAvailable() && !inviteCode ? getSavedRoomCode() : null
  )
  const [rejoinError, setRejoinError] = useState('')

  // Remove ?room=… from the address bar once it has been read.
  useEffect(() => {
    if (!inviteCode) return
    const url = new URL(window.location.href)
    url.searchParams.delete('room')
    window.history.replaceState(null, '', url.toString())
  }, [inviteCode])

  const handleRejoin = async () => {
    setRejoinError('')
    const reply = await rejoinRoom(rejoinCode)
    if (!reply.ok) {
      setRejoinError(reply.message)
      setRejoinCode(null)
      return
    }
    if (reply.room?.status === 'playing') {
      onSelectMode?.({ mode: 'online', online: true, roomCode: reply.code, profile })
    } else {
      setSelectedMode('online')
      setScreen('lobby')
    }
  }

  const launch = (config) => {
    const fee = Number(config.entryFee) || 0

    if (!config.isPreview && !config.online && fee > 0) {
      const payment = spendCoins(fee, 'match_entry', 'Rummy match entry fee')
      if (!payment.success) return payment
    }

    onSelectMode?.({
      ...config,
      profile,
      matchId: `M-${Date.now().toString(36)}`
    })

    return { success: true }
  }

  const handleContinue = () => {
    if (!selectedMode) return
    if (!profile) {
      setAfterProfile('lobby')
      setScreen('profile')
      return
    }
    setScreen('lobby')
  }

  const handleProfileContinue = (nextProfile) => {
    setProfile(nextProfile)
    writeStorage(PROFILE_KEY, nextProfile)
    claimWelcomeBonus()
    window.dispatchEvent(new Event('gamescore-wallet-updated'))
    setScreen(afterProfile)
  }

  const handleLobbyStart = (config) => {
    if (!config.isPreview && !config.online && !readStorage(TUTORIAL_KEY, false)) {
      setPendingConfig(config)
      setScreen('tutorial')
      return { success: true }
    }
    return launch(config)
  }

  const finishTutorial = () => {
    writeStorage(TUTORIAL_KEY, true)

    if (!pendingConfig) {
      setScreen('modes')
      return
    }

    const result = launch(pendingConfig)
    if (result.success === false) {
      setScreen('lobby')
    }
    setPendingConfig(null)
  }

  if (screen === 'tutorial') {
    return (
      <Tutorial
        onBack={() => setScreen(pendingConfig ? 'lobby' : 'modes')}
        onComplete={finishTutorial}
        onSkip={finishTutorial}
        startLabel={pendingConfig ? 'Start Game' : 'Finish'}
      />
    )
  }

  if (screen === 'profile') {
    return (
      <GuestProfile
        initialProfile={profile}
        onBack={() => setScreen('modes')}
        onContinue={handleProfileContinue}
      />
    )
  }

  if (screen === 'lobby') {
    return (
      <RummyLobby
        key={selectedMode}
        mode={selectedMode}
        profile={profile}
        initialJoinCode={inviteCode}
        onBack={() => setScreen('modes')}
        onStart={handleLobbyStart}
      />
    )
  }

  return (
    <main className="rummy-home">
      <header className="rummy-home-header">
        <button
          className="rummy-back-button"
          onClick={onBack}
        >
          <ArrowLeft size={20} />
          Back
        </button>

        <div className="rummy-home-header-actions">
          <RummyWalletButton />
        </div>
      </header>

      <section className="rummy-home-content">
        <div className="rummy-brand">
          <div className="rummy-logo">
            <Spade size={38} />
          </div>

          <h1>GameScore Rummy</h1>

          <p>
            {profile
              ? `Welcome back, ${profile.avatar} ${profile.name}!`
              : 'Every card tells a story. Every move matters.'}
          </p>
        </div>

        {rejoinCode && (
          <div className="rummy-rejoin-banner">
            <span>You have an online game in room <strong>{rejoinCode}</strong>.</span>
            <button type="button" className="rummy-continue-button" onClick={handleRejoin}>
              Rejoin Game
            </button>
          </div>
        )}
        {rejoinError && <p className="rummy-lobby-error">{rejoinError}</p>}

        <h2>Choose Your Game Mode</h2>

        <div className="rummy-mode-container rummy-mode-container-3">
          {MODES.map(({ id, icon: Icon, title, text, tag }) => (
            <button
              key={id}
              className={`rummy-mode-card ${selectedMode === id ? 'selected' : ''}`}
              onClick={() => setSelectedMode(id)}
              onDoubleClick={() => {
                setSelectedMode(id)
                if (profile) setScreen('lobby')
              }}
            >
              <Icon size={32} />
              <h3>{title}</h3>
              <p>{text}</p>
              <span>{tag}</span>
            </button>
          ))}
        </div>

        <button
          className="rummy-continue-button"
          disabled={!selectedMode}
          onClick={handleContinue}
        >
          Continue
        </button>

        <div className="rummy-home-links">
          <button type="button" onClick={() => setScreen('tutorial')}>
            <BookOpen size={16} /> How to play
          </button>
          <button
            type="button"
            onClick={() => {
              setAfterProfile('modes')
              setScreen('profile')
            }}
          >
            <UserCog size={16} /> {profile ? 'Edit profile' : 'Create profile'}
          </button>
        </div>

        <p className="rummy-home-footer">
          Up to 6 Players · Free Virtual Coins · Play Together
        </p>
      </section>
    </main>
  )
}
