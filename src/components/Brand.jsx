export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
    </span>
  );
}

export function Brand({ subtitle = true }) {
  return (
    <span className="brand">
      <BrandMark />
      <span className="brand-word">NOYAU</span>
      {subtitle && <span className="brand-sub">DEV CONSOLE</span>}
    </span>
  );
}
