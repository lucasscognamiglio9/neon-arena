// Motor de SFX por código para Neon Arena.
// Vendoramos ZzFX (micro-synth ~1KB de Frank Force, https://github.com/KilledByAPixel/ZzFX,
// licencia MIT) inline para no depender de npm ni de assets.
// Cada efecto es un disparo de oscilador renderizado on-the-fly: cero archivos de audio.
//
// Rediseño "clean": ondas seno/triángulo (sin sierra/cuadrada estridentes),
// ataques suaves (sin clicks), releases cortos (no se amontonan), volúmenes
// bajos y balanceados. Todo pasa por un MASTER con compresor suave (limitador)
// para que apilar disparos nunca sature ni fatigue.

// -----------------------------------------------------------------------------
// ZzFX vendorado (adaptado a TypeScript estricto + ESM)
// -----------------------------------------------------------------------------

// Volumen master global de ZzFX (0..1). Bajo: el "clean" se logra con tonos
// suaves a bajo volumen, no con picos. El compresor master remata el control.
const zzfxVolume = 0.22;
// Sample rate fijo del motor.
const zzfxSampleRate = 44100;

// AudioContext compartido. Empieza nulo: lo creamos en el primer gesto del usuario
// (los browsers bloquean audio sin interacción previa).
let zzfxX: AudioContext | null = null;

// Bus master de SFX: todos los efectos pasan por acá antes de la salida.
// Lleva un compresor (limitador suave) para domar picos al apilar disparos.
// `sfxBus` es la ENTRADA del bus (el compresor); la salida (gain) cuelga de él.
let sfxBus: AudioNode | null = null;

/**
 * Renderiza un buffer de muestras a partir de los ~20 parámetros de ZzFX.
 * Devuelve un Float32Array mono con la forma de onda completa.
 * Esta es la traducción fiel de `zzfxG` del proyecto original.
 */
function zzfxG(
  // Parámetros (todos opcionales con default), en el orden canónico de ZzFX.
  volume = 1,
  randomness = 0.05,
  frequency = 220,
  attack = 0,
  sustain = 0,
  release = 0.1,
  shape = 0,
  shapeCurve = 1,
  slide = 0,
  deltaSlide = 0,
  pitchJump = 0,
  pitchJumpTime = 0,
  repeatTime = 0,
  noise = 0,
  modulation = 0,
  bitCrush = 0,
  delay = 0,
  sustainVolume = 1,
  decay = 0,
  tremolo = 0,
): number[] {
  // Variables de trabajo del bucle de síntesis.
  let PI2 = Math.PI * 2;
  let sign = (v: number) => (v < 0 ? -1 : 1);
  let startSlide = (slide *= (500 * PI2) / zzfxSampleRate / zzfxSampleRate);
  let startFrequency =
    (frequency *= ((1 + randomness * 2 * Math.random() - randomness) * PI2) /
      zzfxSampleRate);
  let b: number[] = [];
  let t = 0;
  let tm = 0;
  let i = 0;
  let j = 1;
  let r = 0;
  let c = 0;
  let s = 0;
  let f: number;
  let length: number;

  // Convertimos tiempos (segundos) a muestras.
  attack = attack * zzfxSampleRate + 9; // +9 evita clicks de arranque
  decay *= zzfxSampleRate;
  sustain *= zzfxSampleRate;
  release *= zzfxSampleRate;
  delay *= zzfxSampleRate;
  deltaSlide *= (500 * PI2) / zzfxSampleRate ** 3;
  modulation *= PI2 / zzfxSampleRate;
  pitchJump *= PI2 / zzfxSampleRate;
  pitchJumpTime *= zzfxSampleRate;
  repeatTime = (repeatTime * zzfxSampleRate) | 0;

  // Generamos muestra por muestra.
  for (
    length = (attack + decay + sustain + release + delay) | 0;
    i < length;
    b[i++] = s
  ) {
    if (!(++c % ((bitCrush * 100) | 0))) {
      // forma de onda base según `shape`
      s = shape
        ? shape > 1
          ? shape > 2
            ? shape > 3
              ? Math.sin((t % PI2) ** 3) // 4: ruido tonal
              : Math.max(Math.min(Math.tan(t), 1), -1) // 3: tangente
            : 1 - (((((2 * t) / PI2) % 2) + 2) % 2) // 2: sierra
          : 1 - 4 * Math.abs(Math.round(t / PI2) - t / PI2) // 1: triángulo
        : Math.sin(t); // 0: seno

      s =
        (repeatTime
          ? 1 - tremolo + tremolo * Math.sin((PI2 * i) / repeatTime) // tremolo
          : 1) *
        sign(s) *
        Math.abs(s) ** shapeCurve * // curva de forma
        volume *
        zzfxVolume *
        (i < attack
          ? i / attack // envolvente: ataque
          : i < attack + decay
            ? 1 - ((i - attack) / decay) * (1 - sustainVolume) // decay
            : i < attack + decay + sustain
              ? sustainVolume // sustain
              : i < length - delay
                ? ((length - i - delay) / release) * sustainVolume // release
                : 0); // delay (cola en silencio)

      s = delay
        ? s / 2 +
          (delay > i
            ? 0
            : ((i < length - delay ? 1 : (length - i) / delay) * b[(i - delay) | 0]) / 2)
        : s;
    }

    // ruido y modulación de fase
    f =
      (frequency += slide += deltaSlide) * // slide de frecuencia
      Math.cos(modulation * tm++); // FM
    t += f + f * noise * Math.sin(i ** 5); // ruido sobre la fase

    if (j && ++j > pitchJumpTime) {
      // salto de pitch (un golpe), típico de arcade
      frequency += pitchJump;
      startFrequency += pitchJump;
      j = 0;
    }

    if (repeatTime && !(++r % repeatTime)) {
      // reinicio periódico del oscilador (textura granular)
      frequency = startFrequency;
      slide = startSlide;
      j = j || 1;
    }
  }

  return b;
}

