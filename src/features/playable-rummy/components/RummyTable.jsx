import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Spade,
  Sparkles,
  Layers,
  CheckCircle2,
  ShieldCheck,
  Flag,
  Trash2,
  Group,
  ListOrdered,
  Eye,
  Trophy,
  AlertCircle,
  Bot,
  X,
  Users,
  Globe,
  WifiOff,
  Loader2,
  Maximize2,
  Minimize2,
  Lightbulb,
} from "lucide-react";

import { initializeRound } from "../engine/roundManager";
import {
  canDrawFromClosedDeck,
  canDrawFromDiscardPile,
  drawFromClosedDeck,
  drawFromDiscardPile,
  discardCard,
  acceptSpecialTransfer,
  declineSpecialTransfer,
  getDiscardPickBlock,
} from "../engine/turnManager";
import { canDropGame, getDropType } from "../engine/dropManager";
import { getJokerInformationForPlayer } from "../engine/jokerManager";
import { validateDeclarationGroup, playerForGroups } from "../engine/declarationValidator";
import {
  refreshFourCardFlags,
  getWildRankFor,
  getBestArrangement,
  evaluateDeclaration,
  completeValidDeclaration,
  completeInvalidDeclaration,
  resolveDrop,
  getMatchStanding,
} from "../engine/gameFlow";
import { decideBotDraw, decideBotFinish, decideBotTransfer, decideTimeoutMove } from "../engine/botPlayer";
import { suggestDiscards, suggestDraw } from "../engine/discardAdvisor";
import {
  syncLayout,
  layoutToCards,
  createSuitLayout,
  moveCardsToNewGroup,
  moveCardToGroup,
  layoutFromArrangement,
} from "../engine/handLayout";
import { creditCoins, spendCoins } from "../engine/walletManager";
import { recordGameStarted, recordGameWon } from "../account/accountStore";
import { getCardLabel, getSuitSymbol, TIMING, BOT_NAMES, AVATARS, NEXT_ROUND_SECONDS } from "../util/gameConstants";

import PlayingCard from "./PlayingCard";
import PlayerHand from "./PlayerHand";
import FlyingCards, { useFlights } from "./FlyingCards";
import { useFullscreenMode } from "../util/useFullscreenMode";
import RoundResultModal from "./RoundResultModal";
import RummyWalletButton from "./RummyWalletButton";
import TableChat, { ChatBubble, useChatBubbles } from "./TableChat";
import {
  useOnline,
  getSocket,
  rejoinRoom,
  leaveRoom,
  sendAction,
  requestNextRound,
  requestNewMatch,
  sendChat,
} from "../online/onlineClient";
import "../styles/rummyTable.css";
import "../styles/tableExtras.css";

// ---------------------------------------------------------------------------
// Configuration helpers
// ---------------------------------------------------------------------------

function normalizeConfig(gameConfig) {
  const config = gameConfig ?? {};
  let seats = Array.isArray(config.players) && config.players.length
    ? config.players
    : (config.playerNames?.length ? config.playerNames : ["You", "Player 2"]).map((name, index) => ({
        name,
        isBot: false,
        avatar: AVATARS[index % AVATARS.length],
      }));

  seats = seats.map((seat, index) => ({
    name: String(seat.name).trim(),
    isBot: Boolean(seat.isBot),
    avatar: seat.avatar || (seat.isBot ? "🤖" : AVATARS[index % AVATARS.length]),
  }));

  return {
    ...config,
    players: seats,
    scoreLimit: Number(config.scoreLimit) || 101,
    entryFee: Number(config.entryFee) || 0,
    matchId: config.matchId || `M-${Date.now().toString(36)}`,
  };
}

function buildRound({ names, scoreLimit, entryFee, roundNumber = 1, previousDealerIndex = null, scores = {} }) {
  const round = initializeRound({
    playerNames: names,
    previousDealerIndex,
    roundNumber,
    scoreLimit,
    entryFee,
  });

  return refreshFourCardFlags({
    ...round,
    players: round.players.map((player) => ({ ...player, score: Number(scores[player.name]) || 0 })),
  });
}

function hashRotation(id) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return (Math.abs(hash) % 17) - 8;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

// The table lives in a viewport box that sizes everything from the space the game
// really has. In full screen mode on an upright phone, that box is turned sideways.
export default function RummyTable(props) {
  const fullscreen = useFullscreenMode();
  return (
    <div className={`rt-viewport ${fullscreen.on ? "is-fullscreen-mode" : ""}`}>
      <RummyTableScreen {...props} fullscreen={fullscreen} />
    </div>
  );
}

