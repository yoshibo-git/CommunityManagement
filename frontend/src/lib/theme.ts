export const themes = { light: 'Sáng', dark: 'Tối', 'eye-care': 'Dịu mắt' } as const;
export type Theme = keyof typeof themes;

export function readTheme(value: string | undefined): Theme {
  return value && Object.hasOwn(themes, value) ? value as Theme : 'light';
}
