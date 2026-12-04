
import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Trophy,
  BookOpen
} from 'lucide-react'

export const rummyLessons = [
  {
    title: 'Welcome to GameScore Rummy',
    subtitle: 'Understand the objective',
    points: [
      'GameScore Rummy is a custom 13-card multiplayer game.',
      'Your objective is to arrange your cards into valid sequences and sets.',
      'A successful declaration gives the winner zero penalty points.',
      'Other players receive penalty points according to their remaining cards and valid combinations.'
    ]
  },
  {
    title: 'Cards and Distribution',
    subtitle: 'Understand the deck and dealing',
    points: [
      'The game uses two standard 52-card decks and four printed Jokers.',
      'The complete deck contains 108 cards.',
      'Every player receives 13 cards.',
      'The remaining cards form the closed drawing stack, and discarded cards form the open pile.',
      'The first dealer is selected randomly. Each round the deal passes clockwise to the next player.'
    ]
  },
  {
    title: 'How a Turn Works',
    subtitle: 'Learn the basic gameplay',
    points: [
      'Draw one card from the closed stack or an eligible card from the open discard pile.',
      'Arrange your cards into possible sequences and sets.',
      'Discard one card to finish your turn.',
      'Maintain 13 cards in your hand at the end of your turn.',
      'The player next to the dealer (clockwise) takes the first turn, and turns continue clockwise.'
    ]
  },
  {
    title: 'First Life – Pure Sequence',
    subtitle: 'Your most important requirement',
    points: [
      'A pure sequence contains at least three consecutive cards of the same suit.',
      'A pure sequence must not contain a Joker as a substitute.',
      'You must have a valid pure sequence to make a winning declaration.',
      'If you do not have First Life, your penalty is 80 points.'
    ]
  },
  {
    title: 'Second Sequence',
    subtitle: 'Complete another valid sequence',
    points: [
      'Your second sequence can be pure or impure.',
      'An impure sequence contains exactly three consecutive cards of the same suit, using a Joker for a missing card.',
      'An eligible Joker can replace a missing card in an impure sequence.',
      'You need valid sequences to support your declaration.'
    ]
  },
  {
    title: 'Sets and Dummy Sets',
    subtitle: 'Understand card combinations',
    points: [
      'A dummy set contains exactly three cards of the same rank in different suits.',
      'Two dummy sets may be formed.',
      'Dummy sets are protected only when you have one pure sequence and another pure or impure sequence.',
      'Without the required sequence protection, dummy-set cards are counted individually.'
    ]
  },
  {
    title: 'Special Four-Card Pure Sequence',
    subtitle: 'Learn the special Joker eligibility rule',
    points: [
      'A special sequence contains four consecutive natural cards of the same suit.',
      'It must not contain a Joker.',
      'It counts as a pure sequence and unlocks special Joker eligibility.',
      'You must keep the four-card sequence intact when declaring.',
      'No group may hold more than 4 cards, and only one group — this pure sequence — may have 4. A winning hand is 4 + 3 + 3 + 3.'
    ]
  },
  {
    title: 'Wild Jokers and Printed Jokers',
    subtitle: 'Understand Joker rules',
    points: [
      'The game has four printed Jokers.',
      'A hidden Wild Joker rank is selected for each round.',
      'The Wild Joker stays hidden. You can see it only once you hold a four-card pure sequence; when every player has one, it becomes visible to all.',
      'If you know the Wild Joker, you may pick a Wild-rank card from the open pile only when the player who discarded it does not know it. Otherwise draw from the deck.',
      'Wild cards act as jokers only while you hold a four-card pure sequence (never inside that sequence). If you have seen the Wild Joker but no longer hold the sequence, your wild cards cannot be used but score 0 points.',
      'Printed and Wild Jokers score zero points.'
    ]
  },
  {
    title: 'Winning Declaration',
    subtitle: 'Know when you can declare',
    points: [
      'Draw a card, select one card as your finish card, then press Declare.',
      'A valid declaration requires a pure sequence, and one of your pure sequences must be the special four-card pure sequence.',
      'All 13 cards must be accounted for in valid groups.',
      'If dummy sets are used, the required pure and second sequence protection conditions must be satisfied.',
      'An invalid declaration gives the declarer 40 points and all other players zero for that round.'
    ]
  },
  {
    title: 'Scoring and Drop Rules',
    subtitle: 'Understand how points are calculated',
    points: [
      'The winner receives zero penalty points.',
      'Ace = 10 points; cards 2–9 carry their face value.',
      '10, Jack, Queen and King = 10 points each.',
      'Jokers = 0 points.',
      'First Drop = 20 points and Middle Drop = 40 points.',
      'Missing First Life results in an 80-point penalty.',
      'Eligible early declarations can halve the other players’ applicable penalties.'
    ]
  }
]

