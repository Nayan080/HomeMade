import { Shop } from "../../components/shop";
export const metadata = { title: "Shop all snacks", alternates: { canonical: "/shop" } };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Shop filters={await searchParams}/>;
}
