import type { SVGProps } from 'react'

type IconName = 'search' | 'bag' | 'heart' | 'user' | 'menu' | 'arrow' | 'star' | 'close' | 'plus' | 'minus' | 'check' | 'truck' | 'shield' | 'return' | 'sun' | 'moon'

const paths: Record<IconName, string> = {
  search: 'm21 21-4.35-4.35M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15Z',
  bag: 'M5 8h14l1 13H4L5 8Zm4 0a3 3 0 0 1 6 0',
  heart: 'M20.8 8.8c0 5.2-8.8 10-8.8 10S3.2 14 3.2 8.8a4.3 4.3 0 0 1 8.1-2 4.3 4.3 0 0 1 8.1 2Z',
  user: 'M20 21a8 8 0 0 0-16 0m8-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  menu: 'M4 7h16M4 12h16M4 17h16',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  star: 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z',
  close: 'M18 6 6 18M6 6l12 12',
  plus: 'M12 5v14m-7-7h14',
  minus: 'M5 12h14',
  check: 'm5 12 4 4L19 6',
  truck: 'M3 6h11v12H3zM14 10h4l3 3v5h-7zM7 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm11 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  shield: 'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Zm-4-11 3 3 5-6',
  return: 'M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5',
  sun: 'M12 3v2m0 14v2M5.64 5.64l1.42 1.42m9.88 9.88 1.42 1.42M3 12h2m14 0h2M5.64 18.36l1.42-1.42m9.88-9.88 1.42-1.42M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  moon: 'M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z',
}

export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: IconName }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d={paths[name]} />
    </svg>
  )
}
