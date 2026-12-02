// Coin wallet used by the lobby, the table and the wallet button.
// The coins belong to whoever is playing (see account/accountStore.js):
// a Google player's coins are saved in their account, a guest's on this device.

import { applyWalletChange, getAccount, WELCOME_BONUS } from '../account/accountStore'

const DAILY_BONUS = 200
const DAILY_INTERVAL = 24 * 60 * 60 * 1000

export const getWallet = () => getAccount().wallet

// New players get their welcome coins when they first sign in or start as a guest.
export const claimWelcomeBonus = () => ({
  success: false,
  message: 'The welcome bonus is added when you first sign in.',
  wallet: getWallet()
})

export const getDailyBonusStatus = () => {
  const { lastDailyClaim } = getWallet()
  if (!lastDailyClaim) return { available: true, remainingMilliseconds: 0 }
  const remaining = DAILY_INTERVAL - (Date.now() - new Date(lastDailyClaim).getTime())
  return { available: remaining <= 0, remainingMilliseconds: Math.max(0, remaining) }
}

export const claimDailyBonus = () => {
  const status = getDailyBonusStatus()
  if (!status.available) {
    return {
      success: false,
      message: 'Daily bonus is not available yet.',
      remainingMilliseconds: status.remainingMilliseconds,
      wallet: getWallet()
    }
  }
  const now = new Date().toISOString()
  const result = applyWalletChange({
    delta: DAILY_BONUS,
    type: 'daily_bonus',
    description: 'Daily bonus',
    reference: `daily-${now.slice(0, 10)}`,
    fields: { lastDailyClaim: now }
  })
  return result.success
    ? { ...result, message: `${DAILY_BONUS} daily coins credited!` }
    : { ...result, message: result.message === 'Already credited.' ? 'Daily bonus already claimed today.' : result.message }
}

export const getWalletConstants = () => ({
  welcomeBonus: WELCOME_BONUS,
  dailyBonus: DAILY_BONUS,
  dailyInterval: DAILY_INTERVAL
})

// Deduct coins (e.g. a match entry fee). Fails without changing anything when
// the balance is too low.
export const spendCoins = (amount, type = 'match_entry', description = '') => {
  const value = Math.max(0, Math.floor(Number(amount) || 0))
  if (value === 0) return { success: true, message: 'No coins required.', wallet: getWallet() }
  const result = applyWalletChange({ delta: -value, type, description })
  return result.success ? { ...result, message: `${value} coins deducted.` } : result
}

// Credit coins. `reference` makes the credit happen only once, so a prize for
// the same match can never be paid twice.
export const creditCoins = (amount, type = 'match_win', description = '', reference = null) => {
  const value = Math.max(0, Math.floor(Number(amount) || 0))
  if (value === 0) return { success: false, message: 'Nothing to credit.', wallet: getWallet() }
  const result = applyWalletChange({ delta: value, type, description, reference })
  return result.success ? { ...result, message: `${value} coins credited!` } : result
}
