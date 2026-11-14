export type FieldTheme = 'morning' | 'afternoon' | 'night';
export type WeatherMode = 'clear' | 'rain' | 'fog';
export type GameSpeed = 'slow' | 'normal' | 'fast';

export const FIELD_THEMES: readonly FieldTheme[] = ['morning', 'afternoon', 'night'];
export const WEATHER_MODES: readonly WeatherMode[] = ['clear', 'rain', 'fog'];
export const GAME_SPEEDS: readonly GameSpeed[] = ['slow', 'normal', 'fast'];

export const FIELD_THEME_LABELS: Record<FieldTheme, string> = {
  morning: 'Mañana',
  afternoon: 'Tarde',
  night: 'Noche'
};

export const WEATHER_LABELS: Record<WeatherMode, string> = {
  clear: 'Despejado',
  rain: 'Lluvia',
  fog: 'Niebla'
};

export const GAME_SPEED_LABELS: Record<GameSpeed, string> = {
  slow: '0.5x',
  normal: '1x',
  fast: '4x'
};
