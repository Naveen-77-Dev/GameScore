import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Users,
  Globe,
  Plus,
  LogIn,
  Copy,
  Check,
  Share2,
  Crown,
  UserPlus,
  Lock,
  Bot,
  Gamepad2,
  Shuffle,
  WifiOff,
  Loader2,
  UserMinus,
  Coins
} from 'lucide-react'

import RummyWalletButton from './RummyWalletButton'
import RulesGate, { GAME_INFO, hasConfirmedRules } from './RulesGate'
import { useAccount } from '../account/accountStore'
import {
  useOnline,
  getSocket,
  createRoom,
  joinRoom,
  joinRandomRoom,
  leaveRoom,
  addComputerPlayer,
  removeComputerPlayer,
  startOnlineGame,
  getRoomUrl
} from '../online/onlineClient'

export default function OnlineLobby({ game = 'rummy', profile, initialJoinCode = '', onBack, onStart }) {
  const online = useOnline()
  const isCallBreak = game === 'callbreak'
  const [, setRulesTick] = useState(0)
  const [screen, setScreen] = useState(online.code ? 'waiting' : initialJoinCode ? 'join' : 'options')
  const [playerCount, setPlayerCount] = useState(4)
  const [scoreLimit, setScoreLimit] = useState(101)
  const [isPublic, setIsPublic] = useState(true)
  const [entryFee, setEntryFee] = useState(0)
  const account = useAccount()
  const isGoogle = account.kind === 'google'
  const [joinCode, setJoinCode] = useState(initialJoinCode)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    getSocket()
  }, [])

  // The host started the game: go to the table.
  useEffect(() => {
    if (online.code && online.game?.code === online.code) {
      onStart?.({
        mode: 'online',
        online: true,
        roomCode: online.code,
        isPreview: false,
        game: online.room?.settings?.game || online.game?.room?.settings?.game || 'rummy'
      })
    }
  }, [online.code, online.game, online.room, onStart])

  const run = async (task) => {
    setPending(true)
    setError('')
    const reply = await task()
    setPending(false)
    if (!reply?.ok) setError(reply?.message || 'Something went wrong.')
    return reply
  }

  const handleCreate = async () => {
    const reply = await run(() => createRoom(profile, {
      game,
      maxPlayers: isCallBreak ? 4 : playerCount,
      scoreLimit,
      isPublic,
      entryFee: isGoogle ? entryFee : 0
    }))
    if (reply?.ok) setScreen('waiting')
  }

  const handleJoin = async () => {
    const code = joinCode.trim().toUpperCase()
    if (code.length !== 6) {
      setError('Please enter the 6-character room code.')
      return
    }
    const reply = await run(() => joinRoom(profile, code))
    if (reply?.ok) setScreen('waiting')
  }

  const handleRandom = async () => {
    const reply = await run(() => joinRandomRoom(profile, game))
    if (reply?.ok) setScreen('waiting')
  }

  const handleLeave = async () => {
    await leaveRoom()
    setScreen('options')
  }

  const handleBack = () => {
    if (screen === 'waiting') return handleLeave()
    if (screen !== 'options') {
      setScreen('options')
      setError('')
      return
    }
    onBack?.()
  }

  const copy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(label)
      setTimeout(() => setCopied(''), 2000)
    } catch {
      setError('Unable to copy. Please copy it manually.')
    }
  }

  const share = async () => {
    const url = getRoomUrl(online.code)
    const gameName = GAME_INFO[online.room?.settings?.game]?.name ?? 'Rummy'
    const text = `Join my GameScore ${gameName} table! Room code: ${online.code}`
    try {
      if (navigator.share) await navigator.share({ title: `GameScore ${gameName}`, text, url })
      else await copy(`${text}\n${url}`, 'invite')
    } catch {
      // Share sheet dismissed.
    }
  }

  const room = online.room
  const seats = room?.seats ?? []
  const me = seats.find((seat) => seat.name === online.seatName)
  const isHost = Boolean(me?.isHost)
  const maxPlayers = room?.settings?.maxPlayers ?? playerCount
  const roomGame = room?.settings?.game ?? game
  const roomIsCallBreak = roomGame === 'callbreak'
  // Call Break always has 4 seats: empty ones get computer players at the start.
  const canStart = isHost && (roomIsCallBreak ? seats.length >= 1 : seats.length >= 2)

  const connectionNote = !online.connected && (
    <div className="rummy-room-server-note">
      {online.connecting ? <Loader2 size={18} className="rummy-spin" /> : <WifiOff size={18} />}
      <span>
        {online.connecting
          ? 'Waking up the game server… this can take up to a minute if nobody has played recently.'
          : online.error || 'Not connected. Retrying…'}
      </span>
    </div>
  )

  if (screen === 'waiting' && room && !hasConfirmedRules(roomGame, profile?.name)) {
    return (
      <RulesGate
        game={roomGame}
        players={[profile?.name || 'Player']}
        onDone={() => setRulesTick((tick) => tick + 1)}
        onBack={handleLeave}
      />
    )
  }

  return (
    <main className="rummy-home rummy-lobby-screen">
      <header className="rummy-home-header">
        <button type="button" className="rummy-back-button" onClick={handleBack}>
          <ArrowLeft size={18} />
          {screen === 'waiting' ? 'Leave Room' : 'Back'}
        </button>
        <div className="rummy-lobby-header-right">
          <RummyWalletButton />
        </div>
      </header>

      <section className="rummy-lobby-content">
        <div className="rummy-lobby-form">
          {connectionNote}

          {screen === 'options' && (
            <>
              <div className="rummy-lobby-section-heading">
                <Globe size={21} />
                <h2>{GAME_INFO[game]?.name ?? 'Rummy'} · Online Multiplayer</h2>
              </div>
              <p className="rummy-lobby-description">
                Play live with friends on their own phones, {profile?.avatar} {profile?.name}.
              </p>

              <div className="rummy-online-options">
                <button type="button" className="rummy-online-option" onClick={() => { setScreen('create'); setError('') }}>
                  <div className="rummy-online-option-icon"><Plus size={27} /></div>
                  <div>
                    <h3>Create Room</h3>
                    <p>Start a table and invite your friends.</p>
                  </div>
                </button>
                <button type="button" className="rummy-online-option" onClick={() => { setScreen('join'); setError('') }}>
                  <div className="rummy-online-option-icon"><LogIn size={27} /></div>
                  <div>
                    <h3>Join Room</h3>
                    <p>Enter a friend's room code.</p>
                  </div>
                </button>
                <button type="button" className="rummy-online-option" onClick={handleRandom} disabled={pending}>
                  <div className="rummy-online-option-icon"><Shuffle size={27} /></div>
                  <div>
                    <h3>Join Random Room</h3>
                    <p>Jump into any open public table.</p>
                  </div>
                </button>
              </div>
            </>
          )}

          {screen === 'create' && (
            <>
              <div className="rummy-lobby-section-heading">
                <Plus size={21} />
                <h2>Create a {isCallBreak ? 'Call Break' : 'Rummy'} Room</h2>
              </div>

              {isCallBreak && (
                <p className="rummy-lobby-description">
                  4 seats · 5 rounds · spades are trump. Empty seats are filled with computer players when you start.
                </p>
              )}

              {!isCallBreak && (
              <div className="rummy-lobby-field">
                <label>Table Size</label>
                <div className="rummy-player-count-grid">
                  {[2, 3, 4, 5, 6].map((count) => (
                    <button
                      key={count}
                      type="button"
                      className={`rummy-player-count-button ${playerCount === count ? 'selected' : ''}`}
                      onClick={() => setPlayerCount(count)}
                    >
                      <Users size={19} />
                      <strong>{count}</strong>
                      <span>Players</span>
                    </button>
                  ))}
                </div>
              </div>

              )}

              {!isCallBreak && (
              <div className="rummy-lobby-field">
                <label htmlFor="online-score-limit">Score Limit</label>
                <select id="online-score-limit" value={scoreLimit} onChange={(event) => setScoreLimit(Number(event.target.value))}>
                  {[101, 151, 201, 251].map((limit) => (
                    <option key={limit} value={limit}>{limit} Points</option>
                  ))}
                </select>
              </div>
              )}

              <div className="rummy-lobby-field">
                <label htmlFor="online-entry-fee">Entry Fee Per Player</label>
                <select
                  id="online-entry-fee"
                  value={isGoogle ? entryFee : 0}
                  disabled={!isGoogle}
                  onChange={(event) => setEntryFee(Number(event.target.value))}
                >
                  {[0, 10, 25, 50, 100, 200].map((fee) => (
                    <option key={fee} value={fee}>{fee === 0 ? 'Free room' : `${fee} Coins`}</option>
                  ))}
                </select>
                <p className="rummy-lobby-hint">
                  {!isGoogle
                    ? 'Coin rooms are for signed-in players. Log in or sign up from your profile to create one.'
                    : entryFee > 0
                      ? `Every player pays ${entryFee} coins when the match starts. The winner takes the whole pool${isCallBreak ? ' (tied winners share it)' : ''}. Only signed-in players can join.`
                      : 'No coins needed. Anyone can join, including guests.'}
                </p>
              </div>

              <div className="rummy-lobby-field">
                <label>Who can join</label>
                <div className="rummy-online-options">
                  <button
                    type="button"
                    className={`rummy-online-option ${isPublic ? 'selected' : ''}`}
                    onClick={() => setIsPublic(true)}
                  >
                    <div className="rummy-online-option-icon"><Globe size={24} /></div>
                    <div>
                      <h3>Public</h3>
                      <p>Friends with the code, plus random players.</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`rummy-online-option ${!isPublic ? 'selected' : ''}`}
                    onClick={() => setIsPublic(false)}
                  >
                    <div className="rummy-online-option-icon"><Lock size={24} /></div>
                    <div>
                      <h3>Private</h3>
                      <p>Only people with the code or invite link.</p>
                    </div>
                  </button>
                </div>
              </div>

              {error && <p className="rummy-lobby-error">{error}</p>}

              <button
                type="button"
                className="rummy-continue-button rummy-lobby-start-button"
                onClick={handleCreate}
                disabled={pending || !online.connected}
              >
                {pending ? <Loader2 size={20} className="rummy-spin" /> : <Plus size={20} />}
                Create Room
              </button>
            </>
          )}

          {screen === 'join' && (
            <>
              <div className="rummy-lobby-section-heading">
                <LogIn size={21} />
                <h2>Join a Room</h2>
              </div>

              <div className="rummy-lobby-field">
                <label htmlFor="join-room-code">Room Code</label>
                <input
                  id="join-room-code"
                  className="rummy-room-code-input"
                  type="text"
                  value={joinCode}
                  maxLength={6}
                  autoComplete="off"
                  placeholder="ABC123"
                  onChange={(event) => {
                    setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                    setError('')
                  }}
                  onKeyDown={(event) => event.key === 'Enter' && handleJoin()}
                />
              </div>

              {error && <p className="rummy-lobby-error">{error}</p>}

              <button
                type="button"
                className="rummy-continue-button rummy-lobby-start-button"
                onClick={handleJoin}
                disabled={pending || !online.connected}
              >
                {pending ? <Loader2 size={20} className="rummy-spin" /> : <LogIn size={20} />}
                Join Room
              </button>
            </>
          )}

          {screen === 'options' && error && <p className="rummy-lobby-error">{error}</p>}

          {screen === 'waiting' && room && (
            <div className="rummy-room-waiting">
              <div className="rummy-room-success">
                <Check size={20} />
                {isHost ? 'Room Created' : 'Joined Room'} · {GAME_INFO[roomGame]?.name ?? 'Rummy'}
              </div>

              <div className="rummy-room-code-card">
                <span>ROOM CODE</span>
                <strong>{room.code}</strong>
                <button type="button" onClick={() => copy(room.code, 'code')}>
                  {copied === 'code' ? <Check size={18} /> : <Copy size={18} />}
                  {copied === 'code' ? 'Copied' : 'Copy Code'}
                </button>
              </div>

              {room.settings?.entryFee > 0 && (
                <div className="rummy-room-fee">
                  <Coins size={18} />
                  <span>
                    Entry fee <strong>{room.settings.entryFee} coins</strong> per player · winner takes{' '}
                    <strong>{(room.settings.entryFee * seats.filter((seat) => !seat.isBot).length).toLocaleString('en-IN')} coins</strong>
                  </span>
                </div>
              )}

              <div className="rummy-room-share-actions">
                <button type="button" onClick={share}>
                  <Share2 size={18} />
                  {copied === 'invite' ? 'Invite Copied' : 'Share Invitation'}
                </button>
                <button type="button" onClick={() => copy(getRoomUrl(room.code), 'link')}>
                  {copied === 'link' ? <Check size={18} /> : <Copy size={18} />}
                  {copied === 'link' ? 'Link Copied' : 'Copy Invite Link'}
                </button>
              </div>

              <div className="rummy-room-player-heading">
                <Users size={19} />
                Players
                <span>{seats.length} / {maxPlayers}</span>
              </div>

              <div className="rummy-room-player-list">
                {seats.map((seat) => (
                  <div className={`rummy-room-player ${seat.connected ? '' : 'waiting'}`} key={seat.name}>
                    <div className="rummy-room-avatar">
                      {seat.isHost ? <Crown size={20} /> : <span>{seat.avatar}</span>}
                    </div>
                    <div>
                      <strong>{seat.name}{seat.name === online.seatName ? ' (You)' : ''}</strong>
                      <span>{seat.isBot ? 'Computer player' : seat.connected ? 'Ready' : 'Reconnecting…'}</span>
                    </div>
                    {seat.isHost && <span className="rummy-room-host-badge">HOST</span>}
                    {seat.isBot && <span className="rummy-room-waiting-badge">BOT</span>}
                  </div>
                ))}

                {Array.from({ length: Math.max(0, maxPlayers - seats.length) }, (_, index) => (
                  <div className="rummy-room-player waiting" key={`empty-${index}`}>
                    <div className="rummy-room-avatar"><UserPlus size={20} /></div>
                    <div>
                      <strong>Waiting for player</strong>
                      <span>Share the code to fill this seat</span>
                    </div>
                    <span className="rummy-room-waiting-badge">OPEN</span>
                  </div>
                ))}
              </div>

              {isHost && (
                <div className="rummy-room-share-actions">
                  <button type="button" onClick={() => run(addComputerPlayer)} disabled={seats.length >= maxPlayers}>
                    <Bot size={18} /> Add Computer
                  </button>
                  <button type="button" onClick={() => run(removeComputerPlayer)} disabled={!seats.some((seat) => seat.isBot)}>
                    <UserMinus size={18} /> Remove Computer
                  </button>
                </div>
              )}

              {error && <p className="rummy-lobby-error">{error}</p>}

              {isHost ? (
                <button
                  type="button"
                  className="rummy-continue-button rummy-lobby-start-button"
                  onClick={() => run(startOnlineGame)}
                  disabled={!canStart || pending}
                >
                  <Gamepad2 size={20} />
                  {!canStart
                    ? 'Waiting for players…'
                    : roomIsCallBreak && seats.length < maxPlayers
                      ? `Start Game · ${maxPlayers - seats.length} computer player${maxPlayers - seats.length === 1 ? '' : 's'} join`
                      : `Start Game · ${seats.length} players`}
                </button>
              ) : (
                <div className="rummy-room-server-note">
                  <Loader2 size={18} className="rummy-spin" />
                  <span>Waiting for the host to start the game…</span>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
