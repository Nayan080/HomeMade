"use client";

import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import type { Product } from "../lib/api";
import { Gallery, PackPicker } from "./pack-picker";

export type QuickViewProduct = Pick<Product, "name" | "description" | "slug" | "images" | "variants"> & { categoryName: string };

export function QuickViewContent({ product }: { product: QuickViewProduct }) {
  return <>
    <Gallery images={product.images} priority={false}/>
    <div className="quick-view-info flow">
      <p className="eyebrow">{product.categoryName}</p>
      <h2 aria-hidden="true">{product.name}</h2>
      <p>{product.description}</p>
      <PackPicker variants={product.variants} productName={product.name} image={product.images[0]?.url}/>
      <Dialog.Close asChild><Link className="text-link" href={"/products/" + product.slug}>Full product details</Link></Dialog.Close>
    </div>
  </>;
}
