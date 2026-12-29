# The sound of the film: the voice, the music under it, and small sounds with the pictures.
#   mix.py <folder> <voice> <music> <plan.json> <out.wav>
import json, subprocess, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, resample_poly, fftconvolve
folder, voice, music, plan, out = sys.argv[1:6]; P = json.load(open(plan)); SR = 48000; N = int(P['length'] * SR); BAR = P['bar']; rng = np.random.default_rng(7)
def band(x, a, b, kind='bandpass', order=2): return sosfilt(butter(order, [a, b] if kind == 'bandpass' else a, kind, fs=SR, output='sos'), x, axis=0)

# music: bars of the track, put together again: its calm part first, the full band with the name, and its own ending
raw = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', music, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).astype(float)
FIRST, fade, M = P['first'], int(.012 * SR), np.zeros((N + SR, 2)); at = 0
for start, bars in P['bars']:
    a, n = int((FIRST + start * BAR) * SR), int(round(bars * BAR * SR)); s = int(round(at * BAR * SR)); seg = raw[max(0, a - fade):a + n].copy()
    if s == 0: seg = seg[fade:]; seg[:int(.02 * SR)] *= np.linspace(0, 1, int(.02 * SR))[:, None]; p = 0
    else: seg[:fade] *= np.linspace(0, 1, fade)[:, None]; M[s - fade:s] *= np.linspace(1, 0, fade)[:, None]; p = s - fade
    m = min(len(seg), len(M) - p); M[p:p + m] += seg[:m]; at += bars
M = M[:N]

# voice: a little air and warmth, evened out
V = np.zeros(N)
for key, start in P['lines'].items():
    a, r = sf.read(f'{folder}/{voice}-{key}.wav'); a = resample_poly(a, SR // r, 1); i = int(start * SR); V[i:i + len(a)] += a[:N - i]
V = band(V, 75, 0, 'highpass'); V = V + .22 * band(V, 5200, 0, 'highpass') + .10 * band(V, 140, 260)
env = np.sqrt(np.maximum(1e-9, sosfilt(butter(1, 14, 'lowpass', fs=SR, output='sos'), V ** 2))); V *= np.minimum(1, (np.maximum(env, 1e-4) / .09) ** -.45)
V *= .16 / np.sqrt((V[np.abs(V) > .02] ** 2).mean())
talk = np.convolve((env > .006).astype(float)[::480], np.ones(38) / 38, 'same'); talk = np.interp(np.arange(N), np.arange(len(talk)) * 480, np.minimum(1, talk * 1.6))

# small sounds
def noise(n): return rng.standard_normal(n)
def tone(f, long, fall, bend=0): t = np.arange(int(long * SR)) / SR; return np.sin(2 * np.pi * (f * t + bend * t * t / 2)) * np.exp(-t / fall) * np.minimum(1, t / .002)
def whoosh(long=.55):
    n = int(long * SR); x, y = noise(n), np.zeros(n); k = np.linspace(0, 1, n); shape = np.sin(np.pi * k ** .8) ** 2.2
    for f, c in ((500, .25), (1100, .5), (2400, .78)): y += band(x, f * .7, f * 1.4) * np.exp(-((k - c) / .24) ** 2)
    return y * shape * .5
def rise(long=.92): n = int(long * SR); k = np.linspace(0, 1, n); t = np.arange(n) / SR; return (band(noise(n), 1500, 9000) * .35 + np.sin(2 * np.pi * (180 * t + 260 * t * t)) * .22) * k ** 2.6
def boom(): t = np.arange(int(1.1 * SR)) / SR; return np.sin(2 * np.pi * (46 * t + 34 * .06 * (1 - np.exp(-t / .06)))) * np.exp(-t / .32) * .95 + band(noise(len(t)), 300, 0, 'lowpass') * np.exp(-t / .05) * .5
def add(parts): y = np.zeros(max(int(d * SR) + len(x) for d, x in parts)); [y.__setitem__(slice(int(d * SR), int(d * SR) + len(x)), y[int(d * SR):int(d * SR) + len(x)] + x) for d, x in parts]; return y
click = add([(0, tone(2300, .03, .004) * .5), (0, band(noise(960), 1800, 7000) * np.exp(-np.arange(960) / 90) * .5), (.075, tone(1700, .02, .003) * .28)])
SOUND = dict(whoosh=lambda: whoosh(), rise=rise, boom=boom, click=lambda: click, key=lambda: band(noise(1400), 900, 5200) * np.exp(-np.arange(1400) / 130) * rng.uniform(.3, .45), pop=lambda: tone(420, .16, .035, 3600) * .42,
    wrong=lambda: add([(0, tone(233, .2, .06) * .34), (.09, tone(196, .3, .09) * .38)]), yes=lambda: add([(0, tone(1174.7, .7, .16) * .22), (.075, tone(1480, .8, .2) * .2), (.15, tone(2349.3, 1, .24) * .13)]),
    shine=lambda: add([(i * .045, tone(f, 1.4, .4) * .085) for i, f in enumerate((1174.7, 1480, 1760, 2349.3, 2960))]))
F = np.zeros((N + 2 * SR, 2))
for t, name, v in P['sounds']:
    x = SOUND[name]() * v; i = max(0, int(t * SR) - (len(x) // 2 if name == 'whoosh' else 0)); side = rng.uniform(-.25, .25) if name in ('whoosh', 'key') else 0
    F[i:i + len(x)] += np.stack([x * (1 - side), x * (1 + side)], 1)
room = noise(int(.9 * SR)) * np.exp(-np.arange(int(.9 * SR)) / (.17 * SR)); room = band(room, 500, 6500) / 26
F[:, 0] += .16 * fftconvolve(F[:, 0], room)[:len(F)]; F[:, 1] += .16 * fftconvolve(F[:, 1], room[::-1] * np.exp(-np.arange(len(room)) / (.2 * SR)))[:len(F)]
F = F[:N]

# while the browser waits for an answer, the band is heard as if from next door
if 'calm' in P:
    a, b = P['calm']; k = np.interp(np.arange(N) / SR, [a - .05, a + .25, b, b + .12], [0, 1, 1, 0])[:, None]; M = M * (1 - k) + band(M, 420, 0, 'lowpass') * 1.25 * k

# the music makes room for the voice: lower as a whole, and most where speech is
level = 10 ** ((P.get('music', -9.5) - P.get('duck', 8.5) * talk) / 20); hole = band(M, 900, 4200); M = (M - hole * .42 * talk[:, None]) * level[:, None]
mix = M + F * .5 + V[:, None] * 1.0
mix[-int(.7 * SR):] *= np.linspace(1, 0, int(.7 * SR))[:, None] ** 1.5
gain = 10 ** (P.get('gain', 0) / 20); x = mix * gain; peak = np.abs(x).max(1); W = 240; hold = np.maximum.reduceat(peak, np.arange(0, N, W)); hold = np.maximum(hold, np.maximum(np.r_[hold[1:], 0], np.r_[0, hold[:-1]])); need = np.minimum(1, .8 / np.maximum(hold, 1e-6)); g = 1.0; gs = []
for q in need: g = min(q, g + .012); gs.append(g)
x *= np.interp(np.arange(N), np.arange(len(gs)) * W + W / 2, gs)[:, None]
sf.write(out, np.clip(x, -.89, .89), SR, subtype='PCM_16')
rms = lambda s: 20 * np.log10(np.sqrt((s[talk > .5] ** 2).mean()) + 1e-9); print('while speaking: voice %.1f dB, music %.1f dB, sounds %.1f dB' % (rms(V), rms(M), rms(F * .5)))
