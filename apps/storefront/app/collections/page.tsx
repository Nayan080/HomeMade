import { CollectionGrid } from "../../components/catalog";
import { publicData, type Category } from "../../lib/api";
export const metadata = { title: "Snack collections" };
export default async function Page() {
  return <section className="section shell flow"><p className="eyebrow">THE SNACK CUPBOARD</p><h1>Snack collections</h1><CollectionGrid categories={await publicData<Category[]>("catalog/categories")}/></section>;
}
