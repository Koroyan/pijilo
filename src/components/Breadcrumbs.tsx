import { ChevronRight } from "lucide-react";
import { site } from "@/config/site";

type Crumb = { label: string; href?: string };

/** "Home › Shop" trail with BreadcrumbList structured data. */
export function Breadcrumbs({ items, label }: { items: Crumb[]; label: string }) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.label,
      ...(c.href ? { item: `${site.url}${c.href}` } : {}),
    })),
  };

  return (
    <nav aria-label={label} className="text-[13px]">
      <ol className="flex flex-wrap items-center gap-1 text-cocoa">
        {items.map((c, i) => (
          <li key={c.label} className="flex items-center gap-1">
            {i > 0 && <ChevronRight aria-hidden="true" className="size-3.5 text-cocoa/50" strokeWidth={2} />}
            {c.href && i < items.length - 1 ? (
              <a href={c.href} className="inline-flex min-h-9 items-center rounded-md px-1 transition-colors hover:text-espresso hover:underline">
                {c.label}
              </a>
            ) : (
              <span aria-current="page" className="px-1 font-semibold text-espresso">
                {c.label}
              </span>
            )}
          </li>
        ))}
      </ol>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </nav>
  );
}
