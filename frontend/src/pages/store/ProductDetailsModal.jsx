import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, X } from 'lucide-react';
import ImageLightboxModal from '../../components/ImageLightboxModal';
import PincodeCheck from '../../components/PincodeCheck';
import Toast from '../../components/Toast';
import ProductValueCard from '../../components/ProductValueCard';
import ProductImageButton from '../../components/ProductImageButton';
import { catalogSampleReviews, formatCatalogRating } from '../../data/catalogSampleReviews';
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
  cart,
  onAddToCart,
  onOpenQuiz,
  delivery,
  onSelectDeliveryZone,
  toast,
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

  const bundleProducts = [product, ...[
    ...relatedProducts,
    ...products.filter((item) => item.id !== product.id && !relatedProducts.some((related) => related.id === item.id)),
  ].slice(0, 2)];

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="product-details-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!isSaving) onClose();
      }}
      className="mobile-sheet m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-4xl overflow-y-auto rounded-2xl bg-white shadow-2xl backdrop:bg-slate-950/60"
    >
      <ProductDetails
        key={product.id}
        product={product}
        titleRef={titleRef}
        delivery={delivery}
        onSelectDeliveryZone={onSelectDeliveryZone}
        relatedProducts={relatedProducts}
        bundleProducts={bundleProducts}
        cart={cart}
        onAddToCart={onAddToCart}
        onOpenQuiz={onOpenQuiz}
        authUser={authUser}
        isSaving={isSaving}
        setIsSaving={setIsSaving}
        onClose={onClose}
        onSelectProduct={onSelectProduct}
        onReviewSaved={onReviewSaved}
      />
      <Toast message={toast} />
    </dialog>
  );
}

