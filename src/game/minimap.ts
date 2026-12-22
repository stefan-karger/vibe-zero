import type { Track } from '../track/track';

const SVG = 'http://www.w3.org/2000/svg';

/**
 * Grundriss der Strecke. Die Linie wird einmal gezeichnet, danach bewegt sich nur noch die Marke
 * per transform. So bleibt das Neuzeichnen beim Compositor.
 */
export class Minimap {
  private readonly marker: HTMLElement;
  private readonly x0: number;
  private readonly z0: number;
  private readonly scale: number;
  private last = '';

  constructor(root: HTMLElement, track: Track, samples = 260) {
    const xs: number[] = [];
    const zs: number[] = [];
    for (let i = 0; i < samples; i++) {
      const p = track.frameAt((i / samples) * track.length).pos;
      xs.push(p.x);
      zs.push(p.z);
    }
    const minX = Math.min(...xs);
    const minZ = Math.min(...zs);
    const w = Math.max(...xs) - minX;
    const h = Math.max(...zs) - minZ;
    const margin = 6;
    this.scale = (100 - 2 * margin) / Math.max(w, h);
    this.x0 = minX - margin / this.scale;
    this.z0 = minZ - margin / this.scale;
    const width = w * this.scale + 2 * margin;
    const height = h * this.scale + 2 * margin;

    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', `0 0 ${width.toFixed(1)} ${height.toFixed(1)}`);
    const line = xs.map((x, i) => `${i ? 'L' : 'M'}${((x - this.x0) * this.scale).toFixed(1)} ${((zs[i]! - this.z0) * this.scale).toFixed(1)}`).join('') + 'Z';
    const path = (cls: string, d: string) => {
      const e = document.createElementNS(SVG, 'path');
      e.setAttribute('class', cls);
      e.setAttribute('d', d);
      svg.append(e);
    };
    path('casing', line);
    path('road', line);
    // Ziellinie quer zur Fahrbahn
    const f = track.frameAt(0);
    const cx = (f.pos.x - this.x0) * this.scale;
    const cy = (f.pos.z - this.z0) * this.scale;
    path('finish', `M${(cx - f.right.x * 3.4).toFixed(1)} ${(cy - f.right.z * 3.4).toFixed(1)}L${(cx + f.right.x * 3.4).toFixed(1)} ${(cy + f.right.z * 3.4).toFixed(1)}`);

    // Die Marke liegt auf einer Fläche so groß wie die Karte, deshalb gelten Prozentwerte für die Karte
    const box = document.createElement('div');
    box.className = 'plan';
    box.style.aspectRatio = `${width} / ${height}`;
    box.style[width > height ? 'width' : 'height'] = '100%';
    this.marker = document.createElement('i');
    box.append(svg, this.marker);
    root.append(box);
    this.width = width;
    this.height = height;
  }

  private readonly width: number;
  private readonly height: number;

  update(x: number, z: number): void {
    const px = ((x - this.x0) * this.scale * 100) / this.width;
    const py = ((z - this.z0) * this.scale * 100) / this.height;
    const t = `translate(${px.toFixed(1)}%, ${py.toFixed(1)}%)`;
    if (t === this.last) return;
    this.last = t;
    this.marker.style.transform = t;
  }
}
