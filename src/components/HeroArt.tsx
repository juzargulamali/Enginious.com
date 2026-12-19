// The supplied hero renders (design-assets/hero-kit holds the originals). One <img> is the picture; the AVIF source is a smaller encoding of the
// same render for browsers that read it, and the supplied WebP files are the fallback and are used exactly as delivered.
// The preload is for the AVIF set only (type-restricted), so a browser fetches the art once: React's own image preload is not triggered because
// the <img> carries no fetchPriority.
type Props = { name: "solutions" | "company"; avif: number[]; webp: number[]; w: number; h: number; sizes: string; alt: string };

export function HeroArt({ name, avif, webp, w, h, sizes, alt }: Props) {
  const set = (ext: string, widths: number[]) => widths.map((x) => `/hero/${name}-${x}.${ext} ${x}w`).join(", ");
  return (
    <>
      <link rel="preload" as="image" type="image/avif" imageSrcSet={set("avif", avif)} imageSizes={sizes} fetchPriority="high" />
      <picture>
        <source type="image/avif" srcSet={set("avif", avif)} sizes={sizes} />
        <img src={`/hero/${name}-${webp[webp.length - 1]}.webp`} srcSet={set("webp", webp)} sizes={sizes} width={w} height={h} alt={alt} decoding="async" />
      </picture>
    </>
  );
}
