import { createCache } from '../lib/cache'

export interface SoundCloudArtist {
  id: string
  name: string
  profileUrl: string
  embedUrl: string
}

interface SoundCloudOEmbed {
  author_name?: string
  author_url?: string
  html?: string
}

const PROFILES = [
  { id: 'duffi', name: 'DJ Duffi - The Musikator', url: 'https://soundcloud.com/duffi-the-musikator' },
  { id: 'spade-8', name: 'Spade 8', url: 'https://soundcloud.com/user-644727451' },
  { id: 'tonmetzger', name: 'Tonmetzger', url: 'https://soundcloud.com/tonmetzger' },
]

function profileUrlFrom(value: string): string | null {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || !['soundcloud.com', 'www.soundcloud.com'].includes(url.hostname)) return null
    if (!url.pathname || url.pathname === '/') return null
    url.hostname = 'soundcloud.com'
    url.search = ''
    url.hash = ''
    url.pathname = url.pathname.replace(/\/+$/, '')
    return url.toString()
  } catch {
    return null
  }
}

function playerUrlFrom(html: string): string | null {
  const source = html.match(/<iframe\b[^>]*\bsrc="([^"]+)"/i)?.[1]?.replaceAll('&amp;', '&')
  if (!source) return null

  try {
    const url = new URL(source)
    if (url.origin !== 'https://w.soundcloud.com' || url.pathname !== '/player/') return null
    url.searchParams.set('color', 'ffb51b')
    url.searchParams.set('hide_related', 'true')
    url.searchParams.set('show_comments', 'false')
    url.searchParams.set('show_reposts', 'false')
    return url.toString()
  } catch {
    return null
  }
}

export const fetchSoundCloudArtists = createCache<SoundCloudArtist[]>(async (previous) => {
  const previousByUrl = new Map((previous ?? []).map((artist) => [artist.profileUrl, artist]))
  const artists = await Promise.all(PROFILES.map(async (profile) => {
    const profileUrl = profileUrlFrom(profile.url)
    if (!profileUrl) return null

    try {
      const endpoint = new URL('https://soundcloud.com/oembed')
      endpoint.searchParams.set('format', 'json')
      endpoint.searchParams.set('url', profileUrl)
      const response = await fetch(endpoint, { signal: AbortSignal.timeout(5000) })
      if (!response.ok) throw new Error(`SoundCloud returned HTTP ${response.status}`)

      const data = await response.json() as SoundCloudOEmbed
      const embedUrl = data.html ? playerUrlFrom(data.html) : null
      if (!embedUrl) throw new Error('SoundCloud did not return a valid player embed')

      return {
        id: profile.id,
        name: data.author_name || profile.name,
        profileUrl: profileUrlFrom(data.author_url || profileUrl) || profileUrl,
        embedUrl,
      }
    } catch (error) {
      console.error(`[soundcloud] Could not load profile ${profileUrl}:`, error)
      return previousByUrl.get(profileUrl) ?? null
    }
  }))

  return artists.filter((artist): artist is SoundCloudArtist => artist !== null)
})