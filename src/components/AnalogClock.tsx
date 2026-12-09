import React, { useState, useEffect } from 'react';
import { CLOCK_PALETTES } from "./DigitalClock.tsx";

export interface AnalogClockProps {
  size?: number;
  muted?: boolean;
  paletteId?: string;
  className?: string;
}

export const AnalogClock: React.FC<AnalogClockProps> = ({ size = 34, muted = false, paletteId = "cyberpunk", className = "" }) => {
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(new Date());
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  const secAngle = now.getSeconds() * 6;
  const minAngle = now.getMinutes() * 6 + now.getSeconds() * 0.1;
  const hourAngle = (now.getHours() % 12) * 30 + now.getMinutes() * 0.5;

  const palette = CLOCK_PALETTES[paletteId] || CLOCK_PALETTES.cyberpunk;

  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} aria-hidden="true">
      {/* Dark circular bezel/dial */}
      <circle cx={50} cy={50} r={46} fill={muted ? "#0f172a" : "#020617"} stroke={muted ? "#475569" : "#94a3b8"} strokeWidth={4} />

      {/* 12 crisp hour tick marks */}
      {[...Array(12)].map((_, i) => {
        const angle = (i * 30) * Math.PI / 180;
        const x1 = 50 + 37 * Math.sin(angle);
        const y1 = 50 - 37 * Math.cos(angle);
        const x2 = 50 + (i % 3 === 0 ? 42 : 40) * Math.sin(angle);
        const y2 = 50 - (i % 3 === 0 ? 42 : 40) * Math.cos(angle);
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={muted ? "#475569" : "#e2e8f0"} strokeWidth={i % 3 === 0 ? 2.2 : 1.3} />;
      })}

      {/* Hour hand */}
      <line x1={50} y1={50} x2={50 + 22 * Math.sin(hourAngle * Math.PI / 180)} y2={50 - 22 * Math.cos(hourAngle * Math.PI / 180)} stroke={muted ? "#64748b" : palette.hours} strokeWidth={5.5} strokeLinecap="round" />

      {/* Minute hand */}
      <line x1={50} y1={50} x2={50 + 31 * Math.sin(minAngle * Math.PI / 180)} y2={50 - 31 * Math.cos(minAngle * Math.PI / 180)} stroke={muted ? "#64748b" : palette.minutes} strokeWidth={3.8} strokeLinecap="round" />

      {/* Second hand */}
      <line x1={50} y1={50} x2={50 + 35 * Math.sin(secAngle * Math.PI / 180)} y2={50 - 35 * Math.cos(secAngle * Math.PI / 180)} stroke={muted ? "#475569" : palette.seconds} strokeWidth={2} strokeLinecap="round" />

      {/* Center pinion cap */}
      <circle cx={50} cy={50} r={4} fill={muted ? "#64748b" : "#ffffff"} />
    </svg>
  );
};