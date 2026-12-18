/** The recovery key in 8 numbered groups of 4, set in monospace (the one place mono is used). */
export function RecoveryKeyPanel({ groups }: { groups: readonly string[] }) {
  return (
    <div
      role="group"
      aria-label={`Recovery key: ${groups.join(' ')}`}
      className="grid grid-cols-4 gap-x-4 gap-y-2 rounded-inner bg-paper-3 p-4 font-key text-base tracking-[0.04em] select-text"
    >
      {groups.map((group, i) => (
        <span key={i} className="num grid justify-items-start">
          {/* The number helps the check below ("type group 3") and copying it down in order. */}
          <span aria-hidden="true" className="font-body text-xs text-muted">
            {i + 1}
          </span>
          {group}
        </span>
      ))}
    </div>
  );
}
