import { useRef, useState } from 'react';
import { Mail } from 'lucide-react';
import styles from './NewsletterSignup.module.css';

const subscribersKey = 'pitor_newsletter_subscribers';
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function saveSubscriber(email) {
  const stored = localStorage.getItem(subscribersKey);
  let parsed;
  try {
    parsed = JSON.parse(stored ?? '[]');
  } catch {
    parsed = [];
  }

  const subscribers = Array.isArray(parsed) ? parsed.filter((entry) => typeof entry === 'string') : [];
  if (subscribers.some((entry) => entry.trim().toLowerCase() === email)) return;
  localStorage.setItem(subscribersKey, JSON.stringify([...subscribers, email]));
}

export default function NewsletterSignup({ accountEmail, notify }) {
  const inputRef = useRef(null);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [subscribedEmail, setSubscribedEmail] = useState('');
  const email = draft ?? accountEmail ?? '';
  const showConfirmation = subscribedEmail && email.trim().toLowerCase() === subscribedEmail;

  function subscribe(event) {
    event.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();
    if (!emailPattern.test(normalizedEmail) || inputRef.current.validity.typeMismatch) {
      setError('email');
      inputRef.current.focus();
      return;
    }

    try {
      saveSubscriber(normalizedEmail);
    } catch {
      setError('storage');
      return;
    }

    setError('');
    setSubscribedEmail(normalizedEmail);
    notify('You’ve joined The Pitor Dispatch.');
  }

  return (
    <section aria-labelledby="newsletter-title" className={styles.section}>
      <div className={styles.card}>
        <span className={styles.icon} aria-hidden="true">
          <Mail size={22} strokeWidth={1.5} />
        </span>
        <p className={styles.eyebrow}>THE PITOR DISPATCH</p>
        <h2 id="newsletter-title" className={styles.heading}>Thoughtful Goods &amp; Early Drops</h2>
        <p className={styles.description}>Occasional notes on newly curated everyday pieces, behind-the-scenes maker stories, and early access to small-batch restocks across India. Sent only when we have something worth sharing.</p>
        <form className={styles.form} noValidate onSubmit={subscribe}>
          <div className={styles.fields}>
            <label htmlFor="newsletter-email" className="sr-only">Email for early access</label>
            <input
              id="newsletter-email"
              ref={inputRef}
              className={styles.input}
              type="email"
              name="email"
              autoComplete="email"
              placeholder="Enter your email for early access..."
              required
              value={email}
              aria-invalid={error === 'email' || undefined}
              aria-describedby={error ? 'newsletter-error' : undefined}
              onChange={(event) => {
                setDraft(event.target.value);
                setError('');
                setSubscribedEmail('');
              }}
            />
            <button type="submit" className={styles.button}>Join the List <span aria-hidden="true">→</span></button>
          </div>
          {error ? (
            <p id="newsletter-error" className={styles.error} role="alert">
              {error === 'email' ? 'Use a complete email address to join the Pitor Dispatch.' : 'We couldn’t save your spot. Allow browser storage and try again.'}
            </p>
          ) : showConfirmation && (
            <p className={styles.confirmation}>You're on the Pitor Dispatch list — watch your inbox for upcoming drops.</p>
          )}
        </form>
        <p className={styles.note}>Curated for Pitor members • Zero clutter, leave anytime in one click</p>
      </div>
    </section>
  );
}
