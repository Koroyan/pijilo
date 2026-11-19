import { Accent } from "./Accent";
import { Reveal } from "./Reveal";

export function SectionHeading({
  eyebrow,
  title,
  lead,
  align = "left",
  id,
  className = "",
  tone = "light",
}: {
  eyebrow: string;
  title: string;
  lead?: string;
  align?: "left" | "center";
  id?: string;
  className?: string;
  tone?: "light" | "dark";
}) {
  const center = align === "center";
  const dark = tone === "dark";
  return (
    <Reveal className={`${center ? "mx-auto text-center" : ""} max-w-3xl ${dark ? "on-dark" : ""} ${className}`}>
      <p className={`eyebrow ${center ? "justify-center" : ""} ${dark ? "!text-apricot" : ""}`}>{eyebrow}</p>
      <h2 id={id} className={`t-display t-h2 mt-4 sm:mt-5 ${dark ? "text-ivory" : "text-espresso"}`}>
        <Accent text={title} />
      </h2>
      {lead && <p className={`t-lead mt-4 max-w-xl sm:mt-5 ${center ? "mx-auto" : ""} ${dark ? "!text-ivory/75" : ""}`}>{lead}</p>}
    </Reveal>
  );
}