/**
 * Crea o reusa el bus master de SFX: un compresor (limitador suave) seguido de
 * un gain. Sirve para que al apilar muchos disparos el pico total se contenga en
 * vez de saturar/distorsionar. Se crea perezoso junto al AudioContext.
 */
function ensureSfxBus(audio: AudioContext): AudioNode {
  if (sfxBus) return sfxBus;

  // Compresor con umbral bajo y ratio alto = limitador transparente: deja pasar
  // los tonos sueltos intactos y sólo aplasta cuando varios coinciden.
  const comp = audio.createDynamicsCompressor();
  comp.threshold.value = -18; // dB: empieza a comprimir picos medios-altos
  comp.knee.value = 24; // rodilla ancha = transición suave, sin "bombeo"
  comp.ratio.value = 12; // fuerte arriba del umbral (techo virtual)
  comp.attack.value = 0.002; // rápido para atrapar transientes de disparos
  comp.release.value = 0.12; // suelta rápido para no "respirar"

  const out = audio.createGain();
  out.gain.value = 0.9; // headroom: el compresor ya bajó los picos

  comp.connect(out);
  out.connect(audio.destination);

  sfxBus = comp; // la entrada del bus es el compresor; el gain queda enganchado
  return sfxBus;
}

/**
 * Crea un BufferSource a partir de muestras y lo reproduce por el bus master.
 * Si el contexto no existe o falla, no hace nada (nunca crashea).
 */
function zzfxPlay(samples: number[]): void {
  if (!zzfxX) return;
  try {
    const bus = ensureSfxBus(zzfxX);
    const buffer = zzfxX.createBuffer(1, samples.length, zzfxSampleRate);
    buffer.getChannelData(0).set(samples);
    const source = zzfxX.createBufferSource();
    source.buffer = buffer;
    source.connect(bus); // -> compresor -> gain -> destino
    source.start();
  } catch {
    // Audio no disponible (autoplay bloqueado, contexto cerrado, etc.): silencio.
  }
}

