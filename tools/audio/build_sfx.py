"""Fabrica los efectos de public/audio/hq a partir de grabaciones CC0 (ver CREDITS.md).

Uso: python tools/audio/build_sfx.py <carpeta_fuentes> <carpeta_salida> [--guns pistola=A,...] [--all-guns] [--only prefijo]
La carpeta de fuentes tiene un subdirectorio por descarga: ffsl, combat, bang, rain, relsg, rel1, rel2, wind.
Requiere ffmpeg, numpy. Cada disparo = toma cercana sin rebotes + cuerpo de ruido corto + golpe grave.
Los bucles son periódicos y llevan un margen extra a cada lado: el juego repite una ventana de duración
exacta, así no se oye el silencio que el MP3 añade al principio y al final.
"""
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

SR = 44100
PAD = 0.2  # s de margen de los bucles (audio.json → loops)
rng = np.random.default_rng(7)
_cache = {}

# arma → opción → (toma cercana, golpes [s], toma media y su golpe [s] (ya no se usan: traen rebotes), tono, grave [Hz], fuerza del grave, duración [s])
L = "Prepared SFX Library/"
GUNS = {
    "pistola": {
        "A": (L + "1911/A_42P.wav", [0.94, 5.0], L + "1911/A_34P.wav", 1.54, 1.0, 95, 0.55, 0.55),
        "B": (L + "Walther PPQ/X_39P.wav", [1.4, 6.44, 10.66], L + "Walther PPQ/X_31P.wav", 1.08, 0.95, 105, 0.6, 0.5),
        "C": (L + "Bersa/F_47P.wav", [0.33, 4.4], L + "Bersa/F_41P.wav", 0.43, 0.9, 100, 0.6, 0.5),
    },
    "escopeta": {
        "A": (L + "Nova/O_21P.wav", [0.43, 3.46], L + "Nova/O_17P.wav", 0.69, 0.92, 62, 0.95, 0.95),
        "B": (L + "Mossberg/N_30P.wav", [1.69, 4.96], L + "Mossberg/N_26P.wav", 0.78, 0.95, 58, 0.9, 0.95),
        "C": (L + "Model 12/K_22P.wav", [0.84, 7.44], L + "Model 12/K_17P.wav", 0.9, 0.88, 55, 1.0, 1.0),
    },
    "subfusil": {
        "A": (L + "Carl Gustav M45/G_31P.wav", [0.31, 3.5, 6.72], L + "Carl Gustav M45/G_20P.wav", 0.34, 1.0, 115, 0.5, 0.3),
        "B": (L + "PPSh/P_30P.wav", [0.96, 4.38, 8.24, 11.42, 15.09], L + "PPSh/P_22P.wav", 1.14, 0.95, 120, 0.5, 0.28),
        "C": (L + "Ruger Mark III/R_35P.wav", [0.48, 4.48], L + "Ruger Mark III/R_30P.wav", 0.45, 0.85, 130, 0.6, 0.28),
    },
    "fusil": {
        "A": (L + "AR-15/D_32P.wav", [0.7, 5.64], L + "AR-15/D_24P.wav", 0.54, 1.0, 85, 0.7, 0.5),
        "B": (L + "AK-47/C_28P.wav", [0.61, 3.25, 6.02, 9.15], L + "AK-47/C_31P.wav", 0.35, 0.97, 78, 0.75, 0.5),
        "C": (L + "SKS/U_14P.wav", [3.57, 6.75, 10.21, 13.29, 16.77], L + "SKS/U_19P.wav", 2.61, 0.95, 80, 0.75, 0.5),
    },
    "francotirador": {
        "A": (L + "Tikka/W_29P.wav", [0.57, 5.66], L + "Tikka/W_24P.wav", 0.75, 0.95, 52, 0.7, 1.5),
        "B": (L + "Mosin Nagant/M_21P.wav", [1.03, 5.01, 9.15, 14.13], L + "Mosin Nagant/M_26P.wav", 1.13, 0.9, 50, 0.9, 1.5),
        "C": (L + "Arisaka/E_25P.wav", [0.52, 4.03], L + "Arisaka/E_18P.wav", 0.38, 0.88, 50, 0.8, 1.5),
    },
    "torreta": {
        "A": (L + "Savage 10 .300 Blackout/T_27P.wav", [0.95, 4.96], L + "Savage 10 .300 Blackout/T_17P.wav", 0.86, 1.15, 140, 0.45, 0.2),
    },
}


