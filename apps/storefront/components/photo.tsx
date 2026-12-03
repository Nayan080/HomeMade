import Image from "next/image";

export function Photo({ source, alt, priority = false, sizes = "(max-width: 700px) 100vw, 50vw", position }: { source: string; alt: string; priority?: boolean; sizes?: string; position?: string }) {
  return <Image src={source} alt={alt} fill priority={priority} sizes={sizes} unoptimized={!source.startsWith("/")} style={{ objectPosition: position }}/>;
}
