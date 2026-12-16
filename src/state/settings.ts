import { createStore } from './store';
import type { Difficulty } from '../ai/bot';

export interface Settings {
  sound: boolean;
  animations: boolean;
  hints: boolean;
  haptics: boolean;
  difficulty: Difficulty;
  speed: 'relaxed' | 'normal' | 'fast';
  fourColor: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  animations: true,
  hints: true,
  haptics: true,
  difficulty: 'intermediate',
  speed: 'normal',
  fourColor: false,
};

export const settingsStore = createStore<Settings>('river.settings.v1', DEFAULT_SETTINGS);

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Animations are on only if the setting is on and the OS does not ask for reduced motion. */
export const animationsOn = (s: Settings) => s.animations && !prefersReducedMotion();
