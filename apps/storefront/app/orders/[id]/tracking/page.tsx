import { ClientScope, OrderDetail } from "../../../../components/customer";
export default async function Page({ params, searchParams }: { params: Promise<{id: string}>; searchParams: Promise<{placed?: string}> }) { return <ClientScope><OrderDetail id={(await params).id} placed={(await searchParams).placed === "1"} tracking/></ClientScope>; }
