import React from "react";
import type { AppTheme } from "../utils/themePalette.ts";

const DARK_SVG_VARS: React.CSSProperties = {
  "--svg-card": "#111827",
  "--svg-card-border": "#334155",
  "--svg-stroke": "#64748b",
  "--svg-ink": "#f8fafc",
  "--svg-muted": "#94a3b8",
  "--svg-accent": "#38bdf8",
  "--svg-accent-soft": "rgba(56,189,248,0.16)",
  "--svg-warn": "#f59e0b",
  "--svg-warn-soft": "rgba(245,158,11,0.16)",
  "--svg-ok": "#10b981",
  "--svg-ok-soft": "rgba(16,185,129,0.16)",
  "--svg-danger": "#f43f5e",
  "--svg-danger-soft": "rgba(244,63,94,0.18)",
  "--svg-machine-body": "#1e293b",
  "--svg-machine-dark": "#0f172a",
  "--svg-water": "rgba(56,189,248,0.32)",
} as React.CSSProperties;

const LIGHT_SVG_VARS: React.CSSProperties = {
  "--svg-card": "#ffffff",
  "--svg-card-border": "#cbd5e1",
  "--svg-stroke": "#475569",
  "--svg-ink": "#0f172a",
  "--svg-muted": "#475569",
  "--svg-accent": "#0284c7",
  "--svg-accent-soft": "rgba(2,132,199,0.12)",
  "--svg-warn": "#d97706",
  "--svg-warn-soft": "rgba(217,119,6,0.12)",
  "--svg-ok": "#059669",
  "--svg-ok-soft": "rgba(5,150,105,0.12)",
  "--svg-danger": "#e11d48",
  "--svg-danger-soft": "rgba(225,29,72,0.10)",
  "--svg-machine-body": "#e2e8f0",
  "--svg-machine-dark": "#f1f5f9",
  "--svg-water": "rgba(2,132,199,0.24)",
} as React.CSSProperties;

export interface MaintenanceDiagramProps {
  theme?: AppTheme;
  className?: string;
}

