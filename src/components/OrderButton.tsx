import { ArrowDown, ArrowUpRight } from "lucide-react";
import { site } from "@/config/site";
import { Magnetic } from "./Magnetic";

/**
 * Primary call to action. External by default (the configured order channel);
 * pass an in-page anchor such as "#order" to scroll to the order builder instead.
 */
export function OrderButton({
  label,
  ariaLabel,
  className = "",
  magnetic = true,
  href = site.orderUrl,
  wrapperClassName,
}: {
  label: string;
  ariaLabel?: string;
  className?: string;
  magnetic?: boolean;
  href?: string;
  /** Classes for the magnetic wrapper, e.g. "w-full sm:w-auto". */
  wrapperClassName?: string;
}) {
  const internal = href.startsWith("#");
  const button = (
    <a
      href={href}
      {...(internal ? {} : { target: "_blank", rel: "noopener noreferrer" })}
      data-burst
      aria-label={ariaLabel}
      className={`btn btn-primary ${className}`}
    >
      <span>{label}</span>
      <span className="btn-dot">{internal ? <ArrowDown className="size-4" strokeWidth={2} /> : <ArrowUpRight className="size-4" strokeWidth={2} />}</span>
    </a>
  );
  return magnetic ? <Magnetic className={wrapperClassName}>{button}</Magnetic> : button;
}
