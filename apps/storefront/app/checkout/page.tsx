import { Checkout, ClientScope } from "../../components/customer";
export default async function Page({ searchParams }: { searchParams: Promise<{ quote?: string }> }) { return <ClientScope><Checkout quoteId={(await searchParams).quote}/></ClientScope>; }
