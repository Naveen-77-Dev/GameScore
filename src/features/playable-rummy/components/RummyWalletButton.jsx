
import { useEffect, useRef, useState } from 'react'
import {
  X,
  Gift,
  History,
  Clock,
  Sparkles,
  RefreshCw
} from 'lucide-react'

import {
  getWallet,
  claimDailyBonus,
  getDailyBonusStatus
} from '../engine/walletManager'

function GameCoin({ size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="gameCoinGold" x1="5" y1="3" x2="27" y2="29">
          <stop offset="0%" stopColor="#FFF1A8" />
          <stop offset="45%" stopColor="#E9B949" />
          <stop offset="100%" stopColor="#B7791F" />
        </linearGradient>
      </defs>

      <circle cx="16" cy="16" r="14" fill="#8B5E16" />
      <circle cx="16" cy="15" r="13" fill="url(#gameCoinGold)" />
      <circle cx="16" cy="15" r="10.5" stroke="#FFF2BD" strokeWidth="1.2" />
      <path
        d="M16 8L18 12.5L23 13.2L19.4 16.7L20.3 21.5L16 19.2L11.7 21.5L12.6 16.7L9 13.2L14 12.5L16 8Z"
        fill="#8B5E16"
        stroke="#8B5E16"
        strokeWidth=".5"
      />
    </svg>
  )
}

