import { Shop } from "../../../components/shop";
export default async function Page({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Shop filters={await searchParams} category={(await params).slug}/>;
}