export const DescalePrepDiagram: React.FC<MaintenanceDiagramProps> = ({
  theme = "dark",
  className = "",
}) => {
  const vars = theme === "light" ? LIGHT_SVG_VARS : DARK_SVG_VARS;
  return (
    <div style={vars} className={`w-full overflow-x-auto ${className}`}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 880 230"
        className="w-full h-auto block"
        role="img"
        aria-label="DE1 Descale 4-Step Preparation Diagram"
        style={{
          fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
        }}
      >
        <defs>
          <marker id="arrow-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 1 1 L 9 5 L 1 9 z" fill="var(--svg-muted, #94a3b8)" />
          </marker>
          <marker id="arrow-accent" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
            <path d="M 1 1 L 9 5 L 1 9 z" fill="var(--svg-accent, #38bdf8)" />
          </marker>
          <marker id="arrow-warn" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
            <path d="M 1 1 L 9 5 L 1 9 z" fill="var(--svg-warn, #f59e0b)" />
          </marker>
          <clipPath id="tank-clip">
            <rect x="282" y="72" width="76" height="72" rx="8" />
          </clipPath>
          <clipPath id="tank-clip-s4">
            <rect x="698" y="106" width="52" height="32" rx="5" />
          </clipPath>
        </defs>

        {/* Step connector arrows between cards */}
        <line x1="210" y1="115" x2="224" y2="115" stroke="var(--svg-muted, #94a3b8)" strokeWidth="2" markerEnd="url(#arrow-muted)" />
        <line x1="432" y1="115" x2="446" y2="115" stroke="var(--svg-muted, #94a3b8)" strokeWidth="2" markerEnd="url(#arrow-muted)" />
        <line x1="654" y1="115" x2="668" y2="115" stroke="var(--svg-muted, #94a3b8)" strokeWidth="2" markerEnd="url(#arrow-muted)" />

        {/* STEP 1: REMOVE TRAY & COVER */}
        <g>
          <rect x="4" y="12" width="204" height="206" rx="14" fill="var(--svg-card, #111827)" stroke="var(--svg-card-border, #334155)" strokeWidth="1.5" />
          <circle cx="28" cy="34" r="11" fill="var(--svg-accent-soft, rgba(56,189,248,0.16))" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1.5" />
          <text x="28" y="38.5" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--svg-accent, #38bdf8)">1</text>
          <text x="47" y="38.5" fontSize="12" fontWeight="700" fill="var(--svg-ink, #f8fafc)">Remove Tray &amp; Cover</text>

          <rect x="26" y="74" width="68" height="62" rx="6" fill="var(--svg-machine-body, #1e293b)" stroke="var(--svg-stroke, #64748b)" strokeWidth="1.5" />
          <polygon points="56,74 72,56 96,56 80,74" fill="var(--svg-machine-dark, #0f172a)" stroke="var(--svg-stroke, #64748b)" strokeWidth="1.3" />
          <line x1="64" y1="69" x2="84" y2="69" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1.6" strokeLinecap="round" />
          <rect x="86" y="82" width="24" height="16" rx="4" fill="var(--svg-machine-dark, #0f172a)" stroke="var(--svg-stroke, #64748b)" strokeWidth="1.4" />
          <rect x="26" y="136" width="84" height="10" rx="3" fill="var(--svg-machine-dark, #0f172a)" stroke="var(--svg-stroke, #64748b)" strokeWidth="1.4" />
          <rect x="33" y="146" width="8" height="4" rx="1.5" fill="var(--svg-muted, #94a3b8)" />
          <rect x="92" y="146" width="8" height="4" rx="1.5" fill="var(--svg-muted, #94a3b8)" />

          <line x1="114" y1="128" x2="132" y2="128" stroke="var(--svg-accent, #38bdf8)" strokeWidth="2" strokeLinecap="round" markerEnd="url(#arrow-accent)" />

          <g>
            <rect x="136" y="86" width="54" height="12" rx="3" fill="var(--svg-machine-body, #1e293b)" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1.4" />
            <line x1="143" y1="86" x2="143" y2="98" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1" />
            <line x1="150" y1="86" x2="150" y2="98" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1" />
            <line x1="157" y1="86" x2="157" y2="98" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1" />
            <line x1="164" y1="86" x2="164" y2="98" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1" />
            <line x1="171" y1="86" x2="171" y2="98" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1" />
            <line x1="178" y1="86" x2="178" y2="98" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1" />
            <line x1="184" y1="86" x2="184" y2="98" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1" />
            <line x1="163" y1="114" x2="163" y2="101" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1.6" strokeLinecap="round" markerEnd="url(#arrow-accent)" />
          </g>

          <path d="M 136 120 L 190 120 L 185 144 Q 184 147 180 147 L 146 147 Q 142 147 141 144 Z" fill="var(--svg-machine-dark, #0f172a)" stroke="var(--svg-card-border, #64748b)" strokeWidth="1.6" />
          <ellipse cx="163" cy="120" rx="26" ry="3" fill="var(--svg-machine-body, #1e293b)" stroke="var(--svg-card-border, #64748b)" strokeWidth="1" />

          <text x="106" y="180" textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--svg-ink, #f8fafc)">Slide tray out &amp; lift grate</text>
          <text x="106" y="198" textAnchor="middle" fontSize="10" fill="var(--svg-muted, #94a3b8)">Keep cover off for descale</text>
        </g>

        {/* STEP 2: MIX CITRIC ACID */}
        <g>
          <rect x="226" y="12" width="204" height="206" rx="14" fill="var(--svg-card, #111827)" stroke="var(--svg-card-border, #334155)" strokeWidth="1.5" />
          <circle cx="250" cy="34" r="11" fill="var(--svg-accent-soft, rgba(56,189,248,0.16))" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1.5" />
          <text x="250" y="38.5" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--svg-accent, #38bdf8)">2</text>
          <text x="269" y="38.5" fontSize="12" fontWeight="700" fill="var(--svg-ink, #f8fafc)">Mix Citric Acid</text>

          <g clipPath="url(#tank-clip)">
            <path d="M 278 100 Q 300 94 320 100 T 364 100 L 364 150 L 278 150 Z" fill="var(--svg-water, rgba(56,189,248,0.32))" />
            <path d="M 278 100 Q 300 94 320 100 T 364 100" fill="none" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1.8" />
          </g>
          <rect x="282" y="72" width="76" height="72" rx="8" fill="none" stroke="var(--svg-stroke, #64748b)" strokeWidth="1.8" />
          <line x1="286" y1="100" x2="296" y2="100" stroke="var(--svg-ink, #f8fafc)" strokeWidth="1.5" />
          <text x="290" y="114" fontSize="9.5" fontWeight="700" fill="var(--svg-ink, #f8fafc)">1.5L</text>

          <path d="M 318 124 C 324 116, 339 116, 343 125 C 346 133, 331 136, 326 130" fill="none" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1.4" strokeDasharray="3 2" strokeLinecap="round" />

          <g transform="translate(362, 56) rotate(-28)">
            <path d="M 0 0 L 20 0 Q 25 0 25 6 Q 25 11 19 11 L 0 11 Z" fill="var(--svg-machine-body, #1e293b)" stroke="var(--svg-warn, #f59e0b)" strokeWidth="1.5" />
            <line x1="25" y1="5.5" x2="46" y2="5.5" stroke="var(--svg-warn, #f59e0b)" strokeWidth="2.6" strokeLinecap="round" />
            <ellipse cx="9" cy="2" rx="8" ry="3.5" fill="var(--svg-warn, #f59e0b)" opacity="0.85" />
          </g>
          <circle cx="348" cy="70" r="1.8" fill="var(--svg-warn, #f59e0b)" />
          <circle cx="342" cy="78" r="1.6" fill="var(--svg-warn, #f59e0b)" />
          <circle cx="346" cy="86" r="1.8" fill="var(--svg-warn, #f59e0b)" />
          <circle cx="337" cy="91" r="1.5" fill="var(--svg-warn, #f59e0b)" />
          <circle cx="341" cy="104" r="1.6" fill="var(--svg-warn, #f59e0b)" />
          <circle cx="332" cy="112" r="1.5" fill="var(--svg-warn, #f59e0b)" />

          <rect x="275" y="153" width="106" height="16" rx="8" fill="var(--svg-warn-soft, rgba(245,158,11,0.16))" stroke="var(--svg-warn, #f59e0b)" strokeWidth="1" />
          <text x="328" y="164" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--svg-warn, #f59e0b)">CITRIC ACID ONLY</text>

          <text x="328" y="185" textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--svg-ink, #f8fafc)">1.5L warm water + 300g</text>
          <text x="328" y="201" textAnchor="middle" fontSize="9.5" fill="var(--svg-muted, #94a3b8)">v1.0 / v1.1 machines: max 5%</text>
        </g>

        {/* STEP 3: INSERT BLIND BASKET */}
        <g>
          <rect x="448" y="12" width="204" height="206" rx="14" fill="var(--svg-card, #111827)" stroke="var(--svg-card-border, #334155)" strokeWidth="1.5" />
          <circle cx="472" cy="34" r="11" fill="var(--svg-accent-soft, rgba(56,189,248,0.16))" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1.5" />
          <text x="472" y="38.5" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--svg-accent, #38bdf8)">3</text>
          <text x="491" y="38.5" fontSize="12" fontWeight="700" fill="var(--svg-ink, #f8fafc)">Blind Basket</text>

          <g>
            <path d="M 488 64 L 542 64 L 536 86 Q 535 91 528 91 L 502 91 Q 495 91 494 86 Z" fill="var(--svg-machine-body, #1e293b)" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1.8" />
            <line x1="484" y1="64" x2="546" y2="64" stroke="var(--svg-accent, #38bdf8)" strokeWidth="2.6" strokeLinecap="round" />
            <line x1="499" y1="86" x2="531" y2="86" stroke="var(--svg-ok, #10b981)" strokeWidth="2.2" strokeLinecap="round" />
          </g>

          <line x1="515" y1="95" x2="515" y2="113" stroke="var(--svg-accent, #38bdf8)" strokeWidth="2" strokeLinecap="round" markerEnd="url(#arrow-accent)" />

          <path d="M 484 118 L 546 118 L 540 138 Q 538 143 530 143 L 500 143 Q 492 143 490 138 Z" fill="var(--svg-machine-dark, #0f172a)" stroke="var(--svg-stroke, #64748b)" strokeWidth="1.8" />
          <rect x="544" y="122" width="16" height="8" rx="2" fill="var(--svg-stroke, #64748b)" />
          <path d="M 559 120 L 626 116 Q 634 116 634 126 Q 634 136 626 136 L 559 132 Z" fill="var(--svg-machine-body, #1e293b)" stroke="var(--svg-stroke, #64748b)" strokeWidth="1.5" />

          <rect x="562" y="70" width="70" height="20" rx="10" fill="var(--svg-ok-soft, rgba(16,185,129,0.16))" stroke="var(--svg-ok, #10b981)" strokeWidth="1" />
          <text x="597" y="83" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="var(--svg-ok, #10b981)">NO HOLES</text>

          <text x="550" y="180" textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--svg-ink, #f8fafc)">Insert solid blind basket</text>
          <text x="550" y="198" textAnchor="middle" fontSize="10" fill="var(--svg-muted, #94a3b8)">Lock portafilter into group</text>
        </g>

        {/* STEP 4: TANK & OPEN TRAY IN */}
        <g>
          <rect x="670" y="12" width="204" height="206" rx="14" fill="var(--svg-card, #111827)" stroke="var(--svg-card-border, #334155)" strokeWidth="1.5" />
          <circle cx="694" cy="34" r="11" fill="var(--svg-accent-soft, rgba(56,189,248,0.16))" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1.5" />
          <text x="694" y="38.5" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--svg-accent, #38bdf8)">4</text>
          <text x="713" y="38.5" fontSize="12" fontWeight="700" fill="var(--svg-ink, #f8fafc)">Ready to Descale</text>

          <rect x="694" y="74" width="66" height="62" rx="6" fill="var(--svg-machine-body, #1e293b)" stroke="var(--svg-stroke, #64748b)" strokeWidth="1.5" />
          <g clipPath="url(#tank-clip-s4)">
            <rect x="698" y="112" width="52" height="28" fill="var(--svg-water, rgba(56,189,248,0.34))" />
            <line x1="698" y1="112" x2="750" y2="112" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1.4" />
          </g>
          <rect x="698" y="106" width="52" height="26" rx="4" fill="none" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1.1" strokeDasharray="3 2" />

          <polygon points="722,74 738,56 762,56 746,74" fill="var(--svg-machine-dark, #0f172a)" stroke="var(--svg-stroke, #64748b)" strokeWidth="1.3" />
          <circle cx="744" cy="65" r="2.2" fill="var(--svg-ok, #10b981)" />

          <rect x="752" y="82" width="32" height="16" rx="4" fill="var(--svg-machine-dark, #0f172a)" stroke="var(--svg-stroke, #64748b)" strokeWidth="1.4" />
          <path d="M 756 98 L 780 98 L 777 107 L 759 107 Z" fill="var(--svg-machine-body, #1e293b)" stroke="var(--svg-stroke, #64748b)" strokeWidth="1.3" />
          <line x1="780" y1="102" x2="808" y2="100" stroke="var(--svg-stroke, #64748b)" strokeWidth="4" strokeLinecap="round" />

          <path d="M 784 89 L 798 89 Q 804 89 804 95 L 804 118 L 810 126" fill="none" stroke="var(--svg-muted, #94a3b8)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />

          <path d="M 768 112 C 765 117 765 120 768 120 C 771 120 771 117 768 112 Z" fill="var(--svg-accent, #38bdf8)" />
          <path d="M 768 124 C 765 129 765 132 768 132 C 771 132 771 129 768 124 Z" fill="var(--svg-accent, #38bdf8)" />
          <path d="M 812 130 C 809 134 809 137 812 137 C 815 137 815 134 812 130 Z" fill="var(--svg-accent, #38bdf8)" />

          <path d="M 694 138 L 826 138 L 822 152 Q 821 155 816 155 L 702 155 Q 697 155 696 152 Z" fill="var(--svg-machine-dark, #0f172a)" stroke="var(--svg-ok, #10b981)" strokeWidth="1.6" />
          <rect x="702" y="143" width="116" height="8" rx="3" fill="var(--svg-water, rgba(56,189,248,0.32))" />
          <rect x="802" y="59" width="56" height="17" rx="8.5" fill="var(--svg-ok-soft, rgba(16,185,129,0.16))" stroke="var(--svg-ok, #10b981)" strokeWidth="1" />
          <text x="830" y="70.5" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="var(--svg-ok, #10b981)">OPEN TRAY</text>

          <text x="772" y="180" textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--svg-ink, #f8fafc)">Tank &amp; open tray in place</text>
          <text x="772" y="198" textAnchor="middle" fontSize="10" fill="var(--svg-muted, #94a3b8)">Cycles Group + Steam + Pumps</text>
        </g>
      </svg>
    </div>
  );
};

export const GroupHeadCleanDiagram: React.FC<MaintenanceDiagramProps> = ({
  theme = "dark",
  className = "",
}) => {
  const vars = theme === "light" ? LIGHT_SVG_VARS : DARK_SVG_VARS;
  return (
    <div style={vars} className={`w-full overflow-x-auto ${className}`}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 880 210"
        className="w-full h-auto block"
        role="img"
        aria-label="Group Head Forward Flush Cleaning Diagram"
        style={{
          fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
        }}
      >
        <defs>
          <marker id="gh-arrow-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 1 1 L 9 5 L 1 9 z" fill="var(--svg-muted, #94a3b8)" />
          </marker>
          <marker id="gh-arrow-accent" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 1 1 L 9 5 L 1 9 z" fill="var(--svg-accent, #38bdf8)" />
          </marker>
        </defs>

        <line x1="283" y1="105" x2="299" y2="105" stroke="var(--svg-muted, #94a3b8)" strokeWidth="2" markerEnd="url(#gh-arrow-muted)" />
        <line x1="579" y1="105" x2="595" y2="105" stroke="var(--svg-muted, #94a3b8)" strokeWidth="2" markerEnd="url(#gh-arrow-muted)" />

        {/* STEP 1: BLIND BASKET + 3g DETERGENT */}
        <g>
          <rect x="4" y="10" width="278" height="190" rx="14" fill="var(--svg-card, #111827)" stroke="var(--svg-card-border, #334155)" strokeWidth="1.5" />
          <circle cx="28" cy="32" r="11" fill="var(--svg-warn-soft, rgba(245,158,11,0.18))" stroke="var(--svg-warn, #f59e0b)" strokeWidth="1.5" />
          <text x="28" y="36.5" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--svg-warn, #f59e0b)">1</text>
          <text x="47" y="36.5" fontSize="12" fontWeight="700" fill="var(--svg-ink, #f8fafc)">Blind Basket + 3g Cleaner</text>

          <g transform="translate(198, 52)">
            <rect x="0" y="0" width="72" height="22" rx="11" fill="var(--svg-danger-soft, rgba(244,63,94,0.16))" stroke="var(--svg-danger, #f43f5e)" strokeWidth="1.2" />
            <text x="36" y="14.5" textAnchor="middle" fontSize="9" fontWeight="800" fill="var(--svg-danger, #f43f5e)">NO COFFEE</text>
          </g>

          <path d="M 46 104 L 116 104 L 109 130 Q 107 136 98 136 L 64 136 Q 55 136 53 130 Z" fill="var(--svg-machine-dark, #0f172a)" stroke="var(--svg-stroke, #64748b)" strokeWidth="1.8" />
          <path d="M 52 104 L 110 104 L 105 126 Q 104 130 98 130 L 64 130 Q 58 130 57 126 Z" fill="var(--svg-machine-body, #1e293b)" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1.4" />
          <path d="M 62 128 Q 81 112 100 128 Z" fill="var(--svg-warn, #f59e0b)" opacity="0.88" />
          <rect x="114" y="110" width="18" height="8" rx="2" fill="var(--svg-stroke, #64748b)" />
          <path d="M 130 108 L 198 104 Q 206 104 206 114 Q 206 124 198 124 L 130 120 Z" fill="var(--svg-machine-body, #1e293b)" stroke="var(--svg-stroke, #64748b)" strokeWidth="1.5" />

          <g transform="translate(88, 60) rotate(-25)">
            <path d="M 0 0 L 18 0 Q 22 0 22 5 Q 22 10 17 10 L 0 10 Z" fill="var(--svg-machine-body, #1e293b)" stroke="var(--svg-warn, #f59e0b)" strokeWidth="1.4" />
            <line x1="22" y1="5" x2="40" y2="5" stroke="var(--svg-warn, #f59e0b)" strokeWidth="2.4" strokeLinecap="round" />
          </g>
          <circle cx="82" cy="78" r="1.7" fill="var(--svg-warn, #f59e0b)" />
          <circle cx="77" cy="87" r="1.5" fill="var(--svg-warn, #f59e0b)" />
          <circle cx="84" cy="95" r="1.6" fill="var(--svg-warn, #f59e0b)" />
          <circle cx="74" cy="99" r="1.4" fill="var(--svg-warn, #f59e0b)" />

          <text x="143" y="166" textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--svg-ink, #f8fafc)">½ tsp (3g) espresso detergent</text>
          <text x="143" y="182" textAnchor="middle" fontSize="9.5" fill="var(--svg-muted, #94a3b8)">Lock blind portafilter into group head</text>
        </g>

        {/* STEP 2: RUN FORWARD FLUSH */}
        <g>
          <rect x="301" y="10" width="278" height="190" rx="14" fill="var(--svg-card, #111827)" stroke="var(--svg-card-border, #334155)" strokeWidth="1.5" />
          <circle cx="325" cy="32" r="11" fill="var(--svg-accent-soft, rgba(56,189,248,0.16))" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1.5" />
          <text x="325" y="36.5" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--svg-accent, #38bdf8)">2</text>
          <text x="344" y="36.5" fontSize="12" fontWeight="700" fill="var(--svg-ink, #f8fafc)">Run Cleaning Profile</text>

          <rect x="380" y="54" width="90" height="34" rx="7" fill="var(--svg-machine-body, #1e293b)" stroke="var(--svg-stroke, #64748b)" strokeWidth="1.6" />
          <line x1="392" y1="88" x2="458" y2="88" stroke="var(--svg-accent, #38bdf8)" strokeWidth="2" strokeDasharray="4 2" />
          <path d="M 398 76 C 405 60, 445 60, 452 76" fill="none" stroke="var(--svg-accent, #38bdf8)" strokeWidth="2" strokeLinecap="round" markerEnd="url(#gh-arrow-accent)" />
          <path d="M 386 88 L 464 88 L 457 116 Q 455 122 446 122 L 404 122 Q 395 122 393 116 Z" fill="var(--svg-machine-dark, #0f172a)" stroke="var(--svg-stroke, #64748b)" strokeWidth="1.8" />
          <rect x="398" y="96" width="54" height="18" rx="6" fill="var(--svg-water, rgba(56,189,248,0.28))" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1.2" />
          <path d="M 412 105 Q 425 97 438 105" fill="none" stroke="var(--svg-accent, #38bdf8)" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="462" y1="103" x2="532" y2="99" stroke="var(--svg-stroke, #64748b)" strokeWidth="8" strokeLinecap="round" />

          <g transform="translate(362, 130)">
            <path d="M 0 12 L 10 12 L 10 2 L 24 2 L 24 12 L 34 12 L 34 3 L 48 3 L 48 12 L 58 12 L 58 4 L 72 4 L 72 12 L 82 12 L 82 5 L 96 5 L 96 12 L 106 12 L 106 3 L 120 3 L 120 12 L 130 12 L 130 5 L 144 5 L 144 12 L 154 12" fill="none" stroke="var(--svg-warn, #f59e0b)" strokeWidth="1.8" strokeLinejoin="round" />
          </g>

          <text x="440" y="166" textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--svg-ink, #f8fafc)">6× pressurized pulses · 98°C</text>
          <text x="440" y="182" textAnchor="middle" fontSize="9.5" fill="var(--svg-muted, #94a3b8)">Start from GHC (profile auto-loaded)</text>
        </g>

        {/* STEP 3: FLUSH & CLEAR RINSE */}
        <g>
          <rect x="598" y="10" width="278" height="190" rx="14" fill="var(--svg-card, #111827)" stroke="var(--svg-card-border, #334155)" strokeWidth="1.5" />
          <circle cx="622" cy="32" r="11" fill="var(--svg-ok-soft, rgba(16,185,129,0.16))" stroke="var(--svg-ok, #10b981)" strokeWidth="1.5" />
          <text x="622" y="36.5" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--svg-ok, #10b981)">3</text>
          <text x="641" y="36.5" fontSize="12" fontWeight="700" fill="var(--svg-ink, #f8fafc)">Flush &amp; Rinse Clean</text>

          <rect x="692" y="54" width="90" height="30" rx="7" fill="var(--svg-machine-body, #1e293b)" stroke="var(--svg-stroke, #64748b)" strokeWidth="1.6" />
          <line x1="704" y1="84" x2="770" y2="84" stroke="var(--svg-ok, #10b981)" strokeWidth="2.2" strokeDasharray="4 2" />

          <line x1="712" y1="90" x2="712" y2="128" stroke="var(--svg-accent, #38bdf8)" strokeWidth="2" strokeLinecap="round" strokeDasharray="6 4" />
          <line x1="726" y1="90" x2="726" y2="132" stroke="var(--svg-accent, #38bdf8)" strokeWidth="2" strokeLinecap="round" strokeDasharray="7 4" />
          <line x1="737" y1="90" x2="737" y2="135" stroke="var(--svg-accent, #38bdf8)" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="749" y1="90" x2="749" y2="132" stroke="var(--svg-accent, #38bdf8)" strokeWidth="2" strokeLinecap="round" strokeDasharray="7 4" />
          <line x1="762" y1="90" x2="762" y2="128" stroke="var(--svg-accent, #38bdf8)" strokeWidth="2" strokeLinecap="round" strokeDasharray="6 4" />

          <path d="M 684 136 L 790 136 L 785 147 L 689 147 Z" fill="var(--svg-machine-dark, #0f172a)" stroke="var(--svg-ok, #10b981)" strokeWidth="1.5" />

          <circle cx="806" cy="70" r="12" fill="var(--svg-ok-soft, rgba(16,185,129,0.16))" stroke="var(--svg-ok, #10b981)" strokeWidth="1.5" />
          <path d="M 800 70 L 804.5 74.5 L 812.5 66" fill="none" stroke="var(--svg-ok, #10b981)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

          <text x="737" y="166" textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--svg-ink, #f8fafc)">Remove PF → Flush until clear</text>
          <text x="737" y="182" textAnchor="middle" fontSize="9.5" fill="var(--svg-muted, #94a3b8)">Repeat with water only, then 20s flush</text>
        </g>
      </svg>
    </div>
  );
};
