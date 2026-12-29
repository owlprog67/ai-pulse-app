import { useEffect, useRef } from 'react';
import gsap from 'gsap';

interface BrandLogoProps {
  size?: number;
  accentColor?: string;
  animateOnMount?: boolean;
  className?: string;
}

/**
 * Official AI Pulse brand avatar with subtle precision ring tinted to the active neural network.
 */
export function BrandLogo({
  size = 32,
  accentColor = '#38BDF8',
  animateOnMount = true,
  className = '',
}: BrandLogoProps) {
  const wrapRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !animateOnMount) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { scale: 0.86, opacity: 0.4 },
        { scale: 1, opacity: 1, duration: 0.42, ease: 'back.out(1.8)' }
      );
    }, wrapRef);

    return () => ctx.revert();
  }, [animateOnMount, accentColor]);

  return (
    <span
      ref={wrapRef}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[26%] ${className}`}
      style={{
        width: size,
        height: size,
        border: `1.5px solid ${accentColor}66`,
        backgroundColor: '#080C16',
        boxShadow: `0 0 14px ${accentColor}26`,
      }}
    >
      <img
        src="./brand-avatar.png"
        alt="AI Pulse"
        width={size}
        height={size}
        className="h-full w-full object-cover"
      />
    </span>
  );
}
