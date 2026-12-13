export function formatDate(iso: string, locale = "en-US"): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function getInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  return trimmed.slice(0, 1).toUpperCase();
}

export function resolvePostHref(
  slug: string,
  options: { postBasePath?: string; getPostHref?: (slug: string) => string },
): string | undefined {
  if (options.getPostHref) {
    return options.getPostHref(slug);
  }
  if (!options.postBasePath) {
    return undefined;
  }
  const base = options.postBasePath.replace(/\/+$/, "");
  return `${base}/${encodeURIComponent(slug)}`;
}
