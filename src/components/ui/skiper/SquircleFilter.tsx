/**
 * Adapted from Skiper UI "Apple squicircle effect" (skiper63, free component),
 * https://skiper-ui.com/v1/skiper63. Attribution: Skiper UI (shown in Settings › About).
 *
 * The published filter blurs the element (Gaussian blur, then an alpha threshold) to get
 * continuous-curve "squircle" corners. Changed for this app (owner, December 2026): as published it
 * blurred the element's colours along with its shape and blended the result underneath, which
 * tinted cards, grew them by a few pixels and smeared anything touching the edge into a faint seam.
 * Here only the element's shape is blurred and thresholded at its midpoint, and the element is
 * then cut to that shape: the same squircle corners, with nothing drawn outside the element and no
 * colour change. Applied to cards through `.squircle` (app.css).
 * The SVG takes no space; it only holds the filter definitions.
 */
function Squircle({ id, blur }: { id: string; blur: number }) {
  return (
    <filter id={id} colorInterpolationFilters="sRGB">
      <feGaussianBlur in="SourceAlpha" stdDeviation={blur} result="blur" />
      <feColorMatrix
        in="blur"
        mode="matrix"
        values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 100 -50"
        result="shape"
      />
      <feComposite in="SourceGraphic" in2="shape" operator="in" />
    </filter>
  );
}

export function SquircleFilter() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      version="1.1"
      aria-hidden="true"
      width="0"
      height="0"
      className="absolute"
    >
      <defs>
        <Squircle id="SkiperSquiCircleFilterLayout" blur={10} />
      </defs>
    </svg>
  );
}
