import { Fragment } from "react";

/** Renders a translated string, turning *wrapped* parts into the soft accent style. */
export function Accent({ text }: { text: string }) {
  const parts = text.split(/(\*[^*]+\*)/g).filter(Boolean);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith("*") && part.endsWith("*") ? (
          <em key={i}>{part.slice(1, -1)}</em>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

/** Plain-text version (for aria labels, metadata). */
export const stripAccent = (text: string) => text.replace(/\*/g, "");
