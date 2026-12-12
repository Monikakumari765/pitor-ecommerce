import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, X } from 'lucide-react';
import ImageLightboxModal from '../../components/ImageLightboxModal';
import ProductImageButton from '../../components/ProductImageButton';
import { fetchProductReviews, saveProductReview } from '../../services/api';
import { formatRupees } from '../../utils/currency';

const ratings = [1, 2, 3, 4, 5];
const formatReviewDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format;

export default function ProductDetailsModal({
  product,
  products,
  authUser,
  onClose,
  onSelectProduct,
  onReviewSaved,
}) {
  const dialogRef = useRef(null);
  const titleRef = useRef(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    dialogRef.current.scrollTop = 0;
    titleRef.current.focus({ preventScroll: true });
  }, [product.id]);

  const relatedProducts = products
    .filter((item) => item.category === product.category && item.id !== product.id)
    .slice(0, 3);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="product-details-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!isSaving) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-4xl overflow-y-auto rounded-2xl bg-white shadow-2xl backdrop:bg-slate-950/60"
    >
      <ProductDetails
        key={product.id}
        product={product}
        titleRef={titleRef}
        relatedProducts={relatedProducts}
        authUser={authUser}
        isSaving={isSaving}
        setIsSaving={setIsSaving}
        onClose={onClose}
        onSelectProduct={onSelectProduct}
        onReviewSaved={onReviewSaved}
      />
    </dialog>
  );
}

