import { useEffect } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Link, useLocation, useNavigationType } from 'react-router-dom';
import { storefrontCategories } from '../data/storefrontCategories';
import { storefrontInfoTitles } from '../data/storefrontInfo';
import { expressDeliveryWindow, FREE_SHIPPING_THRESHOLD } from '../utils/deliveryService';
import styles from './StoreFooter.module.css';

const catalogueNavigation = { resetCatalogSearch: true };
const footerNavigation = { fromStoreFooter: true };

export default function StoreFooter({ onRequestProduct }) {
  const location = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    if (navigationType === 'PUSH' && location.state?.fromStoreFooter) window.scrollTo(0, 0);
  }, [location, navigationType]);

  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.grid}>
          <section aria-label="Pitor">
            <Link to="/#catalog" state={catalogueNavigation} aria-label="Pitor catalogue" className={styles.wordmark}>PITOR</Link>
            <p className={styles.eyebrow}>Editorial Marketplace</p>
            <p className={styles.story}>A curated e-commerce sanctuary celebrating authentic craftsmanship, heirloom materials, and mindful living. Thoughtfully selected pieces direct from trusted studios across India to your doorstep.</p>
            <p className={styles.badge}>
              <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
              <span>100% Verified Curated Pieces</span>
            </p>
          </section>

          <nav aria-labelledby="footer-categories">
            <h2 id="footer-categories">Curated Categories</h2>
            <ul className={styles.links}>
              {storefrontCategories.map(({ slug, label }) => (
                <li key={slug}><Link to={`/?category=${slug}#catalog`} state={catalogueNavigation}>{label}</Link></li>
              ))}
              <li><Link to="/bundles" state={footerNavigation}>Build Your Own Bundle</Link></li>
            </ul>
          </nav>

          <nav aria-labelledby="footer-discovery">
            <h2 id="footer-discovery">Marketplace Discovery</h2>
            <ul className={styles.links}>
              <li><Link to="/#catalog" state={catalogueNavigation}>Master Catalogue</Link></li>
              <li><Link to="/?quiz=1" aria-haspopup="dialog">Find Your Match (Style &amp; Size Quiz)</Link></li>
              <li><button type="button" aria-haspopup="dialog" onClick={() => onRequestProduct()}>Request a Product</button></li>
              <li><Link to="/?wishlist=1#catalog" state={catalogueNavigation}>Personal Saved Wishlist</Link></li>
              <li><Link to="/orders" state={footerNavigation}>My Account &amp; Order Tracking</Link></li>
              <li><Link to="/account/product-requests" state={footerNavigation}>My Product Requests</Link></li>
            </ul>
          </nav>

          <nav aria-labelledby="footer-services">
            <h2 id="footer-services">Client Services &amp; Policies</h2>
            <ul className={styles.links}>
              {Object.entries(storefrontInfoTitles).map(([slug, label]) => (
                <li key={slug}>
                  <Link to={`/info/${slug}`} aria-describedby={slug === 'shipping' ? 'footer-shipping-detail' : undefined}>{label}</Link>
                  {slug === 'shipping' && (
                    <p id="footer-shipping-detail" className={styles.delivery}>Express in {expressDeliveryWindow} · Free shipping from ₹{FREE_SHIPPING_THRESHOLD}</p>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className={styles.colophon}>
          <p>© 2026 Pitor Inc. All rights reserved. Curated Boutique Editorial Marketplace.</p>
          <p>Curated Pan-India Catalogue • Express Delivery • Secure Checkout</p>
        </div>
      </div>
    </footer>
  );
}
