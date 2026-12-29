import {ThemeManifest} from '../../../share/theme/theme.manifest';
import {SNOW_CARD} from './snow-card-glass';

export interface VaultCardStyleSpec {
  readonly seam: number;
  readonly radius: number;
  readonly badgeRadius: number;
  readonly badgeSize: number;
  readonly headCenter: number;
  readonly rowsTop: number;
  readonly badge: string;
  readonly badgeInk: string;
  readonly badgeFont: string;
  readonly titleFont: string;
  readonly title: string;
  readonly label: string;
  readonly value: string;
  readonly dim: string;
  readonly star: string;
  readonly outlineInset: number;
  readonly selection: string;
  readonly check: string;
  readonly checkInk: string;
  readonly pulse: string;
  readonly marquee: string;
  readonly marqueeEdge: string;
  readonly shadow: string;
}

export function usesVaultGlassCanvas(theme: ThemeManifest): boolean {
  return theme.vaultCanvas.mode === 'snow-glass';
}

export function resolveVaultCardFaceToken(
  theme: ThemeManifest,
  token: (key: string) => string,
): string {
  return theme.vaultCanvas.mode === 'snow-glass' ? token('face') : '';
}

export function resolveVaultCardStyle(
  theme: ThemeManifest,
  token: (key: string) => string,
  fallback: VaultCardStyleSpec,
): VaultCardStyleSpec {
  if (theme.vaultCanvas.mode !== 'snow-glass') {
    return fallback;
  }
  const selection = token('selection');
  return {
    seam: 4,
    radius: theme.vaultCanvas.cardRadius ?? SNOW_CARD.radius,
    badgeRadius: 7,
    // Keep stored card bounds unchanged. Redistribute the header gap to the two edges.
    badgeSize: 20,
    headCenter: 24,
    rowsTop: 38,
    badge: token('badge'),
    badgeInk: token('badge-ink'),
    badgeFont: '500 12px -apple-system, "SF Pro Text", "PingFang SC", sans-serif',
    titleFont: '600 14px -apple-system, "SF Pro Text", "PingFang SC", sans-serif',
    title: token('title'),
    label: token('label'),
    value: token('value'),
    dim: token('label'),
    star: token('star'),
    outlineInset: -2,
    selection,
    check: `rgb(${selection})`,
    checkInk: theme.vaultCanvas.glassTone === 'dark' ? token('face') : '#fff',
    pulse: selection,
    marquee: `rgba(${selection}, .09)`,
    marqueeEdge: `rgb(${selection})`,
    shadow: 'rgba(16, 42, 80, .32)',
  };
}
