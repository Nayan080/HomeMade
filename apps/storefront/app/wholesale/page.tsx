import { ClientScope } from "../../components/customer";
import { WholesaleDesk } from "../../components/wholesale";
export const metadata = { title: "Wholesale and bulk orders", alternates: { canonical: "/wholesale" } };
export default function Page() {
  return <section className="shell section flow"><p className="eyebrow">TRADE &amp; BULK ORDERS</p><h1>Wholesale with Nani’s.</h1><p>Bring traditional Indian snacks to your shop or distribution network. Apply for a trade account to view wholesale pack prices and request a quotation.</p><ClientScope><WholesaleDesk/></ClientScope></section>;
}
