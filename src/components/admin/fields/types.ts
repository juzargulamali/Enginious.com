import type { ContentType, Field } from "@/lib/cms/schema";

export interface MediaOption {
  id: string; alt: string; kind: string; status: string; visibility: string; thumb: string | null; title: string;
  /** For the logo preview: the picture's size and where its responsive files live (null for private files, which visitors cannot see). */
  width?: number | null; height?: number | null; src?: string | null; widths?: number[];
  /** The library's focal point (where a cropped frame centres by default). */
  focal?: [number, number];
}
export interface RefOption { id?: string; slug: string; title: string; status: string }
export type RefMap = Partial<Record<ContentType, RefOption[]>>;
export type Errors = Record<string, string>;

export interface FieldProps {
  field: Field;
  value: unknown;
  onChange: (v: unknown) => void;
  error?: string;
  /** Errors for nested keys, keyed by full path (for records). */
  errors: Errors;
  path: string;
  media: MediaOption[];
  refs: RefMap;
  /** The other values of the record being edited, and its title (the logo preview needs the chosen logos and the name). */
  siblings?: Record<string, unknown>;
  itemTitle?: string;
  relationship?: string;
  /** The record's saved version: changes when a save succeeds (the logo panel clears its "save to store" note then). */
  savedVersion?: number;
}
