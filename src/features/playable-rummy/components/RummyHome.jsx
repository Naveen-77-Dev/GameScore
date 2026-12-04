import { useEffect, useState } from 'react'

import {
  Spade,
  Users,
  Globe,
  ArrowLeft,
  Bot,
  BookOpen,
  UserCog,
  Gift,
  X,
  Loader2
} from 'lucide-react'

import RummyLobby from './RummyLobby'
import GuestProfile from './GuestProfile'
import Tutorial from './Tutorial'
import RulesGate, { GAME_INFO } from './RulesGate'
import CallBreakLobby from '../../callbreak/components/CallBreakLobby'
import RummyWalletButton from './RummyWalletButton'
import SignInScreen from './SignInScreen'
import ProfileScreen from './ProfileScreen'

import { spendCoins } from '../engine/walletManager'
import {
  useAccount,
  continueAsGuest,
  updateProfile,
  clearNotice,
  recordGameStarted
} from '../account/accountStore'
import '../styles/account.css'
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

const GAMES = [
  {
    id: 'rummy',
    suits: '♥ ♣',
    title: 'Rummy',
    text: '13-card Indian Rummy. Make sequences and sets, then declare.',
    facts: ['2–6 players', 'Score limit', 'Wild Joker']
  },
  {
    id: 'callbreak',
    suits: '♠ ♦',
    title: 'Call Break',
    text: 'Bid your tricks, follow suit and trump with spades. 5 rounds.',
    facts: ['4 players', 'Bids 1–8', 'Spades trump']
  }
]

