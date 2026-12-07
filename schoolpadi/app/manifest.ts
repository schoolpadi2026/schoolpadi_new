import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'SchoolPadi',
    short_name: 'SchoolPadi',
    description: 'Your School\'s Smartest Data Partner — Run Your School Like a Pro',
    start_url: '/',
    display: 'standalone',
    background_color: '#16A34A',
    theme_color: '#16A34A',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
  }
}