function ProductDetails({
  product,
  titleRef,
  delivery,
  onSelectDeliveryZone,
  relatedProducts,
  bundleProducts,
  authUser,
  isSaving,
  setIsSaving,
  onClose,
  onSelectProduct,
  onReviewSaved,
  cart,
  onAddToCart,
  onOpenQuiz,
}) {
  const [lightboxProduct, setLightboxProduct] = useState(null);
  const [excludedBundleIds, setExcludedBundleIds] = useState([]);
  const [bundleMessage, setBundleMessage] = useState('');
  const isAvailable = (item) => (cart.find((entry) => entry.id === item.id)?.quantity ?? 0) < item.available_stock;
  const selectedBundle = bundleProducts.filter((item) => isAvailable(item) && !excludedBundleIds.includes(item.id));
  const bundleTotal = selectedBundle.reduce((total, item) => total + Math.round(item.price * 100), 0) / 100;

  const [reviews, setReviews] = useState(null);
  const [showAllSampleReviews, setShowAllSampleReviews] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(false);

  const userId = authUser?.id;
  useEffect(() => {
    if (product.preview) return undefined;
    const controller = new AbortController();
    fetchProductReviews(product.id, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        const ownReview = result.find((review) => !review.is_sample && review.user_id === userId);
        setReviews(result);
        setRating(ownReview?.rating ?? 0);
        setComment(ownReview?.comment ?? '');
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError('Could not load reviews.');
      });
    return () => controller.abort();
  }, [loadAttempt, product.id, product.preview, userId]);

  const customerReviews = reviews?.filter((review) => !review.is_sample);
  const ownReview = customerReviews?.find((review) => review.user_id === userId);
  const countFromCatalog = product.review_count ?? product.reviewCount ?? 0;
  const hasSampleProfile = product.sample_review_count > 0 && product.sample_review_count === countFromCatalog;
  let displayedReviews = reviews;
  if (customerReviews?.length) {
    displayedReviews = customerReviews;
  } else if (hasSampleProfile && reviews?.length !== countFromCatalog) {
    displayedReviews = catalogSampleReviews(product, reviews ?? []);
  }
  const includesSampleReviews = displayedReviews?.some((review) => review.is_sample) ?? product.sample_review_count > 0;
  const count = displayedReviews?.length ?? countFromCatalog;
  const visibleReviews = includesSampleReviews && !showAllSampleReviews ? displayedReviews?.slice(0, 6) : displayedReviews;
  const average = displayedReviews?.length
    ? displayedReviews.reduce((total, review) => total + review.rating, 0) / displayedReviews.length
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
      <header className="flex items-start justify-between border-b border-warm px-5 py-5 sm:px-7">
        <div className="flex min-w-0 items-center gap-4">
          <ProductImageButton
            product={product}
            onEnlarge={setLightboxProduct}
            className="shrink-0 rounded-xl"
            imageClassName="h-20 w-20 sm:h-28 sm:w-28"
          />
          <div className="min-w-0">
            <p className="text-sm text-gray-500">{product.category}</p>
            <h2 ref={titleRef} tabIndex={-1} id="product-details-title" className="font-serif mt-1 break-words text-xl font-bold text-ink sm:text-2xl">
              {product.name}
            </h2>
            <p className="mt-2 font-semibold text-ink">{formatRupees(product.price)}</p>
            <p className="mt-1 text-sm text-gray-600">
              {count > 0 ? (
                <>
                  <span aria-hidden="true" className="text-gold">★</span>{' '}
                  {formatCatalogRating(average)} out of 5 · {count} {count === 1 ? 'review' : 'reviews'}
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

      <div className="space-y-3 px-5 py-4 sm:px-7">
        {product.description && <p className="max-w-prose text-sm leading-relaxed text-stone-700">{product.description}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onOpenQuiz} className="rounded-lg border border-forest px-3 py-2 text-left text-sm font-semibold text-forest hover:bg-cream">
            Not sure what to pick? Take a 15-second quiz
          </button>
          <Link to={`/bundles?product=${encodeURIComponent(product.sku)}`} onClick={onClose} className="rounded-lg bg-forest px-3 py-2 text-sm font-semibold text-white hover:bg-forest-hover">
            Build a bundle with this product
          </Link>
        </div>
        <ProductValueCard product={product} />
      </div>

      <section aria-labelledby="product-delivery-title" className="border-b border-warm bg-cream px-5 py-4 sm:px-7">
        <h3 id="product-delivery-title" className="mb-3 font-serif text-lg font-bold">Check delivery</h3>
        <div className="max-w-sm">
          <PincodeCheck delivery={delivery} onSelect={onSelectDeliveryZone} />
        </div>
      </section>

      <div className="grid items-start gap-6 px-5 py-5 sm:px-7 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        {!authUser ? (
          <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-700">
            <Link to="/login" className="font-semibold text-blue-700 underline">Sign in</Link> to review a product you’ve purchased.
          </p>
        ) : reviews && (
          <form onSubmit={submitReview} className="space-y-3 rounded-xl border border-warm bg-gray-50 p-4">
            <h3 className="font-bold text-ink">{ownReview ? 'Edit your review' : 'Write a review'}</h3>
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
                      className={`block rounded-md px-2 py-1 text-2xl leading-none hover:bg-amber-100 peer-focus-visible:outline-2 peer-focus-visible:outline-blue-600 ${value <= rating ? 'text-gold' : 'text-gray-400'}`}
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
                className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-ink"
              />
            </label>
            {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={isSaving || rating === 0}
                className="rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-white hover:bg-forest-hover disabled:opacity-50"
              >
                {isSaving ? 'Saving…' : ownReview ? 'Update review' : 'Submit review'}
              </button>
              {saved && <p role="status" className="text-sm font-medium text-green-700">Review saved.</p>}
            </div>
          </form>
        )}

        <section aria-labelledby="product-reviews-title" className={reviews || !authUser ? '' : 'md:col-span-2'}>
          <h3 id="product-reviews-title" className="text-lg font-bold text-ink">Product reviews</h3>
          {includesSampleReviews && <p className="mt-1 text-sm text-gray-500">The overall rating includes sample reviews.</p>}
          {loadError && (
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
          )}
          {visibleReviews?.length ? (
            <ul className="mt-2 divide-y divide-gray-200">
              {visibleReviews.map((review) => (
                <li key={review.id} className="py-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="break-all text-sm font-semibold text-ink">{review.user_name}</p>
                    {review.is_sample ? (
                      <span className="text-xs font-medium text-slate-600">Sample review</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700">
                        <BadgeCheck aria-hidden="true" className="h-4 w-4" /> Verified buyer
                      </span>
                    )}
                    {review.created_at && (
                      <time dateTime={review.created_at} className="text-xs text-gray-500">
                        {formatReviewDate(new Date(review.created_at))}
                      </time>
                    )}
                  </div>
                  <p className="mt-1 text-sm" aria-label={`Rated ${review.rating} out of 5`}>
                    <span aria-hidden="true" className="text-gold">{'★'.repeat(review.rating)}</span>
                    <span aria-hidden="true" className="text-gray-400">{'☆'.repeat(5 - review.rating)}</span>
                  </p>
                  {review.comment && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-gray-700">{review.comment}</p>}
                </li>
              ))}
            </ul>
          ) : product.preview ? (
            <p className="mt-3 text-sm text-gray-600">Reviews load with the live catalog.</p>
          ) : !loadError && (
            reviews
              ? <p className="mt-3 text-sm text-gray-600">No customer reviews yet.</p>
              : <p role="status" className="mt-3 text-sm text-gray-600">Loading reviews…</p>
          )}
          {includesSampleReviews && displayedReviews?.length > 6 && (
            <button
              type="button"
              className="mt-3 text-sm font-medium text-forest underline underline-offset-4"
              onClick={() => setShowAllSampleReviews((visible) => !visible)}
            >
              {showAllSampleReviews ? 'Show fewer sample reviews' : `Show all ${count} sample reviews`}
            </button>
          )}
        </section>
      </div>
      {bundleProducts.length > 1 && (
        <section aria-labelledby="bundle-title" className="border-t border-warm bg-cream px-5 py-5 sm:px-7">
          <h3 id="bundle-title" className="font-serif text-xl font-bold">Frequently Bought Together</h3>
          <ul className="mt-3 grid gap-2 sm:grid-cols-3">
            {bundleProducts.map((item) => {
              const available = isAvailable(item);
              return (
                <li key={item.id}>
                  <label className="flex h-full items-start gap-2 rounded-lg border border-warm bg-white p-3 text-sm">
                    <input
                      type="checkbox"
                      checked={available && !excludedBundleIds.includes(item.id)}
                      disabled={!available}
                      onChange={(event) => {
                        const included = event.target.checked;
                        setBundleMessage('');
                        setExcludedBundleIds((ids) => included ? ids.filter((id) => id !== item.id) : [...ids, item.id]);
                      }}
                      className="mt-1 accent-forest"
                    />
                    <span className="min-w-0 break-words">
                      <span className="block font-semibold">{item.name}</span>
                      <span className="block text-stone-600">{available ? formatRupees(item.price) : 'No more available'}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <p className="text-sm font-bold">Selected total {formatRupees(bundleTotal)}</p>
            <button type="button" disabled={product.preview || !selectedBundle.length} onClick={() => {
              selectedBundle.forEach(onAddToCart);
              setBundleMessage(`Added ${selectedBundle.length} ${selectedBundle.length === 1 ? 'item' : 'items'} to your cart.`);
            }} className="rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-white hover:bg-forest-hover disabled:opacity-50">Add Selected to Cart</button>
            <p role="status" className="text-sm font-medium text-forest">{bundleMessage}</p>
          </div>
        </section>
      )}
      {relatedProducts.length > 0 && (
        <section aria-labelledby="related-products-title" className="border-t border-warm px-5 py-5 sm:px-7">
          <h3 id="related-products-title" className="text-lg font-bold text-ink">You May Also Like</h3>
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
                  className="flex w-full flex-col rounded-xl border border-warm p-2 text-left hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50"
                >
                  <span className="mt-2 break-words text-sm font-semibold text-ink">{item.name}</span>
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
