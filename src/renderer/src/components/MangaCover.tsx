import React, { useEffect, useState } from 'react'
import { BookOpen } from 'lucide-react'

interface MangaCoverProps {
  src?: string
  alt: string
  className?: string
  style?: React.CSSProperties
  eager?: boolean
  iconSize?: number
}

// In-memory cache of IPC fallback data URLs so we never refetch the same broken cover twice
const fallbackCache = new Map<string, string>()

function isMangaDexUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'uploads.mangadex.org' ||
        parsed.hostname === 'mangadex.network' ||
        parsed.hostname.endsWith('.mangadex.network'))
    )
  } catch {
    return false
  }
}

export default function MangaCover({
  src,
  alt,
  className = 'manga-card-cover',
  style,
  eager = false,
  iconSize = 28
}: MangaCoverProps) {
  const initialSrc = src && fallbackCache.has(src) ? fallbackCache.get(src)! : src || ''
  const [resolvedSrc, setResolvedSrc] = useState(initialSrc)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(!initialSrc)
  const [triedProxy, setTriedProxy] = useState(false)

  useEffect(() => {
    const cached = src ? fallbackCache.get(src) : undefined
    const nextSrc = cached || src || ''
    setResolvedSrc(nextSrc)
    setLoaded(false)
    setFailed(!nextSrc)
    setTriedProxy(Boolean(cached))
  }, [src])

  const handleError = async () => {
    if (
      resolvedSrc &&
      !triedProxy &&
      !resolvedSrc.startsWith('data:') &&
      isMangaDexUrl(resolvedSrc) &&
      window.milodex?.platform !== 'mobile'
    ) {
      setTriedProxy(true)
      try {
        const dataUrl = await window.milodex.mangadex.getImageDataUrl(resolvedSrc)
        if (src) fallbackCache.set(src, dataUrl)
        setResolvedSrc(dataUrl)
        return
      } catch {
        // Fall through to visual placeholder
      }
    }
    setFailed(true)
    setLoaded(true)
  }

  return (
    <div
      className={className}
      style={{
        position: 'relative',
        overflow: 'hidden',
        ...style
      }}
    >
      {!loaded && !failed && (
        <div
          className="shimmer"
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 0
          }}
        />
      )}

      {failed || !resolvedSrc ? (
        <div className="manga-card-fallback" aria-label={alt}>
          <BookOpen size={iconSize} strokeWidth={1.6} />
        </div>
      ) : (
        <img
          src={resolvedSrc}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => {
            void handleError()
          }}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
            opacity: loaded ? 1 : 0,
            transition: 'opacity 0.2s ease'
          }}
        />
      )}
    </div>
  )
}
