import { useCallback, useLayoutEffect, useRef, useState } from "react";
import PlayingCard from "./PlayingCard";
import { TIMING } from "../util/gameConstants";

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

let flightCounter = 0;

// Screen positions are measured on the real screen, but the flight layer is
// positioned inside the game's viewport box (.rt-viewport), which may also be
// turned sideways (full screen mode on an upright phone). Convert the measured
// box into that viewport's own coordinates.
function toLocalRect(element, rect) {
  const viewport = element.closest?.(".rt-viewport");
  if (!viewport) return rect;

  const transform = getComputedStyle(viewport).transform;
  if (!transform || transform === "none" || typeof DOMMatrix === "undefined") {
    const origin = viewport.getBoundingClientRect();
    return { left: rect.left - origin.left, top: rect.top - origin.top, width: rect.width, height: rect.height };
  }

  // Turned: the viewport sits at the screen's top-left with transform-origin 0 0.
  const inverse = new DOMMatrix(transform).inverse();
  const a = inverse.transformPoint(new DOMPoint(rect.left, rect.top));
  const b = inverse.transformPoint(new DOMPoint(rect.right, rect.bottom));
  const left = Math.min(a.x, b.x);
  const top = Math.min(a.y, b.y);
  return { left, top, width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) };
}

// Animate cards between two DOM elements. `fly` resolves when the card lands.
export function useFlights() {
  const [flights, setFlights] = useState([]);
  const resolvers = useRef(new Map());

  const fly = useCallback((fromEl, toEl, card, options = {}) => {
    if (!fromEl || !toEl || prefersReducedMotion()) return Promise.resolve();

    const from = toLocalRect(fromEl, fromEl.getBoundingClientRect());
    const to = toLocalRect(fromEl, toEl.getBoundingClientRect());
    const id = ++flightCounter;

    return new Promise((resolve) => {
      resolvers.current.set(id, resolve);
      setFlights((current) => [
        ...current,
        {
          id,
          card,
          faceDown: Boolean(options.faceDown),
          flip: Boolean(options.flip),
          duration: options.duration ?? TIMING.flight,
          fromScale: options.fromScale ?? 1,
          toScale: options.toScale ?? 1,
          from: { x: from.left + from.width / 2, y: from.top + from.height / 2 },
          to: { x: to.left + to.width / 2, y: to.top + to.height / 2 },
        },
      ]);
    });
  }, []);

  const finish = useCallback((id) => {
    setFlights((current) => current.filter((flight) => flight.id !== id));
    resolvers.current.get(id)?.();
    resolvers.current.delete(id);
  }, []);

  return { flights, fly, finish };
}

function FlyingCard({ flight, onDone }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const element = ref.current;
    const dx = flight.to.x - flight.from.x;
    const dy = flight.to.y - flight.from.y;
    const spin = dx > 0 ? 8 : -8;

    const animation = element.animate(
      [
        { transform: `translate(-50%, -50%) scale(${flight.fromScale}) rotate(0deg)`, offset: 0 },
        {
          transform: `translate(calc(-50% + ${dx * 0.5}px), calc(-50% + ${dy * 0.5 - 40}px)) scale(${
            (flight.fromScale + flight.toScale) / 2 + 0.12
          }) rotate(${spin}deg)`,
          offset: 0.5,
        },
        {
          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${flight.toScale}) rotate(0deg)`,
          offset: 1,
        },
      ],
      { duration: flight.duration, easing: "cubic-bezier(.3,.7,.25,1)", fill: "forwards" }
    );

    animation.onfinish = () => onDone(flight.id);
    return () => {
      animation.onfinish = null;
      animation.cancel();
    };
  }, [flight, onDone]);

  return (
    <div
      ref={ref}
      className={`rt-flying ${flight.flip ? "is-flipping" : ""}`}
      style={{ left: flight.from.x, top: flight.from.y, "--flight-ms": `${flight.duration}ms` }}
    >
      <PlayingCard card={flight.card} faceDown={flight.faceDown} />
    </div>
  );
}

export default function FlyingCards({ flights, onDone }) {
  return (
    <div className="rt-flight-layer" aria-hidden="true">
      {flights.map((flight) => (
        <FlyingCard key={flight.id} flight={flight} onDone={onDone} />
      ))}
    </div>
  );
}
