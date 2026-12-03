"use client";

import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "motion/react";
import { Check, X } from "lucide-react";
import { currency, display } from "../lib/api";

export function MetricValue({ value, money }: { value: unknown; money?: boolean }) {
  const node = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const final = money ? currency(value) : display(value);
  useEffect(() => {
    const target = node.current;
    const amount = Number(value);
    if (!target || reduce || !Number.isFinite(amount) || amount === 0 || value == null || value === "") return;
    const controls = animate(0, amount, { duration: 0.76, ease: [0.22, 1, 0.36, 1], onUpdate: number => {
      target.textContent = money ? currency(number) : display(Math.round(number));
    } });
    return () => { controls.stop(); target.textContent = final; };
  }, [value, final, money, reduce]);
  return <><strong ref={node} aria-hidden="true">{final}</strong><span className="sr-only">{final}</span></>;
}

export function AdminSkeleton({ label }: { label: string }) {
  return <div className="panel admin-skeleton" role="status" aria-label={label}><span aria-hidden="true"/><span aria-hidden="true"/><span aria-hidden="true"/></div>;
}

export function AdminToast({ message, error = false }: { message: string; error?: boolean }) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (error) return;
    const timer = window.setTimeout(() => setHidden(true), 5200);
    return () => window.clearTimeout(timer);
  }, [error]);
  if (!message || hidden) return null;
  return <div className="admin-toast" data-error={error}><span role={error ? "alert" : "status"}>{!error && <Check size={16} aria-hidden="true"/>}{message}</span>
    <button className="toast-dismiss" type="button" aria-label="Dismiss notification" onClick={() => setHidden(true)}><X size={18}/></button>
  </div>;
}
