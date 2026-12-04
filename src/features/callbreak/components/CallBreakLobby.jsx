import { useState } from 'react'
import { ArrowLeft, Bot, Gamepad2, Monitor, User, Coins, Globe } from 'lucide-react'

import RummyWalletButton from '../../playable-rummy/components/RummyWalletButton'
import OnlineLobby from '../../playable-rummy/components/OnlineLobby'
import { isOnlineAvailable } from '../../playable-rummy/online/onlineClient'
import { getWallet } from '../../playable-rummy/engine/walletManager'
import { BOT_NAMES, AVATARS } from '../../playable-rummy/util/gameConstants'
import { BID_SECONDS, MAX_BID, MIN_BID, PLAYER_COUNT, TOTAL_ROUNDS } from '../engine/callBreakEngine'
import '../styles/callbreak.css'

const ENTRY_FEES = [0, 10, 25, 50, 100, 200]

// Set up a Call Break table: always 4 seats. Offline, each seat after yours is
// a human (pass & play on this device) or a computer player.
export default function CallBreakLobby({ mode, profile, initialJoinCode, onBack, onStart }) {
  const isComputer = mode === 'computer'
  const myName = profile?.name || 'Player 1'
  const [entryFee, setEntryFee] = useState(0)
  const [error, setError] = useState('')
  const [seats, setSeats] = useState(() => {
    const botNames = BOT_NAMES.filter((name) => name.toLowerCase() !== myName.toLowerCase())
    return Array.from({ length: PLAYER_COUNT }, (_, index) => {
      if (index === 0) return { name: myName, isBot: false }
      return isComputer ? { name: botNames[index - 1], isBot: true } : { name: `Player ${index + 1}`, isBot: false }
    })
  })

  if (mode === 'online') {
    if (isOnlineAvailable()) {
      return (
        <OnlineLobby game="callbreak" profile={profile} initialJoinCode={initialJoinCode} onBack={onBack} onStart={onStart} />
      )
    }
    return (
      <main className="rummy-home rummy-lobby-screen">
        <header className="rummy-home-header">
          <button type="button" className="rummy-back-button" onClick={onBack}>
            <ArrowLeft size={18} /> Back
          </button>
        </header>
        <section className="rummy-lobby-content">
          <div className="rummy-lobby-form">
            <div className="rummy-lobby-section-heading">
              <Globe size={21} />
              <h2>Online Call Break</h2>
            </div>
            <p className="rummy-lobby-description">
              Online rooms need the GameScore game server, which isn't connected on this site yet. Play against the
              computer or pass and play on this device meanwhile.
            </p>
          </div>
        </section>
      </main>
    )
  }

  const toggleSeat = (index) => {
    setSeats((previous) =>
      previous.map((seat, i) => {
        if (i !== index || i === 0) return seat
        const isBot = !seat.isBot
        const used = new Set(previous.map((item) => item.name.toLowerCase()))
        const botName = BOT_NAMES.find((name) => !used.has(name.toLowerCase())) || `Bot ${i + 1}`
        return { isBot, name: isBot ? botName : `Player ${i + 1}` }
      })
    )
  }

  const rename = (index, value) =>
    setSeats((previous) => previous.map((seat, i) => (i === index ? { ...seat, name: value } : seat)))

  const handleStart = () => {
    const names = seats.map((seat) => seat.name.trim())
    if (names.some((name) => !name)) return setError('Please enter a name for every player.')
    if (new Set(names.map((name) => name.toLowerCase())).size !== names.length) {
      return setError('Each player must have a different name.')
    }
    if (entryFee > getWallet().balance) {
      return setError(`You need ${entryFee} coins to play. Claim your daily bonus from the wallet or choose a lower entry fee.`)
    }
    setError('')

    const players = seats.map((seat, index) => ({
      name: names[index],
      isBot: seat.isBot,
      avatar: seat.isBot ? '🤖' : index === 0 && profile?.avatar ? profile.avatar : AVATARS[index % AVATARS.length]
    }))
    const humans = players.filter((player) => !player.isBot).length

    const result = onStart?.({
      game: 'callbreak',
      mode: humans === 1 ? 'computer' : 'local',
      playerCount: PLAYER_COUNT,
      players,
      playerNames: names,
      playerName: names[0],
      entryFee,
      prizePool: entryFee * PLAYER_COUNT,
      createdAt: new Date().toISOString()
    })
    if (result && result.success === false) setError(result.message)
  }

  return (
    <main className="rummy-home rummy-lobby-screen">
      <header className="rummy-home-header">
        <button type="button" className="rummy-back-button" onClick={onBack}>
          <ArrowLeft size={18} /> Back
        </button>
        <div className="rummy-lobby-header-right">
          <RummyWalletButton />
        </div>
      </header>

      <section className="rummy-lobby-content">
        <div className="rummy-lobby-form">
          <div className="rummy-lobby-section-heading">
            {isComputer ? <Bot size={21} /> : <Monitor size={21} />}
            <h2>Call Break · {isComputer ? 'Play vs Computer' : 'Local Multiplayer'}</h2>
          </div>
          <p className="rummy-lobby-description">
            {isComputer
              ? 'Three computer opponents. Switch any seat to a human for pass & play.'
              : 'Pass one device around the table. Fill empty seats with computer players.'}
          </p>

          <div className="cb-lobby-facts">
            <div><strong>4</strong><span>players · 13 cards each</span></div>
            <div><strong>{TOTAL_ROUNDS}</strong><span>rounds · ♠ always trump</span></div>
            <div><strong>{MIN_BID}–{MAX_BID}</strong><span>bid · {BID_SECONDS}s to call</span></div>
          </div>

          <div className="rummy-lobby-field">
            <label>Players</label>
            <div className="rummy-player-name-list">
              {seats.map((seat, index) => (
                <div className="rummy-player-name-field" key={index}>
                  <label className="rummy-player-name-label">
                    <span className="rummy-player-number">{index + 1}</span>
                    {index === 0 ? 'You' : `Seat ${index + 1}`}
                    {index > 0 && (
                      <button
                        type="button"
                        className={`rummy-seat-type ${seat.isBot ? 'is-bot' : ''}`}
                        onClick={() => toggleSeat(index)}
                        title="Switch between a human player and a computer player"
                      >
                        {seat.isBot ? <Bot size={14} /> : <User size={14} />}
                        {seat.isBot ? 'Computer' : 'Human'}
                      </button>
                    )}
                  </label>
                  <input
                    type="text"
                    value={seat.name}
                    maxLength={20}
                    placeholder={`Enter Player ${index + 1} name`}
                    onChange={(event) => rename(index, event.target.value)}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="rummy-lobby-field">
            <label htmlFor="cb-entry-fee">Entry Fee</label>
            <select id="cb-entry-fee" value={entryFee} onChange={(event) => setEntryFee(Number(event.target.value))}>
              {ENTRY_FEES.map((fee) => (
                <option key={fee} value={fee}>{fee === 0 ? 'Free game' : `${fee} Coins`}</option>
              ))}
            </select>
          </div>

          <div className="rummy-lobby-summary">
            <div className="rummy-lobby-summary-icon"><Coins size={30} /></div>
            <div className="rummy-lobby-summary-details">
              <strong>Prize Pool</strong>
              <p>{(entryFee * PLAYER_COUNT).toLocaleString('en-IN')} Coins</p>
              <span>{PLAYER_COUNT} players × {entryFee} coins · top score after {TOTAL_ROUNDS} rounds wins</span>
            </div>
          </div>

          {error && <p className="rummy-lobby-error">{error}</p>}

          <button type="button" className="rummy-continue-button rummy-lobby-start-button" onClick={handleStart}>
            <Gamepad2 size={20} /> Start Game
          </button>
        </div>
      </section>
    </main>
  )
}
