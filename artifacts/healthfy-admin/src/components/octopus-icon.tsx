import type { SVGProps } from "react";

/** Octopus mark for Agentes Octo. Decorative by default; pass aria-label to expose it. */
export function OctopusIcon({ className, ...props }: SVGProps<SVGSVGElement>) {
  const labelled = !!props["aria-label"];
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
      className={className} role={labelled ? "img" : undefined} aria-hidden={labelled ? undefined : true} {...props}>
      <path d="M6.5 11.5C6.5 6.8 8.9 3 12 3s5.5 3.8 5.5 8.5" />
      <path d="M6.5 11.5c0 2-1.6 3.5-3.5 3.3" />
      <path d="M8.5 12.5c0 3-1 5.6-3 6.5" />
      <path d="M11 13c0 3.4-.4 6.3-1.6 8" />
      <path d="M13 13c0 3.4.4 6.3 1.6 8" />
      <path d="M15.5 12.5c0 3 1 5.6 3 6.5" />
      <path d="M17.5 11.5c0 2 1.6 3.5 3.5 3.3" />
      <circle cx="10" cy="9" r=".9" fill="currentColor" stroke="none" />
      <circle cx="14" cy="9" r=".9" fill="currentColor" stroke="none" />
    </svg>
  );
}
