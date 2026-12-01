'use client';

import type { Photo } from '@/lib/types';

interface Props {
  photo: Photo;
  /** How wide the image is shown, so the browser downloads the smallest file that stays sharp. */
  sizes: string;
  alt: string;
  /** Crop position when the frame is not the photo's shape. */
  focus: string;
  /** Visible on load (a prominent image), so it is fetched first. */
  priority?: boolean;
  /** `cover` fills the frame and crops; `contain` shows the whole photo. */
  fit?: 'cover' | 'contain';
}

/**
 * A photo that fills its positioned parent. Several pre-generated sizes are offered in
 * srcSet, and a blurred preview shows while it loads. Nothing here needs an image server,
 * so it works on a static site.
 */
export function ResponsiveImage({ photo, sizes, alt, focus, priority = false, fit = 'cover' }: Props) {
  if (!photo.src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={photo.src}
      srcSet={photo.srcSet}
      sizes={sizes}
      alt={alt}
      width={photo.width}
      height={photo.height}
      decoding="async"
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      draggable={false}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        objectFit: fit,
        objectPosition: focus,
        backgroundImage: photo.blur ? `url(${photo.blur})` : undefined,
        backgroundSize: 'cover',
        backgroundPosition: focus,
      }}
    />
  );
}
