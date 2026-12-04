import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Spade,
  Trophy,
  X,
  Eye,
  WifiOff,
  Loader2,
  Maximize2,
  Minimize2,
  AlertCircle,
  Lightbulb,
  Hand,
  ListOrdered,
} from "lucide-react";

import {
  BIDS,
  BID_SECONDS,
  PLAY_SECONDS,
  TOTAL_TRICKS,
  TRICK_SHOW_MS,
  NEXT_ROUND_SECONDS,
  TRUMP,
  createRound,
  createNextRound,
  placeBid,
  playCard,
  getLegalCards,
  illegalReason,
  sortHand,
  ledSuitOf,
  cardToBeat,
  RANK_VALUE,
  winningPlay,
  getStanding,
  cardLabel,
  suitSymbol,
  formatScore,
} from "../engine/callBreakEngine";
import { decideBotBid, decideBotCard } from "../engine/callBreakBot";
import PlayingCard from "../../playable-rummy/components/PlayingCard";
import RummyWalletButton from "../../playable-rummy/components/RummyWalletButton";
import TableChat, { ChatBubble, useChatBubbles } from "../../playable-rummy/components/TableChat";
import { useFullscreenMode } from "../../playable-rummy/util/useFullscreenMode";
import { creditCoins, spendCoins } from "../../playable-rummy/engine/walletManager";
import { recordGameStarted, recordGameWon } from "../../playable-rummy/account/accountStore";
import { AVATARS, TIMING } from "../../playable-rummy/util/gameConstants";
import {
  useOnline,
  getSocket,
  rejoinRoom,
  leaveRoom,
  sendAction,
  requestNextRound,
  requestNewMatch,
  sendChat,
} from "../../playable-rummy/online/onlineClient";
import CallBreakResult from "./CallBreakResult";
import "../../playable-rummy/styles/rummyTable.css";
import "../../playable-rummy/styles/tableExtras.css";
import "../styles/callbreak.css";

function normalizeConfig(gameConfig) {
  const config = gameConfig ?? {};
  const seats = (Array.isArray(config.players) ? config.players : []).slice(0, 4).map((seat, index) => ({
    name: String(seat.name).trim(),
    isBot: Boolean(seat.isBot),
    avatar: seat.avatar || (seat.isBot ? "🤖" : AVATARS[index % AVATARS.length]),
  }));
  return {
    ...config,
    players: seats,
    entryFee: Number(config.entryFee) || 0,
    matchId: config.matchId || `CB-${Date.now().toString(36)}`,
  };
}

// Where each seat sits, relative to the player at the bottom of the screen
// (play goes clockwise: bottom → left → top → right).
const SEAT_DIRECTIONS = { 1: { sx: -1, sy: 0 }, 2: { sx: 0, sy: -1 }, 3: { sx: 1, sy: 0 } };

export default function CallBreakTable(props) {
  const fullscreen = useFullscreenMode();
  return (
    <div className={`rt-viewport ${fullscreen.on ? "is-fullscreen-mode" : ""}`}>
      <CallBreakScreen {...props} fullscreen={fullscreen} />
    </div>
  );
}