export default function RummyWalletButton() {
  const [wallet, setWallet] = useState({
    balance: 0,
    transactions: []
  })

  const [dailyStatus, setDailyStatus] = useState(null)
  const [showWallet, setShowWallet] = useState(false)
  const [message, setMessage] = useState('')
  const [claiming, setClaiming] = useState(false)

  const walletRef = useRef(null)

  const refreshWallet = () => {
    const currentWallet = getWallet()

    setWallet({
      ...currentWallet,
      balance: currentWallet?.balance ?? 0,
      transactions: currentWallet?.transactions ?? []
    })

    setDailyStatus(getDailyBonusStatus())
  }

  useEffect(() => {
    refreshWallet()

    const handleWalletUpdate = () => refreshWallet()

    window.addEventListener('gamescore-wallet-updated', handleWalletUpdate)
    window.addEventListener('storage', handleWalletUpdate)
    window.addEventListener('focus', handleWalletUpdate)

    return () => {
      window.removeEventListener('gamescore-wallet-updated', handleWalletUpdate)
      window.removeEventListener('storage', handleWalletUpdate)
      window.removeEventListener('focus', handleWalletUpdate)
    }
  }, [])

  useEffect(() => {
    if (!showWallet) return

    const handleOutsideClick = (event) => {
      if (
        walletRef.current &&
        !walletRef.current.contains(event.target)
      ) {
        setShowWallet(false)
      }
    }

    document.addEventListener('mousedown', handleOutsideClick)

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
    }
  }, [showWallet])

  const handleDailyBonus = () => {
    if (claiming || !canClaimDaily) return

    setClaiming(true)
    setMessage('')

    try {
      const result = claimDailyBonus()

      refreshWallet()

      setMessage(
        result?.message ||
        (result?.success === false
          ? 'Daily bonus is not available yet.'
          : 'Daily bonus claimed successfully!')
      )

      window.dispatchEvent(new Event('gamescore-wallet-updated'))
    } catch {
      setMessage('Unable to claim daily bonus. Please try again.')
    } finally {
      setClaiming(false)
    }
  }

  const canClaimDaily =
    dailyStatus?.canClaim ??
    dailyStatus?.available ??
    false

  const formatDate = (value) => {
    if (!value) return ''

    const date = new Date(value)

    if (Number.isNaN(date.getTime())) return ''

    return date.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const getTransactionAmount = (transaction) => {
    const amount = Number(transaction.amount) || 0

    return amount
  }

  return (
    <div className="rummy-wallet-wrapper" ref={walletRef}>
      <button
        type="button"
        className={`rummy-wallet-trigger ${showWallet ? 'active' : ''}`}
        onClick={() => {
          refreshWallet()
          setShowWallet((previous) => !previous)
          setMessage('')
        }}
        aria-label="Open wallet"
        aria-expanded={showWallet}
      >
        <GameCoin size={23} />
        <span>{wallet.balance.toLocaleString('en-IN')}</span>
        <span className="rummy-wallet-trigger-label">COINS</span>
      </button>

      {showWallet && (
        <div className="rummy-wallet-popup">
          <div className="rummy-wallet-header">
            <div className="rummy-wallet-heading">
              <div className="rummy-wallet-heading-icon">
                <GameCoin size={27} />
              </div>

              <div>
                <h3>My Wallet</h3>
                <p>GameScore Rewards</p>
              </div>
            </div>

            <button
              type="button"
              className="rummy-wallet-close"
              onClick={() => setShowWallet(false)}
              aria-label="Close wallet"
            >
              <X size={19} />
            </button>
          </div>

          <div className="rummy-wallet-balance">
            <span className="rummy-wallet-section-label">
              AVAILABLE BALANCE
            </span>

            <div className="rummy-wallet-total">
              <GameCoin size={37} />
              <strong>
                {wallet.balance.toLocaleString('en-IN')}
              </strong>
            </div>

            <span className="rummy-wallet-balance-caption">
              GameScore Coins
            </span>
          </div>

          <div className="rummy-daily-bonus">
            <div className="rummy-daily-bonus-icon">
              <Gift size={21} />
            </div>

            <div className="rummy-daily-bonus-info">
              <strong>Daily Reward</strong>
              <span>Get 200 free coins every 24 hours</span>
            </div>

            <button
              type="button"
              className="rummy-daily-claim"
              onClick={handleDailyBonus}
              disabled={!canClaimDaily || claiming}
            >
              {claiming ? 'Wait...' : canClaimDaily ? 'Claim' : 'Claimed'}
            </button>
          </div>

          {message && (
            <div className="rummy-wallet-message">
              {message}
            </div>
          )}

          <div className="rummy-wallet-history">
            <div className="rummy-wallet-history-title">
              <div>
                <History size={17} />
                <strong>Recent Activity</strong>
              </div>

              <button
                type="button"
                onClick={refreshWallet}
                aria-label="Refresh wallet"
                title="Refresh wallet"
              >
                <RefreshCw size={15} />
              </button>
            </div>

            {wallet.transactions.length === 0 ? (
              <div className="rummy-wallet-empty">
                <Clock size={27} />
                <strong>No transactions yet</strong>
                <span>Your coin activity will appear here.</span>
              </div>
            ) : (
              <div className="rummy-wallet-transactions">
                {wallet.transactions.slice(0, 8).map((transaction, index) => {
                  const amount = getTransactionAmount(transaction)
                  const isCredit = amount >= 0

                  return (
                    <div
                      className="rummy-wallet-transaction"
                      key={transaction.id || index}
                    >
                      <div className="rummy-transaction-icon">
                        {isCredit ? (
                          <Sparkles size={17} />
                        ) : (
                          <GameCoin size={19} />
                        )}
                      </div>

                      <div className="rummy-transaction-details">
                        <strong>
                          {transaction.description ||
                            transaction.reason ||
                            String(transaction.type || 'Transaction')
                              .replaceAll('_', ' ')}
                        </strong>

                        <span>
                          {formatDate(
                            transaction.date ||
                            transaction.timestamp ||
                            transaction.createdAt
                          )}
                        </span>
                      </div>

                      <strong
                        className={
                          isCredit
                            ? 'rummy-transaction-credit'
                            : 'rummy-transaction-debit'
                        }
                      >
                        {isCredit ? '+' : ''}
                        {amount.toLocaleString('en-IN')}
                      </strong>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="rummy-wallet-footer">
            <GameCoin size={17} />
            <span>Virtual coins · No real-money value</span>
          </div>
        </div>
      )}
    </div>
  )
}