function RummyTableScreen({ gameConfig, onBack, fullscreen }) {
  const [config, setConfig] = useState(() => normalizeConfig(gameConfig));
  // Online games are run by the game server; this table only displays them.
  const isOnlineGame = Boolean(gameConfig?.online && gameConfig?.roomCode);
  const roomCode = gameConfig?.roomCode ?? null;
  const online = useOnline();
  const preview = !isOnlineGame && (config.mode === "online" || config.isPreview);

  const [initial] = useState(() => {
    if (preview || isOnlineGame) return { round: null, error: null };
    try {
      return {
        round: buildRound({
          names: config.players.map((seat) => seat.name),
          scoreLimit: config.scoreLimit,
          entryFee: config.entryFee,
        }),
        error: null,
      };
    } catch (error) {
      return { round: null, error: error.message };
    }
  });
  const [setupError, setSetupError] = useState(initial.error);
  const [round, setRound] = useState(initial.round);

  const [layouts, setLayouts] = useState({});
  const [selectedIds, setSelectedIds] = useState([]);
  const [hiddenIds, setHiddenIds] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState(null);
  const [roundEnd, setRoundEnd] = useState(null);
  const [revealedFor, setRevealedFor] = useState(null);
  const [toast, setToast] = useState(null);
  const [dealing, setDealing] = useState(false);
  const [showScores, setShowScores] = useState(false);
  const [playAgainError, setPlayAgainError] = useState("");
  const [onlineMeta, setOnlineMeta] = useState({ you: null, deadline: null, offset: 0 });
  const [now, setNow] = useState(() => Date.now());
  // A card being dragged from the hand, and whether it is over the open pile.
  const [dragHint, setDragHint] = useState(null);
  // "Suggest" result: { key, type: "draw" | "discard", ... } for the current hand.
  const [suggestion, setSuggestion] = useState(null);
  const [thinking, setThinking] = useState(false);
  // Wild Joker: players who just saw it (seat glow) and the all-revealed announcement.
  const [wildFlash, setWildFlash] = useState(() => new Set());
  const [wildAnnounce, setWildAnnounce] = useState(null);
  // A player who dropped can open a panel showing everyone else's cards.
  const [showHands, setShowHands] = useState(false);

  const { flights, fly, finish } = useFlights();

  const closedRef = useRef(null);
  const discardRef = useRef(null);
  const offerRef = useRef(null);
  const lockedRef = useRef(null);
  const handRef = useRef(null);
  const bottomSeatRef = useRef(null);
  const seatRefs = useRef({});
  const roundRef = useRef(round);
  const lastViewerRef = useRef(null);
  const dealtRef = useRef(new Set());

  useEffect(() => {
    roundRef.current = round;
  }, [round]);

  // ----- derived state ------------------------------------------------------

  const seatList = isOnlineGame ? online.room?.seats ?? [] : config.players;
  // Coins the match winner takes: online the server sets it (paying players × fee).
  const prizePool = isOnlineGame
    ? online.game?.coins?.pool ?? 0
    : (config.players?.length ?? 0) * (Number(config.entryFee) || 0);
  const meta = useMemo(
    () => Object.fromEntries(seatList.map((seat) => [seat.name, seat])),
    [seatList]
  );
  const isBot = useCallback((player) => Boolean(player && meta[player.name]?.isBot), [meta]);
  const chatMessages = isOnlineGame ? online.chat ?? [] : [];
  const bubbles = useChatBubbles(chatMessages);
  const ownerName = isOnlineGame
    ? online.seatName
    : config.players.find((seat) => !seat.isBot)?.name ?? config.players[0]?.name;

  const players = round?.players ?? [];
  const humans = players.filter((player) => !isBot(player));
  const multiHuman = humans.length > 1;
  // Pass & play: several humans share one device (never online).
  const passAndPlay = !isOnlineGame && multiHuman;
  const current = players.find((player) => player.id === round?.currentPlayerId) ?? null;
  const currentIsBot = isBot(current);
  const playing = round?.status === "playing";

  let viewerId = null;
  if (isOnlineGame) viewerId = players.some((player) => player.id === onlineMeta.you) ? onlineMeta.you : null;
  else if (!multiHuman) viewerId = humans[0]?.id ?? null;
  else if (current && !currentIsBot && revealedFor === current.id) viewerId = current.id;
  if (viewerId) lastViewerRef.current = viewerId;

  const perspectiveId =
    viewerId ??
    (players.some((player) => player.id === lastViewerRef.current) ? lastViewerRef.current : humans[0]?.id) ??
    players[0]?.id;

  const bottomPlayer = players.find((player) => player.id === perspectiveId) ?? null;
  const viewer = viewerId ? bottomPlayer : null;
  const isMyTurn = Boolean(playing && viewer && current?.id === viewer.id);

  const needsHandoff =
    passAndPlay && playing && current && !currentIsBot && revealedFor !== current.id && !modal && !busy;

  const viewerWild = viewer && round ? getWildRankFor(round, viewer.id) : null;
  const canInspect = Boolean(viewer?.dropped && playing && !passAndPlay);
  const viewerJoker = round && viewer ? getJokerInformationForPlayer(round, viewer.id) : null;

  // Seat order: perspective player at the bottom, the rest clockwise.
  const opponents = useMemo(() => {
    if (!players.length || !bottomPlayer) return [];
    const start = players.findIndex((player) => player.id === bottomPlayer.id);
    return Array.from({ length: players.length - 1 }, (_, step) => players[(start + step + 1) % players.length]);
  }, [players, bottomPlayer]);

  // ----- hand layout ----------------------------------------------------------

  const bottomCards = bottomPlayer?.cards ?? [];
  const bottomLayout = bottomPlayer ? syncLayout(layouts[bottomPlayer.id], bottomCards) : [];

  const updateLayout = (transform) => {
    if (!bottomPlayer) return;
    const id = bottomPlayer.id;
    const cards = bottomPlayer.cards;
    setLayouts((previous) => ({ ...previous, [id]: transform(syncLayout(previous[id], cards)) }));
  };

  const handGroups = useMemo(() => {
    if (!bottomPlayer) return [];
    // Wild Jokers only work as jokers when the hand is arranged with a 4-card pure group.
    const arranged = layoutToCards(bottomLayout, bottomCards);
    const flagged = playerForGroups(bottomPlayer, arranged);
    return arranged.map((cards, index) => ({
      key: `grp-${index}`,
      cards,
      validation: validateDeclarationGroup(cards, viewerWild, flagged),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(bottomLayout), bottomCards, viewerWild]);

  const viewerWildUsable = Boolean(
    viewer && viewerWild && handGroups.some((group) => group.validation?.type === "four-card-pure-sequence")
  );

  const handKey = bottomCards.map((card) => card.id).sort().join(",");
  const analysis = useMemo(() => {
    if (!viewer || !round || viewer.cards.length < 3 || viewer.dropped) return null;
    try {
      return getBestArrangement(round, viewer);
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handKey, viewerWild, viewer?.id]);

  // ----- small helpers --------------------------------------------------------

  const showToast = useCallback((text, tone = "info") => {
    setToast({ id: Date.now() + Math.random(), text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), TIMING.toast);
    return () => clearTimeout(timer);
  }, [toast]);

  const seatEl = (playerId) =>
    playerId === perspectiveId ? bottomSeatRef.current : seatRefs.current[playerId];

  const handTarget = () => handRef.current?.querySelector(".rt-hand-newgroup") ?? handRef.current;

  const cardEl = (cardId) =>
    handRef.current?.querySelector(`[data-card-id="${cardId}"]`) ?? bottomSeatRef.current;

  const nameOf = (playerId) => players.find((player) => player.id === playerId)?.name ?? "Player";

  // Deal animation for each newly shown hand.
  const dealKey = round && bottomPlayer && viewer ? `${round.id}:${bottomPlayer.id}` : null;
  useEffect(() => {
    if (!dealKey || dealtRef.current.has(dealKey)) return;
    dealtRef.current.add(dealKey);
    setDealing(true);
  }, [dealKey]);

  useEffect(() => {
    if (!dealing) return undefined;
    const timer = setTimeout(() => setDealing(false), 14 * TIMING.dealStagger + 700);
    return () => clearTimeout(timer);
  }, [dealing]);

  // Privately show the Wild Joker the first time the viewer earns it by
  // holding a four-card pure sequence (or when it becomes public).
  const shownWildRef = useRef(new Set());
  const wildRevealKey = playing && viewer && viewerJoker?.revealed ? `${round.id}:${viewer.id}` : null;
  useEffect(() => {
    if (!wildRevealKey || busy || shownWildRef.current.has(wildRevealKey)) return;
    if (modal) return;
    shownWildRef.current.add(wildRevealKey);
    const info = round.hiddenWildJoker;
    setModal({
      type: "reveal",
      card: { id: "wild-reveal", type: "normal", rank: info.rank, suit: info.suit },
      playerName: viewer.name,
      isPublic: Boolean(info.publiclyRevealed),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wildRevealKey, busy, modal]);

  // Everyone may see WHO has seen the Wild Joker, never the card itself. When a
  // player sees it, their seat glows; once all have, it is shown to everyone.
  const wildKnowledge = round?.wildJokerKnowledge ?? [];
  const wildPublic = Boolean(round?.hiddenWildJoker?.publiclyRevealed);
  const knowledgeKey = wildKnowledge.join(",");
  const wildSeenRef = useRef({ roundId: null, ids: [], isPublic: false });
  useEffect(() => {
    if (!round) return;
    const previous = wildSeenRef.current;
    const sameRound = previous.roundId === round.id;
    wildSeenRef.current = { roundId: round.id, ids: wildKnowledge, isPublic: wildPublic };
    if (!sameRound || round.status !== "playing") return;

    const others = wildKnowledge.filter((id) => !previous.ids.includes(id) && id !== viewerId);
    if (others.length) setWildFlash(new Set(others));
    if (wildPublic && !previous.isPublic) {
      setWildAnnounce({ id: Date.now(), kind: "public", text: "🃏 Everyone has seen the Wild Joker — it's open to all now" });
    } else if (others.length) {
      // Tell the table WHO has seen it, never which card it is.
      const names = others.map(nameOf).join(" & ");
      setWildAnnounce({
        id: Date.now(),
        kind: "seen",
        text: `${names} ${others.length > 1 ? "have" : "has"} seen the Wild Joker`,
        count: wildKnowledge.length,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.id, knowledgeKey, wildPublic]);

  useEffect(() => {
    if (!wildFlash.size) return undefined;
    const timer = setTimeout(() => setWildFlash(new Set()), 2800);
    return () => clearTimeout(timer);
  }, [wildFlash]);

  useEffect(() => {
    if (!wildAnnounce) return undefined;
    const timer = setTimeout(() => setWildAnnounce(null), 3600);
    return () => clearTimeout(timer);
  }, [wildAnnounce]);

  // ----- round completion -----------------------------------------------------

  const finishRound = useCallback(
    (completed) => {
      const standing = getMatchStanding(completed.players, completed.scoreLimit);
      let prizeMessage = "";

      if (standing.matchOver && standing.matchWinner.name === ownerName) {
        recordGameWon(`offline-${config.matchId}`);
      }

      if (standing.matchOver && config.entryFee > 0) {
        const prize = config.players.length * config.entryFee;
        if (standing.matchWinner.name === ownerName) {
          const result = creditCoins(prize, "match_win", "Rummy match win", `rummy-${config.matchId}`);
          prizeMessage = result.success || result.message === "Already credited."
            ? `You won ${prize.toLocaleString("en-IN")} coins!`
            : result.message;
        } else {
          prizeMessage = `${standing.matchWinner.name} takes the ${prize.toLocaleString("en-IN")} coin prize pool.`;
        }
      }

      setTimeout(
        () =>
          setRoundEnd({
            standing,
            prizeMessage,
            autoNextAt: standing.matchOver ? null : Date.now() + NEXT_ROUND_SECONDS * 1000,
          }),
        700
      );
    },
    [config.entryFee, config.matchId, config.players, ownerName]
  );

  const commit = useCallback(
    (nextRound) => {
      const refreshed = refreshFourCardFlags(nextRound);
      roundRef.current = refreshed;
      setRound(refreshed);
      if (refreshed.status === "completed") finishRound(refreshed);
      return refreshed;
    },
    [finishRound]
  );

  // ----- human actions --------------------------------------------------------

  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;

  const canDrawClosed = isMyTurn && !busy && canDrawFromClosedDeck(round, viewer.id);
  const canDrawDiscard = isMyTurn && !busy && canDrawFromDiscardPile(round, viewer.id);
  // Why the open card is off limits right now (a Joker thrown away by a player).
  const discardBlock =
    isMyTurn && round.pendingAction === "draw" ? getDiscardPickBlock(round, viewer.id) : null;
  const inDiscardPhase = isMyTurn && round.pendingAction === "discard";
  const canDiscard = inDiscardPhase && !busy && Boolean(selectedId);
  const canDeclare = canDiscard;
  const awaitingTransfer = isMyTurn && round.pendingAction === "special-transfer-response";
  const canDrop = isMyTurn && !busy && !awaitingTransfer && canDropGame(round, viewer.id);
  const dropType = canDrop ? getDropType(round, viewer.id) : null;

  const handleDraw = async (source) => {
    if (source === "closed" ? !canDrawClosed : !canDrawDiscard) return;
    if (isOnlineGame) {
      setBusy(true);
      const reply = await sendAction({ type: source === "closed" ? "drawClosed" : "drawDiscard" });
      if (!reply.ok) {
        setBusy(false);
        showToast(reply.message, "error");
      }
      setSelectedIds([]);
      return;
    }
    let next;
    try {
      next = source === "closed" ? drawFromClosedDeck(round, viewer.id) : drawFromDiscardPile(round, viewer.id);
    } catch (error) {
      showToast(error.message, "error");
      return;
    }
    const drawn = next.players.find((player) => player.id === viewer.id).cards.find((card) => card.id === next.drawnCardId);

    setBusy(true);
    await fly(source === "closed" ? closedRef.current : discardRef.current, handTarget(), drawn, {
      flip: source === "closed",
      toScale: 1.05,
    });
    commit(next);
    setSelectedIds([]);
    setBusy(false);
  };

  const flyFromHand = async (cardId, target, options) => {
    const card = viewer.cards.find((item) => item.id === cardId);
    const source = cardEl(cardId);
    setHiddenIds(new Set([cardId]));
    await fly(source, target, card, options);
  };

  const handleDiscard = async (cardId = selectedId) => {
    if (!inDiscardPhase || busy || !cardId) return;
    if (isOnlineGame) {
      setBusy(true);
      const reply = await sendAction({ type: "discard", cardId });
      if (!reply.ok) {
        setBusy(false);
        showToast(reply.message, "error");
      } else {
        setSelectedIds([]);
      }
      return;
    }
    let next;
    try {
      next = discardCard(round, viewer.id, cardId);
    } catch (error) {
      showToast(error.message, "error");
      return;
    }
    setBusy(true);
    await flyFromHand(cardId, discardRef.current);
    setSelectedIds([]);
    commit(next);
    setHiddenIds(new Set());
    setBusy(false);
  };

  // A card dragged from the hand and dropped on the open pile.
  const handleDiscardDrop = (cardId) => {
    if (!isMyTurn) return showToast("Wait for your turn to discard.");
    if (awaitingTransfer) return showToast("Accept or decline the passed card first.");
    if (!inDiscardPhase) return showToast("Draw a card first, then drag a card here to discard it.");
    handleDiscard(cardId);
  };

  // ----- suggestions ------------------------------------------------------------

  const suggestKey = viewer && round ? `${round.id}:${round.turnNumber}:${round.pendingAction}:${handKey}` : null;
  const activeSuggestion = suggestion?.key === suggestKey ? suggestion : null;
  const canSuggest =
    isMyTurn && !busy && !viewer.dropped && (round.pendingAction === "draw" || round.pendingAction === "discard");

  const handleSuggest = () => {
    if (!canSuggest || thinking) return;
    if (activeSuggestion) {
      setSuggestion(null);
      return;
    }
    const key = suggestKey;
    const snapshot = round;
    const playerId = viewer.id;
    setThinking(true);
    // Let the button show "Thinking…" before the (short) calculation runs.
    setTimeout(() => {
      try {
        if (snapshot.pendingAction === "draw") {
          setSuggestion({ key, type: "draw", ...suggestDraw(snapshot, playerId) });
        } else {
          const options = suggestDiscards(snapshot, playerId);
          if (!options.length) throw new Error("No suggestion for this hand.");
          setSuggestion({ key, type: "discard", options: options.slice(0, 3) });
          setSelectedIds([options[0].card.id]);
        }
      } catch (error) {
        showToast(error.message, "error");
      } finally {
        setThinking(false);
      }
    }, 30);
  };

  const suggestedIds = new Map(
    activeSuggestion?.type === "discard"
      ? activeSuggestion.options.map((option, index) => [
          option.card.id,
          {
            rank: index === 0 ? "best" : "alt",
            label: index === 0 ? (option.points === 0 ? "FINISH" : "BEST") : `#${index + 1}`,
          },
        ])
      : []
  );

  const openDeclare = () => {
    if (!canDeclare) return;
    const evaluation = evaluateDeclaration(round, viewer.id, selectedId, layoutToCards(bottomLayout, bottomCards));
    setModal({ type: "declare", finishCardId: selectedId, evaluation });
  };

  const confirmDeclare = async () => {
    const { finishCardId, evaluation } = modal;
    setModal(null);
    if (isOnlineGame) {
      setBusy(true);
      const reply = await sendAction({
        type: "declare",
        cardId: finishCardId,
        groups: evaluation.groups.map((group) => group.map((card) => card.id)),
      });
      if (!reply.ok) {
        setBusy(false);
        showToast(reply.message, "error");
      } else {
        setSelectedIds([]);
      }
      return;
    }
    let next;
    try {
      next = evaluation.valid
        ? completeValidDeclaration(round, viewer.id, finishCardId, evaluation.groups)
        : completeInvalidDeclaration(round, viewer.id, finishCardId);
    } catch (error) {
      showToast(error.message, "error");
      return;
    }
    setBusy(true);
    await flyFromHand(finishCardId, discardRef.current);
    setSelectedIds([]);
    commit(next);
    setHiddenIds(new Set());
    setBusy(false);
  };

  const handleTransferResponse = async (accept) => {
    if (!awaitingTransfer || busy) return;
    const offer = round.pendingSpecialTransfer;
    let next;
    try {
      next = accept ? acceptSpecialTransfer(round, viewer.id) : declineSpecialTransfer(round, viewer.id);
    } catch (error) {
      showToast(error.message, "error");
      return;
    }
    setBusy(true);
    await fly(offerRef.current, accept ? handTarget() : lockedRef.current ?? discardRef.current, offer.card, {
      toScale: accept ? 1 : 0.6,
    });
    commit(next);
    setSelectedIds([]);
    setBusy(false);
    showToast(accept ? "Card accepted — now discard one card." : "Card declined. It stays locked face up until the round ends.");
  };

  const confirmDrop = async () => {
    setModal(null);
    if (!canDrop) return;
    if (isOnlineGame) {
      setBusy(true);
      const reply = await sendAction({ type: "drop" });
      if (!reply.ok) {
        setBusy(false);
        showToast(reply.message, "error");
      }
      setSelectedIds([]);
      return;
    }
    try {
      const penalty = dropType === "first" ? 20 : 40;
      commit(resolveDrop(round, viewer.id));
      setSelectedIds([]);
      showToast(`${viewer.name} dropped (+${penalty} points).`);
    } catch (error) {
      showToast(error.message, "error");
    }
  };

  const toggleCard = (cardId) => {
    setSelectedIds((previous) =>
      previous.includes(cardId) ? previous.filter((id) => id !== cardId) : [...previous, cardId]
    );
  };

  const handleSortSuits = () => updateLayout(() => createSuitLayout(bottomCards));

  const handleAutoArrange = () => {
    if (!viewer) return;
    try {
      const arrangement = getBestArrangement(round, viewer);
      updateLayout(() => layoutFromArrangement(arrangement));
      showToast(`Arranged! Hand value: ${arrangement.penalty} points.`, "success");
    } catch (error) {
      showToast(error.message, "error");
    }
  };

  const handleGroupSelected = () => {
    if (selectedIds.length < 2) return;
    updateLayout((layout) => moveCardsToNewGroup(layout, selectedIds));
    setSelectedIds([]);
  };

  const handleMoveCard = (cardId, groupIndex, beforeCardId) => {
    updateLayout((layout) => moveCardToGroup(layout, cardId, groupIndex, beforeCardId));
  };

  // ----- computer players -----------------------------------------------------

  const runBotStep = useCallback(
    async (snapshot, actor) => {
      const stillCurrent = () => roundRef.current?.id === snapshot.id;
      const seat = seatEl(actor.id);
      setBusy(true);

      try {
        if (snapshot.pendingAction === "special-transfer-response") {
          const offer = snapshot.pendingSpecialTransfer;
          const accept = decideBotTransfer(snapshot, actor.id);
          const next = accept ? acceptSpecialTransfer(snapshot, actor.id) : declineSpecialTransfer(snapshot, actor.id);
          await fly(offerRef.current, accept ? seat : lockedRef.current ?? discardRef.current, offer.card, {
            faceDown: accept,
            toScale: 0.6,
          });
          if (!stillCurrent()) return;
          commit(next);
          showToast(`${actor.name} ${accept ? "accepted" : "declined"} the passed card.`);
          return;
        }

        if (snapshot.pendingAction === "draw") {
          const decision = decideBotDraw(snapshot, actor.id);
          if (decision === "drop") {
            const penalty = getDropType(snapshot, actor.id) === "first" ? 20 : 40;
            commit(resolveDrop(snapshot, actor.id));
            showToast(`${actor.name} dropped (+${penalty} points).`);
            return;
          }
          const fromDiscard = decision === "discard";
          const next = fromDiscard ? drawFromDiscardPile(snapshot, actor.id) : drawFromClosedDeck(snapshot, actor.id);
          const drawn = next.players.find((player) => player.id === actor.id).cards.find((card) => card.id === next.drawnCardId);
          await fly(fromDiscard ? discardRef.current : closedRef.current, seat, drawn, {
            faceDown: !fromDiscard,
            toScale: 0.55,
          });
          if (!stillCurrent()) return;
          commit(next);
          return;
        }

        if (snapshot.pendingAction === "discard") {
          const decision = decideBotFinish(snapshot, actor.id);
          const card = actor.cards.find((item) => item.id === decision.cardId);

          if (decision.type === "declare") {
            const evaluation = evaluateDeclaration(snapshot, actor.id, decision.cardId, decision.groups ?? []);
            const next = evaluation.valid
              ? completeValidDeclaration(snapshot, actor.id, decision.cardId, evaluation.groups)
              : completeInvalidDeclaration(snapshot, actor.id, decision.cardId);
            await fly(seat, discardRef.current, card, { fromScale: 0.55 });
            if (!stillCurrent()) return;
            commit(next);
            showToast(`${actor.name} declares!`, "success");
            return;
          }

          const next = discardCard(snapshot, actor.id, decision.cardId);
          await fly(seat, discardRef.current, card, { fromScale: 0.55 });
          if (!stillCurrent()) return;
          commit(next);
        }
      } catch (error) {
        // Safety net: never let a computer player stall the table.
        try {
          const fresh = roundRef.current;
          if (fresh?.id === snapshot.id && fresh.currentPlayerId === actor.id && fresh.pendingAction === "discard") {
            const fallback = fresh.players.find((player) => player.id === actor.id).cards.at(-1);
            commit(discardCard(fresh, actor.id, fallback.id));
          } else if (fresh?.id === snapshot.id && fresh.pendingAction === "draw") {
            commit(drawFromClosedDeck(fresh, actor.id));
          }
        } catch {
          showToast(`${actor.name} could not move: ${error.message}`, "error");
        }
      } finally {
        setBusy(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [commit, fly, showToast, perspectiveId]
  );

  useEffect(() => {
    if (isOnlineGame || !playing || busy || modal || roundEnd || !current || !currentIsBot) return undefined;
    const delay = round.pendingAction === "discard" ? TIMING.botAfterDraw : TIMING.botThink;
    const snapshot = round;
    const actor = current;
    const timer = setTimeout(() => runBotStep(snapshot, actor), delay);
    return () => clearTimeout(timer);
  }, [isOnlineGame, round, playing, busy, modal, roundEnd, current, currentIsBot, runBotStep]);

  // ----- round / match transitions ------------------------------------------

  const resetRoundUi = () => {
    setLayouts({});
    setSelectedIds([]);
    setHiddenIds(new Set());
    setRevealedFor(null);
    setRoundEnd(null);
    setModal(null);
    setPlayAgainError("");
    setSuggestion(null);
    setDragHint(null);
    setShowHands(false);
    lastViewerRef.current = null;
  };

  const startNextRound = () => {
    const previous = round;
    const remaining = previous.players.filter((player) => player.score < previous.scoreLimit);
    const names = config.players.map((seat) => seat.name).filter((name) => remaining.some((p) => p.name === name));
    // The deal passes clockwise to the next player still in the match
    // (buildRound moves it one seat on from previousDealerIndex).
    const seatNames = config.players.map((seat) => seat.name);
    const oldSeat = seatNames.indexOf(previous.players[previous.dealerIndex]?.name);
    let nextDealer = names[0];
    for (let step = 1; step <= seatNames.length; step++) {
      const candidate = seatNames[(oldSeat + step) % seatNames.length];
      if (names.includes(candidate)) {
        nextDealer = candidate;
        break;
      }
    }
    const dealerIndex = (names.indexOf(nextDealer) - 1 + names.length) % names.length;

    try {
      const next = buildRound({
        names,
        scoreLimit: config.scoreLimit,
        entryFee: config.entryFee,
        roundNumber: previous.roundNumber + 1,
        previousDealerIndex: dealerIndex,
        scores: Object.fromEntries(previous.players.map((player) => [player.name, player.score])),
      });
      resetRoundUi();
      roundRef.current = next;
      setRound(next);
      showToast(`Round ${next.roundNumber} · ${next.players[next.dealerIndex].name} deals`);
    } catch (error) {
      setPlayAgainError(error.message);
    }
  };

  const startNewMatch = (nextConfig = config) => {
    if (nextConfig.entryFee > 0) {
      const payment = spendCoins(nextConfig.entryFee, "match_entry", "Rummy match entry fee");
      if (!payment.success) {
        setPlayAgainError(payment.message);
        return;
      }
    }
    const fresh = { ...nextConfig, matchId: `M-${Date.now().toString(36)}` };
    recordGameStarted(`offline-${fresh.matchId}`);
    try {
      const next = buildRound({
        names: fresh.players.map((seat) => seat.name),
        scoreLimit: fresh.scoreLimit,
        entryFee: fresh.entryFee,
      });
      setConfig(fresh);
      resetRoundUi();
      roundRef.current = next;
      setRound(next);
      setSetupError(null);
    } catch (error) {
      setPlayAgainError(error.message);
    }
  };

  const startPractice = () => {
    const count = Math.max(2, Number(config.playerCount) || 2);
    const myName = config.profile?.name || "You";
    const botNames = BOT_NAMES.filter((name) => name.toLowerCase() !== myName.toLowerCase());
    const practice = {
      ...config,
      mode: "computer",
      isPreview: false,
      entryFee: 0,
      players: [
        { name: myName, isBot: false, avatar: config.profile?.avatar || "😀" },
        ...botNames.slice(0, count - 1).map((name) => ({ name, isBot: true, avatar: "🤖" })),
      ],
    };
    startNewMatch(practice);
  };

  // ----- online: apply server updates one at a time, animating each move ----

  const onlineQueueRef = useRef([]);
  const onlineSeqRef = useRef(0);
  const drainingRef = useRef(false);
  const drainRef = useRef(null);

  const animateOnlineAction = async (action, payload) => {
    const mine = action.playerId === payload.you;
    if (action.type === "draw") {
      const card = mine
        ? payload.round.players.find((player) => player.id === payload.you)?.cards.find((item) => item.id === action.cardId)
        : action.source === "discard"
          ? action.card
          : null;
      await fly(
        action.source === "closed" ? closedRef.current : discardRef.current,
        mine ? handTarget() : seatEl(action.playerId),
        card,
        { faceDown: !card, toScale: mine ? 1.05 : 0.55, flip: mine && action.source === "closed" }
      );
    } else if ((action.type === "discard" || action.type === "declare") && action.card) {
      if (mine) {
        setHiddenIds(new Set([action.card.id]));
        await fly(cardEl(action.card.id), discardRef.current, action.card);
      } else {
        await fly(seatEl(action.playerId), discardRef.current, action.card, { fromScale: 0.55 });
      }
    }
  };

  drainRef.current = async () => {
    if (drainingRef.current) return;
    drainingRef.current = true;
    try {
      while (onlineQueueRef.current.length) {
        const payload = onlineQueueRef.current.shift();
        if (payload.seq <= onlineSeqRef.current) continue;

        const previous = roundRef.current;
        const action = payload.lastAction;
        const sameRound = previous?.id === payload.round.id;
        const inOrder = payload.seq === onlineSeqRef.current + 1 && onlineQueueRef.current.length < 3;

        if (sameRound && action && inOrder) {
          try {
            await animateOnlineAction(action, payload);
          } catch {
            // Animation problems must never block the game.
          }
        }

        onlineSeqRef.current = payload.seq;
        if (!sameRound) resetRoundUi();
        roundRef.current = payload.round;
        setRound(payload.round);
        setOnlineMeta({ you: payload.you, deadline: payload.turnDeadline, offset: payload.serverTime - Date.now() });
        setHiddenIds(new Set());
        setBusy(false);

        const actorName = payload.round.players.find((player) => player.id === action?.playerId)?.name;
        if (sameRound && action?.type === "drop") {
          showToast(`${actorName} dropped (+${action.penalty} points).`);
        } else if (sameRound && action?.type === "declare") {
          showToast(action.valid ? `${actorName} declares!` : `${actorName} made an invalid declaration.`, action.valid ? "success" : "error");
        } else if (!sameRound && previous && payload.round.status === "playing") {
          showToast(`Round ${payload.round.roundNumber} · ${payload.round.players[payload.round.dealerIndex]?.name} deals`);
        }

        // Stats: every online match counts as a game; winning it counts as a win.
        const matchKey = payload.matchId ? `online-${payload.matchId}` : null;
        if (matchKey && payload.you) recordGameStarted(matchKey);

        if (payload.round.status === "completed" && (!sameRound || previous.status !== "completed")) {
          const standing = payload.standing;
          let prizeMessage = "";
          if (standing?.matchOver) {
            const iWon = standing.matchWinner?.id === payload.you;
            if (iWon && matchKey) recordGameWon(matchKey);
            const pool = payload.coins?.pool ?? 0;
            if (pool > 0) {
              const winnerSeat = payload.room?.seats?.find((seat) => seat.name === standing.matchWinner?.name);
              prizeMessage = iWon
                ? `You won ${pool.toLocaleString("en-IN")} coins!`
                : winnerSeat?.isBot
                  ? `A computer player won, so the ${pool.toLocaleString("en-IN")} coin pool goes unclaimed.`
                  : `${standing.matchWinner.name} takes the ${pool.toLocaleString("en-IN")} coin prize pool.`;
            }
          }
          // The server deals the next round itself; the local timer is only a fallback.
          const serverNext = payload.nextRoundAt ? payload.nextRoundAt - (payload.serverTime - Date.now()) + 800 : null;
          const autoNextAt = standing?.matchOver ? null : serverNext ?? Date.now() + NEXT_ROUND_SECONDS * 1000 + 700;
          setTimeout(() => setRoundEnd({ standing, prizeMessage, autoNextAt }), sameRound ? 700 : 0);
        }
      }
    } finally {
      drainingRef.current = false;
    }
  };

  useEffect(() => {
    if (!isOnlineGame) return undefined;
    const socket = getSocket();
    const enqueue = (payload) => {
      if (!payload || payload.code !== roomCode || payload.seq <= onlineSeqRef.current) return;
      onlineQueueRef.current.push(payload);
      drainRef.current?.();
    };
    socket?.on("game:state", enqueue);
    enqueue(online.game);
    if (!online.game || online.game.code !== roomCode) rejoinRoom(roomCode);
    return () => socket?.off("game:state", enqueue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnlineGame, roomCode]);

  // ----- turn timer ------------------------------------------------------------
  // Online: the server sets the deadline and plays the move when it passes.
  // Offline: a human's turn gets TIMING.turnSeconds once their cards are visible.
  // When it runs out, the open card is picked (closed deck if not allowed), then the
  // least useful card is discarded, never the open card just picked.

  const offlineTurnKey =
    !isOnlineGame && playing && current && !currentIsBot && !dealing && !roundEnd &&
    !(passAndPlay && revealedFor !== current.id)
      ? `${round.id}-${current.id}-${round.turnNumber}`
      : null;
  const [offlineDeadline, setOfflineDeadline] = useState(null);

  useEffect(() => {
    setOfflineDeadline(offlineTurnKey ? Date.now() + TIMING.turnSeconds * 1000 : null);
  }, [offlineTurnKey]);

  const deadline = isOnlineGame ? onlineMeta.deadline : offlineDeadline;

  useEffect(() => {
    if (!deadline) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [deadline]);

  const secondsLeft =
    playing && deadline
      ? Math.max(0, Math.ceil((deadline - (now + (isOnlineGame ? onlineMeta.offset : 0))) / 1000))
      : null;

  const runTimeoutStep = async () => {
    const snapshot = round;
    const actor = current;
    if (!snapshot || !actor || snapshot.status !== "playing") return;
    const move = decideTimeoutMove(snapshot, actor.id);
    if (!move) return;

    setModal(null);
    setSelectedIds([]);
    setBusy(true);
    try {
      if (move.type === "drawDiscard" || move.type === "drawClosed") {
        const fromDiscard = move.type === "drawDiscard";
        const next = fromDiscard ? drawFromDiscardPile(snapshot, actor.id) : drawFromClosedDeck(snapshot, actor.id);
        const drawn = next.players.find((player) => player.id === actor.id).cards.find((card) => card.id === next.drawnCardId);
        showToast(`Time's up! Picking ${fromDiscard ? "the open card" : "from the closed deck"} for ${actor.name}.`);
        await fly(fromDiscard ? discardRef.current : closedRef.current, handTarget(), drawn, {
          flip: !fromDiscard,
          toScale: 1.05,
        });
        commit(next);
      } else if (move.type === "discard") {
        const next = discardCard(snapshot, actor.id, move.cardId);
        const thrown = actor.cards.find((card) => card.id === move.cardId);
        await flyFromHand(move.cardId, discardRef.current);
        commit(next);
        setHiddenIds(new Set());
        showToast(`Time's up! ${getCardLabel(thrown)} was discarded for ${actor.name}.`);
      } else if (move.type === "declare") {
        const evaluation = evaluateDeclaration(snapshot, actor.id, move.cardId, move.groups ?? []);
        const next = evaluation.valid
          ? completeValidDeclaration(snapshot, actor.id, move.cardId, evaluation.groups)
          : completeInvalidDeclaration(snapshot, actor.id, move.cardId);
        await flyFromHand(move.cardId, discardRef.current);
        commit(next);
        setHiddenIds(new Set());
        showToast(`Time's up! ${actor.name}'s hand was complete, so it was declared.`, "success");
      } else if (move.type === "declineTransfer") {
        commit(declineSpecialTransfer(snapshot, actor.id));
        showToast("Time's up! The passed card was declined.");
      } else if (move.type === "drop") {
        commit(resolveDrop(snapshot, actor.id));
        showToast(`Time's up! ${actor.name} had no card to pick and dropped.`);
      }
    } catch (error) {
      showToast(error.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const timeoutStepRef = useRef(runTimeoutStep);
  useEffect(() => {
    timeoutStepRef.current = runTimeoutStep;
  });

  // Fire the automatic move at the deadline, then again for the discard after the pick.
  useEffect(() => {
    if (isOnlineGame || !offlineDeadline || busy || !playing) return undefined;
    const wait = offlineDeadline - Date.now();
    const timer = setTimeout(() => timeoutStepRef.current(), wait > 0 ? wait : TIMING.timeoutDiscard);
    return () => clearTimeout(timer);
  }, [isOnlineGame, offlineDeadline, busy, playing, round]);

  const handleLeaveTable = async () => {
    setModal(null);
    if (isOnlineGame) await leaveRoom();
    onBack?.();
  };

  const handleNextRound = async () => {
    if (!isOnlineGame) return startNextRound();
    const reply = await requestNextRound(round.id);
    if (!reply.ok) setPlayAgainError(reply.message);
  };

  const handlePlayAgain = async () => {
    if (!isOnlineGame) return startNewMatch();
    const reply = await requestNewMatch();
    if (!reply.ok) setPlayAgainError(reply.message);
  };

  // Escape closes dismissible dialogs.
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      setModal((current) => (current && current.type !== "reveal" ? null : current));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---------------------------------------------------------------------------
  // Render: special screens
  // ---------------------------------------------------------------------------

  const topbar = (subtitle) => (
    <header className="rt-topbar">
      <button
        type="button"
        className="rt-icon-btn"
        onClick={() => (round && (playing || isOnlineGame) ? setModal({ type: "leave" }) : handleLeaveTable())}
        aria-label="Leave table"
      >
        <ArrowLeft size={19} />
        <span>Leave</span>
      </button>
      <div className="rt-brand">
        <Spade size={20} />
        <div>
          <strong>GameScore Rummy</strong>
          <small>{subtitle}</small>
        </div>
      </div>
      <div className="rt-topbar-right">
        <button
          type="button"
          className={`rt-icon-btn rt-fullscreen-btn ${fullscreen.on ? "is-on" : ""}`}
          onClick={fullscreen.toggle}
          aria-pressed={fullscreen.on}
          aria-label={fullscreen.on ? "Exit full screen" : "Full screen"}
          title={fullscreen.on ? "Exit full screen" : "Full screen (turns phones to landscape)"}
        >
          {fullscreen.on ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          <span>{fullscreen.on ? "Exit" : "Full screen"}</span>
        </button>
        <RummyWalletButton />
      </div>
    </header>
  );

  if (preview && !round) {
    return (
      <main className="rt-screen rt-center-screen">
        {topbar("Online room preview")}
        <section className="rt-panel-card rt-pop-in">
          <div className="rt-panel-icon"><Globe size={30} /></div>
          <p className="rt-eyebrow">ONLINE MODE</p>
          <h1>Room {config.roomCode || ""} is a preview</h1>
          <p>Real online rooms need a multiplayer server, which isn't connected yet. You can practise right now against computer players at the same table size.</p>
          {playAgainError && <p className="rt-result-error">{playAgainError}</p>}
          <div className="rt-panel-actions">
            <button type="button" className="rt-btn rt-btn-gold" onClick={startPractice}>
              <Bot size={18} /> Practise vs Computer
            </button>
            <button type="button" className="rt-btn rt-btn-ghost" onClick={onBack}>Back</button>
          </div>
        </section>
      </main>
    );
  }

  if (isOnlineGame && !round) {
    return (
      <main className="rt-screen rt-center-screen">
        {topbar(`Room ${roomCode}`)}
        <section className="rt-panel-card rt-pop-in">
          <div className="rt-panel-icon">
            {online.error && !online.connecting ? <WifiOff size={30} /> : <Loader2 size={30} className="rummy-spin" />}
          </div>
          <p className="rt-eyebrow">ONLINE · ROOM {roomCode}</p>
          <h1>{online.error ? "Connection problem" : "Joining the table…"}</h1>
          <p>{online.error || "Getting the latest game from the server."}</p>
          <div className="rt-panel-actions">
            <button type="button" className="rt-btn rt-btn-ghost" onClick={handleLeaveTable}>Back</button>
          </div>
        </section>
      </main>
    );
  }

  if (setupError || !round) {
    return (
      <main className="rt-screen rt-center-screen">
        {topbar("Setup")}
        <section className="rt-panel-card rt-pop-in">
          <div className="rt-panel-icon"><AlertCircle size={30} /></div>
          <h1>Could not start the round</h1>
          <p>{setupError || "The game configuration is incomplete."}</p>
          <div className="rt-panel-actions">
            <button type="button" className="rt-btn rt-btn-gold" onClick={() => startNewMatch({ ...config, entryFee: 0 })}>Try Again</button>
            <button type="button" className="rt-btn rt-btn-ghost" onClick={onBack}>Back</button>
          </div>
        </section>
      </main>
    );
  }

  // ---------------------------------------------------------------------------
  // Render: table
  // ---------------------------------------------------------------------------

  const topDiscards = round.discardPile.slice(-3);
  const topDiscard = round.discardPile.at(-1);
  const offer = round.pendingSpecialTransfer;
  const wildKnown = Boolean(viewerJoker?.revealed);
  const wildCard = wildKnown
    ? round.revealedWildJokerCard ?? { id: "wild-known", type: "normal", rank: viewerJoker.rank, suit: viewerJoker.suit }
    : null;

  let phaseText;
  if (!playing) phaseText = "Round complete";
  else if (!viewer) phaseText = currentIsBot ? `${current?.name} is playing…` : `Waiting for ${current?.name}…`;
  else if (viewer.dropped) phaseText = "You dropped this round — tap Hands to see everyone's cards.";
  else if (!isMyTurn) phaseText = currentIsBot ? `${current?.name} is thinking…` : `${current?.name}'s turn`;
  else if (awaitingTransfer) phaseText = `${nameOf(offer?.fromPlayerId)} passed you a card. Accept or decline it.`;
  else if (round.pendingAction === "draw" && discardBlock) phaseText = discardBlock;
  else if (round.pendingAction === "draw") phaseText = "Your turn — draw from the closed deck or the open pile.";
  else if (selectedIds.length > 1) phaseText = `${selectedIds.length} cards selected — Group them, or keep just one selected to discard.`;
  else if (!selectedId) phaseText = "Tap one card to discard it, or use it as your finish card to declare.";
  else phaseText = `Discard ${getCardLabel(viewer.cards.find((card) => card.id === selectedId))}, or Declare with it as the finish card.`;

  return (
    <main className={`rt-screen ${isMyTurn ? "is-my-turn" : ""}`}>
      {topbar(
        `Round ${round.roundNumber} · Limit ${round.scoreLimit} · ${
          isOnlineGame ? `Online · Room ${roomCode}` : config.mode === "computer" ? "vs Computer" : "Pass & Play"
        }`
      )}
      {isOnlineGame && !online.connected && (
        <div className="rt-offline-banner" role="status">
          <WifiOff size={16} /> Connection lost — reconnecting…
        </div>
      )}

      <div className="rt-body">
        {/* TABLE ---------------------------------------------------------- */}
        <section className="rt-table-wrap">
          <div className="rt-table" key={round.id}>
            <div className="rt-felt-ring" />

            {/* Opponents sit outside the table's rim so they never cover the decks.
                --sx/--sy is each seat's direction from the table's centre; on narrow
                screens the CSS lines them up in a row above the table instead. */}
            <div className="rt-opponents">
            {opponents.map((player, index) => {
              const angle = 150 + (240 * (index + 1)) / (opponents.length + 1);
              const radians = (angle * Math.PI) / 180;
              const sx = Math.cos(radians);
              const sy = Math.sin(radians);
              // How far the seat is pushed outward past the rim along each axis
              // (strengthened so diagonal seats clear the curve completely).
              const push = (value) => Math.max(-1, Math.min(1, value * 1.6)).toFixed(3);
              const active = player.id === round.currentPlayerId && playing;
              const seatMeta = meta[player.name] ?? {};
              return (
                <div
                  key={player.id}
                  ref={(element) => { seatRefs.current[player.id] = element; }}
                  className={`rt-seat ${active ? "is-active" : ""} ${player.dropped ? "is-dropped" : ""} ${seatMeta.connected === false ? "is-offline" : ""} ${wildFlash.has(player.id) ? "is-wild-flash" : ""} ${sx > 0.25 ? "is-right" : ""}`}
                  style={{
                    "--sx": sx.toFixed(3),
                    "--sy": sy.toFixed(3),
                    "--kx": push(sx),
                    "--ky": push(sy),
                    animationDelay: `${index * 90}ms`,
                  }}
                >
                  <div className="rt-seat-avatar">
                    <span>{seatMeta.avatar ?? player.name[0]}</span>
                    {round.dealerIndex === player.seatIndex && <b className="rt-dealer-chip" title="Dealer">D</b>}
                    {wildKnowledge.includes(player.id) && (
                      <b className="rt-wild-seen" title={`${player.name} has seen the Wild Joker`} aria-label="Has seen the Wild Joker">
                        👁
                      </b>
                    )}
                  </div>
                  <div className="rt-seat-info">
                    <ChatBubble message={bubbles[player.name]} />
                    <strong>{player.name}</strong>
                    <small>
                      {player.dropped
                        ? "Dropped"
                        : seatMeta.connected === false
                          ? "Offline"
                          : seatMeta.isBot
                            ? "Computer"
                            : "Player"}{" "}
                      · {player.score} pts
                      {wildKnowledge.includes(player.id) && !wildPublic ? " · 👁 Wild seen" : ""}
                    </small>
                  </div>
                  <div className="rt-seat-cards" aria-label={`${player.cards.length} cards`}>
                    {Array.from({ length: Math.min(player.cards.length, 7) }, (_, cardIndex) => (
                      <i key={cardIndex} style={{ "--i": cardIndex, animationDelay: `${cardIndex * 60 + index * 90}ms` }} />
                    ))}
                    <em>{player.cards.length}</em>
                  </div>
                  {active && seatMeta.isBot && (
                    <div className="rt-thinking"><i /><i /><i /></div>
                  )}
                </div>
              );
            })}
            </div>

            {/* CENTER */}
            <div className="rt-center">
              <div className="rt-piles">
                <button
                  type="button"
                  ref={closedRef}
                  className={`rt-pile rt-closed ${canDrawClosed ? "is-drawable" : ""} ${
                    activeSuggestion?.type === "draw" && activeSuggestion.source === "closed" ? "is-suggested" : ""
                  }`}
                  onClick={() => handleDraw("closed")}
                  disabled={!canDrawClosed}
                  aria-label={`Closed deck, ${round.closedDeck.length} cards. Draw a card.`}
                >
                  <div className="rt-stack rt-shuffle">
                    <PlayingCard faceDown style={{ "--o": 2 }} />
                    <PlayingCard faceDown style={{ "--o": 1 }} />
                    <PlayingCard faceDown style={{ "--o": 0 }} />
                  </div>
                  <span className="rt-pile-label">Closed · {round.closedDeck.length}</span>
                </button>

                <button
                  type="button"
                  ref={discardRef}
                  data-drop-discard="true"
                  className={[
                    "rt-pile rt-discard",
                    canDrawDiscard ? "is-drawable" : "",
                    dragHint && inDiscardPhase && !busy ? "is-drop-ready" : "",
                    dragHint?.overDiscard ? "is-drop-hover" : "",
                    activeSuggestion?.type === "draw" && activeSuggestion.source === "discard" ? "is-suggested" : "",
                  ].join(" ")}
                  onClick={() => handleDraw("discard")}
                  disabled={!canDrawDiscard}
                  aria-label={`Open pile, top card ${getCardLabel(topDiscard)}. ${discardBlock ?? "Pick it up."}`}
                  title={discardBlock ?? undefined}
                >
                  <div className="rt-stack">
                    {topDiscards.length === 0 && <div className="rt-card rt-card-md rt-card-empty" />}
                    {topDiscards.map((card, index) => (
                      <PlayingCard
                        key={card.id}
                        card={card}
                        isWild={Boolean(viewerWild && card.type === "normal" && card.rank === viewerWild)}
                        className={index === topDiscards.length - 1 ? "rt-land" : ""}
                        style={{ "--r": `${hashRotation(card.id)}deg`, zIndex: index }}
                      />
                    ))}
                  </div>
                  <span className="rt-pile-label">
                    {discardBlock ? "Joker · can't pick" : `Open · ${round.discardPile.length}`}
                  </span>
                </button>

                <div
                  className={`rt-pile rt-wild ${wildKnown ? "is-known" : ""} ${wildAnnounce?.kind === "public" ? "is-public-reveal" : ""} ${
                    wildAnnounce?.kind === "seen" ? "is-seen-ping" : ""
                  }`}
                  title={`Wild Joker · seen by ${wildKnowledge.length} of ${players.length} players`}
                >
                  <div className="rt-stack">
                    {wildKnown ? (
                      <PlayingCard card={wildCard} isWild className="rt-wild-face" />
                    ) : (
                      <PlayingCard faceDown className="rt-wild-hidden" />
                    )}
                  </div>
                  <span className="rt-pile-label">
                    {wildKnown
                      ? `Wild · ${viewerJoker.rank}${getSuitSymbol(viewerJoker.suit)}${viewerWildUsable ? "" : " · 0 pts"}`
                      : "Wild · Hidden"}
                    {!wildPublic && playing && (
                      <em className="rt-wild-count" aria-label={`Seen by ${wildKnowledge.length} of ${players.length}`}>
                        👁 {wildKnowledge.length}/{players.length}
                      </em>
                    )}
                  </span>
                </div>
              </div>

              {offer && (
                <div className="rt-offer" ref={offerRef}>
                  <PlayingCard card={offer.card} faceDown={offer.toPlayerId !== viewer?.id} size="sm" />
                  <span>{nameOf(offer.fromPlayerId)} → {nameOf(offer.toPlayerId)}</span>
                </div>
              )}

              {round.specialTransferArea?.length > 0 && (
                <div className="rt-locked" ref={lockedRef}>
                  <span>Locked</span>
                  <div>
                    {round.specialTransferArea.map((item) => (
                      <PlayingCard key={item.id} card={item.card} size="xs" />
                    ))}
                  </div>
                </div>
              )}

              <div className="rt-turn-pill" key={`${round.currentPlayerId}-${round.turnNumber}`}>
                {playing ? (
                  <>
                    <span className="rt-turn-dot" />
                    {current?.id === viewer?.id ? "Your turn" : `${current?.name}'s turn`}
                    {secondsLeft !== null && (
                      <span className={`rt-timer ${secondsLeft <= 10 ? "is-low" : ""}`}>{secondsLeft}s</span>
                    )}
                  </>
                ) : (
                  "Round complete"
                )}
              </div>
            </div>

            {isMyTurn && round.pendingAction === "draw" && (
              <div className="rt-banner" key={`banner-${round.turnNumber}`}>Your turn</div>
            )}

            {wildAnnounce && (
              <div className={`rt-wild-announce is-${wildAnnounce.kind}`} key={wildAnnounce.id} role="status">
                {wildAnnounce.kind === "seen" && <span className="rt-wild-eye" aria-hidden="true">👁</span>}
                <span>{wildAnnounce.text}</span>
                {wildAnnounce.kind === "seen" && (
                  <em>
                    {wildAnnounce.count}/{players.length} seen
                  </em>
                )}
              </div>
            )}
          </div>
        </section>

        {/* SCOREBOARD ------------------------------------------------------- */}
        <aside className={`rt-scoreboard ${showScores ? "is-open" : ""}`}>
          <div className="rt-scoreboard-head">
            <Trophy size={16} />
            <strong>Scoreboard</strong>
            <button type="button" className="rt-scoreboard-close" onClick={() => setShowScores(false)} aria-label="Close scoreboard">
              <X size={16} />
            </button>
          </div>
          {[...players].sort((a, b) => a.score - b.score).map((player) => (
            <div
              key={player.id}
              className={`rt-score-row ${player.id === round.currentPlayerId && playing ? "is-active" : ""} ${player.dropped ? "is-dropped" : ""}`}
            >
              <span className="rt-score-avatar">{meta[player.name]?.avatar ?? player.name[0]}</span>
              <div>
                <strong>
                  {player.name}
                  {player.name === ownerName && (isOnlineGame || !multiHuman) ? " (You)" : ""}
                </strong>
                <div className="rt-progress">
                  <i style={{ width: `${Math.min(100, (player.score / round.scoreLimit) * 100)}%` }} />
                </div>
              </div>
              <b>{player.score}</b>
            </div>
          ))}
          <div className="rt-score-foot">
            <span>Eliminated at {round.scoreLimit} points</span>
            {prizePool > 0 && <span>Prize pool · {prizePool.toLocaleString("en-IN")} coins</span>}
          </div>
        </aside>
      </div>

      {/* DOCK ---------------------------------------------------------------- */}
      <section className={`rt-dock ${isMyTurn ? "is-active" : ""}`}>
        <div className="rt-dock-head">
          <div className="rt-me" ref={bottomSeatRef}>
            <span className="rt-me-avatar">
              {meta[bottomPlayer?.name]?.avatar ?? "🙂"}
              {bottomPlayer && wildKnowledge.includes(bottomPlayer.id) && (
                <b className="rt-wild-seen" title="You have seen the Wild Joker" aria-label="Seen the Wild Joker">👁</b>
              )}
            </span>
            <div className="rt-me-text">
              <ChatBubble message={bottomPlayer ? bubbles[bottomPlayer.name] : null} />
              <strong>{bottomPlayer?.name}{(isOnlineGame ? Boolean(viewer) : !multiHuman) ? " (You)" : ""}</strong>
              <small key={phaseText} className="rt-phase">{phaseText}</small>
            </div>
          </div>

          {viewer && analysis && (
            <div className="rt-analysis">
              <span className={`rt-chip ${analysis.hasFirstLife ? "is-on" : ""}`}>Pure seq</span>
              <span className={`rt-chip ${analysis.hasFourCardPureSequence ? "is-on" : ""}`}>4-card pure</span>
              <span className={`rt-chip ${analysis.hasSecondSequence ? "is-on" : ""}`}>2nd seq</span>
              <span className="rt-chip rt-chip-points">{analysis.penalty} pts</span>
            </div>
          )}

          {canInspect && (
            <button
              type="button"
              className={`rt-icon-btn rt-inspect-toggle ${showHands ? "is-on" : ""}`}
              onClick={() => setShowHands((value) => !value)}
              aria-expanded={showHands}
              title="You dropped: look at the other players' cards"
            >
              <Eye size={17} /> <span>Hands</span>
            </button>
          )}

          {isOnlineGame && <TableChat
              messages={chatMessages}
              myName={online.seatName}
              onSend={sendChat}
              reactionsOnly={Boolean(viewer?.dropped && playing)}
            />}

          <button type="button" className="rt-icon-btn rt-score-toggle" onClick={() => setShowScores((value) => !value)}>
            <Trophy size={17} /> <span>Scores</span>
          </button>
        </div>

        {awaitingTransfer && offer && (
          <div className="rt-transfer-prompt rt-pop-in">
            <ShieldCheck size={20} />
            <PlayingCard card={offer.card} size="sm" />
            <div className="rt-transfer-text">
              <strong>{nameOf(offer.fromPlayerId)} passed you {getCardLabel(offer.card)}</strong>
              <span>Accept it as your draw, or decline and it stays locked face up.</span>
            </div>
            <div className="rt-transfer-actions">
              <button type="button" className="rt-btn rt-btn-gold" onClick={() => handleTransferResponse(true)} disabled={busy}>Accept</button>
              <button type="button" className="rt-btn rt-btn-ghost" onClick={() => handleTransferResponse(false)} disabled={busy}>Decline</button>
            </div>
          </div>
        )}

        {canInspect && showHands && (
          <section className="rt-inspect-panel rt-pop-in" aria-label="Other players' hands">
            <header>
              <Eye size={16} />
              <div>
                <strong>Other players' hands</strong>
                <small>You dropped, so you can watch. They can't see that you're looking.</small>
              </div>
              <button type="button" className="rt-chat-close" onClick={() => setShowHands(false)} aria-label="Close">
                <X size={16} />
              </button>
            </header>
            {opponents.map((player) => {
              const hidden = player.cards.some((card) => card.type === "hidden");
              const groups = hidden ? [] : layoutToCards(createSuitLayout(player.cards), player.cards);
              return (
                <div key={player.id} className={`rt-inspect-row ${player.id === round.currentPlayerId ? "is-active" : ""}`}>
                  <span className="rt-inspect-name">
                    {meta[player.name]?.avatar ?? player.name[0]} <strong>{player.name}</strong>
                    <small>
                      {player.cards.length} cards
                      {player.dropped ? " · dropped" : player.id === round.currentPlayerId ? " · playing now" : ""}
                    </small>
                  </span>
                  {hidden ? (
                    <small className="rt-inspect-hidden">Cards not available yet — the game server needs updating.</small>
                  ) : (
                    <div className="rt-inspect-cards">
                      {groups.map((group, index) => (
                        <div key={index} className="rt-inspect-group">
                          {group.map((card) => (
                            <PlayingCard key={card.id} card={card} size="xs" />
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        )}

        {activeSuggestion && (
          <div className="rt-suggest-panel rt-pop-in" role="status">
            <Lightbulb size={16} className="rt-suggest-icon" />
            {activeSuggestion.type === "draw" ? (
              <p className="rt-suggest-draw">
                <strong>{activeSuggestion.source === "discard" ? "Pick the open card" : "Draw from the closed deck"}</strong>
                <span>{activeSuggestion.reason}</span>
              </p>
            ) : (
              <div className="rt-suggest-options">
                {activeSuggestion.options.map((option, index) => (
                  <button
                    key={option.card.id}
                    type="button"
                    className={`rt-suggest-option ${index === 0 ? "is-best" : ""} ${selectedId === option.card.id ? "is-picked" : ""}`}
                    onClick={() => setSelectedIds([option.card.id])}
                  >
                    <PlayingCard card={option.card} size="xs" />
                    <span>
                      <strong>
                        {index === 0
                          ? option.points === 0
                            ? `Declare with ${getCardLabel(option.card)}!`
                            : `Discard ${getCardLabel(option.card)}`
                          : `Or ${getCardLabel(option.card)}`}
                      </strong>
                      <small>
                        Hand {option.points} pts · {option.outs} useful draws · {option.reason}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
            )}
            <button type="button" className="rt-suggest-close" onClick={() => setSuggestion(null)} aria-label="Close suggestion">
              <X size={15} />
            </button>
          </div>
        )}

        <div className="rt-hand-scroll">
          {bottomPlayer?.dropped && bottomCards.length === 0 && (
            <p className="rt-dropped-note">
              You dropped — your cards went back into the closed deck. Tap <strong>Hands</strong> to watch the others.
            </p>
          )}
          {bottomPlayer && bottomCards.length > 0 && (
            <PlayerHand
              key={round.id + bottomPlayer.id}
              groups={handGroups}
              selectedIds={new Set(selectedIds)}
              hiddenIds={hiddenIds}
              highlightId={isMyTurn ? round.drawnCardId : null}
              suggestedIds={suggestedIds}
              wildRank={viewerWild}
              wildUsable={viewerWildUsable}
              dealing={dealing}
              faceDown={!viewer}
              interactive={Boolean(viewer) && !busy}
              containerRef={handRef}
              onCardClick={toggleCard}
              onMoveCard={handleMoveCard}
              onDiscardDrop={handleDiscardDrop}
              onDragChange={setDragHint}
            />
          )}
        </div>

        {viewer && (
          <div className="rt-actions">
            <div className="rt-actions-group">
              <button type="button" className="rt-btn rt-btn-soft" onClick={handleSortSuits} disabled={busy}>
                <ListOrdered size={16} /> <span>Sort</span>
              </button>
              <button type="button" className="rt-btn rt-btn-soft" onClick={handleAutoArrange} disabled={busy || viewer.dropped}>
                <Sparkles size={16} /> <span>Auto Arrange</span>
              </button>
              <button type="button" className="rt-btn rt-btn-soft" onClick={handleGroupSelected} disabled={busy || selectedIds.length < 2}>
                <Group size={16} /> <span>Group{selectedIds.length > 1 ? ` (${selectedIds.length})` : ""}</span>
              </button>
              <button
                type="button"
                className={`rt-btn rt-btn-soft rt-suggest-btn ${activeSuggestion ? "is-on" : ""}`}
                onClick={handleSuggest}
                disabled={!canSuggest || thinking}
                title="Suggest the best card to draw or discard"
              >
                <Lightbulb size={16} /> <span>{thinking ? "Thinking…" : "Suggest"}</span>
              </button>
            </div>

            <div className="rt-actions-group">
              {canDrop && (
                <button type="button" className="rt-btn rt-btn-ghost" onClick={() => setModal({ type: "drop" })}>
                  <Flag size={16} /> <span>Drop · {dropType === "first" ? 20 : 40}</span>
                </button>
              )}
              <button type="button" className="rt-btn rt-btn-danger" onClick={() => handleDiscard()} disabled={!canDiscard}>
                <Trash2 size={16} /> <span>Discard</span>
              </button>
              <button type="button" className="rt-btn rt-btn-gold" onClick={openDeclare} disabled={!canDeclare}>
                <CheckCircle2 size={16} /> <span>Declare</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* OVERLAYS ------------------------------------------------------------ */}
      <FlyingCards flights={flights} onDone={finish} />

      {toast && (
        <div key={toast.id} className={`rt-toast tone-${toast.tone}`} role="status">
          {toast.text}
        </div>
      )}

      {needsHandoff && !roundEnd && (
        <div className="rt-handoff" role="dialog" aria-modal="true">
          <div className="rt-handoff-card rt-pop-in">
            <div className="rt-handoff-avatar">{meta[current.name]?.avatar ?? current.name[0]}</div>
            <p className="rt-eyebrow">PASS THE DEVICE</p>
            <h2>{current.name}'s turn</h2>
            <p>Hand the device to <strong>{current.name}</strong>. Other players shouldn't look at the screen.</p>
            <button type="button" className="rt-btn rt-btn-gold rt-btn-lg" onClick={() => setRevealedFor(current.id)}>
              <Eye size={18} /> I'm {current.name} — show my cards
            </button>
          </div>
        </div>
      )}

      {modal?.type === "declare" && (
        <div className="rt-modal-backdrop" role="dialog" aria-modal="true" onClick={() => setModal(null)}>
          <section className="rt-modal rt-pop-in" onClick={(event) => event.stopPropagation()}>
            <div className={`rt-modal-icon ${modal.evaluation.valid ? "is-good" : "is-bad"}`}>
              {modal.evaluation.valid ? <CheckCircle2 size={28} /> : <AlertCircle size={28} />}
            </div>
            <h2>{modal.evaluation.valid ? "Ready to declare!" : "This hand is not a valid declaration"}</h2>
            <p>
              Finish card: <strong>{getCardLabel(viewer.cards.find((card) => card.id === modal.finishCardId))}</strong>
              {modal.evaluation.valid && modal.evaluation.source === "auto" && " · we found a valid arrangement for you"}
            </p>
            <div className="rt-declare-groups">
              {modal.evaluation.groups.map((group, index) => {
                const result = modal.evaluation.groupResults?.[index];
                return (
                  <div key={index} className={`rt-declare-group ${result?.valid ? "is-valid" : "is-invalid"}`}>
                    <div>{group.map((card) => <PlayingCard key={card.id} card={card} size="xs" />)}</div>
                    <small>{result?.valid ? result.message.replace("Valid ", "") : "Invalid"}</small>
                  </div>
                );
              })}
            </div>
            {!modal.evaluation.valid && (
              <ul className="rt-declare-errors">
                {modal.evaluation.errors.slice(0, 4).map((error) => <li key={error}>{error}</li>)}
                <li className="is-warning">Declaring anyway gives you a 40 point penalty.</li>
              </ul>
            )}
            <div className="rt-modal-actions">
              <button type="button" className="rt-btn rt-btn-ghost" onClick={() => setModal(null)}>Cancel</button>
              <button
                type="button"
                className={`rt-btn ${modal.evaluation.valid ? "rt-btn-gold" : "rt-btn-danger"}`}
                onClick={confirmDeclare}
              >
                {modal.evaluation.valid ? "Declare & Win" : "Declare anyway (+40)"}
              </button>
            </div>
          </section>
        </div>
      )}

      {modal?.type === "drop" && (
        <div className="rt-modal-backdrop" role="dialog" aria-modal="true" onClick={() => setModal(null)}>
          <section className="rt-modal rt-pop-in" onClick={(event) => event.stopPropagation()}>
            <div className="rt-modal-icon is-bad"><Flag size={26} /></div>
            <h2>Drop this round?</h2>
            <p>
              You'll take a {dropType === "first" ? "first drop penalty of 20" : "middle drop penalty of 40"} points and sit out
              until the next round. Your cards{round.pendingAction === "discard" ? ", including the one you just drew," : ""} go
              back into the closed deck and it is shuffled.
            </p>
            {dropType === "first" && (
              <p className="rt-drop-note">Drops cost 20 until you discard for the first time, then 40.</p>
            )}
            <div className="rt-modal-actions">
              <button type="button" className="rt-btn rt-btn-ghost" onClick={() => setModal(null)}>Keep playing</button>
              <button type="button" className="rt-btn rt-btn-danger" onClick={confirmDrop}>Drop</button>
            </div>
          </section>
        </div>
      )}

      {modal?.type === "leave" && (
        <div className="rt-modal-backdrop" role="dialog" aria-modal="true" onClick={() => setModal(null)}>
          <section className="rt-modal rt-pop-in" onClick={(event) => event.stopPropagation()}>
            <div className="rt-modal-icon is-bad"><ArrowLeft size={26} /></div>
            <h2>Leave the table?</h2>
            <p>
              {isOnlineGame
                ? "A computer player will take over your seat so your friends can keep playing."
                : `The current match will end and its progress will be lost${config.entryFee > 0 ? ", including your entry fee" : ""}.`}
            </p>
            <div className="rt-modal-actions">
              <button type="button" className="rt-btn rt-btn-ghost" onClick={() => setModal(null)}>Stay</button>
              <button type="button" className="rt-btn rt-btn-danger" onClick={handleLeaveTable}>Leave</button>
            </div>
          </section>
        </div>
      )}

      {modal?.type === "reveal" && modal.card && (
        <div className="rt-modal-backdrop" role="dialog" aria-modal="true">
          <section className="rt-modal rt-reveal rt-pop-in">
            <p className="rt-eyebrow">
              {modal.isPublic ? "EVERY PLAYER HAS A FOUR-CARD PURE SEQUENCE" : `PRIVATE · ONLY ${modal.playerName.toUpperCase()}`}
            </p>
            <h2>{modal.isPublic ? "The Wild Joker is now visible to all" : "You unlocked the Wild Joker!"}</h2>
            <div className="rt-flip-card rt-flip-lg is-revealing">
              <div className="rt-flip-inner">
                <PlayingCard faceDown className="rt-flip-back" />
                <PlayingCard card={modal.card} isWild className="rt-flip-front" />
              </div>
            </div>
            <p>
              Every <strong>{modal.card.rank}</strong> works as a joker for you while you hold a four-card pure sequence
              (never inside the four-card sequence itself). If you break that sequence, your {modal.card.rank}s can't be
              used as jokers but still count 0 points this round.
            </p>
            <button type="button" className="rt-btn rt-btn-gold" onClick={() => setModal(null)}>
              <Layers size={16} /> Got it
            </button>
          </section>
        </div>
      )}

      {roundEnd && (
        <RoundResultModal
          round={round}
          standing={roundEnd.standing}
          meta={meta}
          prizeMessage={roundEnd.prizeMessage}
          error={playAgainError}
          onNext={handleNextRound}
          onPlayAgain={handlePlayAgain}
          onExit={handleLeaveTable}
          autoNextAt={roundEnd.autoNextAt}
        />
      )}

      {passAndPlay && !playing && !roundEnd && (
        <div className="rt-handoff"><div className="rt-handoff-card"><Users size={28} /><p>Tallying scores…</p></div></div>
      )}
    </main>
  );
}
