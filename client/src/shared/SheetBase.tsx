import { BrandMark } from './BrandMark.tsx';

export interface SheetBaseProps {
  label: string;
  note: string;
}

/** Dark cabinet plinth that closes full-screen card sheets and grounds their lower edge. */
export function SheetBase({ label, note }: SheetBaseProps) {
  return (
    <footer className="sheet-base">
      <div className="brand-lockup">
        <BrandMark />
        <span>VetQ</span>
      </div>
      <span className="sheet-base__label">{label}</span>
      <span className="sheet-base__note">{note}</span>
    </footer>
  );
}
