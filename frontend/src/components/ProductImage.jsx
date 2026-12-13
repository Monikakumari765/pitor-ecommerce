import { useState } from 'react';
import { ImageOff } from 'lucide-react';

import { isProductEmoji } from '../utils/productImage';

export default function ProductImage({ src, alt = '', className = '', imageClassName = '', loading = 'lazy', fetchPriority }) {
  const [failedSrc, setFailedSrc] = useState(null);

  return (
    <div className={`grid place-items-center overflow-hidden bg-slate-50 ${className}`}>
      {isProductEmoji(src) ? (
        <span aria-hidden="true" className={`text-4xl ${imageClassName}`}>{src}</span>
      ) : src && failedSrc !== src ? (
        <img
          src={src}
          alt={alt}
          loading={loading}
          fetchPriority={fetchPriority}
          decoding="async"
          onError={() => setFailedSrc(src)}
          className={`h-full w-full object-cover ${imageClassName}`}
        />
      ) : (
        <ImageOff aria-hidden="true" className="h-1/3 max-h-9 w-1/3 max-w-9 text-slate-400" />
      )}
    </div>
  );
}
