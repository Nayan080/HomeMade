import { AdminApp } from "../../components/admin";
export default async function Page({ params }: { params: Promise<{ section?: string[] }> }) {
  return <AdminApp route={(await params).section || []}/>;
}
