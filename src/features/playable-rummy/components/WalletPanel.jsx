
import { useEffect, useState } from 'react'
import {
  Coins,
  Gift,
  Clock,
  History,
  TrendingUp,
  X,
  Calendar
} from 'lucide-react'

import {
  getWallet,
  claimDailyBonus,
  getDailyBonusStatus
} from '../engine/walletManager'

export default function WalletPanel({ isOpen, onClose }) {
  const [wallet, setWallet] = useState(getWallet())
  const [bonusStatus, setBonusStatus] = useState(getDailyBonusStatus())
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!isOpen) return

    const updateStatus = () => {
      setWallet(getWallet())
      setBonusStatus(getDailyBonusStatus())
    }

    updateStatus()
    const interval = setInterval(updateStatus, 1000)

    return () => clearInterval(interval)
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return

    const handleEscape = (event) => {
      if (event.key === 'Escape') onClose?.()
    }

    document.addEventListener('keydown', handleEscape)

    return () => document.removeEventListener('keydown', handleEscape)
  }, [isOpen, onClose])

  const handleClaimBonus = () => {
    const result = claimDailyBonus()
    setWallet(result.wallet)
    setBonusStatus(getDailyBonusStatus())
    setMessage(result.message)
  }

  const formatTime = (milliseconds) => {
    const totalSeconds = Math.ceil(milliseconds / 1000)
    const hours = Math.floor(totalSeconds / 3600)
    const minutes = Math.floor((totalSeconds % 3600) / 60)
    const seconds = totalSeconds % 60

    return [
      String(hours).padStart(2, '0'),
      String(minutes).padStart(2, '0'),
      String(seconds).padStart(2, '0')
    ].join(':')
  }

  const formatDate = (date) =>
    new Date(date).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })

  const getTransactionName = (type) => {
    const names = {
      welcome_bonus: 'Welcome Bonus',
      daily_bonus: 'Daily Bonus',
      match_win: 'Match Reward',
      match_refund: 'Entry Fee Refund',
      match_entry: 'Match Entry Fee'
    }

    return names[type] || 'Wallet Transaction'
  }

  if (!isOpen) return null

  return (
    <div className="rummy-wallet-overlay" onClick={onClose}>
      <section
        className="rummy-wallet-modal"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="rummy-wallet-title"
      >
        <header className="rummy-wallet-modal-header">
          <div className="rummy-wallet-heading">
            <Coins size={25} />
            <div>
              <h2 id="rummy-wallet-title">My Wallet</h2>
              <p>Manage your GameScore coins</p>
            </div>
          </div>

          <button
            className="rummy-wallet-close"
            onClick={onClose}
            aria-label="Close wallet"
          >
            <X size={22} />
          </button>
        </header>

        <div className="rummy-wallet-modal-content">
          <div className="rummy-wallet-balance">
            <span>AVAILABLE BALANCE</span>

            <div className="rummy-wallet-balance-amount">
              <Coins size={30} />
              <h1>{wallet.balance.toLocaleString('en-IN')}</h1>
              <span>Coins</span>
            </div>

            <p>Your virtual GameScore balance</p>
          </div>

          <div className="rummy-daily-bonus">
            <div className="rummy-daily-bonus-info">
              <Gift size={24} />
              <div>
                <h3>Daily Bonus</h3>
                <p>Claim 200 free coins every 24 hours.</p>
              </div>
            </div>

            {bonusStatus.available ? (
              <button
                className="rummy-claim-button"
                onClick={handleClaimBonus}
              >
                <Gift size={18} />
                Claim 200 Coins
              </button>
            ) : (
              <div className="rummy-bonus-countdown">
                <Clock size={17} />
                <span>
                  Available in {formatTime(bonusStatus.remainingMilliseconds)}
                </span>
              </div>
            )}

            {message && (
              <p className="rummy-wallet-message">{message}</p>
            )}
          </div>

          <div className="rummy-transaction-section">
            <div className="rummy-transaction-heading">
              <History size={20} />
              <h3>Transaction History</h3>
            </div>

            {wallet.transactions.length === 0 ? (
              <div className="rummy-empty-transactions">
                <Calendar size={30} />
                <p>No transactions yet.</p>
                <span>Your coin activity will appear here.</span>
              </div>
            ) : (
              <div className="rummy-transaction-list">
                {wallet.transactions.map((transaction) => (
                  <div
                    className="rummy-transaction-item"
                    key={transaction.id}
                  >
                    <div className="rummy-transaction-icon">
                      <TrendingUp size={19} />
                    </div>

                    <div className="rummy-transaction-details">
                      <strong>
                        {getTransactionName(transaction.type)}
                      </strong>
                      <span>{formatDate(transaction.date)}</span>
                    </div>

                    <strong
                      className={`rummy-transaction-amount ${
                        transaction.amount < 0 ? 'negative' : ''
                      }`}
                    >
                      {transaction.amount > 0 ? '+' : ''}
                      {transaction.amount.toLocaleString('en-IN')} Coins
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
