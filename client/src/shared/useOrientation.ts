import { useEffect, useState } from 'react';

export type Orientation = 'landscape' | 'portrait';

export function orientationForWidthHeight(width: number, height: number): Orientation {
  return width >= height ? 'landscape' : 'portrait';
}

function readOrientation(): Orientation {
  if (typeof window === 'undefined') return 'landscape';
  if (typeof matchMedia === 'function') {
    return matchMedia('(orientation: portrait)').matches ? 'portrait' : 'landscape';
  }
  return orientationForWidthHeight(window.innerWidth, window.innerHeight);
}

export function useOrientation(): Orientation {
  const [orientation, setOrientation] = useState<Orientation>(() => readOrientation());

  useEffect(() => {
    const update = () => setOrientation(readOrientation());
    update();
    if (typeof matchMedia === 'function') {
      const query = matchMedia('(orientation: portrait)');
      if (typeof query.addEventListener === 'function') {
        query.addEventListener('change', update);
        return () => query.removeEventListener('change', update);
      }
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return orientation;
}
