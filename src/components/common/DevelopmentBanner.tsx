/** Shown on every screen in the browser development build, whose data is not encrypted. */
export function DevelopmentBanner() {
  return (
    <div
      role="note"
      className="pt-safe bg-owed-tint px-4 py-1 text-center text-xs font-medium text-owed-text"
    >
      Development build: data is not encrypted and is lost when the page reloads.
    </div>
  );
}