function CallBreakScreen({ gameConfig, onBack, fullscreen }) {
  const [config, setConfig] = useState(() => normalizeConfig(gameConfig));
  const isOnlineGame = Boolean(gameConfig?.online && gameConfig?.roomCode);
  const roomCode = gameConfig?.roomCode ?? null;
  const online = useOnline();

  const [setupError, setSetupError] = useState(null);
  const [round, setRound] = useState(() => {
    if (isOnlineGame) return null;
    try {
      return createRound({ names: normalizeConfig(gameConfig).players.map((seat) => seat.name) });
    } catch {
      return null;
    }
  });
  const [selectedId, setSelectedId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState(null);
  const [roundEnd, setRoundEnd] = useState(null);
  const [toast, setToast] = useState(null);
  const [revealedFor, setRevealedFor] = useState(null);
  const [showScores, setShowScores] = useState(false);
  const [shownTrick, setShownTrick] = useState(null);
  const [dealing, setDealing] = useState(false);
  const [playAgainError, setPlayAgainError] = useState("");
  const [onlineMeta, setOnlineMeta] = useState({ you: null, deadline: null, offset: 0 });
  const [now, setNow] = useState(() => Date.now());

  const roundRef = useRef(round);
  const lastViewerRef = useRef(null);
  useEffect(() => {
    roundRef.current = round;
  }, [round]);

  useEffect(() => {
    if (!isOnlineGame && !round) setSetupError("Call Break needs exactly 4 players.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ----- derived state ------------------------------------------------------

  const seatList = isOnlineGame ? online.room?.seats ?? [] : config.players;
  const prizePool = isOnlineGame ? online.game?.coins?.pool ?? 0 : config.players.length * config.entryFee;
  const meta = useMemo(() => Object.fromEntries(seatList.map((seat) => [seat.name, seat])), [seatList]);
  const isBot = useCallback((player) => Boolean(player && meta[player.name]?.isBot), [meta]);
  const chatMessages = isOnlineGame ? online.chat ?? [] : [];
  const bubbles = useChatBubbles(chatMessages);
  const ownerName = isOnlineGame
    ? online.seatName
    : config.players.find((seat) => !seat.isBot)?.name ?? config.players[0]?.name;

  const players = round?.players ?? [];
  const humans = players.filter((player) => !isBot(player));
  const multiHuman = humans.length > 1;
  const passAndPlay = !isOnlineGame && multiHuman;
  const playing = round?.status === "playing";
  const bidding = playing && round.phase === "bidding";
  const current = players.find((player) => player.id === round?.currentPlayerId) ?? null;
  const currentIsBot = isBot(current);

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

  const relOf = (player) => (bottomPlayer ? (player.seatIndex - bottomPlayer.seatIndex + 4) % 4 : 0);
  const opponents = bottomPlayer
    ? [1, 2, 3].map((step) => players.find((player) => relOf(player) === step)).filter(Boolean)
    : [];

  const needsHandoff = passAndPlay && playing && current && !currentIsBot && revealedFor !== current.id && !roundEnd;

  const legalIds = useMemo(
    () => new Set(isMyTurn && round.phase === "playing" ? getLegalCards(round, viewer.id).map((card) => card.id) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isMyTurn, round?.turnNumber, round?.id, viewer?.id]
  );

  // ----- toast ---------------------------------------------------------------

  const showToast = useCallback((text, tone = "info") => {
    setToast({ id: Date.now() + Math.random(), text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), TIMING.toast);
    return () => clearTimeout(timer);
  }, [toast]);

  // ----- a finished trick stays on the table, then sweeps to its winner ------

  const lastTrickKey = round?.lastTrick ? `${round.id}:${round.lastTrick.number}` : null;
  useEffect(() => {
    if (!lastTrickKey) {
      setShownTrick(null);
      return undefined;
    }
    const trick = roundRef.current.lastTrick;
    setShownTrick({ key: lastTrickKey, trick, sweeping: false });
    const sweep = setTimeout(
      () => setShownTrick((shown) => (shown?.key === lastTrickKey ? { ...shown, sweeping: true } : shown)),
      TRICK_SHOW_MS - 420
    );
    const clear = setTimeout(
      () => setShownTrick((shown) => (shown?.key === lastTrickKey ? null : shown)),
      TRICK_SHOW_MS
    );
    return () => {
      clearTimeout(sweep);
      clearTimeout(clear);
    };
  }, [lastTrickKey]);

  // Deal animation whenever a new hand is shown.
  const dealKey = round && bottomPlayer && viewer ? `${round.id}:${bottomPlayer.id}` : null;
  const dealtRef = useRef(new Set());
  useEffect(() => {
    if (!dealKey || dealtRef.current.has(dealKey)) return undefined;
    dealtRef.current.add(dealKey);
    setDealing(true);
    const timer = setTimeout(() => setDealing(false), 13 * TIMING.dealStagger + 700);
    return () => clearTimeout(timer);
  }, [dealKey]);

  // ----- round completion (offline) ------------------------------------------

  const finishRound = useCallback(
    (completed) => {
      const standing = getStanding(completed);
      let prizeMessage = "";
      if (standing.matchOver) {
        const iWon = standing.winners.some((player) => player.name === ownerName);
        if (iWon && !passAndPlay) recordGameWon(`cb-offline-${config.matchId}`);
        if (config.entryFee > 0) {
          const pool = config.players.length * config.entryFee;
          const share = Math.floor(pool / standing.winners.length);
          const humanWinners = standing.winners.filter((player) => !config.players.find((seat) => seat.name === player.name)?.isBot);
          if (humanWinners.length && ownerName && humanWinners.some((player) => player.name === ownerName)) {
            const result = creditCoins(share, "match_win", "Call Break match win", `callbreak-${config.matchId}`);
            prizeMessage =
              result.success || result.message === "Already credited."
                ? `You won ${share.toLocaleString("en-IN")} coins!`
                : result.message;
          } else {
            prizeMessage =
              standing.winners.length > 1
                ? `The ${pool.toLocaleString("en-IN")} coin pool is shared by the tied winners.`
                : `${standing.winners[0].name} takes the ${pool.toLocaleString("en-IN")} coin prize pool.`;
          }
        }
      }
      setTimeout(
        () =>
          setRoundEnd({
            standing,
            prizeMessage,
            autoNextAt: standing.matchOver ? null : Date.now() + NEXT_ROUND_SECONDS * 1000,
          }),
        TRICK_SHOW_MS
      );
    },
    [config.entryFee, config.matchId, config.players, ownerName, passAndPlay]
  );

  const commit = useCallback(
    (next) => {
      roundRef.current = next;
      setRound(next);
      if (next.status === "completed") finishRound(next);
      return next;
    },
    [finishRound]
  );

  // ----- human actions ---------------------------------------------------------

  const trickBusy = Boolean(shownTrick) && round?.trick.plays.length === 0;
  const canBid = isMyTurn && bidding && !busy;
  const canPlay = isMyTurn && round.phase === "playing" && !busy && !trickBusy;

  const submitBid = async (bid) => {
    if (!canBid) return;
    if (isOnlineGame) {
      setBusy(true);
      const reply = await sendAction({ type: "bid", bid });
      if (!reply.ok) {
        setBusy(false);
        showToast(reply.message, "error");
      }
      return;
    }
    try {
      commit(placeBid(round, viewer.id, bid));
    } catch (error) {
      showToast(error.message, "error");
    }
  };

  const submitCard = async (cardId) => {
    if (!canPlay || !cardId) return;
    if (!legalIds.has(cardId)) {
      showToast(illegalReason(round, viewer.id, cardId) ?? "You can't play that card now.", "error");
      return;
    }
    setSelectedId(null);
    if (isOnlineGame) {
      setBusy(true);
      const reply = await sendAction({ type: "play", cardId });
      if (!reply.ok) {
        setBusy(false);
        showToast(reply.message, "error");
      }
      return;
    }
    try {
      commit(playCard(round, viewer.id, cardId));
    } catch (error) {
      showToast(error.message, "error");
    }
  };

  // Tap a card to lift it, tap it again (or press Play) to play it.
  const handleCardClick = (card) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (!canPlay) return;
    if (!legalIds.has(card.id)) {
      showToast(illegalReason(round, viewer.id, card.id) ?? "You can't play that card now.", "error");
      return;
    }
    if (selectedId === card.id) submitCard(card.id);
    else setSelectedId(card.id);
  };

  // ----- hand order: drag to rearrange, Auto Sort by suit and rank -------------
  // The order is only how this player likes to see their cards; it never
  // changes the game. Cards that arrive (a new deal) are added at the end.

  const [handOrders, setHandOrders] = useState({});
  const orderKey = round && bottomPlayer ? `${round.id}:${bottomPlayer.id}` : null;
  const bottomCards = bottomPlayer?.cards ?? [];
  const orderedHand = useMemo(() => {
    const saved = orderKey ? handOrders[orderKey] : null;
    if (!saved) return bottomCards;
    const byId = new Map(bottomCards.map((card) => [card.id, card]));
    const kept = saved.map((id) => byId.get(id)).filter(Boolean);
    const keptIds = new Set(kept.map((card) => card.id));
    return [...kept, ...bottomCards.filter((card) => !keptIds.has(card.id))];
  }, [orderKey, handOrders, bottomCards]);

  const setHandOrder = (ids) => {
    if (orderKey) setHandOrders((previous) => ({ ...previous, [orderKey]: ids }));
  };

  const handleAutoSort = () => {
    setHandOrder(sortHand(bottomCards).map((card) => card.id));
    showToast("Cards sorted by suit (♠ ♥ ♣ ♦), high to low.");
  };

  const handRef = useRef(null);
  const trickRef = useRef(null);
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);
  // { id, dx, dy, dropIndex, overTable } while a card is being dragged.
  const [drag, setDrag] = useState(null);

  const dropTarget = (event, draggedId) => {
    const hand = handRef.current;
    const handRect = hand?.getBoundingClientRect();
    const trickRect = trickRef.current?.getBoundingClientRect();
    const overTable = Boolean(
      handRect &&
        (event.clientY < handRect.top - 24 ||
          (trickRect &&
            event.clientX >= trickRect.left &&
            event.clientX <= trickRect.right &&
            event.clientY >= trickRect.top &&
            event.clientY <= trickRect.bottom))
    );
    // Insertion point: before the first card whose middle is right of the pointer.
    const others = [...(hand?.querySelectorAll("[data-hand-id]") ?? [])].filter(
      (element) => element.dataset.handId !== draggedId
    );
    let dropIndex = others.length;
    for (let index = 0; index < others.length; index++) {
      const rect = others[index].getBoundingClientRect();
      if (event.clientX < rect.left + rect.width / 2) {
        dropIndex = index;
        break;
      }
    }
    return { overTable, dropIndex, beforeId: others[dropIndex]?.dataset.handId ?? null };
  };

  const handlePointerDown = (event, card) => {
    if (!viewer || (event.pointerType === "mouse" && event.button !== 0)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    // The table box is the ghost card's positioning frame (it uses CSS containment).
    const frame = event.currentTarget.closest(".rt-viewport")?.getBoundingClientRect() ?? { left: 0, top: 0 };
    dragRef.current = {
      frameX: frame.left,
      frameY: frame.top,
      id: card.id,
      x: event.clientX,
      y: event.clientY,
      grabX: event.clientX - rect.left,
      grabY: event.clientY - rect.top,
      width: rect.width,
      pointerId: event.pointerId,
      moved: false,
    };
    // Keep receiving moves even when the pointer passes over the overlapping cards.
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handlePointerMove = (event) => {
    const current = dragRef.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (!current.moved) {
      if (Math.hypot(dx, dy) < 7) return;
      current.moved = true;
    }
    const target = dropTarget(event, current.id);
    current.target = target;
    setDrag({
      id: current.id,
      left: event.clientX - current.grabX - current.frameX,
      top: event.clientY - current.grabY - current.frameY,
      width: current.width,
      ...target,
    });
  };

  const handlePointerUp = (event) => {
    const current = dragRef.current;
    dragRef.current = null;
    if (!current || current.pointerId !== event.pointerId || !current.moved) {
      setDrag(null);
      return;
    }
    suppressClickRef.current = true;
    setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);
    setDrag(null);
    const target = current.target ?? dropTarget(event, current.id);

    // Dropped on the table: play it, if it's this player's turn and the card is allowed.
    if (target.overTable) {
      if (canPlay && legalIds.has(current.id)) submitCard(current.id);
      else if (canPlay) showToast(illegalReason(round, viewer.id, current.id) ?? "You can't play that card now.", "error");
      else if (isMyTurn && bidding) showToast("Choose your bid first.");
      else if (playing) showToast("Wait for your turn to play a card.");
      return;
    }

    // Dropped in the hand: move the card to its new place.
    const ids = orderedHand.map((card) => card.id).filter((id) => id !== current.id);
    const at = target.beforeId ? ids.indexOf(target.beforeId) : ids.length;
    ids.splice(at === -1 ? ids.length : at, 0, current.id);
    setHandOrder(ids);
  };

  const handlePointerCancel = () => {
    dragRef.current = null;
    setDrag(null);
  };

  // ----- computer players (offline) -------------------------------------------

  useEffect(() => {
    if (isOnlineGame || !round || !playing || roundEnd || !current || !currentIsBot) return undefined;
    const afterTrick = round.phase === "playing" && round.trick.plays.length === 0 && round.lastTrick;
    const delay = round.phase === "bidding" ? 700 : afterTrick ? TRICK_SHOW_MS + 250 : 850;
    const actorId = current.id;
    const turn = round.turnNumber;
    const timer = setTimeout(() => {
      const snapshot = roundRef.current;
      if (!snapshot || snapshot.currentPlayerId !== actorId || snapshot.turnNumber !== turn) return;
      try {
        const actor = snapshot.players.find((player) => player.id === actorId);
        if (snapshot.phase === "bidding") commit(placeBid(snapshot, actorId, decideBotBid(actor.cards)));
        else commit(playCard(snapshot, actorId, decideBotCard(snapshot, actorId)));
      } catch (error) {
        console.warn("Computer move failed:", error);
      }
    }, delay);
    return () => clearTimeout(timer);
  }, [isOnlineGame, round, playing, roundEnd, current, currentIsBot, commit]);

  // ----- turn timer --------------------------------------------------------------
  // Bids: 10 seconds, then a bid of 1 is placed. Card plays: 30 seconds, then a
  // card is played automatically. Online, the server keeps the clock.

  const offlineTurnKey =
    !isOnlineGame && playing && current && !currentIsBot && !roundEnd && !(passAndPlay && revealedFor !== current.id)
      ? `${round.id}-${round.turnNumber}`
      : null;
  const [offlineDeadline, setOfflineDeadline] = useState(null);

  useEffect(() => {
    if (!offlineTurnKey) {
      setOfflineDeadline(null);
      return;
    }
    const snapshot = roundRef.current;
    const afterTrick = snapshot.phase === "playing" && snapshot.trick.plays.length === 0 && snapshot.lastTrick;
    const seconds = snapshot.phase === "bidding" ? BID_SECONDS : PLAY_SECONDS;
    setOfflineDeadline(Date.now() + seconds * 1000 + (afterTrick ? TRICK_SHOW_MS : 0));
  }, [offlineTurnKey]);

  const deadline = isOnlineGame ? onlineMeta.deadline : offlineDeadline;

  useEffect(() => {
    if (!deadline) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [deadline]);

  const secondsLeft =
    playing && deadline
      ? Math.max(0, Math.ceil((deadline - (now + (isOnlineGame ? onlineMeta.offset : 0))) / 1000))
      : null;

  useEffect(() => {
    if (isOnlineGame || !offlineDeadline || !playing) return undefined;
    const timer = setTimeout(() => {
      const snapshot = roundRef.current;
      const actor = snapshot?.players.find((player) => player.id === snapshot.currentPlayerId);
      if (!snapshot || snapshot.status !== "playing" || !actor) return;
      try {
        if (snapshot.phase === "bidding") {
          commit(placeBid(snapshot, actor.id, 1));
          showToast(`Time's up! A bid of 1 was placed for ${actor.name}.`);
        } else {
          const cardId = decideBotCard(snapshot, actor.id);
          commit(playCard(snapshot, actor.id, cardId));
          setSelectedId(null);
          showToast(`Time's up! ${cardLabel(actor.cards.find((card) => card.id === cardId))} was played for ${actor.name}.`);
        }
      } catch (error) {
        showToast(error.message, "error");
      }
    }, Math.max(0, offlineDeadline - Date.now()));
    return () => clearTimeout(timer);
  }, [isOnlineGame, offlineDeadline, playing, commit, showToast]);

  // ----- online: the server runs the game; show each update -------------------

  const onlineSeqRef = useRef(0);
  useEffect(() => {
    if (!isOnlineGame) return undefined;
    const socket = getSocket();
    const apply = (payload) => {
      if (!payload || payload.code !== roomCode || payload.seq <= onlineSeqRef.current || !payload.round) return;
      if (payload.round.game !== "callbreak") return;
      onlineSeqRef.current = payload.seq;
      const previous = roundRef.current;
      const sameRound = previous?.id === payload.round.id;
      roundRef.current = payload.round;
      setRound(payload.round);
      setOnlineMeta({ you: payload.you, deadline: payload.turnDeadline, offset: payload.serverTime - Date.now() });
      setBusy(false);
      if (!sameRound) {
        setSelectedId(null);
        setRoundEnd(null);
        setPlayAgainError("");
      }

      const matchKey = payload.matchId ? `online-${payload.matchId}` : null;
      if (matchKey && payload.you) recordGameStarted(matchKey);

      if (payload.round.status === "completed" && (!sameRound || previous.status !== "completed")) {
        const standing = payload.standing ?? getStanding(payload.round);
        let prizeMessage = "";
        if (standing?.matchOver) {
          const me = payload.round.players.find((player) => player.id === payload.you);
          const iWon = Boolean(me && standing.winners.some((player) => player.name === me.name));
          if (iWon && matchKey) recordGameWon(matchKey);
          const pool = payload.coins?.pool ?? 0;
          if (pool > 0) {
            const share = Math.floor(pool / Math.max(1, standing.winners.length));
            prizeMessage = iWon
              ? `You won ${share.toLocaleString("en-IN")} coins!`
              : standing.winners.length > 1
                ? `The ${pool.toLocaleString("en-IN")} coin pool is shared by the tied winners.`
                : `${standing.winners[0]?.name} takes the ${pool.toLocaleString("en-IN")} coin prize pool.`;
          }
        }
        const serverNext = payload.nextRoundAt ? payload.nextRoundAt - (payload.serverTime - Date.now()) : null;
        const autoNextAt = standing?.matchOver ? null : serverNext ?? Date.now() + NEXT_ROUND_SECONDS * 1000;
        setTimeout(() => setRoundEnd({ standing, prizeMessage, autoNextAt }), sameRound ? TRICK_SHOW_MS : 0);
      }
    };
    socket?.on("game:state", apply);
    apply(online.game);
    if (!online.game || online.game.code !== roomCode) rejoinRoom(roomCode);
    return () => socket?.off("game:state", apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnlineGame, roomCode]);

  // ----- round / match controls ---------------------------------------------------

  const startNextRound = () => {
    const snapshot = roundRef.current;
    if (!snapshot || snapshot.status !== "completed" || getStanding(snapshot)?.matchOver) return;
    const next = createNextRound(snapshot);
    roundRef.current = next;
    setRound(next);
    setRoundEnd(null);
    setRevealedFor(null);
    setSelectedId(null);
  };

  const startNewMatch = () => {
    if (config.entryFee > 0) {
      const payment = spendCoins(config.entryFee, "match_entry", "Call Break match entry fee");
      if (!payment.success) {
        setPlayAgainError(payment.message);
        return;
      }
    }
    const fresh = { ...config, matchId: `CB-${Date.now().toString(36)}` };
    recordGameStarted(`cb-offline-${fresh.matchId}`);
    const next = createRound({ names: fresh.players.map((seat) => seat.name) });
    setConfig(fresh);
    roundRef.current = next;
    setRound(next);
    setRoundEnd(null);
    setRevealedFor(null);
    setSelectedId(null);
    setPlayAgainError("");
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

  const handleLeaveTable = async () => {
    setModal(null);
    if (isOnlineGame) await leaveRoom();
    onBack?.();
  };

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") setModal(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  const modeLabel = isOnlineGame ? `Online · Room ${roomCode}` : passAndPlay ? "Pass & Play" : "vs Computer";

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
          <strong>GameScore Call Break</strong>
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
        >
          {fullscreen.on ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          <span>{fullscreen.on ? "Exit" : "Full screen"}</span>
        </button>
        <RummyWalletButton />
      </div>
    </header>
  );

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
          <h1>Could not start the game</h1>
          <p>{setupError || "The game configuration is incomplete."}</p>
          <div className="rt-panel-actions">
            <button type="button" className="rt-btn rt-btn-ghost" onClick={onBack}>Back</button>
          </div>
        </section>
      </main>
    );
  }

  const trickPlays = round.trick.plays.length ? round.trick.plays : shownTrick?.trick.plays ?? [];
  const trickFinished = !round.trick.plays.length && Boolean(shownTrick);
  const leadingPlay = round.trick.plays.length ? winningPlay(round.trick.plays) : null;
  const trickWinnerId = trickFinished ? shownTrick.trick.winnerId : leadingPlay?.playerId ?? null;
  const trickWinner = players.find((player) => player.id === trickWinnerId);
  const sweepRel = trickFinished && shownTrick.sweeping && trickWinner ? relOf(trickWinner) : null;
  const ledSuit = ledSuitOf(round.trick);
  const trickNumber = Math.min(round.trickNumber, TOTAL_TRICKS);

  const viewerHasLed = Boolean(viewer && ledSuit && viewer.cards.some((card) => card.suit === ledSuit));
  let phaseText;
  if (!playing) phaseText = "Round complete";
  else if (!viewer) phaseText = currentIsBot ? `${current?.name} is playing…` : `Waiting for ${current?.name}…`;
  else if (bidding) phaseText = isMyTurn ? `Your call: how many tricks will you win? (1–8)` : `${current?.name} is bidding…`;
  else if (!isMyTurn) phaseText = currentIsBot ? `${current?.name} is thinking…` : `${current?.name}'s turn`;
  else if (trickBusy) phaseText = `${trickWinner?.name ?? "The winner"} takes the trick…`;
  else if (!ledSuit) phaseText = "Your lead — play any card.";
  else if (viewerHasLed) {
    const target = cardToBeat(round.trick);
    const suitCards = viewer.cards.filter((card) => card.suit === ledSuit);
    const canBeat = target && suitCards.some((card) => RANK_VALUE[card.rank] > RANK_VALUE[target.rank]);
    phaseText = !target
      ? `Follow suit: play any ${suitSymbol(ledSuit)} card (the trick has been trumped).`
      : canBeat
        ? `Play a ${suitSymbol(ledSuit)} higher than ${cardLabel(target)}.`
        : `No ${suitSymbol(ledSuit)} higher than ${cardLabel(target)} — play any ${suitSymbol(ledSuit)} card.`;
  }
  else if (viewer.cards.some((card) => card.suit === TRUMP)) {
    phaseText = `No ${suitSymbol(ledSuit)} — you must play a spade ${suitSymbol(TRUMP)}.`;
  } else phaseText = `No ${suitSymbol(ledSuit)} and no ${suitSymbol(TRUMP)} — play any card.`;
  if (drag?.overTable && viewer) {
    phaseText = canPlay && legalIds.has(drag.id) ? "Release to play this card." : "This card can't be played now.";
  }

  const selectedCard = viewer?.cards.find((card) => card.id === selectedId) ?? null;
  const suggestedBid = viewer && bidding ? decideBotBid(viewer.cards) : null;

  const seatStatus = (player) => {
    if (bidding) {
      if (player.bid !== null) return `Bid ${player.bid}`;
      return player.id === round.currentPlayerId ? "Bidding…" : "Waiting to bid";
    }
    return `Won ${player.tricksWon}/${player.bid ?? "?"}`;
  };

  return (
    <main className={`rt-screen cb-screen ${isMyTurn ? "is-my-turn" : ""}`}>
      {topbar(`Round ${round.roundNumber}/${round.totalRounds} · Trick ${trickNumber}/${TOTAL_TRICKS} · ${modeLabel}`)}
      {isOnlineGame && !online.connected && (
        <div className="rt-offline-banner" role="status">
          <WifiOff size={16} /> Connection lost — reconnecting…
        </div>
      )}

      <div className="rt-body">
        <section className="rt-table-wrap">
          <div className="rt-table cb-table" key={round.id}>
            <div className="rt-felt-ring" />

            <div className="rt-opponents">
              {opponents.map((player, index) => {
                const rel = relOf(player);
                const { sx, sy } = SEAT_DIRECTIONS[rel];
                const active = player.id === round.currentPlayerId && playing;
                const seatMeta = meta[player.name] ?? {};
                return (
                  <div
                    key={player.id}
                    className={`rt-seat cb-seat ${active ? "is-active" : ""} ${seatMeta.connected === false ? "is-offline" : ""} ${
                      sx > 0.25 ? "is-right" : ""
                    } ${trickWinnerId === player.id && trickFinished ? "is-trick-winner" : ""}`}
                    style={{ "--sx": sx, "--sy": sy, "--kx": sx, "--ky": sy, animationDelay: `${index * 90}ms` }}
                  >
                    <div className="rt-seat-avatar">
                      <span>{seatMeta.avatar ?? player.name[0]}</span>
                      {round.dealerIndex === player.seatIndex && <b className="rt-dealer-chip" title="Dealer">D</b>}
                      {player.bid !== null && <b className="cb-bid-chip" title={`Bid ${player.bid}`}>{player.bid}</b>}
                    </div>
                    <div className="rt-seat-info">
                      <ChatBubble message={bubbles[player.name]} />
                      <strong>{player.name}</strong>
                      <small>
                        {seatMeta.connected === false ? "Offline · " : ""}
                        {seatStatus(player)} · {formatScore(player.score)}
                      </small>
                    </div>
                    <div className="rt-seat-cards" aria-label={`${player.cards.length} cards`}>
                      {Array.from({ length: Math.min(player.cards.length, 7) }, (_, cardIndex) => (
                        <i key={cardIndex} style={{ "--i": cardIndex }} />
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

            {/* The trick in the middle: each card lands in front of whoever played it. */}
            <div
              ref={trickRef}
              className={[
                "cb-trick",
                sweepRel !== null ? `is-sweeping cb-sweep-${sweepRel}` : "",
                drag?.overTable ? (canPlay && legalIds.has(drag.id) ? "is-drop-ok" : "is-drop-bad") : "",
              ].join(" ")}
              aria-label="Cards in this trick"
            >
              {trickPlays.map((play) => {
                const player = players.find((item) => item.id === play.playerId);
                const rel = player ? relOf(player) : 0;
                return (
                  <div
                    key={`${shownTrick && trickFinished ? shownTrick.key : round.trickNumber}-${play.card.id}`}
                    className={`cb-play cb-slot-${rel} ${play.playerId === trickWinnerId ? "is-winning" : ""}`}
                  >
                    <PlayingCard card={play.card} />
                    <span className="cb-play-name">{player?.name}</span>
                  </div>
                );
              })}

              <div className="cb-trick-center">
                {bidding ? (
                  <span className="cb-trick-hint">
                    <Hand size={15} /> {current?.id === viewer?.id ? "Your bid" : `${current?.name} is bidding`}
                  </span>
                ) : trickFinished && trickWinner ? (
                  <span className="cb-trick-hint is-winner" key={shownTrick.key}>
                    <Trophy size={14} /> {trickWinner.id === viewer?.id ? "You win" : `${trickWinner.name} wins`} the trick
                  </span>
                ) : leadingPlay ? (
                  <span className="cb-trick-hint">
                    {suitSymbol(ledSuit)} led · winning: {trickWinner?.name} {cardLabel(leadingPlay.card)}
                  </span>
                ) : playing ? (
                  <span className="cb-trick-hint">Trick {trickNumber} · {current?.id === viewer?.id ? "your lead" : `${current?.name} leads`}</span>
                ) : null}
              </div>
            </div>

            <div className="rt-turn-pill cb-turn-pill" key={`${round.currentPlayerId}-${round.turnNumber}`}>
              {playing ? (
                <>
                  <span className="rt-turn-dot" />
                  {bidding ? "Bidding · " : `♠ trump · `}
                  {current?.id === viewer?.id ? "Your turn" : `${current?.name}'s turn`}
                  {secondsLeft !== null && (
                    <span className={`rt-timer ${secondsLeft <= (bidding ? 3 : 8) ? "is-low" : ""}`}>{secondsLeft}s</span>
                  )}
                </>
              ) : (
                "Round complete"
              )}
            </div>
          </div>
        </section>

        {/* SCOREBOARD -------------------------------------------------------- */}
        <aside className={`rt-scoreboard ${showScores ? "is-open" : ""}`}>
          <div className="rt-scoreboard-head">
            <Trophy size={16} />
            <strong>Scoreboard</strong>
            <button type="button" className="rt-scoreboard-close" onClick={() => setShowScores(false)} aria-label="Close scoreboard">
              <X size={16} />
            </button>
          </div>
          {[...players].sort((a, b) => b.score - a.score).map((player) => (
            <div key={player.id} className={`rt-score-row ${player.id === round.currentPlayerId && playing ? "is-active" : ""}`}>
              <span className="rt-score-avatar">{meta[player.name]?.avatar ?? player.name[0]}</span>
              <div>
                <strong>
                  {player.name}
                  {player.name === ownerName && (isOnlineGame || !multiHuman) ? " (You)" : ""}
                </strong>
                <small className="cb-score-sub">
                  Bid {player.bid ?? "—"} · Won {player.tricksWon} · {player.cards.length} cards
                </small>
              </div>
              <b>{formatScore(player.score)}</b>
            </div>
          ))}
          {round.history?.length > 0 && (
            <div className="cb-mini-history">
              {round.history.map((entry) => (
                <div key={entry.roundNumber}>
                  <span>R{entry.roundNumber}</span>
                  {round.players.map((player) => {
                    const points = entry.results.find((item) => item.name === player.name)?.points ?? 0;
                    return (
                      <em key={player.id} className={points >= 0 ? "is-plus" : "is-minus"} title={player.name}>
                        {formatScore(points)}
                      </em>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
          <div className="rt-score-foot">
            <span>Round {round.roundNumber} of {round.totalRounds} · Trick {trickNumber} of {TOTAL_TRICKS}</span>
            <span>Made bid: +bid +0.1/extra · Missed: −bid</span>
            {prizePool > 0 && <span>Prize pool · {prizePool.toLocaleString("en-IN")} coins</span>}
          </div>
        </aside>
      </div>

      {/* DOCK ---------------------------------------------------------------- */}
      <section className={`rt-dock ${isMyTurn ? "is-active" : ""}`}>
        <div className="rt-dock-head">
          <div className="rt-me">
            <span className="rt-me-avatar">{meta[bottomPlayer?.name]?.avatar ?? "🙂"}</span>
            <div className="rt-me-text">
              <ChatBubble message={bottomPlayer ? bubbles[bottomPlayer.name] : null} />
              <strong>
                {bottomPlayer?.name}
                {(isOnlineGame ? Boolean(viewer) : !multiHuman) ? " (You)" : ""}
                {bottomPlayer && round.dealerIndex === bottomPlayer.seatIndex ? " · Dealer" : ""}
              </strong>
              <small key={phaseText} className="rt-phase">{phaseText}</small>
            </div>
          </div>

          {bottomPlayer && (
            <div className="rt-analysis">
              <span className={`rt-chip ${bottomPlayer.bid !== null ? "is-on" : ""}`}>Bid {bottomPlayer.bid ?? "—"}</span>
              <span className={`rt-chip ${bottomPlayer.bid !== null && bottomPlayer.tricksWon >= bottomPlayer.bid ? "is-on" : ""}`}>
                Won {bottomPlayer.tricksWon}
              </span>
              <span className="rt-chip rt-chip-points">Score {formatScore(bottomPlayer.score)}</span>
            </div>
          )}

          {isOnlineGame && (
            <TableChat messages={chatMessages} myName={online.seatName} onSend={sendChat} />
          )}

          <button type="button" className="rt-icon-btn rt-score-toggle" onClick={() => setShowScores((value) => !value)}>
            <Trophy size={17} /> <span>Scores</span>
          </button>
        </div>

        {canBid && (
          <div className="cb-bid-panel rt-pop-in" role="group" aria-label="Choose your bid">
            <div className="cb-bid-head">
              <strong>How many tricks will you win?</strong>
              <span className={`cb-bid-timer ${secondsLeft !== null && secondsLeft <= 3 ? "is-low" : ""}`}>
                {secondsLeft ?? BID_SECONDS}s · auto-bid 1
              </span>
            </div>
            <div className="cb-bid-bar" aria-hidden="true">
              <i style={{ animationDuration: `${BID_SECONDS}s` }} key={round.turnNumber} />
            </div>
            <div className="cb-bid-grid">
              {BIDS.map((bid) => (
                <button
                  key={bid}
                  type="button"
                  className={`cb-bid-btn ${bid === suggestedBid ? "is-suggested" : ""}`}
                  onClick={() => submitBid(bid)}
                  disabled={busy}
                >
                  {bid}
                </button>
              ))}
            </div>
            <small className="cb-bid-hint">
              <Lightbulb size={13} /> Suggested for this hand: <strong>{suggestedBid}</strong>
              {players.some((player) => player.bid !== null) && (
                <>
                  {" "}· Bids so far:{" "}
                  {players
                    .filter((player) => player.bid !== null)
                    .map((player) => `${player.name} ${player.bid}`)
                    .join(", ")}
                </>
              )}
            </small>
          </div>
        )}

        <div className="rt-hand-scroll">
          {bottomPlayer && (
            <div
              ref={handRef}
              className={`cb-hand ${dealing ? "is-dealing" : ""} ${canPlay ? "is-playable" : ""} ${drag ? "is-dragging" : ""}`}
            >
              {(viewer ? orderedHand : bottomPlayer.cards).map((card, index) => {
                const legal = legalIds.has(card.id);
                if (!viewer) {
                  return (
                    <span className="cb-hand-card" key={card.id ?? index} style={{ "--i": index }}>
                      <PlayingCard faceDown />
                    </span>
                  );
                }
                const dragging = drag?.id === card.id;
                // Gold marker where the dragged card will land.
                const othersBefore = orderedHand.filter((item) => item.id !== drag?.id);
                const markBefore = drag && !drag.overTable && !dragging && othersBefore[drag.dropIndex]?.id === card.id;
                const markAfter =
                  drag && !drag.overTable && !dragging && drag.dropIndex === othersBefore.length && othersBefore.at(-1)?.id === card.id;
                return (
                  <button
                    type="button"
                    key={card.id}
                    data-hand-id={card.id}
                    className={[
                      "cb-hand-card",
                      canPlay && !legal ? "is-illegal" : "",
                      canPlay && legal ? "is-legal" : "",
                      selectedId === card.id ? "is-selected" : "",
                      dragging ? "is-dragged" : "",
                      markBefore ? "is-drop-before" : "",
                      markAfter ? "is-drop-after" : "",
                    ].join(" ")}
                    style={{ "--i": index }}
                    onPointerDown={(event) => handlePointerDown(event, card)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerCancel}
                    onClick={() => handleCardClick(card)}
                    aria-label={`${cardLabel(card)}${canPlay && !legal ? " (can't play now)" : ""}`}
                    aria-disabled={!canPlay}
                    title="Drag to rearrange · drag onto the table or tap twice to play"
                  >
                    <PlayingCard card={card} selected={selectedId === card.id} />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {viewer && playing && viewer.cards.length > 0 && (
          <div className="rt-actions">
            <div className="rt-actions-group">
              <button
                type="button"
                className="rt-btn rt-btn-soft"
                onClick={handleAutoSort}
                title="Sort by suit (♠ ♥ ♣ ♦), high to low"
              >
                <ListOrdered size={16} /> <span>Auto Sort</span>
              </button>
              <span className="cb-led-note">
                {round.phase === "playing" ? `${ledSuit ? `${suitSymbol(ledSuit)} led` : "New trick"} · ` : ""}
                Drag cards to rearrange
              </span>
            </div>
            {round.phase === "playing" && (
              <div className="rt-actions-group">
                <button
                  type="button"
                  className="rt-btn rt-btn-gold"
                  onClick={() => submitCard(selectedId)}
                  disabled={!canPlay || !selectedCard}
                >
                  <Spade size={16} /> <span>{selectedCard ? `Play ${cardLabel(selectedCard)}` : "Tap or drag a card to play"}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* OVERLAYS ------------------------------------------------------------ */}
      {drag && viewer && (
        <div
          className={`cb-drag-ghost ${drag.overTable ? "is-over-table" : ""}`}
          style={{ left: drag.left, top: drag.top, width: drag.width }}
          aria-hidden="true"
        >
          <PlayingCard card={viewer.cards.find((card) => card.id === drag.id)} />
        </div>
      )}
      {toast && (
        <div key={toast.id} className={`rt-toast tone-${toast.tone}`} role="status">
          {toast.text}
        </div>
      )}

      {needsHandoff && (
        <div className="rt-handoff" role="dialog" aria-modal="true">
          <div className="rt-handoff-card rt-pop-in">
            <div className="rt-handoff-avatar">{meta[current.name]?.avatar ?? current.name[0]}</div>
            <p className="rt-eyebrow">PASS THE DEVICE</p>
            <h2>{current.name}'s {bidding ? "bid" : "turn"}</h2>
            <p>Hand the device to <strong>{current.name}</strong>. Other players shouldn't look at the screen.</p>
            <button type="button" className="rt-btn rt-btn-gold rt-btn-lg" onClick={() => setRevealedFor(current.id)}>
              <Eye size={18} /> I'm {current.name} — show my cards
            </button>
          </div>
        </div>
      )}

      {modal?.type === "leave" && (
        <div className="rt-modal-backdrop" role="dialog" aria-modal="true" onClick={() => setModal(null)}>
          <section className="rt-modal rt-pop-in" onClick={(event) => event.stopPropagation()}>
            <div className="rt-modal-icon is-bad"><ArrowLeft size={26} /></div>
            <h2>Leave the table?</h2>
            <p>
              {isOnlineGame
                ? "A computer player will take over your seat so the others can keep playing."
                : `The current match will end and its progress will be lost${config.entryFee > 0 ? ", including your entry fee" : ""}.`}
            </p>
            <div className="rt-modal-actions">
              <button type="button" className="rt-btn rt-btn-ghost" onClick={() => setModal(null)}>Stay</button>
              <button type="button" className="rt-btn rt-btn-danger" onClick={handleLeaveTable}>Leave</button>
            </div>
          </section>
        </div>
      )}

      {roundEnd && (
        <CallBreakResult
          round={round}
          standing={roundEnd.standing}
          meta={meta}
          ownerName={passAndPlay ? null : ownerName}
          prizeMessage={roundEnd.prizeMessage}
          error={playAgainError}
          onNext={handleNextRound}
          onPlayAgain={handlePlayAgain}
          onExit={handleLeaveTable}
          autoNextAt={roundEnd.autoNextAt}
        />
      )}
    </main>
  );
}