# ---------------------------------------------------------------------- utilidades
def load(path):
    path = str(path)
    if path not in _cache:
        r = subprocess.run(["ffmpeg", "-i", path, "-vn", "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"],
                           stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        x = np.frombuffer(r.stdout, np.int16).astype(np.float64) / 32768
        if not len(x):
            raise RuntimeError(f"no se pudo leer {path}")
        _cache[path] = x
    return _cache[path]


def cut(x, t, dur):
    a = max(0, int(t * SR))
    y = x[a:a + int(dur * SR)]
    return np.pad(y, (0, max(0, int(dur * SR) - len(y))))


def at_hit(x, t, dur, pre=0.0015):
    """Recorta desde el golpe más fuerte cercano a t (precisión de muestra)."""
    a = max(0, int((t - 0.03) * SR))
    w = np.abs(x[a:a + int(0.12 * SR)])
    i = a + int(np.argmax(w > 0.25 * w.max()))
    return cut(x, i / SR - pre, dur)


def pitch(x, k):
    """k > 1 más agudo (y más corto)."""
    n = int(len(x) / k)
    return np.interp(np.arange(n) * k, np.arange(len(x)), x)


def eq(x, points):
    """Ecualizador por FFT: [(Hz, dB), ...] interpolado en escala logarítmica."""
    n = len(x)
    f = np.fft.rfftfreq(n * 2, 1 / SR)
    g = np.interp(np.log10(np.maximum(f, 1)), [np.log10(p[0]) for p in points], [p[1] for p in points])
    return np.fft.irfft(np.fft.rfft(x, n * 2) * 10 ** (g / 20), n * 2)[:n]


def eq_loop(x, points):
    """Igual, pero circular (conserva el bucle)."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    g = np.interp(np.log10(np.maximum(f, 1)), [np.log10(p[0]) for p in points], [p[1] for p in points])
    return np.fft.irfft(np.fft.rfft(x) * 10 ** (g / 20), len(x))


def norm(x, peak=0.95):
    return x * peak / max(1e-9, np.abs(x).max())


def sat(x, d):
    return np.tanh(x * d) / np.tanh(d)


def fade(x, hold, end=1e-3):
    """Mantiene `hold` s y cae exponencialmente hasta el final."""
    t = np.arange(len(x)) / SR
    T = len(x) / SR
    e = np.where(t < hold, 1, np.exp(np.log(end) * np.clip((t - hold) / max(1e-3, T - hold), 0, 1)))
    e[-64:] *= np.linspace(1, 0, 64)
    return x * e


def thump(dur, f0, f1, decay):
    t = np.arange(int(dur * SR)) / SR
    f = f1 + (f0 - f1) * np.exp(-t * 28)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / decay) * np.minimum(1, t * 900)


def body(x, low, high, split=200, har_k=0.35, low_max=5):
    """Reparte la energía para que el golpe se oiga también en un altavoz de móvil (que no da graves):
    `low` por debajo de `split` Hz, `high` por encima de 2 kHz (chasquido) y el resto en medios, donde
    además se añaden armónicos del grave. Corrección máxima de 14 dB hacia arriba."""
    n = len(x)
    X, f = np.fft.rfft(x, n * 2), np.fft.rfftfreq(n * 2, 1 / SR)
    wl, wh = 1 / (1 + (f / split) ** 6), 1 / (1 + (2000 / np.maximum(f, 1)) ** 4)
    inv = lambda w: np.fft.irfft(X * w, n * 2)[:n]
    lo, hi, mi = inv(wl * (f > 38)), inv(wh), inv((1 - wl) * (1 - wh))
    har = eq(np.tanh(norm(lo) * 4), [(20, -40), (150, -12), (260, 0), (700, 0), (1600, -14), (5000, -40)])
    mi = mi + har * np.abs(mi).max() * har_k
    e = lambda v: max(1e-12, (v ** 2).sum())
    m = e(mi) / max(0.05, 1 - low - high)
    g = lambda v, share: min(5, np.sqrt(share * m / e(v)))
    return mi + lo * min(low_max, g(lo, low)) + hi * g(hi, high)


def mix(dur, *layers):
    """layers: (señal, volumen, retraso s)."""
    out = np.zeros(int(dur * SR))
    for x, v, d in layers:
        a = int(d * SR)
        n = min(len(x), len(out) - a)
        if n > 0:
            out[a:a + n] += x[:n] * v
    return out


def noise(dur):
    return rng.standard_normal(int(dur * SR))


# ---------------------------------------------------------------------- sonidos
def rebound(x):
    """Cuánto vuelve a subir el disparo (dB) después de caer: un rebote audible da 5 dB o más."""
    h = int(0.02 * SR)
    e = 10 * np.log10((x[:len(x) // h * h].reshape(-1, h) ** 2).mean(1) / 1 + 1e-9)
    e = e[e > e.max() - 45]
    return max(0.0, float((e - np.minimum.accumulate(e)).max()))


def gun(src, spec):
    """Disparo limpio: solo la toma cercana, cortada antes del primer rebote del campo de tiro (que llega a
    los 80-140 ms), con un cuerpo de ruido que se apaga sin repeticiones. Nada de colas grabadas lejos."""
    near, hits, _mid, _mt, k, low, lv, dur = spec
    xn = load(src / "ffsl" / near)
    out = []
    for h in hits[:4]:
        dry = norm(pitch(at_hit(xn, h, 0.085 * k), k))
        # Cierre rápido y continuo a partir de los 25 ms.
        t = np.arange(len(dry)) / SR
        dry = dry * np.exp(-np.maximum(0, t - 0.025) / 0.016)
        dry[-200:] *= np.linspace(1, 0, 200)
        n = eq(np.pad(dry, (0, int(dur * SR) - len(dry))), [(20, -12), (60, 2), (150, 3), (400, -1), (1200, 0), (3500, 4), (9000, 3), (16000, -3)])
        tb = np.arange(int(dur * SR)) / SR
        air = norm(eq(noise(dur), [(20, -30), (150, -4), (350, 0), (1200, -3), (4000, -12), (10000, -26)])) * np.exp(-tb / (dur * 0.13)) * np.minimum(1, tb * 250)
        x = mix(dur, (norm(n), 1, 0), (air, 0.2, 0), (thump(min(dur, 0.16), low * 1.5, low, 0.012 + 1.4 / low), lv * 0.6, 0.001))
        y = norm(fade(sat(norm(body(x, 0.22, 0.24, har_k=0.08, low_max=1.6)), 1.5), 0.03))
        assert rebound(y) < 3, f"{near} @{h}: rebote de {rebound(y):.1f} dB"
        out.append(y)
    return out


def combat(src, name):
    m = sorted((src / "combat").rglob(name + "*.wav"))
    if not m:
        raise RuntimeError("falta " + name)
    return load(m[0])


def explosions(src):
    out = []
    for i, (can, cr) in enumerate([("cannon_01", "explosion_crunch_004"), ("cannon_02", "explosion_crunch_003"), ("bang_03", "explosion_crunch_001"), ("cannon_01", "explosion_crunch_002")]):
        c, r = norm(load(src / "bang" / f"{can}.ogg")), norm(combat(src, cr))
        low = norm(combat(src, "low_frequency_explosion_000"))
        k = [0.8, 0.86, 0.75, 0.92][i]
        debris = eq(norm(pitch(combat(src, "Break_01" if i % 2 else "Break_02"), 0.8)), [(20, -20), (400, -6), (2500, 0), (9000, -8)])
        x = mix(2.1, (pitch(c, k), 1, 0), (pitch(r, k), 0.75, 0.01), (pitch(low, k), 0.8, 0), (thump(1.2, 95, 30, 0.33), 1.0, 0), (debris, 0.22, 0.22 + 0.05 * i))
        out.append(norm(fade(sat(norm(body(x, 0.38, 0.12)), 2.8), 0.35)))
    return out


def thunders(src):
    out = []
    for i in range(3):
        n = 5 * SR
        t = np.arange(n) / SR
        rum = eq(noise(5), [(20, 0), (60, 6), (140, 0), (400, -22), (2000, -50)])
        lfo = np.interp(t, np.linspace(0, 5, 24), rng.uniform(0.25, 1, 24) ** 1.6)
        rum = norm(rum * lfo) * np.exp(-t / 1.7) * np.minimum(1, t * 14)
        crack = eq(norm(pitch(load(src / "bang" / (["bang_01", "bang_06", "cannon_04"][i] + ".ogg")), 0.5)), [(20, 0), (300, 0), (2500, -6), (9000, -20)])
        low = pitch(norm(combat(src, "low_frequency_explosion_000")), 0.5 + 0.08 * i)
        out.append(norm(fade(sat(norm(body(mix(5, (crack, 0.7 - 0.2 * i, 0), (rum, 0.9, 0.05), (low, 0.7, 0.03)), 0.5, 0.05, 130)), 1.8), 1.5)))
    return out


def reloads(src):
    a, g, s = load(src / "rel2/assaultriflereload1.wav"), load(src / "rel1/gunreload1.wav"), load(src / "relsg/ShotgunSounds/Subsequent Shells.mp3")
    cock = load(src / "rel3/shotguncock.wav")
    soft = [(20, -20), (150, 0), (900, 3), (3000, 0), (8000, -6), (16000, -16)]
    f = lambda x, t, d, k=1.0: norm(fade(eq(pitch(cut(x, t, d), k), soft), d * 0.5))
    return {
        "rel_mag_out": [f(g, 0.07, 0.30)], "rel_mag_in": [f(a, 1.0, 0.13)], "rel_bolt": [f(a, 1.15, 0.34)],
        "rel_slide": [f(g, 1.22, 0.33)], "rel_pump": [f(cock, 0.03, 0.42)], "rel_bolt_heavy": [f(cock, 0.03, 0.42, 0.8)],
        "rel_shell": [norm(mix(0.4, (eq(f(s, 0.66, 0.38, k), [(20, 0), (2000, 0), (5000, -14), (12000, -30)]), 1, 0), (f(a, 1.0, 0.13, 0.8 * k), 0.5, 0.03))) for k in (0.85, 0.79, 0.9)],
    }


def hits(src):
    r = {}
    r["flesh"] = [norm(fade(eq(norm(combat(src, f"impact_punch_medium_00{i}")), [(20, -6), (120, 4), (500, 0), (3000, -4), (10000, -16)])[:int(0.2 * SR)], 0.04)) for i in range(5)]
    r["blow"] = [norm(fade(body(mix(0.4, (norm(combat(src, f"impact_punch_heavy_00{i}")), 1, 0), (thump(0.25, 150, 62, 0.06), 0.4, 0)), 0.35, 0.1), 0.12)) for i in range(5)]
    r["crash"] = [norm(fade(sat(norm(body(mix(1.0, (norm(combat(src, b)), 1, 0), (norm(pitch(combat(src, c), k)), 0.5, 0.02), (thump(0.4, 110, 48, 0.1), 0.6, 0)), 0.3, 0.2)), 1.6), 0.4)) for b, c, k in [("Break_01", "BlastImpact_01", 0.8), ("Break_02", "BlastImpact_02", 0.8), ("Break_01", "BlastImpact_03", 0.7)]]
    low = norm(combat(src, "low_frequency_explosion_001"))
    r["stomp"] = [norm(fade(body(mix(0.5, (pitch(low, 0.75 + 0.1 * i), 0.7, 0), (thump(0.45, 80, 38, 0.09), 1, 0), (eq(norm(combat(src, f"impact_punch_heavy_00{i}")), [(20, 0), (900, -4), (4000, -20)]), 0.5, 0)), 0.45, 0.03, 160), 0.1)) for i in range(3)]
    r["taser"] = [norm(fade(cut(norm(combat(src, n)), 0, 0.6), 0.2)) for n in ("ElectroZap", "HeavyZap")]
    r["blackout"] = [norm(fade(body(mix(1.8, (norm(combat(src, "ElectricExplosion")), 1, 0), (pitch(norm(combat(src, "explosion_crunch_001")), 0.7), 0.5, 0.03)), 0.35, 0.2), 0.8))]
    return r


def zombies(audio):
    """Muertes: el gemido se desinfla (el tono cae) y acaba antes de tocar el suelo."""
    out = []
    for i, n in enumerate((3, 9, 16, 5, 18)):
        x = norm(load(audio / f"zombie_{n:02d}.ogg"))
        k = np.linspace(1.12, 0.62, int(0.85 * SR))
        p = np.cumsum(k)
        y = np.interp(np.minimum(p, len(x) - 1), np.arange(len(x)), x)
        out.append(norm(fade(y, 0.35)))
    fall = [norm(fade(body(mix(0.4, (thump(0.35, 95, 44, 0.07), 1, 0), (eq(noise(0.35), [(20, -6), (300, 0), (1200, -12), (5000, -34)]) * 0.12 * np.exp(-np.arange(int(0.35 * SR)) / SR / 0.05), 1, 0.012 + 0.02 * i), (thump(0.2, 80, 50, 0.04), 0.5, 0.1 + 0.03 * i)), 0.45, 0.02, 160), 0.06)) for i in range(3)]
    return {"zdeath": out, "fall": fall}


# ---------------------------------------------------------------------- armas de energía
# opción → (grabación, segundo en que dispara: antes va la carga, que aquí sobra; tono)
LASERS = {"A": ("Laser Pistol 1", 0.11, 1.0), "B": ("Laser Rifle 3", 0.45, 1.0), "C": ("Laser Rifle 5", 0.46, 1.05)}
# opción → (nota del zumbido [Hz], brillo 0..1, chisporroteo 0..1)
SABERS = {"A": (110, 0.35, 0.0), "B": (165, 0.75, 0.0), "C": (98, 0.5, 1.0)}


def laser(src, o):
    name, t0, k = LASERS[o]
    x = combat(src, name + "_")
    a = int((t0 - 0.06) * SR)
    w = np.abs(x[a:a + int(0.16 * SR)])
    t = (a + int(np.argmax(w > 0.5 * w.max()))) / SR - 0.004
    out = []
    for q in (1, 0.95, 1.06):
        y = norm(pitch(cut(x, t, 0.42 * k * q), k * q))
        y = mix(0.36, (y, 1, 0), (eq(noise(0.03), [(20, -40), (1500, -8), (4000, 0), (12000, -4)]) * np.exp(-np.arange(int(0.03 * SR)) / SR / 0.005), 0.12, 0))
        out.append(norm(fade(sat(norm(body(y, 0.22, 0.26, har_k=0.05, low_max=2)), 1.4), 0.07)))
    return out


def laser_fx():
    """Sobrecalentado (válvula de vapor y bajón), listo otra vez (carga que sube) y gatillo bloqueado."""
    T = lambda d: np.arange(int(d * SR)) / SR
    t = T(1.1)
    steam = norm(eq(noise(1.1), [(20, -60), (900, -14), (3500, 0), (9000, -2), (15000, -12)])) * np.minimum(1, t * 60) * np.exp(-t / 0.33)
    f = 90 + 620 * np.exp(-t * 4.5)
    down = np.tanh(2.2 * np.sin(2 * np.pi * np.cumsum(f) / SR)) * np.exp(-t / 0.4)
    over = norm(fade(mix(1.1, (steam, 0.8, 0.03), (eq(down, [(20, 0), (1500, 0), (5000, -20)]), 0.5, 0)), 0.4))
    t = T(0.55)
    f = 300 + 900 * (t / 0.55) ** 1.6
    up = np.sin(2 * np.pi * np.cumsum(f) / SR + 0.8 * np.sin(2 * np.pi * np.cumsum(f * 2) / SR)) * (t / 0.55) ** 1.2 * np.minimum(1, (0.55 - t) * 40)
    bell = sum(a * np.sin(2 * np.pi * h * T(0.4)) for h, a in ((1318, 1), (1976, 0.6), (2637, 0.3))) * np.exp(-T(0.4) / 0.1)
    ready = norm(mix(0.9, (up, 0.5, 0), (bell, 0.5, 0.5)))
    t = T(0.16)
    buzz = eq(np.tanh(3 * np.sin(2 * np.pi * 420 * t)) * (np.sin(2 * np.pi * 27 * t) > -0.2), [(20, -30), (300, 0), (1800, 0), (6000, -18)])
    lock = norm(fade(norm(buzz) * 0.6 + norm(eq(noise(0.16), [(20, -40), (1200, 0), (5000, -10)])) * np.exp(-t / 0.012), 0.05))
    return {"laser_over": [over], "laser_ready": [ready], "laser_lock": [lock]}


def blade(f, o, seed=1):
    """Hoja de energía a la frecuencia instantánea `f` (Hz por muestra): dos osciladores ricos casi
    afinados que baten entre sí, con un cuerpo medio (300-900 Hz) que sí se oye en un móvil."""
    f0, bright, _ = SABERS[o]
    x = np.zeros(len(f))
    g = np.random.default_rng(seed)
    for det in (1, 1.0091, 0.4977):
        ph = 2 * np.pi * np.cumsum(f * det) / SR
        for h in range(1, 26):
            fh = f0 * det * h
            if fh > 6500:
                break
            form = 1 + 2.4 * np.exp(-((fh - 520) / 260) ** 2) + 1.6 * bright * np.exp(-((fh - 1900) / 700) ** 2)
            x += np.sin(ph * h + g.uniform(0, 6.28)) * form / h ** (1.25 - 0.45 * bright)
    return x


def crackle(dur, rate, seed=3):
    g = np.random.default_rng(seed)
    x = np.zeros(int(dur * SR))
    for _ in range(int(dur * rate)):
        a, m = g.integers(0, len(x)), g.integers(60, 420)
        b = g.standard_normal(m) * np.exp(-np.arange(m) / (m / 5)) * g.uniform(0.2, 1)
        x[a:a + m] += b[:len(x) - a]
    return eq(x, [(20, -40), (900, -10), (3000, 0), (11000, -3)])


def saber(src, o):
    f0, bright, spit = SABERS[o]
    n = lambda d: int(d * SR)
    T = lambda d: np.arange(n(d)) / SR
    r = {}
    # Barridos: la hoja pasa por delante (tono y volumen suben y caen) y corta el aire.
    r["saber_swing"] = []
    for q, (d, up, c) in enumerate(((0.42, 0.62, 0.38), (0.36, 0.8, 0.42), (0.48, 0.5, 0.34), (0.40, 0.7, 0.5))):
        t = T(d)
        b = np.exp(-((t / d - c) / 0.2) ** 2)
        f = f0 * (1 + up * b - 0.14 * np.clip((t / d - c) * 2, 0, 1))
        air = norm(eq(noise(d), [(20, -40), (350, -6), (1100, 0), (2600, -6), (9000, -18)])) * b ** 1.4
        y = mix(d, (norm(blade(f, o, q)) * (0.18 + b), 1, 0), (air, 0.4, 0), (crackle(d, 90, q), 0.35 * spit, 0))
        r["saber_swing"].append(norm(fade(sat(norm(y), 1.5) * np.minimum(1, t * 70), d * 0.7, 0.02)))
    # Encendido: chasquido, descarga y la hoja que sube hasta su nota.
    d = 0.85
    t = T(d)
    f = f0 * (0.35 + 0.65 * (1 - np.exp(-t * 13)) + 0.35 * np.exp(-((t - 0.13) / 0.06) ** 2))
    rush = norm(eq(noise(d), [(20, -40), (500, -8), (2200, 0), (8000, -6)])) * np.minimum(1, t * 25) * np.exp(-np.maximum(0, t - 0.1) / 0.09)
    zap = norm(combat(src, "EnergyZap"))
    r["saber_on"] = [norm(fade(sat(norm(mix(d, (norm(blade(f, o)) * np.minimum(1, t * 14), 1, 0.02), (rush, 0.75, 0), (zap, 0.4, 0), (crackle(d, 60) * np.exp(-t / 0.2), 0.4, 0))), 1.5), 0.45, 0.03))]
    d = 0.6
    t = T(d)
    f = f0 * (1.15 * np.exp(-t * 3.2) + 0.12)
    r["saber_off"] = [norm(fade(mix(d, (norm(blade(f, o)) * np.clip(1 - t / d, 0, 1) ** 1.3, 1, 0), (norm(eq(noise(d), [(20, -40), (700, 0), (4000, -10)])) * np.exp(-t / 0.12), 0.3, 0)), 0.2))]
    # Impacto: descarga eléctrica sobre un golpe seco, con la hoja frenándose.
    r["saber_hit"] = []
    for q in range(3):
        d = 0.42
        t = T(d)
        f = f0 * (1.5 - 0.6 * np.minimum(1, t * 9)) * (1 + 0.05 * np.sin(2 * np.pi * 47 * t))
        burst = norm(eq(noise(d), [(20, -40), (700, -4), (2400, 0), (7000, -3)])) * np.exp(-t / 0.045) * (0.6 + 0.4 * np.sign(np.sin(2 * np.pi * (95 + 9 * q) * t)))
        y = mix(d, (norm(blade(f, o, 9 + q)) * np.exp(-t / 0.13), 0.8, 0), (burst, 0.85, 0), (crackle(d, 150, 20 + q) * np.exp(-t / 0.15), 0.6, 0), (norm(combat(src, f"impact_punch_heavy_00{q}")), 0.5, 0))
        r["saber_hit"].append(norm(fade(sat(norm(body(y, 0.25, 0.25)), 1.8), 0.08)))
    # Desvío: latigazo agudo que rebota.
    d = 0.4
    t = T(d)
    f = 420 + 2300 * np.exp(-t * 16)
    r["saber_deflect"] = [norm(fade(sat(norm(mix(d, (np.sin(2 * np.pi * np.cumsum(f * k) / SR + 1.4 * np.sin(2 * np.pi * np.cumsum(f * k * 1.5) / SR)) * np.exp(-t / 0.09), 0.8, 0), (norm(blade(np.full(len(t), f0 * 1.3), o)) * np.exp(-t / 0.12), 0.5, 0), (crackle(d, 120, 31 + int(k * 9)) * np.exp(-t / 0.1), 0.5, 0))), 1.4), 0.06)) for k in (1, 1.12)]
    # Zumbido en bucle de 4 s: todas las frecuencias se ajustan a múltiplos de 0,25 Hz para que cierre.
    L = 4.0
    m = n(L)
    t = np.arange(m) / SR
    g = np.random.default_rng(5)
    hum = np.zeros(m)
    for det in (1, 1.0091, 0.4977):
        for h in range(1, 26):
            fh = round(f0 * det * h / 0.25) * 0.25
            if fh > 6500:
                break
            form = 1 + 2.4 * np.exp(-((fh - 520) / 260) ** 2) + 1.6 * bright * np.exp(-((fh - 1900) / 700) ** 2)
            hum += np.sin(2 * np.pi * fh * t + g.uniform(0, 6.28)) * form / h ** (1.35 - 0.45 * bright)
    hum = norm(hum) * (1 + 0.08 * np.sin(2 * np.pi * 0.5 * t) + 0.05 * np.sin(2 * np.pi * 6.25 * t))
    if spit:
        hum = hum + crackle(L, 14, 40) * 0.5
    p = n(PAD)
    hum = norm(hum, 0.8)
    r["amb_saber"] = [np.concatenate([hum[-p:], hum, hum[:p]])]
    return r


# ---------------------------------------------------------------------- bucles
def wrap_add(out, x, a):
    idx = (a + np.arange(len(x))) % len(out)
    np.add.at(out, idx, x)


def xloop(x, dur, fadet=1.0):
    """Bucle de `dur` s con fundido de igual potencia entre el final y el principio."""
    n, f = int(dur * SR), int(fadet * SR)
    y = x[:n].copy()
    t = np.linspace(0, np.pi / 2, f)
    y[:f] = x[:f] * np.sin(t) + x[n:n + f] * np.cos(t)
    return y


def flatten(x, win=1.5):
    """Iguala el volumen lento (circular) para que el bucle no se note."""
    n = int(win * SR)
    k = np.zeros(len(x)); k[:n] = 1 / n
    e = np.sqrt(np.maximum(1e-12, np.fft.irfft(np.fft.rfft(x ** 2) * np.fft.rfft(np.roll(k, -n // 2)), len(x))))
    return x / np.maximum(e, e.mean() * 0.3)


def loops(src, audio):
    r = {}
    rain = load(src / "rain/2.ogg")
    r["rain"] = norm(flatten(xloop(rain[int(2 * SR):], 14)), 0.8)
    w = norm(load(src / "wind/wind woosh loop.ogg"))
    # Viento: tres copias a distinto tono con rachas lentas.
    n = 16 * SR
    t = np.arange(n) / n * 2 * np.pi
    wind = np.zeros(n)
    for k, ph, c in ((0.8, 0, 1), (0.62, 2.1, 2), (1.07, 4, 3)):
        p = pitch(w, k)
        lap = np.zeros(n)
        f = int(0.8 * SR)
        g = np.ones(len(p)); g[:f] = np.sin(np.linspace(0, np.pi / 2, f)); g[-f:] = np.cos(np.linspace(0, np.pi / 2, f))
        cnt = int(np.ceil(n / (len(p) - f)))
        for q in range(cnt):
            wrap_add(lap, p * g, int(q * n / cnt))
        wind += lap * (0.45 + 0.55 * np.sin(t * c + ph)) ** 2
    r["wind"] = norm(wind, 0.8)
    # Murmullo de la horda: decenas de gemidos graves y lejanos superpuestos.
    n = 12 * SR
    horde = np.zeros(n)
    for q in range(70):
        x = norm(load(audio / f"zombie_{rng.integers(1, 34):02d}.ogg"))
        x = pitch(x, rng.uniform(0.55, 0.88))
        f = int(0.25 * SR); g = np.ones(len(x)); g[:f] = np.linspace(0, 1, f); g[-f:] = np.linspace(1, 0, f)
        wrap_add(horde, x * g * rng.uniform(0.35, 1), int(q * n / 70 + rng.uniform(0, 0.4) * SR))
    r["horde"] = norm(flatten(eq_loop(horde, [(20, -30), (90, -2), (250, 2), (800, 0), (1800, -12), (5000, -36)]), 2), 0.85)
    # Grillos: tres, cada uno con su tono y su ritmo.
    n = 12 * SR
    cr = np.zeros(n)
    for f0, reps, v in ((4150, 15, 1), (4620, 11, 0.55), (3880, 9, 0.4)):
        for q in range(reps):
            if rng.random() < 0.15:
                continue
            base = q * n / reps + rng.uniform(0, 0.05) * SR
            for s in range(rng.integers(3, 6)):
                m = int(0.021 * SR); tt = np.arange(m) / SR
                wrap_add(cr, np.sin(2 * np.pi * f0 * tt) * np.sin(np.pi * tt / 0.021) ** 2 * v, int(base + s * 0.036 * SR))
    r["crickets"] = norm(cr, 0.7)
    # Zumbido de fluorescente (red de 50 Hz) con el siseo de la reactancia.
    n = 6 * SR
    tt = np.arange(n) / SR
    hum = sum(a * np.sin(2 * np.pi * f * tt + p) for f, a, p in ((100, 1, 0), (200, 0.5, 1), (300, 0.42, 2), (500, 0.2, 0.4), (700, 0.12, 3), (1100, 0.05, 1)))
    hum = hum * (1 + 0.12 * np.sin(2 * np.pi * tt / 3)) + 0.5 * norm(eq_loop(noise(6), [(20, -60), (1800, -30), (4000, 0), (7000, -12), (12000, -40)])) * (0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 100 * tt)))
    r["hum"] = norm(hum, 0.6)
    p = int(PAD * SR)
    lens = {k: len(v) / SR for k, v in r.items()}
    return {k: np.concatenate([v[-p:], v, v[:p]]) for k, v in r.items()}, lens


# ---------------------------------------------------------------------- escritura
def write(dst, name, x):
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()
    head = ["ffmpeg", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "-"]
    loop = name.startswith("amb_")
    for args, ext in ((["-codec:a", "libvorbis", "-q:a", "3" if loop else "5"], "ogg"), (["-codec:a", "libmp3lame", "-b:a", "80k" if loop else "112k"], "mp3")):
        r = subprocess.run(head + args + [str(dst / f"{name}.{ext}")], input=pcm, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        if r.returncode:
            raise RuntimeError(name + r.stderr.decode("utf-8", "replace")[-300:])


def main():
    src, dst = Path(sys.argv[1]), Path(sys.argv[2])
    audio = Path(__file__).resolve().parents[2] / "public" / "audio"
    dst.mkdir(parents=True, exist_ok=True)
    opt = dict(kv.split("=") for kv in sys.argv[sys.argv.index("--guns") + 1].split(",")) if "--guns" in sys.argv else {}
    jobs = {}
    for g, options in GUNS.items():
        for o, spec in options.items():
            if "--all-guns" in sys.argv:
                jobs.update({f"gun_{g}_{o}{i + 1}": x for i, x in enumerate(gun(src, spec))})
            elif o == opt.get(g, "A"):
                jobs.update({f"gun_{g}_{i + 1}": x for i, x in enumerate(gun(src, spec))})
    for o in LASERS:
        fam = {"laser": laser(src, o), **saber(src, o)}
        for k, v in fam.items():
            if "--all-guns" in sys.argv:
                jobs.update({f"{k}_{o}{i + 1}": x for i, x in enumerate(v)})
            elif o == opt.get("laser", "B") if k == "laser" else o == opt.get("sable", "A"):
                jobs.update({f"{k}_{i + 1}" if len(v) > 1 else k: x for i, x in enumerate(v)})
    if "--all-guns" not in sys.argv:
        jobs.update({k: v[0] for k, v in laser_fx().items()})
    if "--guns-only" not in sys.argv:
        many = {"boom": explosions(src), "thunder": thunders(src), **reloads(src), **hits(src), **zombies(audio)}
        for k, v in many.items():
            jobs.update({f"{k}_{i + 1}" if len(v) > 1 else k: x for i, x in enumerate(v)})
        lp, lens = loops(src, audio)
        jobs.update({"amb_" + k: v for k, v in lp.items()})
        print("bucles (s):", lens)
    with ThreadPoolExecutor(6) as ex:
        list(ex.map(lambda kv: write(dst, *kv), jobs.items()))
    print(len(jobs), "sonidos;", sum(f.stat().st_size for f in dst.glob("*.mp3")) // 1024, "KB en mp3,", sum(f.stat().st_size for f in dst.glob("*.ogg")) // 1024, "KB en ogg")


if __name__ == "__main__":
    main()