export default function Tutorial({
  onBack,
  onComplete,
  onSkip,
  startLabel = 'Complete Tutorial',
  lessons = rummyLessons,
  title = 'Learn GameScore Rummy',
  subtitle = 'Complete this tutorial before your first match.'
}) {
  const [currentLesson, setCurrentLesson] = useState(0)

  const lesson = lessons[currentLesson]
  const isLastLesson = currentLesson === lessons.length - 1

  const handleNext = () => {
    if (isLastLesson) {
      onComplete?.()
      return
    }

    setCurrentLesson((previous) => previous + 1)
  }

  const handlePrevious = () => {
    if (currentLesson === 0) {
      onBack?.()
      return
    }

    setCurrentLesson((previous) => previous - 1)
  }

  return (
    <main className="rummy-tutorial-screen">
      <section className="rummy-tutorial-container">
        <header className="rummy-tutorial-header">
          <div className="rummy-tutorial-heading-icon">
            <BookOpen size={25} />
          </div>

          <div>
            <span className="rummy-tutorial-eyebrow">
              GAMESCORE ACADEMY
            </span>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>

          {onSkip && (
            <button
              type="button"
              className="rummy-tutorial-skip"
              onClick={onSkip}
            >
              Skip
            </button>
          )}
        </header>

        <div className="rummy-tutorial-progress">
          <div className="rummy-tutorial-progress-label">
            <span>Lesson {currentLesson + 1} of {lessons.length}</span>
            <span>
              {Math.round(((currentLesson + 1) / lessons.length) * 100)}%
            </span>
          </div>

          <div className="rummy-tutorial-progress-track">
            <div
              className="rummy-tutorial-progress-fill"
              style={{
                width: `${((currentLesson + 1) / lessons.length) * 100}%`
              }}
            />
          </div>
        </div>

        <article className="rummy-lesson-card">
          <div className="rummy-lesson-number">
            <Trophy size={24} />
          </div>

          <span className="rummy-lesson-subtitle">
            {lesson.subtitle}
          </span>

          <h2>{lesson.title}</h2>

          <ul className="rummy-lesson-points">
            {lesson.points.map((point, index) => (
              <li key={`${currentLesson}-${index}`}>
                <CheckCircle2
                  className="rummy-lesson-check"
                  size={21}
                  strokeWidth={2.5}
                />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </article>

        <footer className="rummy-tutorial-controls">
          <button
            className="rummy-tutorial-previous"
            onClick={handlePrevious}
          >
            <ArrowLeft size={17} />
            {currentLesson === 0 ? 'Back' : 'Previous'}
          </button>

          <button
            className="rummy-tutorial-next"
            onClick={handleNext}
          >
            {isLastLesson ? startLabel : 'Next Lesson'}
            {isLastLesson ? (
              <CheckCircle2 size={18} />
            ) : (
              <ArrowRight size={18} />
            )}
          </button>
        </footer>
      </section>
    </main>
  )
}
