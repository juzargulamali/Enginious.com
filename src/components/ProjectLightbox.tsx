"use client";

// Loaded only when a visitor opens a gallery photograph (next/dynamic in ProjectGallery), so the library, its styles and the
// large pictures cost nothing until then. Library: yet-another-react-lightbox (previous/next, swipe, arrow keys, Escape, focus trap).
import Lightbox from "yet-another-react-lightbox";
import Captions from "yet-another-react-lightbox/plugins/captions";
import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/captions.css";

export interface LightboxSlide { src: string; alt: string; width: number; height: number; srcSet: { src: string; width: number; height: number }[]; description?: string }

export default function ProjectLightbox({ slides, index, onClose }: { slides: LightboxSlide[]; index: number; /** Called once the closing fade has finished. */ onClose: () => void }) {
  const one = slides.length < 2;
  return (
    <Lightbox
      open
      close={onClose}
      index={index}
      slides={slides}
      plugins={[Captions]}
      captions={{ descriptionTextAlign: "center", descriptionMaxLines: 4 }}
      carousel={{ finite: one, preload: 1, padding: "16px", imageFit: "contain" }}
      controller={{ closeOnBackdropClick: true }}
      animation={{ fade: 200, swipe: 300 }}
      render={one ? { buttonPrev: () => null, buttonNext: () => null } : undefined}
      labels={{ Lightbox: "Project photographs" }}
      portal={{ container: { "data-lightbox": "" } as React.HTMLAttributes<HTMLDivElement> }}
      styles={{ container: { backgroundColor: "rgba(2, 7, 11, 0.96)" }, captionsDescriptionContainer: { backgroundColor: "rgba(2, 7, 11, 0.72)" } }}
    />
  );
}
