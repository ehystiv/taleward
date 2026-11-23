import { Container, Graphics, Text } from 'pixi.js';
import type { CanvasColors } from './colors';
import { badgeCenter, badgesOf, hpRatio, isLowHp, MAX_BADGES } from './tokenStatus';
import type { Token } from './types';

const textStyle = { fontFamily: 'IBM Plex Mono, monospace', fontWeight: '700' } as const;

/**
 * Combat marks over a token: active-turn glow, HP bar and condition badges. Graphics and Text
 * objects are created once and reused; `update` redraws only when its inputs changed.
 */
export class StatusOverlay {
  readonly container = new Container();
  private readonly glow = new Graphics();
  private readonly hpBar = new Graphics();
  private readonly badges = Array.from({ length: MAX_BADGES }, () => ({
    disc: new Graphics(),
    text: new Text({ text: '', style: { ...textStyle, fill: 0x000000 } }),
  }));
  private readonly extra = new Text({ text: '', style: textStyle });
  private key = '';

  constructor(private readonly colors: CanvasColors) {
    for (const { disc, text } of this.badges) {
      text.anchor.set(0.5);
      text.resolution = 2;
      this.container.addChild(disc, text);
    }
    this.extra.anchor.set(0.5);
    this.extra.resolution = 2;
    this.extra.style.fill = this.colors.text;
    this.container.addChild(this.glow, this.hpBar, this.extra);
  }

  update(
    token: Token,
    diameter: number,
    active: boolean,
    conditionColors: ReadonlyMap<string, number>,
  ) {
    const ratio = hpRatio(token);
    const { shown, extra } = badgesOf(token.conditions);
    const badgeColors = shown.map((b) => conditionColors.get(b.key) ?? this.colors.muted);
    const key = [
      diameter,
      active,
      ratio,
      extra,
      ...shown.map((b, i) => `${b.text}${badgeColors[i]}`),
    ].join('|');
    if (key === this.key) return;
    this.key = key;
    const r = diameter / 2;

    this.glow.clear().visible = active;
    if (active) {
      this.glow
        .circle(0, 0, r + Math.max(3, diameter * 0.06))
        .stroke({ width: Math.max(3, diameter * 0.08), color: this.colors.gold, alpha: 0.9 });
    }

    this.hpBar.clear().visible = ratio !== null;
    if (ratio !== null) {
      const w = diameter * 0.8;
      const h = Math.max(3, diameter * 0.08);
      const y = r + h;
      this.hpBar.rect(-w / 2, y, w, h).fill({ color: this.colors.inset, alpha: 0.85 });
      if (ratio > 0)
        this.hpBar
          .rect(-w / 2, y, w * ratio, h)
          .fill(isLowHp(ratio) ? this.colors.hpLow : this.colors.hpOk);
    }

    const badgeR = Math.max(5, diameter * 0.16);
    this.badges.forEach(({ disc, text }, i) => {
      const badge = shown[i];
      disc.visible = text.visible = !!badge;
      if (!badge) return;
      const c = badgeCenter(r, badgeR, i);
      disc.clear().circle(c.x, c.y, badgeR).fill(badgeColors[i]);
      text.text = badge.text;
      text.style.fontSize = badgeR * 1.2;
      text.position.set(c.x, c.y);
    });
    this.extra.visible = extra > 0;
    if (extra > 0) {
      const c = badgeCenter(r, badgeR, shown.length);
      this.extra.text = `+${extra}`;
      this.extra.style.fontSize = badgeR * 1.2;
      this.extra.position.set(c.x, c.y);
    }
  }
}
