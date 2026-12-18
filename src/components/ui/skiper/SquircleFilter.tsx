/**
 * Adapted from Skiper UI "Apple squicircle effect" (skiper63, free component),
 * https://skiper-ui.com/v1/skiper63. Attribution: Skiper UI (shown in Settings › About).
 *
 * Kept as published: SquiCircleFilterStatic's SVG filter (Gaussian blur 10, alpha matrix 20 / -7,
 * blended under the source graphic) and its id, applied with \`filter: url(#SkiperSquiCircleFilterLayout)\`.
 * Changed for this app: the SVG takes no space (it only holds the filter definition), and the filter
 * is applied through one CSS class, \`.squircle\` (app.css), used by the shared Card, Button,
 * TextField and PickerField, rather than inline styles on each element.
 */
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
        <filter id="SkiperSquiCircleFilterLayout">
          <feGaussianBlur in="SourceGraphic" stdDeviation="10" result="blur" />
          <feColorMatrix
            in="blur"
            mode="matrix"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -7"
            result="goo"
          />
          <feBlend in="SourceGraphic" in2="goo" />
        </filter>
      </defs>
    </svg>
  );
}
