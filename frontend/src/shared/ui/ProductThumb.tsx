import React, { useState } from 'react';
import { Package, ZoomIn } from 'lucide-react';

export interface ProductThumbProps {
  src?: string;
  alt: string;
  hexColor?: string;
  size?: number;
  onClickImage?: () => void;
}

export const ProductThumb: React.FC<ProductThumbProps> = ({
  src,
  alt,
  hexColor,
  size = 44,
  onClickImage,
}) => {
  const [hasError, setHasError] = useState(false);
  const canZoom = Boolean(src && !hasError && onClickImage);

  return (
    <div
      onClick={(e) => {
        if (canZoom && onClickImage) {
          e.stopPropagation();
          onClickImage();
        }
      }}
      title={canZoom ? 'Clique para expandir a imagem' : undefined}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: '10px',
        background: hexColor ? `${hexColor}22` : 'var(--bg-surface-hover)',
        border: '1px solid var(--border-light)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        overflow: 'hidden',
        position: 'relative',
        cursor: canZoom ? 'zoom-in' : 'default',
      }}
    >
      {src && !hasError ? (
        <>
          <img
            src={src}
            alt={alt}
            onError={() => setHasError(true)}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
          {canZoom && (
            <div
              style={{
                position: 'absolute',
                right: '3px',
                bottom: '3px',
                width: '16px',
                height: '16px',
                borderRadius: '4px',
                background: 'rgba(15, 23, 42, 0.65)',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
              }}
            >
              <ZoomIn size={10} />
            </div>
          )}
        </>
      ) : (
        <Package size={size * 0.45} color={hexColor || 'var(--text-muted)'} />
      )}
    </div>
  );
};

