import { useEffect, useId, useRef, useState } from 'react';
import { ImageOff, X, ZoomIn, ZoomOut } from 'lucide-react';
import { isProductEmoji } from '../utils/productImage';

export default function ImageLightboxModal({ imageUrl, productName, onClose }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const [zoomed, setZoomed] = useState(false);
  const [failed, setFailed] = useState(false);
  const emoji = isProductEmoji(imageUrl);
  const canZoom = Boolean(imageUrl) && !failed;
  const ZoomIcon = zoomed ? ZoomOut : ZoomIn;
  const zoomLabel = zoomed ? 'Zoom out' : 'Zoom in';
  const toggleZoom = () => setZoomed((current) => !current);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    }

    const dialog = dialogRef.current;
    dialog.addEventListener('keydown', handleKeyDown);
    return () => dialog.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-black/85 p-4 text-white backdrop:bg-transparent backdrop:backdrop-blur-sm open:flex open:items-center open:justify-center"
    >
      <div className="absolute right-4 top-4 z-10 flex gap-2">
        {canZoom && (
          <button type="button" onClick={toggleZoom} aria-label={zoomLabel} title={zoomLabel} className="rounded-full bg-black/80 p-3 hover:bg-neutral-700 focus-visible:outline-white">
            <ZoomIcon aria-hidden="true" className="h-5 w-5" />
          </button>
        )}
        <button type="button" autoFocus onClick={onClose} aria-label="Close image" className="rounded-full bg-black/80 p-3 hover:bg-neutral-700 focus-visible:outline-white">
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>
      <p id={titleId} className="pointer-events-none absolute inset-x-4 bottom-4 z-10 mx-auto w-fit max-w-[calc(100%-2rem)] rounded-md bg-black/80 px-3 py-1 text-center text-sm [overflow-wrap:anywhere]">
        {productName}
      </p>
      {canZoom ? (
        <button
          type="button"
          aria-label={zoomLabel}
          onClick={toggleZoom}
          className={`rounded-md transition-transform duration-300 motion-reduce:transition-none focus-visible:outline-white ${zoomed ? 'scale-150 cursor-zoom-out' : 'cursor-zoom-in'}`}
        >
          {emoji ? (
            <span aria-hidden="true" className="block text-8xl">{imageUrl}</span>
          ) : (
            <img
              src={imageUrl}
              alt={productName}
              onError={() => {
                setFailed(true);
                setZoomed(false);
              }}
              className="block max-h-[calc(100dvh-9rem)] max-w-full object-contain"
            />
          )}
        </button>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl bg-neutral-800 p-8">
          <ImageOff aria-hidden="true" className="h-10 w-10" />
          <p role="status" className="text-sm">Image unavailable</p>
        </div>
      )}
    </dialog>
  );
}
