// Shared card presentation helpers and timing constants for the table UI.

export const SUIT_ORDER = ["spades", "hearts", "clubs", "diamonds"];

export const SUIT_SYMBOLS = {
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
  spades: "♠",
};

export const RANK_ORDER = {
  A: 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7,
  "8": 8, "9": 9, "10": 10, J: 11, Q: 12, K: 13,
};

export const BOT_NAMES = ["Aria", "Bolt", "Cosmo", "Dexa", "Echo", "Fynn"];

export const AVATARS = ["😀", "😎", "🦊", "🐯", "🐼", "🦁"];

// Animation timings (ms).
export const TIMING = {
  flight: 460,
  botThink: 750,
  botAfterDraw: 650,
  dealStagger: 55,
  toast: 3200,
  // Seconds a human has for each turn in games against the computer
  // (online games use the server's TURN_SECONDS, also 60 by default).
  turnSeconds: 60,
  // Pause between the automatic pick and discard after time runs out.
  timeoutDiscard: 700,
};

export const GROUP_LABELS = {
  "four-card-pure-sequence": "Pure · 4 Card",
  "pure-sequence": "Pure Sequence",
  "impure-sequence": "Impure Sequence",
  "dummy-set": "Set",
};

export function getSuitSymbol(suit) {
  return SUIT_SYMBOLS[String(suit || "").toLowerCase()] || "";
}

export function isRedSuit(suit) {
  return suit === "hearts" || suit === "diamonds";
}

export function getCardLabel(card) {
  if (!card) return "—";
  if (card.type === "printed-joker") return "Joker";
  return `${card.rank}${getSuitSymbol(card.suit)}`;
}

export function compareCards(a, b) {
  if (a.type === "printed-joker" && b.type !== "printed-joker") return 1;
  if (b.type === "printed-joker" && a.type !== "printed-joker") return -1;
  if (a.type === "printed-joker") return a.id.localeCompare(b.id);
  const suit = SUIT_ORDER.indexOf(a.suit) - SUIT_ORDER.indexOf(b.suit);
  if (suit !== 0) return suit;
  return RANK_ORDER[a.rank] - RANK_ORDER[b.rank];
}

// Seconds the round result stays up before the next round deals itself.
export const NEXT_ROUND_SECONDS = 5;

// Chat in online games: one-tap reactions and quick phrases. The server only
// accepts reactions from this list.
export const CHAT_REACTIONS = ["👍", "😂", "😮", "😡", "😭", "🔥", "👏", "🎉", "🙏", "😎", "🤔", "❤️"];
export const CHAT_PHRASES = ["Good luck!", "Well played!", "Hurry up! ⏳", "Nice move!", "Oops!", "So close!", "GG"];
export const CHAT_MAX_LENGTH = 80;
