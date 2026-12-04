import { ArrowRight, Spade, Globe, ClipboardList, Users, Coins, MessageCircle, Trophy, History, Calculator } from "lucide-react";
import onlineRummyArt from "../assets/home/online-rummy.svg";
import realCardsArt from "../assets/home/real-cards.svg";
import "./HomePage.css";

const CHOICES = [
  {
    id: "online",
    art: onlineRummyArt,
    icon: Globe,
    eyebrow: "PLAY ON THIS DEVICE OR ONLINE",
    title: "Play Games in GameScore",
    text: "Two card games, Rummy and Call Break. Play with friends online, against the computer, or pass and play on one device.",
    points: [
      { icon: Spade, text: "13-card Rummy · 4-player Call Break" },
      { icon: Users, text: "Invite friends with a room code" },
      { icon: MessageCircle, text: "Chat, reactions and live tables" },
      { icon: Coins, text: "Coin tables · 1,000 free coins to start" },
    ],
    action: "Play Games",
  },
  {
    id: "tracker",
    art: realCardsArt,
    icon: ClipboardList,
    eyebrow: "PLAYING WITH REAL CARDS?",
    title: "Record the Scores",
    text: "Keep the score sheet on your phone while you play with a real deck. Rummy and Call Break, round by round.",
    points: [
      { icon: Calculator, text: "Totals, eliminations and winners worked out for you" },
      { icon: History, text: "Every round saved, with undo" },
      { icon: Trophy, text: "Player titles and final rankings" },
    ],
    action: "Open Score Tracker",
  },
];

// The landing page: what GameScore is, and the two ways to use it.
export default function HomePage({ onPlayOnline, onOpenTracker }) {
  const handlers = { online: onPlayOnline, tracker: onOpenTracker };

  return (
    <main className="gs-home">
      <header className="gs-home-bar">
        <div className="gs-logo">
          <span className="gs-logo-mark"><Spade size={22} /></span>
          <span className="gs-logo-text">
            Game<b>Score</b>
          </span>
        </div>
        <span className="gs-home-bar-tag">Rummy · Call Break</span>
      </header>

      <section className="gs-home-hero">
        <p className="gs-eyebrow">YOUR GAME · YOUR SCORE</p>
        <h1>
          Play the game. <span>Keep the score.</span>
        </h1>
        <p className="gs-home-lead">
          GameScore is your card-night companion. Play Rummy or Call Break at a live table with friends anywhere, or
          use it as a smart score sheet when the real cards come out.
        </p>
        <ul className="gs-home-facts" aria-label="Highlights">
          <li><b>2 games</b> Rummy · Call Break</li>
          <li><b>2–6</b> players</li>
          <li><b>Free</b> to play · no real money</li>
        </ul>
      </section>

      <section className="gs-home-choices" aria-label="Choose how to play">
        {CHOICES.map(({ id, art, icon: Icon, eyebrow, title, text, points, action }) => (
          <article key={id} className={`gs-choice gs-choice-${id}`}>
            <div className="gs-choice-art">
              <img src={art} alt="" width="480" height="320" />
            </div>
            <div className="gs-choice-body">
              <p className="gs-choice-eyebrow">
                <Icon size={15} /> {eyebrow}
              </p>
              <h2>{title}</h2>
              <p className="gs-choice-text">{text}</p>
              <ul className="gs-choice-points">
                {points.map(({ icon: PointIcon, text: pointText }) => (
                  <li key={pointText}>
                    <PointIcon size={16} /> {pointText}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className={`gs-btn ${id === "online" ? "gs-btn-gold" : "gs-btn-emerald"} gs-btn-lg gs-choice-action`}
                onClick={handlers[id]}
              >
                {action} <ArrowRight size={18} />
              </button>
            </div>
          </article>
        ))}
      </section>

      <section className="gs-home-steps" aria-label="How it works">
        <div>
          <span>1</span>
          <p><b>Pick a way to play.</b> Online table or real cards.</p>
        </div>
        <div>
          <span>2</span>
          <p><b>Add your friends.</b> Share a room code or type their names.</p>
        </div>
        <div>
          <span>3</span>
          <p><b>Play every round.</b> Scores, winners and stats update by themselves.</p>
        </div>
      </section>

      <footer className="gs-home-footer">
        GameScore · Play fair. Keep score. · Virtual coins only, no real-money play.
      </footer>
    </main>
  );
}
