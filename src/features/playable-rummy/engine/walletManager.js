
const WALLET_KEY = 'gamescore_rummy_wallet'

const WELCOME_BONUS = 1000
const DAILY_BONUS = 200
const DAILY_INTERVAL = 24 * 60 * 60 * 1000

const getDefaultWallet = () => ({
  balance: 0,
  welcomeBonusClaimed: false,
  lastDailyClaim: null,
  transactions: []
})

const generateTransactionId = () => {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID()
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export const getWallet = () => {
  try {
    const savedWallet = localStorage.getItem(WALLET_KEY)

    if (!savedWallet) {
      return getDefaultWallet()
    }

    const parsedWallet = JSON.parse(savedWallet)

    return {
      ...getDefaultWallet(),
      ...parsedWallet,
      transactions: Array.isArray(parsedWallet.transactions)
        ? parsedWallet.transactions
        : []
    }
  } catch (error) {
    console.error('Unable to read wallet:', error)
    return getDefaultWallet()
  }
}

const saveWallet = (wallet) => {
  try {
    localStorage.setItem(WALLET_KEY, JSON.stringify(wallet))
    return wallet
  } catch (error) {
    console.error('Unable to save wallet:', error)
    throw error
  }
}

export const claimWelcomeBonus = () => {
  const wallet = getWallet()

  if (wallet.welcomeBonusClaimed) {
    return {
      success: false,
      message: 'Welcome bonus has already been claimed.',
      wallet
    }
  }

  wallet.balance += WELCOME_BONUS
  wallet.welcomeBonusClaimed = true

  wallet.transactions.unshift({
    id: generateTransactionId(),
    type: 'welcome_bonus',
    amount: WELCOME_BONUS,
    date: new Date().toISOString()
  })

  try {
    return {
      success: true,
      message: 'Welcome bonus credited successfully!',
      wallet: saveWallet(wallet)
    }
  } catch (error) {
    return {
      success: false,
      message: 'Unable to save welcome bonus. Please try again.',
      wallet: getWallet()
    }
  }
}

export const claimDailyBonus = () => {
  const wallet = getWallet()
  const now = Date.now()

  if (wallet.lastDailyClaim) {
    const elapsed =
      now - new Date(wallet.lastDailyClaim).getTime()

    if (elapsed < DAILY_INTERVAL) {
      const remaining = DAILY_INTERVAL - elapsed

      return {
        success: false,
        message: 'Daily bonus is not available yet.',
        remainingMilliseconds: remaining,
        wallet
      }
    }
  }

  wallet.balance += DAILY_BONUS
  wallet.lastDailyClaim = new Date(now).toISOString()

  wallet.transactions.unshift({
    id: generateTransactionId(),
    type: 'daily_bonus',
    amount: DAILY_BONUS,
    date: new Date(now).toISOString()
  })

  try {
    return {
      success: true,
      message: '200 daily coins credited!',
      wallet: saveWallet(wallet)
    }
  } catch (error) {
    return {
      success: false,
      message: 'Unable to save daily bonus. Please try again.',
      wallet: getWallet()
    }
  }
}

export const getDailyBonusStatus = () => {
  const wallet = getWallet()

  if (!wallet.lastDailyClaim) {
    return {
      available: true,
      remainingMilliseconds: 0
    }
  }

  const elapsed =
    Date.now() - new Date(wallet.lastDailyClaim).getTime()

  const remaining = DAILY_INTERVAL - elapsed

  return {
    available: remaining <= 0,
    remainingMilliseconds: Math.max(0, remaining)
  }
}

export const getWalletConstants = () => ({
  welcomeBonus: WELCOME_BONUS,
  dailyBonus: DAILY_BONUS,
  dailyInterval: DAILY_INTERVAL
})

const notifyWalletUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('gamescore-wallet-updated'))
  }
}

// Deduct coins (e.g. a match entry fee). Fails without changing the
// wallet when the balance is too low.
export const spendCoins = (amount, type = 'match_entry', description = '') => {
  const wallet = getWallet()
  const value = Math.max(0, Math.floor(Number(amount) || 0))

  if (value === 0) {
    return { success: true, message: 'No coins required.', wallet }
  }

  if (wallet.balance < value) {
    return {
      success: false,
      message: `You need ${value} coins but only have ${wallet.balance}.`,
      wallet
    }
  }

  wallet.balance -= value
  wallet.transactions.unshift({
    id: generateTransactionId(),
    type,
    amount: -value,
    description,
    date: new Date().toISOString()
  })

  try {
    saveWallet(wallet)
    notifyWalletUpdated()
    return { success: true, message: `${value} coins deducted.`, wallet }
  } catch {
    return { success: false, message: 'Unable to update wallet.', wallet: getWallet() }
  }
}

// Credit coins. `reference` makes the credit idempotent so a reward
// for the same match can never be paid twice.
export const creditCoins = (
  amount,
  type = 'match_win',
  description = '',
  reference = null
) => {
  const wallet = getWallet()
  const value = Math.max(0, Math.floor(Number(amount) || 0))

  if (value === 0) {
    return { success: false, message: 'Nothing to credit.', wallet }
  }

  if (reference && wallet.transactions.some((item) => item.reference === reference)) {
    return { success: false, message: 'Already credited.', wallet }
  }

  wallet.balance += value
  wallet.transactions.unshift({
    id: generateTransactionId(),
    type,
    amount: value,
    description,
    reference,
    date: new Date().toISOString()
  })

  try {
    saveWallet(wallet)
    notifyWalletUpdated()
    return { success: true, message: `${value} coins credited!`, wallet }
  } catch {
    return { success: false, message: 'Unable to update wallet.', wallet: getWallet() }
  }
}
