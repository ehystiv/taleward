import { useLingui } from '@lingui/react/macro';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  Minus,
  Snowflake,
  Sun,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import type { WeatherKind } from '../../bindings';

export interface WeatherOption {
  kind: WeatherKind;
  label: string;
  icon: LucideIcon;
}

/** The weather presets in display order, with translated labels. */
export function useWeatherOptions() {
  const { t } = useLingui();
  const byKindMap: Record<WeatherKind, WeatherOption> = {
    none: { kind: 'none', label: t`None`, icon: Minus },
    clear: { kind: 'clear', label: t`Clear`, icon: Sun },
    cloudy: { kind: 'cloudy', label: t`Cloudy`, icon: Cloud },
    rain: { kind: 'rain', label: t`Rain`, icon: CloudRain },
    storm: { kind: 'storm', label: t`Storm`, icon: CloudLightning },
    fog: { kind: 'fog', label: t`Fog`, icon: CloudFog },
    snow: { kind: 'snow', label: t`Snow`, icon: Snowflake },
    wind: { kind: 'wind', label: t`Wind`, icon: Wind },
  };
  const options = Object.values(byKindMap);
  const byKind = (kind: WeatherKind) => byKindMap[kind];
  return { options, byKind };
}
