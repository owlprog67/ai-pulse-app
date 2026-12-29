import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import type { Project } from '../types/pulse';
import { ProjectAccordion } from './ProjectAccordion';

interface ArchivableTaskCardProps {
  project: Project;
  isSelected: boolean;
  accentColor: string;
  cardBg: string;
  nowMs: number;
  onOpenChat: (projectId: string) => void;
  onConfirm: (projectId: string) => void;
  onArchived: (projectId: string) => void;
}

const SHARD_VECTORS = [
  { x: -38, y: -44, rot: -32, size: 7, delay: 0 },
  { x: -18, y: -56, rot: 22, size: 5, delay: 0.03 },
  { x: 14, y: -52, rot: -18, size: 6, delay: 0.02 },
  { x: 42, y: -40, rot: 36, size: 7, delay: 0.05 },
  { x: -48, y: -18, rot: -45, size: 5, delay: 0.04 },
  { x: 50, y: -22, rot: 40, size: 6, delay: 0.06 },
  { x: -24, y: -32, rot: 14, size: 4, delay: 0.07 },
  { x: 26, y: -36, rot: -26, size: 5, delay: 0.04 },
  { x: 0, y: -62, rot: 18, size: 6, delay: 0.01 },
  { x: -8, y: -46, rot: -20, size: 4, delay: 0.08 },
];

/**
 * Wraps an active task card with:
 * - Smooth blur-dissolve entrance when a new task starts.
 * - Signature dissolve-and-scatter archival choreography when a task finishes
 *   and glides smoothly into the History tab.
 */
export function ArchivableTaskCard({
  project,
  isSelected,
  accentColor,
  cardBg,
  nowMs,
  onOpenChat,
  onConfirm,
  onArchived,
}: ArchivableTaskCardProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const shardsRef = useRef<HTMLDivElement>(null);
  const [dissolving, setDissolving] = useState(false);
  const archivedSentRef = useRef(false);

  // Smooth blur-dissolve entrance on mount
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { opacity: 0, y: 18, scale: 0.97, filter: 'blur(6px)' },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          filter: 'blur(0px)',
          duration: 0.44,
          ease: 'power3.out',
          clearProps: 'filter,transform',
        }
      );
    }, wrapRef);

    return () => ctx.revert();
  }, []);

  // Trigger signature dissolve-scatter exit shortly after project completes
  useEffect(() => {
    if (project.status !== 'done' || dissolving || archivedSentRef.current) return;

    const completedAt = project.completedAt ?? Date.now();
    const waitMs = Math.max(400, 3800 - (Date.now() - completedAt));

    const timer = window.setTimeout(() => {
      setDissolving(true);
    }, waitMs);

    return () => window.clearTimeout(timer);
  }, [project.status, project.completedAt, dissolving]);

  // Run the GSAP dissolve + geometric micro-shard dispersion
  useEffect(() => {
    if (!dissolving || archivedSentRef.current) return;
    const wrap = wrapRef.current;
    const card = cardRef.current;
    const shardsHost = shardsRef.current;
    if (!wrap || !card) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      archivedSentRef.current = true;
      onArchived(project.id);
      return;
    }

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        onComplete: () => {
          if (!archivedSentRef.current) {
            archivedSentRef.current = true;
            onArchived(project.id);
          }
        },
      });

      const currentHeight = wrap.offsetHeight;

      if (shardsHost) {
        const dots = Array.from(shardsHost.children);
        dots.forEach((dot, i) => {
          const v = SHARD_VECTORS[i % SHARD_VECTORS.length];
          tl.fromTo(
            dot,
            { opacity: 0, scale: 0.4, x: 0, y: 0, rotation: 0 },
            {
              opacity: 0.95,
              scale: 1,
              x: v.x * 0.45,
              y: v.y * 0.45,
              rotation: v.rot * 0.5,
              duration: 0.22,
              ease: 'power2.out',
            },
            v.delay
          ).to(
            dot,
            {
              opacity: 0,
              scale: 0.15,
              x: v.x,
              y: v.y,
              rotation: v.rot,
              duration: 0.44,
              ease: 'power2.in',
            },
            v.delay + 0.2
          );
        });
      }

      tl.to(
        card,
        {
          opacity: 0,
          y: -14,
          scale: 0.94,
          filter: 'blur(10px)',
          duration: 0.52,
          ease: 'power3.inOut',
        },
        0.04
      ).to(
        wrap,
        {
          height: 0,
          marginTop: 0,
          marginBottom: 0,
          duration: 0.28,
          ease: 'power2.inOut',
        },
        0.38
      );

      gsap.set(wrap, { height: currentHeight, overflow: 'visible' });
    }, wrapRef);

    return () => ctx.revert();
  }, [dissolving, project.id, onArchived]);

  return (
    <div ref={wrapRef} className="relative">
      {/* Subtle geometric dissolution shards emitted on archival */}
      {dissolving && (
        <div
          ref={shardsRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-visible"
        >
          {SHARD_VECTORS.map((v, idx) => (
            <span
              key={idx}
              className="absolute rounded-[2px]"
              style={{
                width: v.size,
                height: v.size,
                left: `${18 + ((idx * 17) % 64)}%`,
                top: `${26 + ((idx * 13) % 44)}%`,
                backgroundColor: idx % 2 === 0 ? '#16C784' : accentColor,
                opacity: 0,
              }}
            />
          ))}
        </div>
      )}

      <div
        ref={cardRef}
        className="card-spotlight rounded-[18px] transition-[box-shadow,transform] duration-200"
        style={
          {
            boxShadow: isSelected ? `0 0 0 1.5px ${accentColor}` : 'none',
            '--spotlight-color': `${accentColor}16`,
          } as React.CSSProperties
        }
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
          e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
        }}
      >
        <ProjectAccordion
          project={project}
          expanded={false}
          nowMs={nowMs}
          isDesktop={false}
          onToggle={() => onOpenChat(project.id)}
          onConfirm={onConfirm}
        />
        <div
          className="flex items-center justify-between px-3.5 pb-2.5 pt-1"
          style={{
            backgroundColor: cardBg,
            borderBottomLeftRadius: 18,
            borderBottomRightRadius: 18,
            marginTop: -8,
          }}
        >
          {project.status === 'done' && !dissolving ? (
            <button
              type="button"
              onClick={() => setDissolving(true)}
              className="cursor-pointer text-[11px] font-medium transition-[opacity] duration-150 hover:opacity-80"
              style={{ color: '#16C784' }}
            >
              Переносится в Историю…
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={() => onOpenChat(project.id)}
            className="cursor-pointer text-[11.5px] font-semibold hover:underline"
            style={{ color: accentColor }}
          >
            {isSelected ? 'Открыт в чате' : 'Написать в этот чат →'}
          </button>
        </div>
      </div>
    </div>
  );
}
