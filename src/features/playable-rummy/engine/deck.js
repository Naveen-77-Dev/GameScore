
const SUITS = ['hearts', 'diamonds', 'clubs', 'spades']

const RANKS = [
  'A', '2', '3', '4', '5', '6', '7',
  '8', '9', '10', 'J', 'Q', 'K'
]

export function createDeck() {
  const deck = []

  for (let deckNumber = 1; deckNumber <= 2; deckNumber++) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        deck.push({
          id: `D${deckNumber}-${suit}-${rank}`,
          deckNumber,
          suit,
          rank,
          type: 'normal'
        })
      }
    }
  }

  for (let i = 1; i <= 4; i++) {
    deck.push({
      id: `PJ-${i}`,
      deckNumber: null,
      suit: null,
      rank: 'JOKER',
      type: 'printed-joker'
    })
  }

  return deck
}

export function shuffleDeck(cards) {
  const shuffled = [...cards]

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))

    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }

  return shuffled
}

export function dealCards(playerCount) {
  if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 6) {
    throw new Error('Player count must be between 2 and 6.')
  }

  const deck = shuffleDeck(createDeck())

  const players = Array.from(
    { length: playerCount },
    (_, index) => ({
      id: `player-${index + 1}`,
      cards: []
    })
  )

  for (let cardNumber = 0; cardNumber < 13; cardNumber++) {
    for (const player of players) {
      player.cards.push(deck.pop())
    }
  }

  const discardPile = [deck.pop()]
  const closedDeck = deck

  return {
  players,
  hands: players.map(player => player.cards),
  closedDeck,
  discardPile,
  totalCards: 108
}
}

export function validateDeck(deck) {
  if (!Array.isArray(deck) || deck.length !== 108) {
    return false
  }

  const uniqueIds = new Set(deck.map(card => card.id))

  if (uniqueIds.size !== 108) {
    return false
  }

  const normalCards = deck.filter(card => card.type === 'normal')
  const printedJokers = deck.filter(
    card => card.type === 'printed-joker'
  )

  return normalCards.length === 104 && printedJokers.length === 4
}
