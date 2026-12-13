import { useEffect, useRef, useState } from 'react';

export default function GoogleLinkDialog({ email, onConfirm, onCancel }) {
  const dialogRef = useRef(null);
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function submit(event) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await onConfirm(password);
    } catch (requestError) {
      setPassword('');
      setError(requestError.response?.data?.error || requestError.message || 'Could not connect Google. Try again.');
    } finally {
      setPending(false);
    }
  }

  async function cancel() {
    if (pending) return;
    setPending(true);
    try {
      await onCancel();
    } catch {
      setError('Could not close this Google session. Try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="google-link-title"
      onCancel={(event) => { event.preventDefault(); void cancel(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-store border border-warm bg-paper p-6 text-ink shadow-lg backdrop:bg-black/50"
    >
      <h2 id="google-link-title" className="font-serif text-2xl font-semibold">Confirm your Pitor account</h2>
      <p className="mt-2 text-sm text-stone-700">Enter your Pitor password once to connect Google and keep your orders.</p>
      <form className="mt-5 space-y-4" onSubmit={submit} aria-busy={pending}>
        <label className="block text-sm font-medium">
          Email
          <input className="mt-1 block w-full rounded-store border border-warm bg-cream px-3 py-2" type="email" autoComplete="username" value={email} readOnly />
        </label>
        <label className="block text-sm font-medium">
          Pitor password
          <input
            className="mt-1 block w-full rounded-store border border-warm bg-paper px-3 py-2"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={pending}
            required
          />
        </label>
        {error && <p role="alert" className="rounded-store bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={pending} className="rounded-store border border-warm px-4 py-2 text-sm font-medium disabled:opacity-50" onClick={cancel}>Cancel</button>
          <button type="submit" disabled={pending} className="rounded-store bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {pending ? 'Connecting…' : 'Connect Google'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
