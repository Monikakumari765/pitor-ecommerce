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
    notify('Subscribed to The Pitor Gazette.');
  }

  return (
    <section aria-labelledby="newsletter-title" className={styles.section}>
      <div className={styles.card}>
        <span className={styles.icon} aria-hidden="true">
          <Mail size={22} strokeWidth={1.5} />
        </span>
        <p className={styles.eyebrow}>The Pitor Gazette</p>
        <h2 id="newsletter-title" className={styles.heading}>Slow Living &amp; Artisan Monograph</h2>
        <p className={styles.description}>Bi-weekly essays on studio visits, woodblock printing, natural dye houses, and first private allocations for limited seasonal releases. No marketing spam.</p>
        <form className={styles.form} noValidate onSubmit={subscribe}>
          <div className={styles.fields}>
            <label htmlFor="newsletter-email" className="sr-only">Email address</label>
            <input
              id="newsletter-email"
              ref={inputRef}
              className={styles.input}
              type="email"
              name="email"
              autoComplete="email"
              placeholder="Enter your personal email address..."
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
            <button type="submit" className={styles.button}>Subscribe <span aria-hidden="true">→</span></button>
          </div>
          {error ? (
            <p id="newsletter-error" className={styles.error} role="alert">
              {error === 'email' ? 'Enter a valid email address.' : 'Your subscription couldn’t be saved. Check that browser storage is enabled and try again.'}
            </p>
          ) : showConfirmation && (
            <p className={styles.confirmation}>Welcome to The Pitor Gazette — you're on the private allocation list.</p>
          )}
        </form>
        <p className={styles.note}>Direct-from-studio provenance • Unsubscribe with a single click at any time</p>
      </div>
    </section>
  );
}