const MODES = [
  {
    id: 'computer',
    icon: Bot,
    title: 'Play vs Computer',
    text: 'Play against smart computer opponents.',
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
  const account = useAccount()
  const profile = account.profile
  const [inviteCode] = useState(readInviteCode)
  const [selectedGame, setSelectedGame] = useState('rummy')
  const [selectedMode, setSelectedMode] = useState(inviteCode ? 'online' : null)
  // An invite link goes straight to the room once the player is signed in
  // (the rules check for the room's game is shown in the room).
  const [screen, setScreen] = useState(() => (inviteCode ? 'lobby' : 'modes'))
  // The "Do you know the rules?" check: who is asked, and what happens after.
  const [gate, setGate] = useState(null)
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
    const roomGame = reply.room?.settings?.game || 'rummy'
    if (reply.room?.status === 'playing') {
      onSelectMode?.({ mode: 'online', online: true, roomCode: reply.code, profile, game: roomGame })
    } else {
      setSelectedGame(roomGame)
      setSelectedMode('online')
      setScreen('lobby')
    }
  }

  const launch = (config) => {
    const fee = Number(config.entryFee) || 0
    const game = config.game || 'rummy'
    const isCallBreak = game === 'callbreak'

    if (!config.isPreview && !config.online && fee > 0) {
      const payment = spendCoins(fee, 'match_entry', `${GAME_INFO[game].name} match entry fee`)
      if (!payment.success) return payment
    }

    const matchId = `${isCallBreak ? 'CB' : 'M'}-${Date.now().toString(36)}`
    if (!config.isPreview && !config.online) recordGameStarted(`${isCallBreak ? 'cb-offline' : 'offline'}-${matchId}`)

    onSelectMode?.({
      ...config,
      game,
      profile,
      matchId
    })

    return { success: true }
  }

  // Online: this player answers the rules check before choosing a room.
  // Offline: every human at the table answers it when the game starts.
  const openLobby = (name = profile?.name) => {
    if (selectedMode === 'online') {
      setGate({ game: selectedGame, players: [name || 'Player'], then: 'lobby' })
      setScreen('rules')
      return
    }
    setScreen('lobby')
  }

  const handleContinue = () => {
    if (!selectedMode) return
    if (!profile) {
      setAfterProfile('lobby')
      setScreen('profile')
      return
    }
    openLobby()
  }

  // New guests get their name, avatar and welcome coins; signed-in players
  // just update their name and avatar.
  const handleProfileContinue = (nextProfile) => {
    if (account.kind === 'google' || (account.kind === 'guest' && profile)) updateProfile(nextProfile)
    else continueAsGuest(nextProfile)
    if (afterProfile === 'lobby') {
      openLobby(nextProfile?.name)
      return
    }
    setScreen(afterProfile)
  }

  const handleLobbyStart = (config) => {
    if (config.isPreview || config.online) return launch(config)
    const game = config.game || 'rummy'
    const humans = (config.players ?? [])
      .filter((player) => !player.isBot)
      .map((player) => player.name)
    setGate({
      game,
      players: humans.length ? humans : [profile?.name || 'Player'],
      then: 'launch',
      config: { ...config, game }
    })
    setScreen('rules')
    return { success: true }
  }

  const finishGate = () => {
    const current = gate
    setGate(null)
    if (current?.then === 'launch' && current.config) {
      const result = launch(current.config)
      if (result.success === false) setScreen('lobby')
      return
    }
    setScreen('lobby')
  }

  // ----- account gate: sign in (Google) or play as a guest first -----

  if (!account.ready) {
    return (
      <main className="rummy-account-loading" aria-busy="true">
        <Loader2 size={34} className="rummy-spin" />
      </main>
    )
  }

  if (!account.kind || !profile) {
    if (screen === 'guest-setup' || (account.kind === 'guest' && !profile)) {
      return (
        <GuestProfile
          initialProfile={profile}
          onBack={() => setScreen(inviteCode ? 'lobby' : 'modes')}
          onContinue={(nextProfile) => {
            continueAsGuest(nextProfile)
            setScreen(inviteCode ? 'lobby' : 'modes')
          }}
        />
      )
    }
    return <SignInScreen onBack={onBack} onGuest={() => setScreen('guest-setup')} />
  }

  if (screen === 'account') {
    return (
      <ProfileScreen
        onBack={() => setScreen('modes')}
        onEdit={() => {
          setAfterProfile('account')
          setScreen('profile')
        }}
      />
    )
  }

  if (screen === 'rules' && gate) {
    return (
      <RulesGate
        key={`${gate.game}-${gate.players.join('|')}`}
        game={gate.game}
        players={gate.players}
        onDone={finishGate}
        onBack={() => {
          setScreen(gate.then === 'launch' ? 'lobby' : 'modes')
          setGate(null)
        }}
      />
    )
  }

  if (screen === 'tutorial') {
    const info = GAME_INFO[selectedGame] ?? GAME_INFO.rummy
    return (
      <Tutorial
        key={selectedGame}
        lessons={info.lessons}
        title={`Learn ${info.name}`}
        subtitle="Every rule, one lesson at a time."
        onBack={() => setScreen('modes')}
        onComplete={() => setScreen('modes')}
        onSkip={() => setScreen('modes')}
        startLabel="Finish"
      />
    )
  }

  if (screen === 'profile') {
    return (
      <GuestProfile
        editing
        initialProfile={profile}
        onBack={() => setScreen(afterProfile === 'account' ? 'account' : 'modes')}
        onContinue={handleProfileContinue}
      />
    )
  }

  if (screen === 'lobby' && selectedGame === 'callbreak') {
    return (
      <CallBreakLobby
        key={`cb-${selectedMode}`}
        mode={selectedMode}
        profile={profile}
        initialJoinCode={inviteCode}
        onBack={() => setScreen('modes')}
        onStart={handleLobbyStart}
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
          <button
            type="button"
            className="rummy-profile-chip"
            onClick={() => setScreen('account')}
            aria-label="My profile and stats"
          >
            <span>{profile.avatar}</span>
            <span>{profile.name}</span>
          </button>
          <RummyWalletButton />
        </div>
      </header>

      <section className="rummy-home-content">
        <div className="rummy-brand">
          <div className="rummy-logo">
            <Spade size={38} />
          </div>

          <h1>Play Games in GameScore</h1>

          <p>
            {profile
              ? `Welcome back, ${profile.avatar} ${profile.name}!`
              : 'Two card games. Every card tells a story.'}
          </p>
        </div>

        {account.notice && (
          <div className="rummy-welcome-notice" role="status">
            <Gift size={22} />
            <span>
              {account.notice.type === 'moved'
                ? `Your guest coins (${account.notice.amount.toLocaleString('en-IN')}) and stats are now saved in your account.`
                : `Welcome! ${account.notice.amount.toLocaleString('en-IN')} free coins have been added to your wallet.`}
            </span>
            <button type="button" onClick={clearNotice} aria-label="Dismiss">
              <X size={18} />
            </button>
          </div>
        )}

        {rejoinCode && (
          <div className="rummy-rejoin-banner">
            <span>You have an online game in room <strong>{rejoinCode}</strong>.</span>
            <button type="button" className="rummy-continue-button" onClick={handleRejoin}>
              Rejoin Game
            </button>
          </div>
        )}
        {rejoinError && <p className="rummy-lobby-error">{rejoinError}</p>}

        <h2>1 · Choose a Game</h2>

        <div className="gs-game-picker" role="radiogroup" aria-label="Game">
          {GAMES.map((game) => (
            <button
              key={game.id}
              type="button"
              role="radio"
              aria-checked={selectedGame === game.id}
              className={`gs-game-card ${selectedGame === game.id ? 'selected' : ''}`}
              onClick={() => setSelectedGame(game.id)}
            >
              <span className="gs-game-card-suits" aria-hidden="true">{game.suits}</span>
              <h3>{game.title}</h3>
              <p>{game.text}</p>
              <ul>
                {game.facts.map((fact) => <li key={fact}>{fact}</li>)}
              </ul>
            </button>
          ))}
        </div>

        <h2>2 · Choose How to Play</h2>

        <div className="rummy-mode-container rummy-mode-container-3">
          {MODES.map(({ id, icon: Icon, title, text, tag }) => (
            <button
              key={id}
              className={`rummy-mode-card ${selectedMode === id ? 'selected' : ''}`}
              onClick={() => setSelectedMode(id)}
              onDoubleClick={() => {
                setSelectedMode(id)
                if (profile) openLobby()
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
            <BookOpen size={16} /> How to play {GAME_INFO[selectedGame]?.name}
          </button>
          <button type="button" onClick={() => setScreen('account')}>
            <UserCog size={16} /> My profile &amp; stats
          </button>
        </div>

        <p className="rummy-home-footer">
          Rummy · Call Break · Free Virtual Coins · Play Together
        </p>
      </section>
    </main>
  )
}
