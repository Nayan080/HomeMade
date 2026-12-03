export type CartLine = {
  id: string;
  variantId: string;
  quantity: number;
  variant: { retail: string; label: string; product: { name: string; slug: string } };
};

export function announceCartAdd(name: string, form: HTMLFormElement, fallback?: string) {
  window.dispatchEvent(new Event("nani-cart"));
  window.dispatchEvent(new CustomEvent<string>("nani-cart-added", { detail: name }));

  if (!window.matchMedia("(min-width: 850px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
  const source = form.closest(".product-detail, .quick-view-dialog")?.querySelector<HTMLImageElement>(".gallery-main img");
  const bag = document.querySelector<HTMLElement>("[data-bag-target]");
  const bounds = (source ?? form).getBoundingClientRect();
  const destination = bag?.getBoundingClientRect();
  if (!destination || !bounds.width || !bounds.height || !(source?.currentSrc || fallback)) return;

  const thumbnail = document.createElement("img");
  thumbnail.src = source?.currentSrc || fallback!;
  thumbnail.alt = "";
  thumbnail.setAttribute("aria-hidden", "true");
  thumbnail.className = "cart-flight";
  const left = Math.max(0, Math.min(window.innerWidth - 64, bounds.left + bounds.width / 2 - 32));
  const top = Math.max(0, Math.min(window.innerHeight - 64, bounds.top + bounds.height / 2 - 32));
  const dx = destination.left + destination.width / 2 - left - 32;
  const dy = destination.top + destination.height / 2 - top - 32;
  thumbnail.style.left = left + "px";
  thumbnail.style.top = top + "px";
  document.body.append(thumbnail);
  if (!thumbnail.animate) { thumbnail.remove(); return; }
  const flight = thumbnail.animate([
    { transform: "translate(0, 0) scale(1)", opacity: 0.95 },
    { transform: "translate(" + dx * 0.35 + "px," + (dy * 0.6 - 24) + "px) scale(.72)", opacity: 0.9, offset: 0.58 },
    { transform: "translate(" + dx + "px," + dy + "px) scale(.23)", opacity: 0 },
  ], { duration: 610, easing: "cubic-bezier(.22,1,.36,1)" });
  void flight.finished.then(() => thumbnail.remove(), () => thumbnail.remove());
}