/**
 * `zzfx(...params)`: punto de entrada del micro-synth. Renderiza y reproduce.
 * Acepta el orden de parámetros canónico de ZzFX (ver `zzfxG`).
 */
function zzfx(...params: number[]): void {
  zzfxPlay(zzfxG(...params));
}

// -----------------------------------------------------------------------------
// API pública
// -----------------------------------------------------------------------------

/**
 * Inicializa/resume el AudioContext. Llamar desde el primer gesto del usuario
 * (click, tecla, touch); los browsers exigen interacción antes de sonar.
 * Es idempotente: se puede invocar varias veces sin efectos colaterales.
 */
export function initAudio(): void {
  try {
    if (!zzfxX) {
      // `webkitAudioContext` para Safari viejo.
      const Ctx: typeof AudioContext =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      zzfxX = new Ctx();
      ensureSfxBus(zzfxX); // arma el bus/limitador desde ya
    }
    if (zzfxX.state === "suspended") {
      void zzfxX.resume();
    }
  } catch {
    // Sin Web Audio: dejamos zzfxX en null y todos los SFX serán no-ops.
    zzfxX = null;
    sfxBus = null;
  }
}

// --- Efectos: todos "clean". Senos/triángulos suaves, ataque sin click,
//     release corto, pizca de pitch-envelope para el carácter neon/arcade. ---

/**
 * Disparo: "pew" sutil y limpio. Seno con un mini-glide descendente (pitchJump
 * negativo justo al inicio) y release muy corto para que pueda dispararse
 * 5-10x/seg sin amontonarse ni fatigar. Volumen bajo: es un tick, no un golpe.
 */
export function sfxShoot(): void {
  // vol, rnd, freq, atk,  sus,  rel, shape, curve, slide, dSlide, pJump, pJumpT, rep, noise, mod, crush, dly, susVol, decay
  zzfx(0.45, 0, 760, 0.001, 0, 0.05, 0, 1, -1.5, 0, -90, 0.02, 0, 0, 0, 0, 0, 0, 0.03);
}

/**
 * Impacto en un enemigo: tick redondo y mate. Triángulo grave, sin ruido,
 * release corto. Apenas marca el hit sin agredir.
 */
export function sfxHit(): void {
  zzfx(0.4, 0, 300, 0.001, 0, 0.06, 1, 1, -2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.04);
}

/**
 * Kill: "pop" descendente satisfactorio. Triángulo con glide hacia abajo y un
 * leve salto de pitch; nada de tangente/ruido. Corto y suave.
 */
export function sfxKill(): void {
  zzfx(0.5, 0.02, 440, 0.002, 0.02, 0.12, 1, 1, -4, -1, -60, 0.05, 0, 0, 0, 0, 0, 0.6, 0.06);
}

/**
 * Level up: dos notas que suben (acorde rápido vía pitchJump) en seno puro.
 * Brillante pero dulce, sin sierra. Más sostenido que el resto: es un premio.
 */
export function sfxLevelUp(): void {
  zzfx(0.5, 0, 523.25, 0.01, 0.05, 0.2, 0, 1, 0, 0, 392, 0.07, 0, 0, 0, 0, 0, 0.8, 0.1);
}

/**
 * Muerte propia: caída grave, suave y algo más larga (tono "apagado"). Seno con
 * glide descendente; sin ruido para que sea melancólico, no agresivo.
 */
export function sfxDeath(): void {
  zzfx(0.5, 0, 260, 0.01, 0.04, 0.45, 0, 1, -3, -1, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.25);
}

/**
 * Pickup: campanita corta y dulce. Seno agudo con un saltito de pitch hacia
 * arriba; release corto para que sea un "ding" limpio, no un pitido.
 */
export function sfxPickup(): void {
  zzfx(0.4, 0, 880, 0.001, 0, 0.08, 0, 1, 0, 0, 180, 0.015, 0, 0, 0, 0, 0, 0, 0.05);
}
