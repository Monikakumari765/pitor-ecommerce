import { History, Store, Trash2 } from 'lucide-react';
import ProductImage from './ProductImage';
import { formatCompactRupees } from '../utils/currency';
import styles from './RecentlyViewed.module.css';

export default function RecentlyViewed({ products, getCategory, onClear, onSelect }) {
  return (
    <section className={styles.section} aria-labelledby="recent-title">
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}><History size={14} aria-hidden="true" /> Your Browsing Journey</p>
          <h2 id="recent-title" className={styles.heading}>Recently Viewed Creations</h2>
          <p className={styles.subtitle}>Handcrafted pieces you explored from verified artisan studios</p>
        </div>
        <button type="button" className={styles.clear} onClick={onClear}>
          <Trash2 size={14} aria-hidden="true" /> Clear History
        </button>
      </div>
      <ul className={styles.grid}>
        {products.map((product) => {
          const category = getCategory(product);
          const studio = product.brand?.trim() || product.studio?.trim() || 'Pitor Studio';
          const rating = Number(product.avg_rating ?? product.rating ?? 0);
          const sampleReviews = product.sample_review_count > 0;
          return (
            <li key={product.id}>
              <article className={styles.card}>
                <div className={styles.media}>
                  <ProductImage src={product.image_url} className={styles.image} />
                  {category && <span className={styles.category} title={category}>{category}</span>}
                </div>
                <div className={styles.body}>
                  <p className={styles.studio} title={studio}>
                    <Store size={13} aria-hidden="true" />
                    <span>{studio}</span>
                  </p>
                  <h3 className={styles.title}>
                    <button
                      type="button"
                      className={styles.select}
                      aria-haspopup="dialog"
                      title={product.name}
                      onClick={() => onSelect(product)}
                    >{product.name}</button>
                  </h3>
                  <div className={styles.meta}>
                    <span className={styles.price}>{formatCompactRupees(product.price)}</span>
                    {rating > 0 && (
                      <span
                        className={styles.rating}
                        title={`Rated ${rating.toFixed(1)} out of 5${sampleReviews ? ' · Includes sample reviews' : ''}`}
                      >
                        <span className={styles.star} aria-hidden="true">★</span> {rating.toFixed(1)}
                      </span>
                    )}
                  </div>
                </div>
              </article>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
