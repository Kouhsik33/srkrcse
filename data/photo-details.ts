import type { Photo } from '@/lib/types';

type Details = Partial<Pick<Photo, 'name' | 'caption' | 'focus'>>;

/**
 * Optional overrides. Portraits are keyed by registration number, group photos by
 * `group/<file name>`.
 *
 * `focus` is the CSS object-position used when a photo is cropped into its card:
 * the first value moves left → right, the second top → bottom. Portraits default to
 * `50% 25%`; raise the second number if a face sits low in the photo.
 */
export const PHOTO_DETAILS: Record<string, Details> = {
  N4: { focus: '50% 50%' },
  N6: { focus: '50% 58%' },
  N9: { focus: '50% 66%' },
  Q7: { focus: '50% 30%' },
  Q8: { focus: '50% 80%' },
  Q9: { focus: '50% 70%' },
  R7: { focus: '50% 90%' },
  S2: { focus: '50% 60%' },
  S3: { focus: '50% 10%' },
  T0: { focus: '50% 80%' },
  T5: { focus: '56% 50%' },
  T8: { focus: '60% 50%' },
  U2: { focus: '50% 70%' },
};
