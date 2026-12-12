export default function Toast({ message }) {
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-5 z-[60] mx-auto w-fit max-w-[calc(100%-2rem)]">
      {message && <p className="rounded-lg bg-forest px-4 py-3 text-sm font-semibold text-white shadow-lg">{message}</p>}
    </div>
  );
}
