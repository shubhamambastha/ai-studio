import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';

export type Props = { title: string; name: string; role: string; accent: string };

// Same design and timings as the HyperFrames overlay (poc/hf/index.html).
const t = (f: number) => f / 30;
const ramp = (s: number, from: number, to: number, a: number, b: number, e = Easing.out(Easing.cubic)) =>
  interpolate(s, [from, to], [a, b], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: e });

export const Overlay = ({ title, name, role, accent }: Props) => {
  const s = t(useCurrentFrame());
  const titleOp = s < 0.3 || s > 3 ? 0 : s < 2.6 ? ramp(s, 0.3, 0.8, 0, 1) : ramp(s, 2.6, 2.9, 1, 0, Easing.in(Easing.quad));
  const titleY = ramp(s, 0.3, 0.8, 24, 0);
  const barScale = ramp(s, 1, 1.35, 0, 1);
  const textOp = s > 4.1 ? ramp(s, 4.1, 4.4, 1, 0, Easing.in(Easing.quad)) : ramp(s, 1.15, 1.6, 0, 1);
  const textX = ramp(s, 1.15, 1.6, -40, 0);
  const ltOp = s > 4.1 ? ramp(s, 4.1, 4.4, 1, 0, Easing.in(Easing.quad)) : 1;
  return (
    <AbsoluteFill style={{ fontFamily: '"DejaVu Sans", sans-serif' }}>
      <h1 style={{ position: 'absolute', left: 192, right: 192, top: 420, margin: 0, textAlign: 'center', color: '#fff', fontSize: 96, fontWeight: 700, textShadow: '0 4px 24px rgba(0,0,0,.6)', opacity: titleOp, transform: `translateY(${titleY}px)` }}>{title}</h1>
      <div style={{ position: 'absolute', left: 192, bottom: 150, display: 'flex', alignItems: 'stretch', opacity: ltOp }}>
        <div style={{ width: 12, background: accent, transformOrigin: 'top', transform: `scaleY(${barScale})` }} />
        <div style={{ background: 'rgba(0,0,0,.72)', padding: '18px 32px', color: '#fff', opacity: textOp, transform: `translateX(${textX}px)` }}>
          <div style={{ fontSize: 44, fontWeight: 700 }}>{name}</div>
          <div style={{ fontSize: 28, opacity: 0.85, marginTop: 4 }}>{role}</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
