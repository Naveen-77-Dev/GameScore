
import { useState } from 'react'
import {
  ArrowLeft,
  Users,
  Coins,
  Gamepad2,
  Globe,
  Monitor,
  ShieldCheck,
  Plus,
  LogIn,
  Copy,
  Check,
  Share2,
  Crown,
  UserPlus,
  Lock,
  QrCode,
  Bot,
  User
} from 'lucide-react'

import RummyWalletButton from './RummyWalletButton'
import OnlineLobby from './OnlineLobby'
import { isOnlineAvailable } from '../online/onlineClient'
import { getWallet } from '../engine/walletManager'
import { BOT_NAMES, AVATARS } from '../util/gameConstants'

export default function RummyLobby({ mode, profile, initialJoinCode, onBack, onStart }) {
  const isOnline = mode === 'online'
  const isComputer = mode === 'computer'
  const myName = profile?.name || 'Player 1'

  const [onlineScreen, setOnlineScreen] = useState('options')
  const [joinMethod, setJoinMethod] = useState('code')
  const [playerCount, setPlayerCount] = useState(isComputer ? 4 : 2)
  const [entryFee, setEntryFee] = useState(0)
  const [scoreLimit, setScoreLimit] = useState(101)

  // Each seat can be a human (pass & play) or a computer opponent.
  const [seats, setSeats] = useState(() => {
    const botNames = BOT_NAMES.filter(
      name => name.toLowerCase() !== myName.toLowerCase()
    )
    return Array.from({ length: 6 }, (_, i) => {
      if (i === 0) return { name: myName, isBot: false }
      return isComputer
        ? { name: botNames[i - 1], isBot: true }
        : { name: `Player ${i + 1}`, isBot: false }
    })
  })
  const playerNames = seats.map(seat => seat.name)

  const toggleSeatBot = index => {
    setSeats(previous =>
      previous.map((seat, i) => {
        if (i !== index || i === 0) return seat
        const isBot = !seat.isBot
        const used = new Set(previous.map(item => item.name.toLowerCase()))
        const botName =
          BOT_NAMES.find(name => !used.has(name.toLowerCase())) ||
          `Bot ${i + 1}`
        return {
          isBot,
          name: isBot ? botName : `Player ${i + 1}`
        }
      })
    )
  }

  const [roomCode, setRoomCode] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [roomConfig, setRoomConfig] = useState(null)

  const prizePool = playerCount * entryFee

  const updatePlayerName = (index, value) => {
    setSeats(previous =>
      previous.map((seat, i) => i === index ? { ...seat, name: value } : seat)
    )
  }

  const handleLocalStart = () => {
    const selectedNames = playerNames
      .slice(0, playerCount)
      .map(name => name.trim())

    if (selectedNames.some(name => !name)) {
      setError('Please enter a name for every player.')
      return
    }

    if (selectedNames.some(name => name.length > 20)) {
      setError('Player names cannot exceed 20 characters.')
      return
    }

    const uniqueNames = new Set(
      selectedNames.map(name => name.toLowerCase())
    )

    if (uniqueNames.size !== selectedNames.length) {
      setError('Each player must have a different name.')
      return
    }

    if (entryFee > getWallet().balance) {
      setError(
        `You need ${entryFee} coins to join. Claim your daily bonus from the wallet or choose a lower entry fee.`
      )
      return
    }

    setError('')

    const players = seats.slice(0, playerCount).map((seat, index) => ({
      name: selectedNames[index],
      isBot: seat.isBot,
      avatar: seat.isBot
        ? '🤖'
        : index === 0 && profile?.avatar
          ? profile.avatar
          : AVATARS[index % AVATARS.length]
    }))

    const result = onStart?.({
      mode: players.some(player => player.isBot) && players.filter(player => !player.isBot).length === 1
        ? 'computer'
        : 'local',
      playerCount,
      players,
      playerNames: selectedNames,
      playerName: selectedNames[0],
      entryFee,
      scoreLimit,
      prizePool,
      createdAt: new Date().toISOString()
    })

    if (result && result.success === false) {
      setError(result.message)
    }
  }

  const generateRoomCode = () => {
    const characters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    const values = new Uint8Array(6)

    if (window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(values)
    } else {
      for (let i = 0; i < values.length; i++) {
        values[i] = Math.floor(Math.random() * 256)
      }
    }

    return Array.from(
      values,
      value => characters[value % characters.length]
    ).join('')
  }

  const handleCreateRoom = () => {
    const code = generateRoomCode()

    const config = {
      mode: 'online',
      roomCode: code,
      playerCount,
      entryFee,
      scoreLimit,
      prizePool,
      createdAt: new Date().toISOString()
    }

    setRoomCode(code)
    setRoomConfig(config)
    setError('')
    setOnlineScreen('waiting')
  }

  const handleJoinRoom = () => {
    const code = joinCode.trim().toUpperCase()

    if (code.length !== 6) {
      setError('Please enter a valid 6-character room code.')
      return
    }

    setError(
      'Online room joining is not connected yet. A multiplayer server is required.'
    )
  }

  const getRoomUrl = () => {
    return `${window.location.origin}${window.location.pathname}?room=${roomCode}`
  }

  const handleCopy = async text => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Unable to copy. Please copy the code manually.')
    }
  }

  const handleShare = async () => {
    const shareData = {
      title: 'GameScore Rummy',
      text: `Join my GameScore Rummy room. Room code: ${roomCode}`,
      url: getRoomUrl()
    }

    try {
      if (navigator.share) {
        await navigator.share(shareData)
      } else {
        await handleCopy(`${shareData.text}\n${shareData.url}`)
      }
    } catch {
      // The user may cancel the share dialog.
    }
  }

  const handleStartOnlinePreview = () => {
    if (!roomConfig) return

    onStart?.({
      ...roomConfig,
      playerName: 'Host',
      playerNames: ['Host'],
      isPreview: true
    })
  }

  const handleBack = () => {
    if (isOnline && onlineScreen === 'waiting') {
      setOnlineScreen('create')
      return
    }

    if (
      isOnline &&
      (onlineScreen === 'create' || onlineScreen === 'join')
    ) {
      setOnlineScreen('options')
      setError('')
      return
    }

    onBack?.()
  }

  // Called as a function (not <PlayerCountSelector />) so React keeps its inputs between renders.
  const renderPlayerCountSelector = () => (
    <div className="rummy-player-count-grid">
      {[2, 3, 4, 5, 6].map(count => (
        <button
          key={count}
          type="button"
          className={`rummy-player-count-button ${
            playerCount === count ? 'selected' : ''
          }`}
          onClick={() => setPlayerCount(count)}
        >
          <Users size={19} />
          <strong>{count}</strong>
          <span>Players</span>
        </button>
      ))}
    </div>
  )

  // Called as a function (not <PrizePool />) so React keeps its inputs between renders.
  const renderPrizePool = () => (
    <div className="rummy-lobby-summary">
      <div className="rummy-lobby-summary-icon">
        <Coins size={30} />
      </div>

      <div className="rummy-lobby-summary-details">
        <strong>Potential Prize Pool</strong>
        <p>{prizePool.toLocaleString('en-IN')} Coins</p>
        <span>
          {playerCount} players × {entryFee} coins
        </span>
      </div>
    </div>
  )

  // Called as a function (not <SettingsFields />) so React keeps its inputs between renders.
  const renderSettingsFields = () => (
    <>
      <div className="rummy-lobby-field">
        <label htmlFor="rummy-entry-fee">
          Entry Fee Per Person
        </label>

        <select
          id="rummy-entry-fee"
          value={entryFee}
          onChange={event => setEntryFee(Number(event.target.value))}
        >
          {[0, 10, 25, 50, 100, 200].map(fee => (
            <option value={fee} key={fee}>
              {fee} Coins
            </option>
          ))}
        </select>
      </div>

      <div className="rummy-lobby-field">
        <label htmlFor="rummy-score-limit">
          Score Limit
        </label>

        <select
          id="rummy-score-limit"
          value={scoreLimit}
          onChange={event => setScoreLimit(Number(event.target.value))}
        >
          {[101, 151, 201, 251].map(limit => (
            <option value={limit} key={limit}>
              {limit} Points
            </option>
          ))}
        </select>
      </div>
    </>
  )

  if (isOnline && isOnlineAvailable()) {
    return (
      <OnlineLobby
        profile={profile}
        initialJoinCode={initialJoinCode}
        onBack={onBack}
        onStart={onStart}
      />
    )
  }

  return (
    <main className="rummy-home rummy-lobby-screen">
      <header className="rummy-home-header">
        <button
          type="button"
          className="rummy-back-button"
          onClick={handleBack}
        >
          <ArrowLeft size={18} />
          Back
        </button>

        <div className="rummy-lobby-header-right">
          <RummyWalletButton />
        </div>
      </header>

      <section className="rummy-lobby-content">
        <div className="rummy-lobby-form">

          {!isOnline && (
            <>
              <div className="rummy-lobby-section-heading">
                {isComputer ? <Bot size={21} /> : <Monitor size={21} />}
                <h2>{isComputer ? 'Play vs Computer' : 'Local Multiplayer'}</h2>
              </div>

              <p className="rummy-lobby-description">
                {isComputer
                  ? 'Challenge computer opponents. Switch any seat to a human for pass & play.'
                  : 'Play Rummy with friends on the same device. Fill empty seats with computer players.'}
              </p>

              <div className="rummy-lobby-field">
                <label>Number of Players</label>
                {renderPlayerCountSelector()}
              </div>

              <div className="rummy-lobby-field">
                <label>Players</label>

                <div className="rummy-player-name-list">
                  {Array.from({ length: playerCount }, (_, index) => (
                    <div className="rummy-player-name-field" key={index}>
                      <label className="rummy-player-name-label">
                        <span className="rummy-player-number">
                          {index + 1}
                        </span>
                        {index === 0 ? 'You' : `Seat ${index + 1}`}
                        {index > 0 && (
                          <button
                            type="button"
                            className={`rummy-seat-type ${seats[index].isBot ? 'is-bot' : ''}`}
                            onClick={() => toggleSeatBot(index)}
                            title="Switch between a human player and a computer player"
                          >
                            {seats[index].isBot ? <Bot size={14} /> : <User size={14} />}
                            {seats[index].isBot ? 'Computer' : 'Human'}
                          </button>
                        )}
                      </label>

                      <input
                        type="text"
                        value={playerNames[index]}
                        maxLength={20}
                        placeholder={`Enter Player ${index + 1} name`}
                        onChange={event =>
                          updatePlayerName(index, event.target.value)
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>

              {renderSettingsFields()}
              {renderPrizePool()}

              {error && (
                <p className="rummy-lobby-error">{error}</p>
              )}

              <button
                type="button"
                className="rummy-continue-button rummy-lobby-start-button"
                onClick={handleLocalStart}
              >
                <Gamepad2 size={20} />
                Start Game
              </button>
            </>
          )}

          {isOnline && (
            <>
              {onlineScreen === 'options' && (
                <>
                  <div className="rummy-lobby-section-heading">
                    <Globe size={21} />
                    <h2>Online Multiplayer</h2>
                  </div>

                  <p className="rummy-lobby-description">
                    Play with friends or other players online.
                  </p>

                  <div className="rummy-online-options">
                    <button
                      type="button"
                      className="rummy-online-option"
                      onClick={() => {
                        setOnlineScreen('create')
                        setError('')
                      }}
                    >
                      <div className="rummy-online-option-icon">
                        <Plus size={27} />
                      </div>

                      <div>
                        <h3>Create Room</h3>
                        <p>Create a room and invite your friends.</p>
                      </div>
                    </button>

                    <button
                      type="button"
                      className="rummy-online-option"
                      onClick={() => {
                        setOnlineScreen('join')
                        setError('')
                      }}
                    >
                      <div className="rummy-online-option-icon">
                        <LogIn size={27} />
                      </div>

                      <div>
                        <h3>Join Room</h3>
                        <p>Join an existing room using a room code.</p>
                      </div>
                    </button>
                  </div>
                </>
              )}

              {onlineScreen === 'create' && (
                <>
                  <div className="rummy-lobby-section-heading">
                    <Plus size={21} />
                    <h2>Create a Room</h2>
                  </div>

                  <p className="rummy-lobby-description">
                    Configure your game and create a room for your friends.
                  </p>

                  <div className="rummy-lobby-field">
                    <label>Number of Players</label>
                    {renderPlayerCountSelector()}
                  </div>

                  {renderSettingsFields()}
                  {renderPrizePool()}

                  {error && (
                    <p className="rummy-lobby-error">{error}</p>
                  )}

                  <button
                    type="button"
                    className="rummy-continue-button rummy-lobby-start-button rummy-create-room-button"
                    onClick={handleCreateRoom}
                  >
                    <Plus size={21} />
                    Create Room
                  </button>

                  <p className="rummy-lobby-footer">
                    Your unique room code will be generated after creation.
                  </p>
                </>
              )}

              {onlineScreen === 'join' && (
                <>
                  <div className="rummy-lobby-section-heading">
                    <LogIn size={21} />
                    <h2>Join a Game</h2>
                  </div>

                  <div className="rummy-online-options">
                    <button
                      type="button"
                      className={`rummy-online-option ${
                        joinMethod === 'code' ? 'selected' : ''
                      }`}
                      onClick={() => {
                        setJoinMethod('code')
                        setError('')
                      }}
                    >
                      <div className="rummy-online-option-icon">
                        <Lock size={27} />
                      </div>

                      <div>
                        <h3>Join Using Room Code</h3>
                        <p>Enter the unique code shared by your friend.</p>
                      </div>
                    </button>

                    <button
                      type="button"
                      className={`rummy-online-option ${
                        joinMethod === 'random' ? 'selected' : ''
                      }`}
                      onClick={() => {
                        setJoinMethod('random')
                        setError('')
                      }}
                    >
                      <div className="rummy-online-option-icon">
                        <Users size={27} />
                      </div>

                      <div>
                        <h3>Join Random Room</h3>
                        <p>Find an available room with other players.</p>
                      </div>
                    </button>
                  </div>

                  {joinMethod === 'code' && (
                    <div className="rummy-lobby-field">
                      <label htmlFor="join-room-code">
                        Enter Room Code
                      </label>

                      <input
                        id="join-room-code"
                        className="rummy-room-code-input"
                        type="text"
                        value={joinCode}
                        maxLength={6}
                        placeholder="D D D D D D"
                        onChange={event => {
                          setJoinCode(
                            event.target.value
                              .toUpperCase()
                              .replace(/[^A-Z0-9]/g, '')
                          )
                          setError('')
                        }}
                      />

                      <button
                        type="button"
                        className="rummy-continue-button rummy-lobby-start-button rummy-join-room-button"
                        onClick={handleJoinRoom}
                      >
                        <LogIn size={20} />
                        Join Room
                      </button>
                    </div>
                  )}

                  {joinMethod === 'random' && (
                    <div className="rummy-random-room-panel">
                      <p>
                        Find an available online room and play with other players.
                      </p>

                      <button
                        type="button"
                        className="rummy-continue-button rummy-random-room-button"
                        onClick={() =>
                          setError(
                            'Random matchmaking requires the online multiplayer server. This feature is not connected yet.'
                          )
                        }
                      >
                        <Globe size={21} />
                        <span>Find Random Room</span>
                      </button>
                    </div>
                  )}

                  {error && (
                    <p className="rummy-lobby-error">{error}</p>
                  )}
                </>
              )}

              {onlineScreen === 'waiting' && roomConfig && (
                <div className="rummy-room-waiting">
                  <div className="rummy-room-success">
                    <Check size={20} />
                    Room Created
                  </div>

                  <div className="rummy-lobby-section-heading">
                    <Users size={21} />
                    <h2>Your Room is Ready!</h2>
                  </div>

                  <p className="rummy-lobby-description">
                    Share this room code with your friends.
                  </p>

                  <div className="rummy-room-code-card">
                    <span>ROOM CODE</span>
                    <strong>{roomCode}</strong>

                    <button
                      type="button"
                      onClick={() => handleCopy(roomCode)}
                    >
                      {copied ? <Check size={18} /> : <Copy size={18} />}
                      {copied ? 'Copied' : 'Copy Code'}
                    </button>
                  </div>

                  <div className="rummy-room-share-actions">
                    <button type="button" onClick={handleShare}>
                      <Share2 size={18} />
                      Share Invitation
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopy(getRoomUrl())}
                    >
                      <Copy size={18} />
                      Copy Invite Link
                    </button>
                  </div>

                  <div className="rummy-room-qr-placeholder">
                    <QrCode size={42} />
                    <span>
                      QR code will be available with server integration.
                    </span>
                  </div>

                  <div className="rummy-room-player-heading">
                    <Users size={19} />
                    Players
                    <span>1 / {playerCount}</span>
                  </div>

                  <div className="rummy-room-player-list">
                    <div className="rummy-room-player">
                      <div className="rummy-room-avatar">
                        <Crown size={20} />
                      </div>

                      <div>
                        <strong>Host</strong>
                        <span>You</span>
                      </div>

                      <span className="rummy-room-host-badge">HOST</span>
                    </div>

                    {Array.from(
                      { length: playerCount - 1 },
                      (_, index) => (
                        <div
                          className="rummy-room-player waiting"
                          key={index}
                        >
                          <div className="rummy-room-avatar">
                            <UserPlus size={20} />
                          </div>

                          <div>
                            <strong>Waiting for player</strong>
                            <span>Empty slot</span>
                          </div>

                          <span className="rummy-room-waiting-badge">
                            WAITING
                          </span>
                        </div>
                      )
                    )}
                  </div>

                  {renderPrizePool()}

                  <div className="rummy-room-server-note">
                    <ShieldCheck size={18} />
                    <span>
                      This is a frontend preview. Real room creation,
                      joining and player synchronization require backend
                      integration.
                    </span>
                  </div>

                  <button
                    type="button"
                    className="rummy-continue-button rummy-lobby-start-button"
                    onClick={handleStartOnlinePreview}
                  >
                    <Gamepad2 size={20} />
                    Start Preview
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </main>
  )
}
