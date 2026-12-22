// Primitivas de motion compartilhadas: molas, rubber-band, projeção por velocidade e entradas escalonadas.
import { Platform } from 'react-native';
import { Easing, withDelay, withSpring, withTiming, type EntryAnimationsValues } from 'react-native-reanimated';

/** Mola padrão de interface (assenta em ~250ms, sem bounce perceptível). */
export const SPRING_UI = { damping: 30, stiffness: 320, mass: 0.85 } as const;
/** Mola para retorno de toque (press-scale). */
export const SPRING_PRESS = { damping: 22, stiffness: 420, mass: 0.6 } as const;
/** Mola de saída: sem overshoot, herda a velocidade do dedo. */
export const SPRING_EXIT = { damping: 32, stiffness: 300, mass: 0.8, overshootClamping: true } as const;

export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

/** Rubber-band estilo iOS: resistência crescente além do limite (dim = dimensão de referência). */
export function rubberBand(overshoot: number, dim: number, c = 0.55) {
  'worklet';
  const sign = overshoot < 0 ? -1 : 1;
  const x = Math.abs(overshoot);
  return sign * (1 - 1 / ((x * c) / Math.max(dim, 1) + 1)) * dim;
}

/** Limita value a [min, max] aplicando rubber-band fora do intervalo. */
export function clampRubber(value: number, min: number, max: number, dim: number) {
  'worklet';
  if (value < min) return min + rubberBand(value - min, dim);
  if (value > max) return max + rubberBand(value - max, dim);
  return value;
}

/** Onde o movimento pararia com a velocidade atual (desaceleração padrão do iOS). */
export function project(velocity: number, decelerationRate = 0.998) {
  'worklet';
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

// Entradas escalonadas curtas (fade + 8px), só para as primeiras linhas.
const STAGGER_MAX = 8;
const enterCache: ((v: EntryAnimationsValues) => any)[] = [];

function makeEnter(i: number) {
  const delay = Math.min(i, STAGGER_MAX) * 28;
  return (_v: EntryAnimationsValues) => {
    'worklet';
    const cfg = { duration: 240, easing: EASE_OUT };
    return {
      initialValues: { opacity: 0, transform: [{ translateY: 8 }] },
      animations: {
        opacity: withDelay(delay, withTiming(1, cfg)),
        transform: [{ translateY: withDelay(delay, withTiming(0, cfg)) }],
      },
    };
  };
}

/** Animação `entering` para a linha i (undefined além das primeiras 8 ou com reduceMotion). */
export function enterStagger(i: number, reduceMotion?: boolean | null) {
  if (Platform.OS === 'web' || reduceMotion || i < 0 || i >= STAGGER_MAX) return undefined;
  if (!enterCache[i]) enterCache[i] = makeEnter(i);
  return enterCache[i];
}

function makeSoft(dy: number) {
  return (_v: EntryAnimationsValues) => {
    'worklet';
    const cfg = { duration: 220, easing: EASE_OUT };
    return {
      initialValues: { opacity: 0, transform: [{ translateY: dy }] },
      animations: { opacity: withTiming(1, cfg), transform: [{ translateY: withTiming(0, cfg) }] },
    };
  };
}
/** Entrada sutil para itens novos (mensagens): fade + 6px subindo. */
export const enterSoft = Platform.OS === 'web' ? undefined : makeSoft(6);
/** Mesma entrada para listas `inverted` (o eixo Y do item é espelhado). */
export const enterSoftInverted = Platform.OS === 'web' ? undefined : makeSoft(-6);

/** Botão que surge com mola (ex.: enviar no composer). */
export const popIn =
  Platform.OS === 'web'
    ? undefined
    : (_v: EntryAnimationsValues) => {
        'worklet';
        return {
          initialValues: { opacity: 0, transform: [{ scale: 0.6 }] },
          animations: {
            opacity: withTiming(1, { duration: 140 }),
            transform: [{ scale: withSpring(1, { damping: 16, stiffness: 380, mass: 0.6 }) }],
          },
        };
      };
