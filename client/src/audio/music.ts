// Musica/ambiente neon PROCEDURAL via WebAudio. Sin assets, sin libs.
//
// Rediseño "clean": el ambiente es un COLCHON sutil, no una pista. Objetivos:
// - Que NUNCA compita con los SFX: volumen master bajo, filtro oscuro, arpegio
//   espaciado y suave.
// - Que no canse: pad de seno/triángulo (sin sierra estridente), arpegio lento
//   con plucks redondos y poca cola de delay.
//
// Diseno sonoro:
// - "Pad" continuo: acorde menor sostenido (A menor add9) con varios osciladores
//   triangulares levemente desafinados que pasan por un lowpass lento. El detune
//   + un LFO muy suave sobre el cutoff dan el "shimmer" frio del synthwave sin
//   clicks ni costuras (drones continuos => sin puntos de loop audibles).
// - "Arpegio": notas cortas y MUY sutiles (seno) que recorren el acorde con un
//   envelope redondo y una cola de delay corta. Se programan por adelantado con
//   un scheduler look-ahead (patron clasico de WebAudio) para timing estable.
// - Volumen master muy bajo (~0.07) y rampas de fade para arrancar/frenar sin pops.

// --- Estado del modulo (idempotencia) ---
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let running = false;

// Nodos del pad (para poder pararlos limpio)
let padOscs: OscillatorNode[] = [];
let padFilter: BiquadFilterNode | null = null;
let padLfo: OscillatorNode | null = null;

// Scheduler del arpegio
let arpTimer: number | null = null;
let nextNoteTime = 0;
let arpStep = 0;

// Volumen objetivo del mix ambiente. Bajo a proposito: es un colchon, los SFX
// tienen que vivir POR ENCIMA de esto sin esfuerzo.
const TARGET_VOLUME = 0.07;

// A menor add9 en Hz (A2, E3, A3, C4, E4, B4): tonalidad fria/neon.
const PAD_FREQS = [110.0, 164.81, 220.0, 261.63, 329.63, 493.88];

// Patron del arpegio: notas (Hz) del acorde, registro medio (no agudo) para que
// no pinche por encima del juego. Menos saltos = menos cansador.
const ARP_FREQS = [220.0, 329.63, 440.0, 329.63, 261.63, 440.0];

// Parametros del scheduler look-ahead.
const ARP_INTERVAL = 0.55; // segundos entre notas: lento, espaciado, calmo
const LOOKAHEAD_MS = 25; // cada cuanto corre el scheduler
const SCHEDULE_AHEAD = 0.1; // cuanto futuro programar por tick

// Reusa o crea el AudioContext del modulo.
function ensureContext(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext();
  }
  return ctx;
}

// Construye el pad: drones triangulares desafinados -> lowpass oscuro con LFO -> dest.
function buildPad(audio: AudioContext, dest: AudioNode): void {
  padFilter = audio.createBiquadFilter();
  padFilter.type = "lowpass";
  padFilter.frequency.value = 480; // mas oscuro que antes: nada de brillo agudo
  padFilter.Q.value = 2; // Q baja: sin resonancia metalica/silbante
  padFilter.connect(dest);

  // LFO muy lento que mueve apenas el cutoff -> shimmer continuo y discreto.
  padLfo = audio.createOscillator();
  padLfo.type = "sine";
  padLfo.frequency.value = 0.06; // ~16 s por ciclo, casi imperceptible
  const lfoGain = audio.createGain();
  lfoGain.gain.value = 120; // barrido chico del cutoff (Hz): sutil
  padLfo.connect(lfoGain);
  lfoGain.connect(padFilter.frequency);
  padLfo.start();

  // Un gain por voz para mantener cada drone bajo y evitar clipping al sumar.
  const voiceGain = audio.createGain();
  voiceGain.gain.value = 0.14;
  voiceGain.connect(padFilter);

  padOscs = PAD_FREQS.map((freq, i) => {
    const osc = audio.createOscillator();
    osc.type = "triangle"; // suave y redondo; el lowpass lo vuelve casi seno
    osc.frequency.value = freq;
    osc.detune.value = (i - PAD_FREQS.length / 2) * 3; // desafine leve por voz
    osc.connect(voiceGain);
    osc.start();
    return osc;
  });
}

