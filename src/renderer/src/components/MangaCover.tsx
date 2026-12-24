import React, { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen } from 'lucide-react'

interface MangaCoverProps {
  src?: string
  alt: string
  className?: string
  style?: React.CSSProperties
  eager?: boolean
  iconSize?: number
}

// In-memory cache of IPC/native fallback data URLs so we never refetch the same cover twice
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
  eager = true,
  iconSize = 28
}: MangaCoverProps) {
  const isMobileMangaDex = Boolean(src && window.milodex?.platform === 'mobile' && isMangaDexUrl(src))
  const cached = src ? fallbackCache.get(src) : undefined
  const initialSrc = cached || (isMobileMangaDex ? '' : src || '')

  const [resolvedSrc, setResolvedSrc] = useState(initialSrc)
  const [loaded, setLoaded] = useState(Boolean(cached))
  const [failed, setFailed] = useState(!src)
  const [triedProxy, setTriedProxy] = useState(Boolean(cached))
  const imgRef = useRef<HTMLImageElement>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const fetchViaBridge = useCallback(async (targetUrl: string) => {
    if (!targetUrl || targetUrl.startsWith('data:') || !isMangaDexUrl(targetUrl)) {
      if (mountedRef.current) {
        setFailed(true)
        setLoaded(true)
      }
      return
    }
    try {
      const dataUrl = await window.milodex.mangadex.getImageDataUrl(targetUrl)
      fallbackCache.set(targetUrl, dataUrl)
      if (mountedRef.current) {
        setResolvedSrc(dataUrl)
        setFailed(false)
      }
    } catch {
      if (mountedRef.current) {
        setFailed(true)
        setLoaded(true)
      }
    }
  }, [])

  useEffect(() => {
    if (!src) {
      setResolvedSrc('')
      setLoaded(true)
      setFailed(true)
      setTriedProxy(false)
      return
    }

    const hit = fallbackCache.get(src)
    if (hit) {
      setResolvedSrc(hit)
      setLoaded(true)
      setFailed(false)
      setTriedProxy(true)
      return
    }

    // On Android WebView, <img> requests to MangaDex hit 403 because WebView sends its own UA.
    // Fetch directly via native CapacitorHttp bridge to avoid wasted 403s.
    if (window.milodex?.platform === 'mobile' && isMangaDexUrl(src)) {
      setResolvedSrc('')
      setLoaded(false)
      setFailed(false)
      setTriedProxy(true)
      void fetchViaBridge(src)
      return
    }

    setResolvedSrc(src)
    setLoaded(false)
    setFailed(false)
    setTriedProxy(false)
  }, [src, fetchViaBridge])

  // Check if image was already synchronously decoded from cache
  useEffect(() => {
    const img = imgRef.current
    if (img && img.complete) {
      if (img.naturalWidth > 0) {
        setLoaded(true)
      }
    }
  }, [resolvedSrc])

  // Safety timeout: if an image stalls without firing onLoad/onError, fall back to bridge
  useEffect(() => {
    if (loaded || failed || !resolvedSrc || triedProxy) return
    const timer = window.setTimeout(() => {
      if (!mountedRef.current) return
      setTriedProxy(true)
      void fetchViaBridge(resolvedSrc)
    }, 6000)
    return () => window.clearTimeout(timer)
  }, [loaded, failed, resolvedSrc, triedProxy, fetchViaBridge])

  const handleError = () => {
    if (!triedProxy && resolvedSrc) {
      setTriedProxy(true)
      void fetchViaBridge(resolvedSrc)
      return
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
        failed ? (
          <div className="manga-card-fallback" aria-label={alt}>
            <BookOpen size={iconSize} strokeWidth={1.6} />
          </div>
        ) : null
      ) : (
        <img
          ref={imgRef}
          src={resolvedSrc}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={handleError}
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
