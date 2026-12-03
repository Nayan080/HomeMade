"use client";

import dynamic from "next/dynamic";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { QuickViewProduct } from "./quick-view-content";
import { Skeleton } from "./skeleton";

const QuickViewContent = dynamic(() => import("./quick-view-content").then(module => module.QuickViewContent), {
  loading: () => <Skeleton label="Loading product details"/>,
});

export function QuickView({ product }: { product: QuickViewProduct }) {
  return <Dialog.Root>
    <Dialog.Trigger className="quick-view-trigger" aria-label={"Quick view " + product.name}>Quick view</Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="menu-overlay"/>
      <Dialog.Content className="quick-view-dialog" aria-describedby={undefined}>
        <Dialog.Title className="sr-only">{product.name}</Dialog.Title>
        <Dialog.Close className="icon-button close-menu" aria-label="Close quick view"><X size={22}/></Dialog.Close>
        <QuickViewContent product={product}/>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
