import { Maximize2 } from 'lucide-react';
import ProductImage from './ProductImage';

export default function ProductImageButton({ product, onEnlarge, className = '', imageClassName = '', showLabel = false }) {
  return (
    <button
      type="button"
      onClick={() => onEnlarge(product)}
      aria-label={`Enlarge image of ${product.name}`}
      aria-haspopup="dialog"
      className={`group relative block cursor-zoom-in overflow-hidden ${className}`}
    >
      <ProductImage
        src={product.image_url}
        className={imageClassName}
        imageClassName="transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
      />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-1 text-xs font-medium text-white">
        <Maximize2 className="h-3 w-3" />
        {showLabel && <span className="hidden sm:inline">Click to enlarge</span>}
      </span>
    </button>
  );
}
