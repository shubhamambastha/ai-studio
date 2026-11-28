import { notFound } from "next/navigation";
import { routes } from "@/lib/nav";

export const generateStaticParams = () => routes.map((n) => ({ section: n.href.slice(1) }));

export default async function Section({ params }: PageProps<"/[section]">) {
  const { section } = await params;
  const item = routes.find((n) => n.href === `/${section}`);
  if (!item) notFound();
  return <h1 className="text-2xl font-semibold">{item.title}</h1>;
}
