"""Packt einzelne Klänge zu wenigen MP3-Dateien und schreibt das Inhaltsverzeichnis dazu.

    blender -b --python tools/audio/pack.py -- <Ordner mit den Quellen> [Paket ...]

Blender bringt Python, numpy und den MP3-Schreiber mit, mehr braucht es nicht. Die Quellen selbst (WAV, 48 kHz) liegen nicht im Repo.
Was in welches Paket kommt, wie laut und welche Fassungen, steht in recipe.json daneben.

`loud` ist die Lautheit der lautesten 400 ms in dB (K-gewichtet wie bei LUFS), auf die jeder Klang gebracht wird, eine Zahl für
alle Fassungen oder eine Liste mit einer je Fassung. So bleibt das Verhältnis untereinander gleich, egal wie laut eine Quelle war.
Spitzen, die dabei über die Grenze kämen, werden weich gerundet.

`tone` hebt oder senkt einzelne Bereiche, etwa damit ein tiefes Brummen auch aus einem Laptop zu hören ist.

Fahrtwind und Windschatten tauschen in recipe.json mit Absicht ihre Quellen: Im Hörvergleich passte jede besser zum anderen Zweck.
"""
import json, os, sys, wave
import aud
import numpy as np

RATE = 48000
GAP = 0.08       # Stille zwischen zwei Klängen, damit keiner in den nächsten ragt
OVERLAP = 0.12   # So weit läuft eine Schleife über ihr Ende hinaus wie an ihrem Anfang weiter
CEILING = 0.89

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'src', 'audio', 'packs')


def load(path):
    with wave.open(path) as w:
        data = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float64) / 32768
        return data.reshape(-1, w.getnchannels())


def loudness(x):
    n = 1 << int(np.ceil(np.log2(len(x))))
    f = np.fft.rfftfreq(n, 1 / RATE)[:, None]
    low = (f / 38) ** 2 / np.sqrt((1 - (f / 38) ** 2) ** 2 + (f / 19) ** 2)
    shelf = 10 ** (0.2 / (1 + (1500 / np.maximum(f, 1)) ** 2))
    k = np.fft.irfft(np.fft.rfft(x, n, axis=0) * low * shelf, n, axis=0)[:len(x)] ** 2
    span = int(0.4 * RATE)
    total = np.concatenate([[0], np.cumsum(k.sum(1))])
    best = total[-1] / span if len(x) <= span else (total[span:] - total[:-span]).max() / span
    return -0.691 + 10 * np.log10(best + 1e-12)


def pitch(x, rate):
    """Höher und kürzer wie ein schneller laufendes Band. Eine Schleife bleibt dabei nahtlos."""
    n = int(round(len(x) / rate))
    at = np.arange(n) * (len(x) / n)
    return np.stack([np.interp(at, np.arange(len(x) + 1), np.append(c, c[0])) for c in x.T], axis=1)


def tone(x, points, loop):
    """Klangfarbe: Verstärkung in dB an einzelnen Frequenzen, dazwischen gleitet sie. Eine Schleife bleibt nahtlos."""
    n = len(x) if loop else 1 << int(np.ceil(np.log2(len(x) * 1.2)))
    f = np.log2(np.maximum(np.fft.rfftfreq(n, 1 / RATE), 1))
    at = sorted((float(hz), db) for hz, db in points.items())
    gain = 10 ** (np.interp(f, [np.log2(hz) for hz, _ in at], [db for _, db in at]) / 20)
    return np.fft.irfft(np.fft.rfft(x, n, axis=0) * gain[:, None], n, axis=0)[:len(x)]


def soften(x):
    """Bis zur halben Höhe unverändert, darüber biegt es sich sanft unter die Grenze."""
    knee = CEILING * 0.5
    over = np.abs(x) > knee
    y = x.copy()
    y[over] = np.sign(x[over]) * (knee + (CEILING - knee) * np.tanh((np.abs(x[over]) - knee) / (CEILING - knee)))
    return y


