import { isHttpUrl } from "../utils/format";

const LINK_CLASSES = "text-primary-600 hover:underline dark:text-primary-400";

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function shortLabel(source: string): string | null {
  try {
    const { hostname, pathname } = new URL(source);
    const host = hostname.replace(/^www\./, "");
    const segments = pathname.split("/").filter(Boolean);
    if (segments.length === 0) return host;
    const slug = decodeSegment(segments[segments.length - 1]);
    return segments.length === 1 ? `${host}/${slug}` : `${host}/…/${slug}`;
  } catch {
    return null;
  }
}

export function SourceLink({ source }: { source: string }) {
  if (!isHttpUrl(source)) {
    return <span className="break-all">{source}</span>;
  }
  const label = shortLabel(source);
  return (
    <a
      href={source}
      target="_blank"
      rel="noopener noreferrer"
      title={source}
      className={
        label
          ? `inline-block max-w-[min(16rem,100%)] md:max-w-[16rem] truncate align-bottom ${LINK_CLASSES}`
          : `break-all ${LINK_CLASSES}`
      }
    >
      {label ?? source}
    </a>
  );
}
