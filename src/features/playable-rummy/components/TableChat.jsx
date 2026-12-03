import { useEffect, useRef, useState } from "react";
import { MessageCircle, Send, X } from "lucide-react";
import { CHAT_REACTIONS, CHAT_PHRASES, CHAT_MAX_LENGTH } from "../util/gameConstants";

const BUBBLE_MS = 4500;

// Latest message per player that is still fresh enough to show beside their name.
export function useChatBubbles(messages) {
  const [now, setNow] = useState(() => Date.now());
  const latest = messages.at(-1);

  useEffect(() => {
    if (!latest) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 500);
    const stop = setTimeout(() => clearInterval(timer), BUBBLE_MS + 600);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [latest?.id]);

  // Messages are timestamped by the server; compare with when we received them.
  const receivedAt = useRef(new Map());
  // History loaded on joining (several messages at once) counts as old.
  const loadingHistory = receivedAt.current.size === 0 && messages.length > 1;
  for (const message of messages) {
    if (!receivedAt.current.has(message.id)) {
      receivedAt.current.set(message.id, loadingHistory ? 0 : Date.now());
    }
  }

  const bubbles = {};
  for (const message of messages) {
    const at = receivedAt.current.get(message.id) ?? 0;
    if (now - at < BUBBLE_MS) bubbles[message.name] = message;
  }
  return bubbles;
}

// A speech bubble (text) or a popping emoji (reaction) beside a player's name.
export function ChatBubble({ message }) {
  if (!message) return null;
  return message.emoji ? (
    <span key={message.id} className="rt-bubble is-emoji" aria-live="polite">
      {message.emoji}
    </span>
  ) : (
    <span key={message.id} className="rt-bubble" aria-live="polite">
      {message.text}
    </span>
  );
}

// Chat button with unread count, and the panel with reactions, quick phrases,
// recent messages and a text box.
// reactionsOnly: a player who dropped can see other hands, so they may only send
// emoji reactions (no typed messages or phrases that could give cards away).
export default function TableChat({ messages, myName, onSend, reactionsOnly = false }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const fromOthers = messages.filter((message) => message.name !== myName);
  const [seenCount, setSeenCount] = useState(fromOthers.length);
  const listRef = useRef(null);
  const unread = open ? 0 : Math.max(0, fromOthers.length - seenCount);

  useEffect(() => {
    if (open) setSeenCount(fromOthers.length);
  }, [open, fromOthers.length]);

  useEffect(() => {
    if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [open, messages.length]);

  useEffect(() => {
    if (!error) return undefined;
    const timer = setTimeout(() => setError(""), 2500);
    return () => clearTimeout(timer);
  }, [error]);

  const send = async (payload) => {
    const reply = await onSend(payload);
    if (!reply?.ok) setError(reply?.message || "Message not sent.");
    return reply?.ok;
  };

  const submit = async (event) => {
    event.preventDefault();
    const value = text.trim();
    if (!value) return;
    if (await send({ text: value })) setText("");
  };

  return (
    <>
      <button
        type="button"
        className={`rt-icon-btn rt-chat-toggle ${open ? "is-on" : ""}`}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={unread ? `Chat, ${unread} new` : "Chat"}
      >
        <MessageCircle size={17} />
        <span>Chat</span>
        {unread > 0 && <b className="rt-chat-unread">{unread > 9 ? "9+" : unread}</b>}
      </button>

      {open && (
        <section className="rt-chat-panel rt-pop-in" aria-label="Table chat">
          <header>
            <strong>Table chat</strong>
            <button type="button" className="rt-chat-close" onClick={() => setOpen(false)} aria-label="Close chat">
              <X size={16} />
            </button>
          </header>

          <div className="rt-chat-reactions">
            {CHAT_REACTIONS.map((emoji) => (
              <button key={emoji} type="button" onClick={() => send({ emoji })} aria-label={`React ${emoji}`}>
                {emoji}
              </button>
            ))}
          </div>

          {reactionsOnly && (
            <p className="rt-chat-note">You dropped and can see other hands, so you can only send reactions.</p>
          )}

          {!reactionsOnly && (
          <div className="rt-chat-phrases">
            {CHAT_PHRASES.map((phrase) => (
              <button key={phrase} type="button" onClick={() => send({ text: phrase })}>
                {phrase}
              </button>
            ))}
          </div>
          )}

          <div className="rt-chat-list" ref={listRef}>
            {messages.length === 0 && <p className="rt-chat-empty">Say hi to the table 👋</p>}
            {messages.map((message) => (
              <p key={message.id} className={message.name === myName ? "is-mine" : ""}>
                <b>{message.name === myName ? "You" : message.name}</b>
                <span className={message.emoji ? "is-emoji" : ""}>{message.emoji ?? message.text}</span>
              </p>
            ))}
          </div>

          {error && <p className="rt-chat-error">{error}</p>}

          {!reactionsOnly && (
          <form className="rt-chat-form" onSubmit={submit}>
            <input
              value={text}
              onChange={(event) => setText(event.target.value.slice(0, CHAT_MAX_LENGTH))}
              placeholder="Type a message…"
              maxLength={CHAT_MAX_LENGTH}
              aria-label="Chat message"
            />
            <button type="submit" disabled={!text.trim()} aria-label="Send">
              <Send size={16} />
            </button>
          </form>
          )}
        </section>
      )}
    </>
  );
}
