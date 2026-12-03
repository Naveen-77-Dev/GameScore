// Funny tags handed out to every player when a round ends.
// Pure function of the completed round, so every screen (and every player
// in an online game) shows exactly the same tags.

export const TAGS = {
  showMaster: { emoji: "👑", title: "Show Master", text: "Declared and won the round" },
  speedDemon: { emoji: "⚡", title: "Speed Demon", text: "Won before everyone had a single turn" },
  impactPlayer: { emoji: "💥", title: "Impact Player", text: "Won while an opponent took 45+ points" },
  lastOneStanding: { emoji: "🏝️", title: "Last One Standing", text: "Everyone else dropped out" },
  earlyBird: { emoji: "🐦", title: "Early Bird", text: "First to get out this round" },
  escapeArtist: { emoji: "🏃", title: "Escape Artist", text: "Ran away mid-round" },
  fakeShow: { emoji: "🤡", title: "Fake Show", text: "Declared with a wrong hand" },
  luckyEscape: { emoji: "🍀", title: "Lucky Escape", text: "Someone else's wrong show saved you" },
  fullCount: { emoji: "💀", title: "Full Count", text: "Took the maximum 80 points" },
  lostLife: { emoji: "🫥", title: "Lost Life", text: "Never found a pure sequence" },
  heavyPockets: { emoji: "🎒", title: "Heavy Pockets", text: "Most points left in hand" },
  soClose: { emoji: "😅", title: "So Close", text: "Fewest points after the winner" },
  jokerHoarder: { emoji: "🃏", title: "Joker Hoarder", text: "Sat on jokers that never got used" },
  cleanSheet: { emoji: "🧼", title: "Clean Sheet", text: "Finished the round with 0 points" },
  justVibing: { emoji: "🧘", title: "Just Vibing", text: "Kept calm and played on" },
};

const MAX_TAGS_PER_PLAYER = 2;

function countJokers(cards = [], wildRank) {
  return cards.filter(
    (card) => card?.type === "printed-joker" || (wildRank && card?.type === "normal" && card.rank === wildRank)
  ).length;
}

// Returns { [playerId]: [{ key, emoji, title, text }, ...] } with at least one tag each.
export function getRoundTags(round) {
  if (!round || round.status !== "completed" || !Array.isArray(round.players)) return {};

  const tags = Object.fromEntries(round.players.map((player) => [player.id, []]));
  const give = (playerId, key) => {
    const list = tags[playerId];
    if (!list || list.length >= MAX_TAGS_PER_PLAYER || list.some((tag) => tag.key === key)) return;
    list.push({ key, ...TAGS[key] });
  };

  const results = Object.fromEntries((round.scoreResults ?? []).map((result) => [result.playerId, result]));
  const declaration = round.declaration ?? {};
  const wildRank = round.hiddenWildJoker?.rank ?? null;

  // Wrong declaration: the declarer is the clown, everyone else got lucky.
  if (declaration.invalid) {
    give(declaration.playerId, "fakeShow");
    for (const player of round.players) {
      if (player.id !== declaration.playerId) give(player.id, player.dropped ? "earlyBird" : "luckyEscape");
    }
    return tags;
  }

  // The winner.
  if (round.winnerId) {
    if (declaration.byDrop) give(round.winnerId, "lastOneStanding");
    else {
      give(round.winnerId, "showMaster");
      if (declaration.earlyDeclaration) give(round.winnerId, "speedDemon");
      const heavy = (round.scoreResults ?? []).some(
        (result) => result.playerId !== round.winnerId && (result.penalty ?? 0) >= 45
      );
      if (heavy) give(round.winnerId, "impactPlayer");
    }
  }

  // Drops: the first to leave is the Early Bird; later drops are Escape Artists.
  const dropOrder = round.dropOrder?.length
    ? round.dropOrder
    : round.players.filter((player) => player.dropped).map((player) => player.id);
  dropOrder.forEach((playerId, index) => give(playerId, index === 0 ? "earlyBird" : "escapeArtist"));

  // Everyone who stayed in and lost, ranked by points.
  const stayed = round.players.filter((player) => !player.dropped && player.id !== round.winnerId);
  const points = (player) => results[player.id]?.penalty ?? 0;

  for (const player of stayed) {
    const result = results[player.id];
    if (result?.reason === "First Life Missing") give(player.id, "lostLife");
    if (points(player) >= 80) give(player.id, "fullCount");
    if (points(player) === 0) give(player.id, "cleanSheet");
  }

  const ranked = [...stayed].filter((player) => points(player) > 0).sort((a, b) => points(a) - points(b));
  if (ranked.length >= 2) {
    const highest = ranked.at(-1);
    if (points(highest) > points(ranked[0])) give(highest.id, "heavyPockets");
    give(ranked[0].id, "soClose");
  } else if (ranked.length === 1 && round.players.length > 2) {
    give(ranked[0].id, "soClose");
  }

  for (const player of stayed) {
    if (countJokers(player.cards, wildRank) >= 2) give(player.id, "jokerHoarder");
  }

  // Nobody leaves without a tag.
  for (const player of round.players) {
    if (tags[player.id].length === 0) give(player.id, "justVibing");
  }

  return tags;
}
