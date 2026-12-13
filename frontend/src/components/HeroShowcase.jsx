import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play, ShoppingBag } from 'lucide-react';
import { formatRupees } from '../utils/currency';
import ProductImage from './ProductImage';

const formatSlideNumber = (number) => String(number).padStart(2, '0');
const rotationIntervalMs = 3000;

export default function HeroShowcase({ products, isLoading, paused, getCategory, getProductLink, onExplore }) {
  const [activeSku, setActiveSku] = useState(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isHovered, setIsHovered] = useState(false);
  const [hasKeyboardFocus, setHasKeyboardFocus] = useState(false);
  const count = products.length;
  const activeIndex = Math.max(0, products.findIndex(({ sku }) => sku === activeSku));
  const product = products[activeIndex];

  const advance = useCallback((step) => {
    setActiveSku((sku) => {
      const index = Math.max(0, products.findIndex((item) => item.sku === sku));
      return products[(index + step + count) % count].sku;
    });
  }, [count, products]);

  useEffect(() => {
    if (count < 2 || paused || !isPlaying || isHovered || hasKeyboardFocus) return undefined;
    const interval = window.setInterval(() => advance(1), rotationIntervalMs);
    return () => window.clearInterval(interval);
  }, [advance, count, hasKeyboardFocus, isHovered, isPlaying, paused]);

  const nearbySlides = product ? [...new Set([
    (activeIndex - 1 + count) % count,
    activeIndex,
    (activeIndex + 1) % count,
  ])] : [];
  const RotationIcon = isPlaying ? Pause : Play;
  const productLink = product ? getProductLink(product) : null;

  return (
    <div
      className="store-hero-art"
      role="region"
      aria-roledescription="carousel"
      aria-label="Featured catalog products"
      onMouseEnter={() => setIsHovered(window.matchMedia('(hover: hover)').matches)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={(event) => setHasKeyboardFocus(event.target.matches(':focus-visible'))}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHasKeyboardFocus(false);
      }}
    >
      {product ? (
        <>
          <Link
            {...productLink}
            className="store-hero-showcase-image"
            aria-label={`Explore ${product.name}`}
            aria-haspopup="dialog"
            onClick={() => onExplore(product)}
          >
            {nearbySlides.map((index) => {
              const item = products[index];
              const active = index === activeIndex;
              return (
                <div
                  key={item.sku}
                  className="store-hero-showcase-slide"
                  data-active={active}
                  aria-hidden={!active}
                >
                  <ProductImage src={item.image_url} alt={active ? item.name : ''} className="size-full" loading="eager" fetchPriority={active ? 'high' : 'low'} />
                </div>
              );
            })}
          </Link>
          <div className="store-hero-showcase-caption">
            <div className="store-hero-showcase-description">
              <p className="store-hero-showcase-category">{getCategory(product)}</p>
              <h2 className="store-hero-showcase-name font-serif">{product.name}</h2>
            </div>
            <p className="store-hero-showcase-price">{formatRupees(product.price)}</p>
            <Link {...productLink} className="store-hero-showcase-explore" aria-haspopup="dialog" onClick={() => onExplore(product)}>
              Explore Piece <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </>
      ) : (
        <div className="store-hero-showcase-fallback" role="status">
          <ShoppingBag aria-hidden="true" className="size-7" />
          {isLoading ? 'Loading showcase…' : 'No featured pieces available yet'}
        </div>
      )}
      {count > 1 && (
        <div className="store-hero-showcase-controls" role="group" aria-label="Showcase controls">
          <button
            type="button"
            aria-label="Previous slide"
            className="store-hero-showcase-control store-hero-showcase-arrow"
            onClick={() => advance(-1)}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <span className="store-hero-showcase-counter" aria-label={`Slide ${activeIndex + 1} of ${count}`}>
            {formatSlideNumber(activeIndex + 1)} / {formatSlideNumber(count)}
          </span>
          <button
            type="button"
            aria-label="Next slide"
            className="store-hero-showcase-control store-hero-showcase-arrow"
            onClick={() => advance(1)}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={isPlaying ? 'Pause slideshow' : 'Play slideshow'}
            className="store-hero-showcase-control"
            onClick={() => {
              if (!isPlaying) setHasKeyboardFocus(false);
              setIsPlaying(!isPlaying);
            }}
          >
            <RotationIcon size={15} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
