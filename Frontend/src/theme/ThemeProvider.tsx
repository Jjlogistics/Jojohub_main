import { useEffect, useState, type ReactNode } from 'react'
import { ThemeContext, type Theme, type ThemePreference } from './themeContext'

function getPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem('morrow-theme')
    if (stored === 'light' || stored === 'dark') return stored
  } catch (error) {
    console.error('Unable to read the saved theme preference.', error)
  }
  return 'system'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>(getPreference)
  const [systemPrefersDark, setSystemPrefersDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  const theme: Theme = preference === 'system' ? (systemPrefersDark ? 'dark' : 'light') : preference

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const updateSystemTheme = (event: MediaQueryListEvent) => setSystemPrefersDark(event.matches)
    mediaQuery.addEventListener('change', updateSystemTheme)
    return () => mediaQuery.removeEventListener('change', updateSystemTheme)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#131612' : '#fffefa')
    try {
      localStorage.setItem('morrow-theme', preference)
    } catch (error) {
      console.error('Unable to save the theme preference.', error)
    }
  }, [theme, preference])

  const toggleTheme = () => setPreference(theme === 'dark' ? 'light' : 'dark')

  return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>
}
