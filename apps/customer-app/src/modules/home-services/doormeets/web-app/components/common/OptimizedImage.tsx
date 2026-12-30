/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../web/elements';
import React, { useState } from 'react';
import { optimizeCloudinaryUrl } from '../../utils/cloudinaryOptimize';

/**
 * OptimizedImage Component
 * Provides lazy loading, Cloudinary optimization, and error handling for images
 */
const OptimizedImage = ({
  src,
  alt = '',
  className = '',
  width,
  height,
  style = {},
  priority = false,      // If true, loads immediately (for above-the-fold images)
  quality = 'auto',      // Cloudinary quality setting
  placeholder = true,    // Show placeholder while loading
  onLoad,
  onError,
  ...props
}) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);

  // Optimize the image URL
  const optimizedSrc = optimizeCloudinaryUrl(src, {
    width: width ? Math.min(width * 2, 1920) : undefined, // 2x for retina, max 1920
    quality,
  });

  // Handle image load
  const handleLoad = (e) => {
    setIsLoaded(true);
    onLoad?.(e);
  };

  // Handle image error
  const handleError = (e) => {
    setHasError(true);
    onError?.(e);
  };

  // Error fallback
  if (hasError) {
    return (
      <W.div
        className={`bg-gray-50 flex items-center justify-center ${className}`}
        style={{ width, height, ...style }}
      >
        <W.img
          src="/cleaning-expert-logo.png"
          alt="Image not available"
          className="w-12 h-12 object-contain opacity-40 grayscale"
        />
      </W.div>
    );
  }

  return (
    <W.div className={`relative overflow-hidden ${className}`} style={{ width, height, ...style }}>
      {/* Placeholder/Skeleton */}
      {placeholder && !isLoaded && (
        <W.div
          className="absolute inset-0 bg-gray-100 animate-pulse"
          style={{ width: '100%', height: '100%' }}
        />
      )}

      {/* Actual Image */}
      <W.img
        src={optimizedSrc} // a phone has no data-src that is filled in later
        alt={alt}
        width={width}
        height={height}
        loading={priority ? 'eager' : 'lazy'}
        decoding={priority ? 'sync' : 'async'}
        onLoad={handleLoad}
        onError={handleError}
        className={`transition-opacity duration-300 ${isLoaded ? 'opacity-100' : 'opacity-0'} w-full h-full object-cover`}
        style={{ display: 'block' }}
        {...props}
      />
    </W.div>
  );
};

export default React.memo(OptimizedImage);