// Dispara una nota corta de arpegio en el tiempo dado.
function scheduleArpNote(audio: AudioContext, dest: AudioNode, time: number): void {
  const freq = ARP_FREQS[arpStep % ARP_FREQS.length];

  const osc = audio.createOscillator();
  osc.type = "sine"; // seno puro: el tono mas limpio, no compite con los SFX
  osc.frequency.value = freq;

  // Envelope redondo: ataque suave (no pluck duro) y decay exponencial corto.
  const env = audio.createGain();
  env.gain.setValueAtTime(0.0001, time);
  env.gain.exponentialRampToValueAtTime(0.05, time + 0.04); // ataque amable
  env.gain.exponentialRampToValueAtTime(0.0001, time + 0.4);

  osc.connect(env);
  env.connect(dest);
  osc.start(time);
  osc.stop(time + 0.45);

  arpStep++;
}

// Scheduler look-ahead: programa las notas que caen en la ventana proxima.
function arpScheduler(audio: AudioContext, dest: AudioNode): void {
  while (nextNoteTime < audio.currentTime + SCHEDULE_AHEAD) {
    scheduleArpNote(audio, dest, nextNoteTime);
    nextNoteTime += ARP_INTERVAL;
  }
}

// Arranca el loop ambiente. Idempotente: si ya corre, no hace nada.
export function startMusic(): void {
  if (running) return;
  running = true;

  const audio = ensureContext();

  // Si el contexto esta suspendido (sin gesto del usuario aun), intentamos
  // reanudar pero NO crasheamos: el navegador lo reanudara con el primer
  // gesto y la musica empezara a sonar entonces.
  if (audio.state === "suspended") {
    audio.resume().catch(() => {
      /* se reanudara con el gesto del usuario */
    });
  }

  // Bus master con fade-in para evitar pops al arrancar.
  master = audio.createGain();
  master.gain.setValueAtTime(0.0001, audio.currentTime);
  master.gain.exponentialRampToValueAtTime(TARGET_VOLUME, audio.currentTime + 3);
  master.connect(audio.destination);

  // Delay con feedback bajo -> cola corta tipo reverb barato para el arpegio.
  // Mas seco que antes: la cola no debe acumular ni emborronar el mix.
  const delay = audio.createDelay(1.0);
  delay.delayTime.value = 0.38;
  const feedback = audio.createGain();
  feedback.gain.value = 0.22; // menos repeticiones, cola que se apaga rapido
  const wet = audio.createGain();
  wet.gain.value = 0.3; // cola discreta
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(wet);
  wet.connect(master);

  // El arpegio va seco al master y tambien al delay (send), bien bajo.
  const arpBus = audio.createGain();
  arpBus.gain.value = 0.5;
  arpBus.connect(master);
  arpBus.connect(delay);

  buildPad(audio, master);

  // Arranca el scheduler del arpegio.
  nextNoteTime = audio.currentTime + 0.2;
  arpStep = 0;
  arpTimer = window.setInterval(() => arpScheduler(audio, arpBus), LOOKAHEAD_MS);
}

// Frena el loop con fade-out y libera los nodos.
export function stopMusic(): void {
  if (!running) return;
  running = false;

  if (arpTimer !== null) {
    window.clearInterval(arpTimer);
    arpTimer = null;
  }

  if (ctx && master) {
    const now = ctx.currentTime;
    // Fade-out suave para no producir pop.
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);

    // Detener osciladores despues del fade.
    const stopAt = now + 1.3;
    padOscs.forEach((osc) => {
      try {
        osc.stop(stopAt);
      } catch {
        /* ya detenido */
      }
    });
    if (padLfo) {
      try {
        padLfo.stop(stopAt);
      } catch {
        /* ya detenido */
      }
    }
  }

  padOscs = [];
  padFilter = null;
  padLfo = null;
  master = null;
}
