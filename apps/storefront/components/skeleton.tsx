export function Skeleton({ label = "Loading", variant = "form" }: { label?: string; variant?: "form" | "catalog" }) {
  return <div className={"skeleton skeleton-" + variant} role="status" aria-label={label}>
    <span aria-hidden="true"/><span aria-hidden="true"/><span aria-hidden="true"/>
  </div>;
}
