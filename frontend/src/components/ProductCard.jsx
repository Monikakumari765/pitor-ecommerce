import { Heart, ShoppingBag, Store } from 'lucide-react';
import { formatCatalogRating } from '../data/catalogSampleReviews';
import { formatCompactRupees } from '../utils/currency';
import { productSpecs } from '../utils/productSpecs';
import ProductImageButton from './ProductImageButton';
import QuantityStepper from './QuantityStepper';
import styles from './ProductCard.module.css';

export default function ProductCard({
  product,
  view = 'grid',
  quantity,
  wishlisted,
  wishlistDisabled,
  wishlistBusy,
  onToggleWishlist,
  onEnlarge,
  onOpen,
  onAdd,
  onChangeQuantity,
}) {
  const stock = product.available_stock ?? product.stock ?? 0;
  const reviewCount = product.review_count ?? product.reviewCount ?? 0;
  const rating = formatCatalogRating(product.avg_rating ?? product.rating);
  const brand = product.brand?.trim() || product.studio?.trim() || 'Pitor Studio';
  const originalPrice = product.original_price ?? product.originalPrice;
  const stockTone = product.preview || stock <= 0 ? styles.unavailable : stock <= 5 ? styles.lowStock : styles.inStock;
  const stockLabel = product.preview ? 'Checking stock' : stock <= 0 ? 'Out of Stock' : stock <= 5 ? `Only ${stock} Left` : 'In Stock';

  return (
    <article className={view === 'list' ? `${styles.card} ${styles.listCard}` : styles.card}>
      <div className={styles.media}>
        <ProductImageButton product={product} onEnlarge={onEnlarge} className={styles.imageButton} imageClassName={styles.image} />
        <span className={`${styles.stock} ${stockTone}`}>{stockLabel}</span>
        <button
          type="button"
          className={styles.wishlist}
          aria-label={`Wishlist ${product.name}`}
          aria-pressed={wishlisted}
          aria-busy={wishlistBusy}
          disabled={wishlistDisabled}
          onClick={onToggleWishlist}
        >
          <Heart aria-hidden="true" className={`size-[18px] ${wishlisted ? 'fill-current' : ''}`} />
        </button>
      </div>

      <div className={styles.body}>
        <div className={styles.details}>
          <div className={styles.metadata}>
            <p className={styles.brand} title={brand}>
              <Store size={14} aria-hidden="true" />
              <span>{brand}</span>
            </p>
            <button
              type="button"
              className={styles.rating}
              onClick={onOpen}
              aria-label={reviewCount > 0
                ? `Read reviews for ${product.name}, rated ${rating} out of 5 from ${reviewCount} reviews`
                : `Open reviews for ${product.name}`}
            >
              <span aria-hidden="true" className={styles.star}>★</span>
              {reviewCount > 0 ? `${rating} (${reviewCount})` : 'No reviews'}
            </button>
          </div>
          <h3 className={styles.title}>
            <button type="button" onClick={onOpen}><span>{product.name}</span></button>
          </h3>
          {product.description && <p className={styles.description}>{product.description}</p>}
          {product.sample_review_count > 0 && <p className={styles.sample}>Includes sample reviews</p>}
          <ul className={styles.specs}>
            {productSpecs(product).map((spec) => <li key={spec}>{spec}</li>)}
          </ul>
        </div>

        <div className={styles.footer}>
          <div className={styles.pricing}>
            <div className={styles.prices}>
              <span className={styles.price}>{formatCompactRupees(product.price)}</span>
              {originalPrice > product.price && <del className={styles.originalPrice}>{formatCompactRupees(originalPrice)}</del>}
            </div>
            <p className={styles.tax}>Incl. all taxes</p>
          </div>
          {quantity > 0 ? (
            <QuantityStepper name={product.name} quantity={quantity} stock={stock} onChange={onChangeQuantity} className={styles.action} />
          ) : (
            <button type="button" className={`${styles.action} ${styles.add}`} disabled={product.preview || stock <= 0} onClick={onAdd}>
              <ShoppingBag size={15} aria-hidden="true" />
              {product.preview ? 'Awaiting stock' : stock <= 0 ? 'Sold out' : 'Add to Bag'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
