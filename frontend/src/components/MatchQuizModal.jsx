import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import ProductImage from './ProductImage';
import { matchQuestions, rankMatches } from '../data/matchQuiz';
import { formatRupees } from '../utils/currency';

export default function MatchQuizModal({ products, onClose, onViewMatch }) {
  const dialogRef = useRef(null);
  const headingRef = useRef(null);
  const titleId = useId();
  const [answers, setAnswers] = useState([]);
  const question = matchQuestions[answers.length];
  const matches = question ? [] : rankMatches(products, answers);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    headingRef.current?.focus();
  }, [answers.length]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      className="mobile-sheet m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border border-warm bg-cream p-0 text-ink shadow-xl backdrop:bg-black/55"
    >
      <div className="p-5 sm:p-7">
        <header className="flex items-start justify-between gap-3">
          <div>
            <p id={titleId} className="text-sm font-semibold text-forest">Find Your Perfect Match</p>
            <h2 ref={headingRef} tabIndex={-1} className="mt-1 font-serif text-2xl font-bold sm:text-3xl">
              {question?.title ?? 'Your matches'}
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close match quiz" className="rounded-full p-2 hover:bg-white">
            <X className="size-5" aria-hidden="true" />
          </button>
        </header>
        {question ? (
          <>
            <p className="mt-2 text-sm text-stone-600">Question {answers.length + 1} of {matchQuestions.length}</p>
            <ul className="mt-4 grid grid-cols-2 gap-2 sm:gap-3">
              {question.options.map(({ label, icon: Icon }, index) => (
                <li key={label}>
                  <button type="button" onClick={() => setAnswers([...answers, index])} className="flex h-full min-h-20 w-full flex-col items-start justify-center gap-2 rounded-xl border border-warm bg-white px-3 py-3 text-left text-sm font-semibold text-forest hover:border-forest">
                    <Icon className="size-5 shrink-0" aria-hidden="true" />{label}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : matches.length ? (
          <ul className="mt-4 space-y-2">
            {matches.map(({ product, inBudget }) => (
              <li key={product.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-warm bg-white p-3">
                <ProductImage src={product.image_url} className="size-14 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1 basis-24">
                  <p className="break-words text-sm font-semibold">{product.name}</p>
                  <p className="text-sm text-stone-600">{formatRupees(product.price)}{!inBudget && ' · Outside your budget'}</p>
                </div>
                <button type="button" onClick={() => onViewMatch(product)} className="rounded-lg bg-forest px-3 py-2 text-sm font-semibold text-white hover:bg-forest-hover">View Match<span className="sr-only"> for {product.name}</span></button>
              </li>
            ))}
          </ul>
        ) : <p className="mt-4 rounded-xl border border-warm bg-white p-4 text-sm text-stone-700">There are no in-stock matches right now.</p>}
        <div className="mt-4 flex flex-wrap gap-4">
          {answers.length > 0 && (
            <button type="button" onClick={() => setAnswers(answers.slice(0, -1))} className="inline-flex items-center gap-1 text-sm font-semibold text-forest hover:underline">
              <ArrowLeft className="size-4" aria-hidden="true" /> Back
            </button>
          )}
          {!question && <button type="button" onClick={() => setAnswers([])} className="text-sm font-semibold text-forest hover:underline">Start over</button>}
        </div>
      </div>
    </dialog>
  );
}