def tame(x, loud):
    for _ in range(4):  # Runden kostet Lautheit, darum ein paarmal nachstellen
        x = soften(x * 10 ** ((loud - loudness(x)) / 20))
    return x


def prepare(source, spec, loop, loud):
    x = load(os.path.join(SOURCES, source + '.wav'))
    if spec.get('mono') and x.shape[1] == 2:
        x = x.mean(1, keepdims=True)
    if 'pitch' in spec:
        x = pitch(x, spec['pitch'])
    if 'tone' in spec:
        x = tone(x, spec['tone'], loop)
    if not loop:
        # Stille vorn weg: Der Klang soll im selben Augenblick da sein wie das Ereignis
        loudest = np.abs(x).max()
        first = max(0, int(np.argmax(np.abs(x).max(1) > loudest * spec.get('from', 0.02))) - int(0.002 * RATE))
        x = x[first + int(spec.get('skip', 0) * RATE):]
        if 'seconds' in spec:
            x = x[:int(spec['seconds'] * RATE)]
        rise, fall = int((0.05 if 'skip' in spec else 0.002) * RATE), min(len(x) // 3, int(spec.get('fade', 0.04) * RATE))
        x = x.copy()
        x[:rise] *= np.linspace(0, 1, rise)[:, None]
        x[-fall:] *= np.linspace(1, 0, fall)[:, None] ** 2
    return tame(x, loud)


def number(v):
    return f'{v:.6f}'.rstrip('0').rstrip('.')


def pack(name, spec):
    wide = 2 if spec.get('stereo') else 1
    parts, at = [np.zeros((int(GAP * RATE), wide))], GAP
    tables = {'shots': [], 'loops': []}

    def put(x, tail=0):
        nonlocal at
        x = np.repeat(x, wide, axis=1) if x.shape[1] < wide else x[:, :wide]
        start = at
        body = np.concatenate([x, x[:tail]]) if tail else x
        parts.append(body)
        parts.append(np.zeros((int(GAP * RATE), wide)))
        at += (len(body) + int(GAP * RATE)) / RATE
        return f'[{number(start)}, {number(start + len(x) / RATE)}]'

    for shot, s in spec.get('shots', {}).items():
        louds = s['loud'] if isinstance(s['loud'], list) else [s['loud']] * len(s['of'])
        takes = [put(prepare(source, s, False, loud)) for source, loud in zip(s['of'], louds, strict=True)]
        tables['shots'].append(f"    '{shot}': [{', '.join(takes)}],")
    for loop, s in spec.get('loops', {}).items():
        tables['loops'].append(f"    '{loop}': {put(prepare(s['of'], s, True, s['loud']), int(OVERLAP * RATE))},")
    data = np.concatenate(parts).astype(np.float32)
    # Vorlauf: Stille vorn hält den ersten Klang von dem Stück fern, das manche Browser am Anfang einer MP3 stehen lassen
    path = os.path.join(OUT, name + '.mp3')
    channels = aud.CHANNELS_STEREO if wide == 2 else aud.CHANNELS_MONO
    aud.Sound.buffer(data, RATE).write(path, RATE, channels, aud.FORMAT_S16, aud.CONTAINER_MP3, aud.CODEC_MP3, spec['kbps'] * 1000)
    lines = ["import type { Pack } from '../stock';", f"import url from './{name}.mp3';", '',
             '/** Geschrieben von tools/audio/pack.py. */', f"export const {name.replace('-', '_').upper()}: Pack = {{", '  url,', '  shots: {', *tables['shots'], '  },']
    if tables['loops']:
        lines += ['  loops: {', *tables['loops'], '  },']
    with open(os.path.join(OUT, name + '.ts'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(lines + ['};', '']))
    print(f'{name}: {at:.1f} s, {os.path.getsize(path) / 1024:.0f} KB')


args = sys.argv[sys.argv.index('--') + 1:]
SOURCES = args[0]
with open(os.path.join(HERE, 'recipe.json'), encoding='utf-8') as f:
    recipe = json.load(f)
for name, spec in recipe.items():
    if len(args) == 1 or name in args[1:]:
        pack(name, spec)
