import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, BookmarkPlus, Filter, Loader2, RefreshCw, Search as SearchIcon, X } from 'lucide-react'
import { useAppStore } from '../store/appStore'
import MangaCover from '../components/MangaCover'
import type { MangaDexChapter, MangaDexManga } from '../types/global'
import {
  MANGADEX_LANGUAGE_FILTERS,
  formatMangaDexLanguage,
  generateId,
  getChapterGroupName,
  getMangaAuthor,
  getMangaCover,
  getMangaDescription,
  getMangaTitle,
  isReadableChapter,
  sortMangaDexChapters
} from '../utils/helpers'

const STATUSES = [
  { value: 'ongoing', label: 'Em andamento' },
  { value: 'completed', label: 'Completo' },
  { value: 'hiatus', label: 'Em hiato' },
  { value: 'cancelled', label: 'Cancelado' }
]

const DEMOGRAPHICS = [
  { value: 'shounen', label: 'Shounen' },
  { value: 'shoujo', label: 'Shoujo' },
  { value: 'seinen', label: 'Seinen' },
  { value: 'josei', label: 'Josei' }
]

const LIMIT = 24

export default function Search() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { library, fetchLibrary, showToast, settings, updateSetting } = useAppStore()

  const [query, setQuery] = useState('')
  const [lastQuery, setLastQuery] = useState('')
  const [results, setResults] = useState<MangaDexManga[]>([])
  const [loading, setLoading] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [showFilters, setShowFilters] = useState(false)
  const [selectedStatus, setSelectedStatus] = useState<string[]>([])
  const [selectedDemographic, setSelectedDemographic] = useState<string[]>([])
  const [selectedLang, setSelectedLang] = useState(settings.mangadex_language || 'pt-br')
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)

  const [selectedManga, setSelectedManga] = useState<MangaDexManga | null>(null)
  const [chaptersData, setChaptersData] = useState<MangaDexChapter[]>([])
  const [chaptersLoading, setChaptersLoading] = useState(false)
  const [chaptersError, setChaptersError] = useState<string | null>(null)

  const inputRef = useRef<HTMLInputElement>(null)
  const searchReqIdRef = useRef(0)
  const chaptersReqIdRef = useRef(0)
  const didSyncLangRef = useRef(false)
  const prevFiltersKeyRef = useRef('')

  const activeFilterCount =
    selectedStatus.length + selectedDemographic.length + (selectedLang !== 'all' ? 1 : 0)

  const visibleChapters = useMemo(
    () =>
      chaptersData.filter(
        (chapter) => selectedLang === 'all' || chapter.attributes.translatedLanguage === selectedLang
      ),
    [chaptersData, selectedLang]
  )
  const readableVisibleChapters = useMemo(
    () => visibleChapters.filter(isReadableChapter),
    [visibleChapters]
  )

  useEffect(() => {
    if (!didSyncLangRef.current && settings.mangadex_language) {
      setSelectedLang(settings.mangadex_language)
      didSyncLangRef.current = true
    }
  }, [settings.mangadex_language])

  useEffect(() => {
    if (!selectedManga) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedManga(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedManga])

  const chooseLanguage = (lang: string) => {
    setSelectedLang(lang)
    void updateSetting('mangadex_language', lang)
  }

  const runSearch = useCallback(
    async (
      q: string,
      off = 0,
      overrideFilters?: { status?: string[]; demographic?: string[]; language?: string }
    ) => {
      const reqId = ++searchReqIdRef.current
      const trimmed = q.trim()
      const status = overrideFilters?.status ?? selectedStatus
      const demographic = overrideFilters?.demographic ?? selectedDemographic
      const language = overrideFilters?.language ?? selectedLang

      setLoading(true)
      setSearchError(null)
      setHasSearched(true)
      if (off === 0) setLastQuery(trimmed)

      try {
        const res = await window.milodex.mangadex.search(trimmed, {
          status,
          demographic,
          language,
          limit: LIMIT,
          offset: off
        })
        if (reqId !== searchReqIdRef.current) return
        const nextItems = Array.isArray(res?.data) ? res.data : []
        if (off === 0) setResults(nextItems)
        else {
          setResults((prev) => {
            const seen = new Set(prev.map((m) => m.id))
            return [...prev, ...nextItems.filter((m: MangaDexManga) => !seen.has(m.id))]
          })
        }
        setTotal(res?.total || 0)
        setOffset(off)
      } catch (err: any) {
        if (reqId !== searchReqIdRef.current) return
        const msg = err?.message || 'Erro ao buscar no MangaDex. Verifique sua conexão.'
        setSearchError(msg)
        showToast({ message: msg, type: 'error' })
      } finally {
        if (reqId === searchReqIdRef.current) setLoading(false)
      }
    },
    [selectedStatus, selectedDemographic, selectedLang, showToast]
  )

  // Re-run search automatically when filters change after a search has already been performed
  useEffect(() => {
    const key = JSON.stringify({ selectedStatus, selectedDemographic, selectedLang })
    if (!prevFiltersKeyRef.current) {
      prevFiltersKeyRef.current = key
      return
    }
    if (prevFiltersKeyRef.current === key) return
    prevFiltersKeyRef.current = key
    if (hasSearched) {
      void runSearch(lastQuery, 0)
    }
  }, [selectedStatus, selectedDemographic, selectedLang, hasSearched, lastQuery, runSearch])

  const loadChapters = useCallback(async (mangaId: string) => {
    const reqId = ++chaptersReqIdRef.current
    setChaptersLoading(true)
    setChaptersError(null)
    try {
      const res = await window.milodex.mangadex.getChapters(mangaId, 'all', 500, 0)
      if (reqId !== chaptersReqIdRef.current) return
      setChaptersData(sortMangaDexChapters(res?.data || []))
    } catch (err: any) {
      if (reqId !== chaptersReqIdRef.current) return
      setChaptersData([])
      setChaptersError(err?.message || 'Não foi possível carregar os capítulos.')
    } finally {
      if (reqId === chaptersReqIdRef.current) setChaptersLoading(false)
    }
  }, [])

  const openMangaDetails = useCallback(
    (manga: MangaDexManga) => {
      setSelectedManga(manga)
      setChaptersData([])
      setChaptersError(null)
      void loadChapters(manga.id)
    },
    [loadChapters]
  )

  const loadMangaDetails = useCallback(
    async (id: string) => {
      try {
        const manga = await window.milodex.mangadex.getManga(id)
        openMangaDetails(manga)
      } catch (err: any) {
        showToast({ message: err?.message || 'Não foi possível carregar este mangá.', type: 'error' })
      }
    },
    [openMangaDetails, showToast]
  )

  useEffect(() => {
    const mangaId = searchParams.get('manga')
    if (mangaId) void loadMangaDetails(mangaId)
  }, [searchParams, loadMangaDetails])

  const clearSearch = () => {
    searchReqIdRef.current++
    setQuery('')
    setLastQuery('')
    setResults([])
    setTotal(0)
    setOffset(0)
    setHasSearched(false)
    setSearchError(null)
    setLoading(false)
    inputRef.current?.focus()
  }

  const clearFilters = () => {
    setSelectedStatus([])
    setSelectedDemographic([])
    chooseLanguage('all')
  }

  const isInLibrary = (mangaId: string) => library.some((l) => l.mangadex_id === mangaId)

  const ensureMangaInLibrary = async (manga: MangaDexManga): Promise<string | null> => {
    const currentItems = await window.milodex.library.getAll()
    const existing =
      library.find((l) => l.mangadex_id === manga.id) ||
      currentItems.find((l: any) => l.mangadex_id === manga.id)
    if (existing) return existing.id

    const entryId = generateId()
    await window.milodex.library.add({
      id: entryId,
      title: getMangaTitle(manga),
      cover_url: getMangaCover(manga, '512'),
      type: 'manga',
      source: 'mangadex',
      status: 'planned',
      mangadex_id: manga.id,
      author: getMangaAuthor(manga),
      description: getMangaDescription(manga),
      tags: JSON.stringify(
        (manga.attributes?.tags || [])
          .filter((t) => t.attributes.group === 'genre')
          .map((t) => t.attributes.name['pt-br'] || t.attributes.name.en || Object.values(t.attributes.name)[0] || '')
      )
    })
    await fetchLibrary()
    showToast({ message: `"${getMangaTitle(manga)}" adicionado à biblioteca!`, type: 'success' })
    return entryId
  }

  const handleAddToLibrary = async (manga: MangaDexManga) => {
    if (isInLibrary(manga.id)) return
    await ensureMangaInLibrary(manga)
  }

  const handleReadOnline = async (manga: MangaDexManga, chapterId?: string) => {
    const targetChapterId = chapterId || readableVisibleChapters[0]?.id
    if (!targetChapterId) {
      showToast({
        message: `Nenhum capítulo legível em ${formatMangaDexLanguage(selectedLang)}.`,
        type: 'error'
      })
      return
    }

    const entryId = await ensureMangaInLibrary(manga)
    if (entryId) {
      const params = new URLSearchParams({ chapter: targetChapterId, lang: selectedLang })
      navigate(`/reader/${entryId}?${params.toString()}`)
    }
  }

  const firstReadableChapter = readableVisibleChapters[0]
  const readButtonLabel = firstReadableChapter
    ? firstReadableChapter.attributes.chapter
      ? `Ler Cap. ${firstReadableChapter.attributes.chapter}`
      : 'Ler Oneshot'
    : 'Começar leitura'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div className="page-header" style={{ paddingBottom: 16 }}>
        <h1 className="page-title" style={{ marginBottom: 16 }}>Buscar no MangaDex</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <div className="search-bar" style={{ flex: 1 }}>
            <SearchIcon size={16} color="hsl(var(--muted-foreground))" />
            <input
              ref={inputRef}
              className="search-input"
              placeholder="Buscar mangás, títulos ou deixe vazio para populares..."
              spellCheck={false}
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void runSearch(query, 0)
              }}
              autoFocus
            />
            {query && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Limpar busca"
                title="Limpar busca"
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'hsl(var(--muted-foreground))', display: 'flex', alignItems: 'center' }}
              >
                <X size={14} />
              </button>
            )}
          </div>
          <button
            className="btn btn-primary"
            onClick={() => void runSearch(query, 0)}
            disabled={loading}
          >
            {loading ? (
              <>
                <Loader2 size={14} style={{ animation: 'spin 0.8s linear infinite' }} />
                Buscando...
              </>
            ) : (
              'Buscar'
            )}
          </button>
          <button
            className={`btn btn-secondary ${showFilters ? 'btn-primary' : ''}`}
            onClick={() => setShowFilters(!showFilters)}
            title="Filtros"
            aria-label="Mostrar ou ocultar filtros"
            style={{ position: 'relative' }}
          >
            <Filter size={15} />
            {activeFilterCount > 0 && (
              <span
                style={{
                  position: 'absolute',
                  top: -5,
                  right: -5,
                  minWidth: 18,
                  height: 18,
                  padding: '0 4px',
                  borderRadius: 999,
                  background: 'hsl(var(--primary))',
                  color: '#fff',
                  fontSize: 10,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        <AnimatePresence>
          {showFilters && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              style={{ overflow: 'hidden', marginTop: 12 }}
            >
              <div style={{ padding: 16, background: 'hsl(var(--card))', borderRadius: 12, border: '1px solid hsl(var(--border))', display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <p style={{ fontSize: 12, fontWeight: 600, color: 'hsl(var(--muted-foreground))' }}>STATUS</p>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ padding: '3px 8px', fontSize: 11.5 }}
                      onClick={clearFilters}
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: -8 }}>
                  {STATUSES.map((status) => (
                    <button
                      key={status.value}
                      className={`filter-chip ${selectedStatus.includes(status.value) ? 'active' : ''}`}
                      onClick={() =>
                        setSelectedStatus((prev) =>
                          prev.includes(status.value) ? prev.filter((x) => x !== status.value) : [...prev, status.value]
                        )
                      }
                    >
                      {status.label}
                    </button>
                  ))}
                </div>
                <div>
                  <p style={{ fontSize: 12, fontWeight: 600, marginBottom: 8, color: 'hsl(var(--muted-foreground))' }}>DEMOGRAFIA</p>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {DEMOGRAPHICS.map((demographic) => (
                      <button
                        key={demographic.value}
                        className={`filter-chip ${selectedDemographic.includes(demographic.value) ? 'active' : ''}`}
                        onClick={() =>
                          setSelectedDemographic((prev) =>
                            prev.includes(demographic.value)
                              ? prev.filter((x) => x !== demographic.value)
                              : [...prev, demographic.value]
                          )
                        }
                      >
                        {demographic.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p style={{ fontSize: 12, fontWeight: 600, marginBottom: 8, color: 'hsl(var(--muted-foreground))' }}>IDIOMA</p>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {MANGADEX_LANGUAGE_FILTERS.map((lang) => (
                      <button
                        key={lang.value}
                        className={`filter-chip ${selectedLang === lang.value ? 'active' : ''}`}
                        onClick={() => chooseLanguage(lang.value)}
                      >
                        {lang.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', minHeight: 0, padding: '8px 32px 32px' }}>
        {searchError && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '12px 16px',
              borderRadius: 10,
              border: '1px solid hsl(0 83% 35%)',
              background: 'hsl(0 83% 12%)',
              color: 'hsl(0 83% 78%)',
              fontSize: 13,
              marginBottom: 16
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertCircle size={16} />
              <span>{searchError}</span>
            </div>
            <button
              className="btn btn-secondary"
              style={{ padding: '6px 12px', fontSize: 12 }}
              onClick={() => void runSearch(lastQuery, offset)}
              disabled={loading}
            >
              <RefreshCw size={13} />
              Tentar novamente
            </button>
          </div>
        )}

        {!hasSearched && results.length === 0 && !loading && (
          <div className="empty-state" style={{ marginTop: 40 }}>
            <div className="empty-state-icon" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <SearchIcon size={44} strokeWidth={1.5} />
            </div>
            <p className="empty-state-title">Busque seu próximo mangá favorito</p>
            <p className="empty-state-desc">Digite um título para pesquisar ou explore os mangás mais populares do MangaDex.</p>
            <button className="btn btn-secondary" style={{ marginTop: 8 }} onClick={() => void runSearch('', 0)}>
              Explorar populares
            </button>
          </div>
        )}

        {hasSearched && !loading && !searchError && results.length === 0 && (
          <div className="empty-state" style={{ marginTop: 40 }}>
            <div className="empty-state-icon">📭</div>
            <p className="empty-state-title">Nenhum mangá encontrado</p>
            <p className="empty-state-desc">
              {lastQuery
                ? `Sem resultados para "${lastQuery}" em ${formatMangaDexLanguage(selectedLang)}.`
                : `Sem resultados para os filtros atuais em ${formatMangaDexLanguage(selectedLang)}.`}
            </p>
            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              {selectedLang !== 'all' && (
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    chooseLanguage('all')
                  }}
                >
                  Buscar em todos os idiomas
                </button>
              )}
              {(selectedStatus.length > 0 || selectedDemographic.length > 0) && (
                <button className="btn btn-secondary" onClick={clearFilters}>
                  Limpar filtros
                </button>
              )}
            </div>
          </div>
        )}

        {loading && results.length === 0 && (
          <div className="manga-grid" style={{ padding: 0 }}>
            {Array(12)
              .fill(0)
              .map((_, i) => (
                <div key={i}>
                  <div className="shimmer" style={{ aspectRatio: '2/3', borderRadius: 12, marginBottom: 8 }} />
                  <div className="shimmer" style={{ height: 12, borderRadius: 6, width: '80%' }} />
                </div>
              ))}
          </div>
        )}

        {results.length > 0 && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
              <p style={{ fontSize: 12.5, color: 'hsl(var(--muted-foreground))' }}>
                {total} resultado(s) · exibindo {results.length}
                {lastQuery ? ` para "${lastQuery}"` : ' (populares)'}
              </p>
              <span className="filter-chip active" style={{ fontSize: 11, padding: '3px 10px', cursor: 'pointer' }} onClick={() => setShowFilters(true)}>
                Idioma: {formatMangaDexLanguage(selectedLang)}
              </span>
            </div>
            <div className="manga-grid" style={{ padding: 0 }}>
              {results.map((manga) => {
                const inLib = isInLibrary(manga.id)
                const title = getMangaTitle(manga)
                return (
                  <motion.div
                    key={manga.id}
                    className="manga-card"
                    title={title}
                    whileHover={{ y: -4, scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                    onClick={() => openMangaDetails(manga)}
                  >
                    <MangaCover src={getMangaCover(manga)} alt={title} className="manga-card-cover" />
                    <div className="manga-card-overlay">
                      <p className="manga-card-title">{title}</p>
                    </div>
                    {inLib && (
                      <div style={{ position: 'absolute', top: 8, left: 8, background: 'hsl(var(--primary) / 0.92)', borderRadius: 6, padding: '2px 7px', fontSize: 10, fontWeight: 700, color: '#fff', zIndex: 2 }}>
                        Na biblioteca
                      </div>
                    )}
                  </motion.div>
                )
              })}
            </div>
            {results.length < total && (
              <div style={{ textAlign: 'center', marginTop: 24 }}>
                <button className="btn btn-secondary" onClick={() => void runSearch(lastQuery, offset + LIMIT)} disabled={loading}>
                  {loading ? 'Carregando...' : 'Carregar mais'}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>

      <AnimatePresence>
        {selectedManga && (
          <div className="modal-overlay" onClick={() => setSelectedManga(null)}>
            <motion.div
              className="modal-content"
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              style={{ maxWidth: 760, maxHeight: '85vh', display: 'flex', flexDirection: 'column', gap: 0, padding: 0, overflow: 'hidden' }}
            >
              <div style={{ position: 'relative', height: 200, flexShrink: 0, overflow: 'hidden' }}>
                <MangaCover
                  src={getMangaCover(selectedManga, '512')}
                  alt={getMangaTitle(selectedManga)}
                  eager
                  className="manga-card-cover"
                  style={{ width: '100%', height: '100%', aspectRatio: 'auto', filter: 'blur(8px) brightness(0.4)', transform: 'scale(1.1)' }}
                />
                <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'flex-end', padding: '20px 24px', gap: 20 }}>
                  <MangaCover
                    src={getMangaCover(selectedManga, '256')}
                    alt={getMangaTitle(selectedManga)}
                    eager
                    iconSize={22}
                    style={{ width: 100, height: 140, borderRadius: 10, boxShadow: '0 8px 30px rgba(0,0,0,0.6)', flexShrink: 0 }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <h2 style={{ fontFamily: 'Outfit, sans-serif', fontWeight: 800, fontSize: 22, color: '#fff', marginBottom: 4 }}>
                      {getMangaTitle(selectedManga)}
                    </h2>
                    <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13 }}>{getMangaAuthor(selectedManga)}</p>
                    <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, marginTop: 4, textTransform: 'capitalize' }}>
                      {selectedManga.attributes.status} | {selectedManga.attributes.publicationDemographic || 'Geral'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedManga(null)}
                  aria-label="Fechar detalhes"
                  title="Fechar (Esc)"
                  style={{ position: 'absolute', top: 12, right: 12, background: 'rgba(0,0,0,0.6)', border: 'none', borderRadius: '50%', width: 32, height: 32, cursor: 'pointer', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(4px)' }}
                >
                  <X size={16} />
                </button>
              </div>

              <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16, overflowY: 'auto', flex: 1, minHeight: 0 }}>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    className="btn btn-primary"
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={() => handleReadOnline(selectedManga)}
                    disabled={chaptersLoading || readableVisibleChapters.length === 0}
                  >
                    {readButtonLabel}
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() => handleAddToLibrary(selectedManga)}
                    disabled={isInLibrary(selectedManga.id)}
                  >
                    <BookmarkPlus size={15} />
                    {isInLibrary(selectedManga.id) ? 'Na Biblioteca' : 'Adicionar'}
                  </button>
                </div>

                <div>
                  <p style={{ fontSize: 12, fontWeight: 600, color: 'hsl(var(--muted-foreground))', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Sinopse</p>
                  <p style={{ fontSize: 13, lineHeight: 1.7, color: 'hsl(var(--foreground))', maxHeight: 110, overflow: 'auto' }}>
                    {getMangaDescription(selectedManga) || 'Sem descrição disponível.'}
                  </p>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {(selectedManga.attributes?.tags || [])
                    .filter((t) => t.attributes.group === 'genre')
                    .slice(0, 8)
                    .map((t) => (
                      <span key={t.id} className="badge badge-reading" style={{ fontSize: 10 }}>
                        {t.attributes.name['pt-br'] || t.attributes.name.en || Object.values(t.attributes.name)[0] || ''}
                      </span>
                    ))}
                </div>

                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
                    <p style={{ fontSize: 12, fontWeight: 600, color: 'hsl(var(--muted-foreground))', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      Capítulos {chaptersLoading ? '(carregando...)' : `(${readableVisibleChapters.length}/${chaptersData.length})`}
                    </p>
                    <select
                      className="input"
                      style={{ width: 190, fontSize: 12, padding: '6px 8px' }}
                      value={selectedLang}
                      onChange={(e) => chooseLanguage(e.target.value)}
                    >
                      {MANGADEX_LANGUAGE_FILTERS.map((lang) => (
                        <option key={lang.value} value={lang.value}>
                          {lang.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ maxHeight: 230, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {chaptersError && !chaptersLoading && (
                      <div style={{ padding: '14px 12px', borderRadius: 8, border: '1px solid hsl(0 83% 35%)', background: 'hsl(0 83% 12%)', color: 'hsl(0 83% 78%)', fontSize: 12, textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
                        <span>{chaptersError}</span>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '5px 12px', fontSize: 12 }}
                          onClick={() => void loadChapters(selectedManga.id)}
                        >
                          <RefreshCw size={12} />
                          Tentar novamente
                        </button>
                      </div>
                    )}
                    {!chaptersLoading && !chaptersError && readableVisibleChapters.length === 0 && (
                      <div style={{ padding: '14px 12px', borderRadius: 8, border: '1px solid hsl(var(--border))', color: 'hsl(var(--muted-foreground))', fontSize: 12, textAlign: 'center' }}>
                        Nenhum capítulo legível em {formatMangaDexLanguage(selectedLang)}.
                        {selectedLang !== 'all' && chaptersData.length > 0 && (
                          <div style={{ marginTop: 8 }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '5px 12px', fontSize: 12 }}
                              onClick={() => chooseLanguage('all')}
                            >
                              Ver todos os idiomas ({chaptersData.length})
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    {readableVisibleChapters.map((chapter) => (
                      <button
                        key={chapter.id}
                        type="button"
                        style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid hsl(var(--border))', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, fontSize: 13, color: 'hsl(var(--foreground))', background: 'transparent', textAlign: 'left' }}
                        onClick={async () => {
                          await handleReadOnline(selectedManga, chapter.id)
                          setSelectedManga(null)
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = 'hsl(var(--secondary))')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      >
                        <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {chapter.attributes.chapter ? `Cap. ${chapter.attributes.chapter}` : 'Oneshot'}
                          {chapter.attributes.title ? ` — ${chapter.attributes.title}` : ''}
                          {` · ${getChapterGroupName(chapter)}`}
                        </span>
                        <span style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))', flexShrink: 0 }}>
                          {formatMangaDexLanguage(chapter.attributes.translatedLanguage)} | {chapter.attributes.pages} págs
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}
