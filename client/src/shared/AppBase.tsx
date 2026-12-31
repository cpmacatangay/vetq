import { BrandMark } from './BrandMark.tsx';

export interface AppBaseProps {
  status: string;
  offline?: boolean;
  stats?: string[];
}

export function AppBase({ status, offline = false, stats }: AppBaseProps) {
  return (
    <footer className="app-base">
      <div className="brand-lockup">
        <BrandMark />
        <span>VetQ</span>
      </div>
      <span className="app-base__status">{offline ? 'Offline' : status}</span>
      {stats && stats.length > 0 && (
        <p className="app-base__stats">
          {stats.map((stat) => (
            <span key={stat}>{stat}</span>
          ))}
        </p>
      )}
    </footer>
  );
}
