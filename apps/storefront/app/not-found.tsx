import Link from "next/link";
export default function NotFound() {
  return <section className="section shell flow narrow"><h1>We couldn’t find that page.</h1><Link className="button" href="/shop">Back to the shop</Link></section>;
}
