export type PhotoCategory = 'group' | 'individual';

/** A single photograph shown in the exhibition. */
export interface Photo {
  id: string;
  /** Public path, e.g. `/images/group/farewell.jpg`. `null` renders a clearly-marked placeholder. */
  src: string | null;
  category: PhotoCategory;
  /** Person's name (individual portraits). Revealed on hover. */
  name?: string;
  /** Registration number, e.g. `T8`. */
  reg?: string;
  /** Pre-generated responsive sizes (portraits). */
  srcSet?: string;
  /** Tiny inline preview shown while the photo loads. */
  blur?: string;
  /** Largest face in the photo as [x, y, width, height], each 0–1 from the top-left. */
  face?: [number, number, number, number];
  /** Natural dimensions of the photo. */
  width?: number;
  height?: number;
  /** Short caption for group photos, shown on hover / in the focused view. */
  caption?: string;
  /** CSS object-position used when the photo is cropped into its frame, e.g. `50% 30%`. */
  focus?: string;
  /** Label used only by placeholders. */
  placeholderLabel?: string;
}

/** The area the title occupies at rest, in px measured from the centre of the screen. */
export interface ClearZone {
  halfWidth: number;
  /** Negative: above the centre. */
  top: number;
  bottom: number;
}
