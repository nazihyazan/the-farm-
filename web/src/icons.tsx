import type { CSSProperties, ReactNode } from 'react';
import {
  Bone,
  Bot,
  Carrot,
  Droplets,
  FlaskConical,
  Gauge,
  Gem,
  HeartHandshake,
  Map as MapIcon,
  Maximize2,
  Sprout,
  Trees,
  Trophy,
  Wheat,
  Zap,
} from 'lucide-react';
import type { ItemId, UnlockId } from './types';

interface GlyphProps {
  size?: number;
  className?: string;
  style?: CSSProperties;
}

function Svg({ size = 20, className, style, children }: GlyphProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

function WoodGlyph(props: GlyphProps) {
  return (
    <Svg {...props}>
      <rect x="3" y="5" width="16" height="6" rx="3" transform="rotate(-8 11 8)" fill="currentColor" fillOpacity=".18" />
      <rect x="3" y="5" width="16" height="6" rx="3" transform="rotate(-8 11 8)" />
      <ellipse cx="17.1" cy="6.9" rx="1.6" ry="2.5" transform="rotate(-8 17 7)" fill="currentColor" fillOpacity=".35" />
      <rect x="5" y="13" width="16" height="6" rx="3" transform="rotate(5 13 16)" fill="currentColor" fillOpacity=".22" />
      <rect x="5" y="13" width="16" height="6" rx="3" transform="rotate(5 13 16)" />
      <ellipse cx="6.6" cy="15.5" rx="1.6" ry="2.5" transform="rotate(5 6.6 15.5)" fill="currentColor" fillOpacity=".35" />
    </Svg>
  );
}

function PumpkinGlyph(props: GlyphProps) {
  return (
    <Svg {...props}>
      <path d="M12 6.5c.3-1.7 1.3-3 3-3.5" />
      <path d="M12 7c-2.1-1.7-6.5-.8-7.5 3.6C3.5 15.2 6.4 20 9.4 20c1 0 1.8-.4 2.6-1 .8.6 1.6 1 2.6 1 3 0 5.9-4.8 4.9-9.4C18.5 6.2 14.1 5.3 12 7Z" fill="currentColor" fillOpacity=".2" />
      <path d="M12 7c-2.1-1.7-6.5-.8-7.5 3.6C3.5 15.2 6.4 20 9.4 20c1 0 1.8-.4 2.6-1 .8.6 1.6 1 2.6 1 3 0 5.9-4.8 4.9-9.4C18.5 6.2 14.1 5.3 12 7Z" />
      <path d="M12 7.3c-1.5 2.1-1.5 9.3 0 11.7M12 7.3c1.5 2.1 1.5 9.3 0 11.7" />
    </Svg>
  );
}

function CactusGlyph(props: GlyphProps) {
  return (
    <Svg {...props}>
      <rect x="9" y="3.5" width="6" height="17" rx="3" fill="currentColor" fillOpacity=".2" />
      <rect x="9" y="3.5" width="6" height="17" rx="3" />
      <path d="M9 11H6.5a2 2 0 0 0-2 2v1.5a2 2 0 0 0 2 2H9" fill="currentColor" fillOpacity=".16" />
      <path d="M9 11H6.5a2 2 0 0 0-2 2v1.5a2 2 0 0 0 2 2H9" />
      <path d="M15 14.2h2.5a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2H15" fill="currentColor" fillOpacity=".16" />
      <path d="M15 14.2h2.5a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2H15" />
      <path d="M12 7v1.2M12 11v1.2M12 15v1.2" strokeOpacity=".55" />
    </Svg>
  );
}

function SunflowerGlyph(props: GlyphProps) {
  const petals = Array.from({ length: 10 }, (_, i) => (i * 360) / 10);
  return (
    <Svg {...props}>
      {petals.map((a) => (
        <ellipse
          key={a}
          cx="12"
          cy="5.2"
          rx="1.85"
          ry="3.1"
          transform={`rotate(${a} 12 12)`}
          fill="currentColor"
          fillOpacity=".24"
        />
      ))}
      {petals.map((a) => (
        <ellipse
          key={`s${a}`}
          cx="12"
          cy="5.2"
          rx="1.85"
          ry="3.1"
          transform={`rotate(${a} 12 12)`}
        />
      ))}
      <circle cx="12" cy="12" r="3.5" fill="currentColor" fillOpacity=".55" />
      <circle cx="12" cy="12" r="3.5" />
    </Svg>
  );
}

function WeirdGlyph(props: GlyphProps) {
  return (
    <Svg {...props}>
      <path d="M9.5 3h5M10 3v4.6l-4.7 8.2A3 3 0 0 0 8 20.5h8a3 3 0 0 0 2.7-4.7L14 7.6V3" fill="currentColor" fillOpacity=".18" />
      <path d="M10 3v4.6l-4.7 8.2A3 3 0 0 0 8 20.5h8a3 3 0 0 0 2.7-4.7L14 7.6V3" />
      <path d="M8 15.5h8" />
      <circle cx="10.4" cy="18" r=".8" fill="currentColor" stroke="none" />
      <circle cx="14" cy="12.6" r=".9" fill="currentColor" stroke="none" />
      <circle cx="13" cy="17.4" r=".5" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function ItemGlyph({ id, ...props }: GlyphProps & { id: ItemId }) {
  switch (id) {
    case 'hay':
      return <Wheat {...props} />;
    case 'wood':
      return <WoodGlyph {...props} />;
    case 'carrot':
      return <Carrot {...props} />;
    case 'pumpkin':
      return <PumpkinGlyph {...props} />;
    case 'power':
      return <Zap {...props} />;
    case 'cactus':
      return <CactusGlyph {...props} />;
    case 'gold':
      return <Gem {...props} />;
    case 'bone':
      return <Bone {...props} />;
    case 'weird_substance':
      return <WeirdGlyph {...props} />;
    case 'water':
      return <Droplets {...props} />;
    case 'fertilizer':
      return <FlaskConical {...props} />;
  }
}

export function TechGlyph({ icon, ...props }: GlyphProps & { icon: string }) {
  switch (icon) {
    case 'sprout':
      return <Sprout {...props} />;
    case 'maximize':
      return <Maximize2 {...props} />;
    case 'gauge':
      return <Gauge {...props} />;
    case 'wheat':
      return <Wheat {...props} />;
    case 'trees':
      return <Trees {...props} />;
    case 'carrot':
      return <Carrot {...props} />;
    case 'droplets':
      return <Droplets {...props} />;
    case 'flask':
      return <FlaskConical {...props} />;
    case 'pumpkin':
      return <PumpkinGlyph {...props} />;
    case 'sun':
      return <SunflowerGlyph {...props} />;
    case 'bot':
      return <Bot {...props} />;
    case 'flower':
      return <CactusGlyph {...props} />;
    case 'heart-handshake':
      return <HeartHandshake {...props} />;
    case 'map':
      return <MapIcon {...props} />;
    case 'bone':
      return <Bone {...props} />;
    case 'trophy':
      return <Trophy {...props} />;
    default:
      return <Sprout {...props} />;
  }
}

export function BrandMark({ size = 42 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="brand-bg" x1="8" y1="4" x2="42" y2="46" gradientUnits="userSpaceOnUse">
          <stop stopColor="#f3a260" />
          <stop offset="1" stopColor="#b95c2c" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="46" height="46" rx="14" fill="url(#brand-bg)" />
      <rect x="1" y="1" width="46" height="46" rx="14" stroke="#ffd7ae" strokeOpacity=".55" strokeWidth="1.4" />
      <path d="M24 38V18" stroke="#15241d" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M24 31c-5.2-.4-8.3-2.9-9.2-7.3 4.8-.3 8 1.9 9.2 7.3Z" fill="#15241d" />
      <path d="M24 27c4.9-.4 7.8-2.7 8.7-6.9-4.5-.3-7.6 1.8-8.7 6.9Z" fill="#15241d" />
      <path d="M24 22c-4.2-.3-6.8-2.4-7.6-6 4-.3 6.6 1.5 7.6 6Z" fill="#15241d" />
      <path d="M24 19.5c3.7-.3 5.9-2.1 6.6-5.3-3.4-.2-5.8 1.4-6.6 5.3Z" fill="#15241d" />
      <circle cx="17.4" cy="36.4" r="1.7" fill="#fde6c8" />
      <path d="M17.4 36.4h7.9" stroke="#fde6c8" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M33.8 36.4h-2.3" stroke="#fde6c8" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="34.8" cy="36.4" r="1.7" fill="#15241d" stroke="#fde6c8" strokeWidth="1.2" />
    </svg>
  );
}
