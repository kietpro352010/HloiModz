"use client";

import { useEffect, useState } from "react";

export interface PdpSectionAnchor {
  id: string;
  label: string;
}

export function ProductDetailSectionNav({
  sections,
}: {
  sections: readonly PdpSectionAnchor[];
}) {
  const [activeId, setActiveId] = useState(sections[0]?.id ?? "");

  useEffect(() => {
    if (sections.length === 0 || typeof IntersectionObserver === "undefined") {
      return;
    }

    const targets = sections
      .map((s) => document.getElementById(s.id))
      .filter((el): el is HTMLElement => el !== null);
    if (targets.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) => a.boundingClientRect.top - b.boundingClientRect.top
          );
        if (visible[0]?.target.id) {
          setActiveId(visible[0].target.id);
        }
      },
      {
        rootMargin: "-15% 0px -65% 0px",
        threshold: 0,
      }
    );

    for (const el of targets) {
      observer.observe(el);
    }

    return () => observer.disconnect();
  }, [sections]);

  if (sections.length < 2) {
    return null;
  }

  return (
    <nav
      aria-label="Mục thông tin sản phẩm"
      data-testid="pdp-section-nav"
      className="sticky top-[52px] z-20 -mx-3 flex items-center gap-1.5 overflow-x-auto border-y border-slate-200/80 bg-white/95 px-3 py-2 backdrop-blur-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden dark:border-[#272D3D] dark:bg-[#111622]/95 sm:top-16 sm:mx-0 sm:rounded-xl sm:border sm:px-3"
    >
      {sections.map((section) => {
        const isActive = activeId === section.id;
        return (
          <a
            key={section.id}
            href={`#${section.id}`}
            onClick={() => setActiveId(section.id)}
            aria-current={isActive ? "true" : undefined}
            className={`inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              isActive
                ? "border-[var(--accent-primary)] bg-[var(--accent-solid)] text-white shadow-2xs"
                : "border-slate-200 bg-white text-slate-700 hover:border-[var(--accent-primary)]/45 hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#111622] dark:text-slate-200"
            }`}
          >
            {section.label}
          </a>
        );
      })}
    </nav>
  );
}
