import React from 'react';
import { usePrivateMediaUrl } from '../hooks/usePrivateMedia';

export interface PrivateThumbnailProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src?: string;
  fallbackSrc?: string;
  roomIdHint?: string;
  placeholderNode?: React.ReactNode;
}

/**
 * Component that renders private media thumbnails by securely passing
 * the Firebase ID token in the Authorization header.
 */
export const PrivateThumbnail: React.FC<PrivateThumbnailProps> = ({
  src,
  fallbackSrc,
  roomIdHint,
  placeholderNode,
  alt = 'Media Thumbnail',
  className = '',
  ...restProps
}) => {
  const { resolvedUrl, isLoading, error } = usePrivateMediaUrl(src, roomIdHint);

  if (isLoading && !resolvedUrl) {
    if (placeholderNode) return <>{placeholderNode}</>;
    return (
      <div className={`flex items-center justify-center bg-black/40 animate-pulse ${className}`}>
        <span className="sr-only">Loading thumbnail...</span>
      </div>
    );
  }

  const finalSrc = resolvedUrl || fallbackSrc;

  if (!finalSrc || error) {
    if (placeholderNode) return <>{placeholderNode}</>;
    return (
      <div className={`flex items-center justify-center bg-black/40 text-gray-500 ${className}`}>
        <span className="text-xs">No preview</span>
      </div>
    );
  }

  return (
    <img
      src={finalSrc}
      alt={alt}
      className={className}
      referrerPolicy="no-referrer"
      onError={(e) => {
        if (fallbackSrc && e.currentTarget.src !== fallbackSrc) {
          e.currentTarget.src = fallbackSrc;
        }
      }}
      {...restProps}
    />
  );
};
