
import { useEffect, useState } from 'react'
import {
  Coins,
  Gift,
  CalendarCheck,
  ArrowRight,
  Sparkles
} from 'lucide-react'

import {
  getWallet,
  claimWelcomeBonus,
  claimDailyBonus,
  getDailyBonusStatus
} from '../engine/walletManager'

export default function WalletOnboarding({ onContinue }) {
  const [wallet, setWallet] = useState(getWallet())
  const [dailyStatus, setDailyStatus] = useState(getDailyBonusStatus())
  const [message, setMessage] = useState('')
  const [showDetails, setShowDetails] = useState(false)

  useEffect(() => {
    const result = claimWelcomeBonus()

    setWallet(result.wallet)
    setDailyStatus(getDailyBonusStatus())
    setMessage(result.message)
  }, [])

  const handleDailyBonus = () => {
    const result = claimDailyBonus()

    setWallet(result.wallet)
    setDailyStatus(getDailyBonusStatus())
    setMessage(result.message)
  }

  return (
    <main className="rummy-wallet-screen">
      <section className="rummy-wallet-card">
        <div className="rummy-wallet-icon">
          <Gift size={42} />
        </div>

        <span className="rummy-wallet-tag">
          <Sparkles size={15} />
          Welcome to GameScore
        </span>

        <h1>Your wallet</h1>

        <p className="rummy-wallet-description">
          Manage your free virtual coins and collect daily rewards.
        </p>

        <div className="rummy-welcome-coins">
          <Coins size={34} />
          <div>
            <strong>{wallet.balance.toLocaleString('en-IN')}</strong>
            <span>Available Coins</span>
          </div>
        </div>

        <div className="rummy-wallet-info">
          <div className="rummy-wallet-info-icon">
            <CalendarCheck size={23} />
          </div>

          <div>
            <strong>Daily Bonus</strong>
            <p>Claim 200 free coins every 24 hours.</p>
          </div>
        </div>

        <button
          className="rummy-continue-button"
          onClick={handleDailyBonus}
          disabled={!dailyStatus.available}
        >
          {dailyStatus.available
            ? 'Claim 200 Daily Coins'
            : 'Daily Bonus Already Claimed'}
        </button>

        {message && (
          <p className="rummy-wallet-message" role="status">
            {message}
          </p>
        )}

        <button
          className="rummy-wallet-details-button"
          onClick={() => setShowDetails(!showDetails)}
        >
          {showDetails ? 'Hide wallet details' : 'How do coins work?'}
        </button>

        {showDetails && (
          <div className="rummy-wallet-details">
            <p>• 1,000 welcome coins are credited once.</p>
            <p>• 200 daily coins are available every 24 hours.</p>
            <p>• Coins can be used as entry fees in eligible games.</p>
            <p>• Coins have no cash value and cannot be withdrawn.</p>
          </div>
        )}

        <button
          className="rummy-continue-button"
          onClick={onContinue}
        >
          Continue to GameScore
          <ArrowRight size={19} />
        </button>

        <p className="rummy-wallet-note">
          Virtual coins only · No real-money transactions
        </p>
      </section>
    </main>
  )
}