function ProductDetails({
  product,
  titleRef,
  relatedProducts,
  authUser,
  isSaving,
  setIsSaving,
  onClose,
  onSelectProduct,
  onReviewSaved,
}) {
  const [lightboxProduct, setLightboxProduct] = useState(null);
  const [reviews, setReviews] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(false);

  const userId = authUser?.id;
  useEffect(() => {
    const controller = new AbortController();
    fetchProductReviews(product.id, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        const ownReview = result.find((review) => review.user_id === userId);
        setReviews(result);
        setRating(ownReview?.rating ?? 0);
        setComment(ownReview?.comment ?? '');
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError('Could not load reviews.');
      });
    return () => controller.abort();
  }, [loadAttempt, product.id, userId]);

  const ownReview = reviews?.find((review) => review.user_id === userId);
  const includesSampleReviews = reviews?.some((review) => review.is_sample);
  const count = reviews?.length ?? product.review_count ?? 0;
  const average = reviews?.length
    ? reviews.reduce((total, review) => total + review.rating, 0) / reviews.length
    : Number(product.avg_rating ?? 0);

  const submitReview = async (event) => {
    event.preventDefault();
    if (isSaving || !reviews || !rating) return;
    setIsSaving(true);
    setSaveError('');
    setSaved(false);
    try {
      const review = await saveProductReview(product.id, { rating, comment });
      setReviews((current) => (
        ownReview ? current.map((entry) => (entry.id === review.id ? review : entry)) : [review, ...current]
      ));
      setComment(review.comment);
      setSaved(true);
      void onReviewSaved?.();
    } catch (error) {
      setSaveError(error.response?.data?.error || 'Could not save your review. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <header className="flex items-start justify-between border-b border-gray-200 px-5 py-5 sm:px-7">
        <div className="flex min-w-0 items-center gap-4">
          <ProductImageButton
            product={product}
            onEnlarge={setLightboxProduct}
            className="shrink-0 rounded-xl"
            imageClassName="h-20 w-20 sm:h-28 sm:w-28"
          />
          <div className="min-w-0">
            <p className="text-sm text-gray-500">{product.category}</p>
            <h2 ref={titleRef} tabIndex={-1} id="product-details-title" className="mt-1 break-words text-xl font-bold text-gray-900 sm:text-2xl">
              {product.name}
            </h2>
            <p className="mt-2 font-semibold text-gray-900">{formatRupees(product.price)}</p>
            <p className="mt-1 text-sm text-gray-600">
              {count > 0 ? (
                <>
                  <span aria-hidden="true" className="text-amber-500">★</span>{' '}
                  {average.toFixed(1)} out of 5 · {count} {count === 1 ? 'review' : 'reviews'}
                </>
              ) : 'No reviews yet'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={isSaving}
          aria-label="Close product details"
          className="ml-2 shrink-0 rounded-lg p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
      </header>

      <div className="grid items-start gap-6 px-5 py-5 sm:px-7 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        {!authUser ? (
          <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-700">
            <Link to="/login" className="font-semibold text-blue-700 underline">Sign in</Link> to review a product you’ve purchased.
          </p>
        ) : reviews && (
          <form onSubmit={submitReview} className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-4">
            <h3 className="font-bold text-gray-900">{ownReview ? 'Edit your review' : 'Write a review'}</h3>
            {!ownReview && (
              <p className="text-sm text-gray-600">Use the account email from your paid order to leave a verified review.</p>
            )}
            <fieldset disabled={isSaving}>
              <legend className="text-sm font-medium text-gray-700">Rating</legend>
              <div className="mt-1 flex gap-1">
                {ratings.map((value) => (
                  <label key={value} className="cursor-pointer">
                    <input
                      type="radio"
                      name="product-review-rating"
                      value={value}
                      checked={rating === value}
                      onChange={() => {
                        setRating(value);
                        setSaved(false);
                      }}
                      required
                      className="peer sr-only"
                    />
                    <span className="sr-only">{value} {value === 1 ? 'star' : 'stars'}</span>
                    <span
                      aria-hidden="true"
                      className={`block rounded-md px-2 py-1 text-2xl leading-none hover:bg-amber-100 peer-focus-visible:outline-2 peer-focus-visible:outline-blue-600 ${value <= rating ? 'text-amber-500' : 'text-gray-400'}`}
                    >
                      {value <= rating ? '★' : '☆'}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block text-sm font-medium text-gray-700">
              Comment (optional)
              <textarea
                rows={3}
                maxLength={2000}
                value={comment}
                disabled={isSaving}
                onChange={(event) => {
                  setComment(event.target.value);
                  setSaved(false);
                }}
                className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
              />
            </label>
            {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={isSaving || rating === 0}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {isSaving ? 'Saving…' : ownReview ? 'Update review' : 'Submit review'}
              </button>
              {saved && <p role="status" className="text-sm font-medium text-green-700">Review saved.</p>}
            </div>
          </form>
        )}

        <section aria-labelledby="product-reviews-title" className={reviews || !authUser ? '' : 'md:col-span-2'}>
          <h3 id="product-reviews-title" className="text-lg font-bold text-gray-900">Customer reviews</h3>
          {includesSampleReviews && <p className="mt-1 text-sm text-gray-500">The overall rating includes sample reviews.</p>}
          {loadError ? (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {loadError}{' '}
              <button
                type="button"
                onClick={() => {
                  setLoadError('');
                  setLoadAttempt((attempt) => attempt + 1);
                }}
                className="font-semibold underline"
              >
                Retry
              </button>
            </p>
          ) : !reviews ? (
            <p role="status" className="mt-3 text-sm text-gray-600">Loading reviews…</p>
          ) : reviews.length === 0 ? (
            <p className="mt-3 text-sm text-gray-600">No customer reviews yet.</p>
          ) : (
            <ul className="mt-2 divide-y divide-gray-200">
              {reviews.map((review) => (
                <li key={review.id} className="py-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="break-all text-sm font-semibold text-gray-900">{review.user_name}</p>
                    {review.is_sample ? (
                      <span className="text-xs font-medium text-slate-600">Sample review</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700">
                        <BadgeCheck aria-hidden="true" className="h-4 w-4" /> Verified buyer
                      </span>
                    )}
                    <time dateTime={review.created_at} className="text-xs text-gray-500">
                      {formatReviewDate(new Date(review.created_at))}
                    </time>
                  </div>
                  <p className="mt-1 text-sm" aria-label={`Rated ${review.rating} out of 5`}>
                    <span aria-hidden="true" className="text-amber-500">{'★'.repeat(review.rating)}</span>
                    <span aria-hidden="true" className="text-gray-400">{'☆'.repeat(5 - review.rating)}</span>
                  </p>
                  {review.comment && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-gray-700">{review.comment}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {relatedProducts.length > 0 && (
        <section aria-labelledby="related-products-title" className="border-t border-gray-200 px-5 py-5 sm:px-7">
          <h3 id="related-products-title" className="text-lg font-bold text-gray-900">You May Also Like</h3>
          <ul className="mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 pt-1">
            {relatedProducts.map((item) => (
              <li key={item.id} className="min-w-0 shrink-0 basis-3/4 snap-start sm:basis-[calc((100%_-_1.5rem)/3)]">
                <ProductImageButton
                  product={item}
                  onEnlarge={setLightboxProduct}
                  className="w-full rounded-lg"
                  imageClassName="aspect-[3/2] w-full"
                />
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => onSelectProduct(item)}
                  className="flex w-full flex-col rounded-xl border border-gray-200 p-2 text-left hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50"
                >
                  <span className="mt-2 break-words text-sm font-semibold text-gray-900">{item.name}</span>
                  <span className="mt-auto pt-1 text-sm text-gray-600">{formatRupees(item.price)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {lightboxProduct && (
        <ImageLightboxModal
          imageUrl={lightboxProduct.image_url}
          productName={lightboxProduct.name}
          onClose={() => setLightboxProduct(null)}
        />
      )}
    </>
  );
}
