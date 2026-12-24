import { ipcMain, dialog, app } from 'electron'
import * as fs from 'fs'
import * as path from 'path'
import axios from 'axios'
import JSZip from 'jszip'
import {
  getAllLibrary,
  getLibraryByStatus,
  addToLibrary,
  updateLibraryStatus,
  removeFromLibrary,
  getMangaById,
  getHistory,
  saveHistory,
  getRecentHistory,
  getAnnotations,
  saveAnnotation,
  deleteAnnotation,
  getSetting,
  setSetting,
  getAllSettings
} from '../db/queries'
import { parseCBZ } from '../parsers/cbz'
import { parseCBR } from '../parsers/cbr'
import { parseTXT, parseHTML } from '../parsers/text'
import { parseDOCX } from '../parsers/docx'

const MANGADEX_API = 'https://api.mangadex.org'
const MANGADEX_FEED_LIMIT = 500

function getMangaDexHeaders(): Record<string, string> {
  return {
    'User-Agent': `MiloDex/${app.getVersion() || '1.0.2'} (https://github.com/MiloRuback/MiloDex)`
  }
}

function shouldFilterLanguage(lang?: string): boolean {
  return Boolean(lang && lang !== 'all')
}

function buildMangaDexUrl(endpoint: string, params: Record<string, any> = {}): string {
  const searchParams = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== null && item !== '') {
          searchParams.append(key, String(item))
        }
      }
    } else {
      searchParams.append(key, String(value))
    }
  }
  const qs = searchParams.toString()
  return qs ? `${MANGADEX_API}${endpoint}?${qs}` : `${MANGADEX_API}${endpoint}`
}

async function mangadexGet<T = any>(endpoint: string, params: Record<string, any> = {}, timeout = 15000): Promise<T> {
  const url = buildMangaDexUrl(endpoint, params)
  const response = await axios.get<T>(url, {
    timeout,
    headers: getMangaDexHeaders()
  })
  return response.data
}

function formatAxiosError(err: any, fallback: string): string {
  const detail =
    err?.response?.data?.errors?.[0]?.detail ||
    err?.response?.data?.errors?.[0]?.title
  if (detail) return `${fallback}: ${detail}`
  if (err?.response?.status) return `${fallback} (HTTP ${err.response.status})`
  return err?.message || fallback
}

function buildMangaDexPageUrls(baseUrl: string, hash: string, filenames: string[], quality: 'data' | 'data-saver'): string[] {
  return filenames.map((filename) => `${baseUrl}/${quality}/${hash}/${filename}`)
}

function assertMangaDexImageUrl(imageUrl: string): void {
  const parsed = new URL(imageUrl)
  const isMangaDexHome =
    parsed.protocol === 'https:' &&
    (parsed.hostname === 'mangadex.network' || parsed.hostname.endsWith('.mangadex.network'))
  const isMangaDexUploads = parsed.protocol === 'https:' && parsed.hostname === 'uploads.mangadex.org'
  if (!isMangaDexHome && !isMangaDexUploads) {
    throw new Error('URL de imagem fora do MangaDex bloqueada por seguranca.')
  }
}

export function registerAllHandlers(): void {
  // ─── Library ────────────────────────────────────────────────────────────────
  ipcMain.handle('library:getAll', () => getAllLibrary())
  ipcMain.handle('library:getByStatus', (_e, status: string) => getLibraryByStatus(status))
  ipcMain.handle('library:add', (_e, entry) => addToLibrary(entry))
  ipcMain.handle('library:updateStatus', (_e, id: string, status: string) =>
    updateLibraryStatus(id, status)
  )
  ipcMain.handle('library:remove', (_e, id: string) => removeFromLibrary(id))
  ipcMain.handle('library:getById', (_e, id: string) => getMangaById(id))

  // ─── History ─────────────────────────────────────────────────────────────────
  ipcMain.handle('history:get', (_e, mangaId: string) => getHistory(mangaId))
  ipcMain.handle('history:save', (_e, entry) => saveHistory(entry))
  ipcMain.handle('history:getRecent', (_e, limit?: number) => getRecentHistory(limit))

  // ─── Annotations ─────────────────────────────────────────────────────────────
  ipcMain.handle(
    'annotations:get',
    (_e, mangaId: string, chapterId: string, pageIndex: number) =>
      getAnnotations(mangaId, chapterId, pageIndex)
  )
  ipcMain.handle('annotations:save', (_e, annotation) => saveAnnotation(annotation))
  ipcMain.handle('annotations:delete', (_e, id: string) => deleteAnnotation(id))

  // ─── Settings ─────────────────────────────────────────────────────────────────
  ipcMain.handle('settings:get', (_e, key: string) => getSetting(key))
  ipcMain.handle('settings:set', (_e, key: string, value: string) => setSetting(key, value))
  ipcMain.handle('settings:getAll', () => getAllSettings())

  // ─── File System ──────────────────────────────────────────────────────────────
  ipcMain.handle('files:openPicker', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Abrir arquivo no MiloDex',
      filters: [
        {
          name: 'Todos os formatos suportados',
          extensions: ['cbz', 'cbr', 'epub', 'pdf', 'txt', 'htm', 'html', 'docx', 'doc']
        },
        { name: 'Mangá/Quadrinhos', extensions: ['cbz', 'cbr'] },
        { name: 'E-books', extensions: ['epub', 'pdf'] },
        { name: 'Documentos', extensions: ['docx', 'doc', 'txt', 'htm', 'html'] }
      ],
      properties: ['openFile', 'multiSelections']
    })
    return result.canceled ? [] : result.filePaths
  })

  ipcMain.handle('files:parse', async (_e, filePath: string) => {
    const ext = path.extname(filePath).toLowerCase()
    try {
      switch (ext) {
        case '.cbz':
          return { type: 'images', pages: await parseCBZ(filePath) }
        case '.cbr': {
          const result = await parseCBR(filePath)
          if (result.error) return { type: 'error', error: result.error }
          return { type: 'images', pages: result.pages }
        }
        case '.txt':
          return { type: 'html', html: parseTXT(filePath) }
        case '.htm':
        case '.html':
          return { type: 'html', html: parseHTML(filePath) }
        case '.docx':
        case '.doc':
          return { type: 'html', html: await parseDOCX(filePath) }
        case '.pdf':
          return { type: 'pdf', path: filePath }
        case '.epub':
          return { type: 'epub', path: filePath }
        default:
          return { type: 'error', error: `Formato ${ext} não suportado.` }
      }
    } catch (err: any) {
      return { type: 'error', error: err.message || 'Erro ao processar arquivo' }
    }
  })

  ipcMain.handle('files:readAsBase64', (_e, filePath: string) => {
    try {
      const buffer = fs.readFileSync(filePath)
      return buffer.toString('base64')
    } catch {
      return null
    }
  })

  ipcMain.handle('files:getMetadata', (_e, filePath: string) => {
    try {
      const stat = fs.statSync(filePath)
      return {
        name: path.basename(filePath, path.extname(filePath)),
        ext: path.extname(filePath).toLowerCase(),
        size: stat.size,
        path: filePath
      }
    } catch {
      return null
    }
  })

  // ─── Image annotation upload ──────────────────────────────────────────────────
  ipcMain.handle('files:pickImage', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Selecionar imagem para anotação',
      filters: [{ name: 'Imagens', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp'] }],
      properties: ['openFile']
    })
    if (result.canceled || result.filePaths.length === 0) return null
    const filePath = result.filePaths[0]
    const buffer = fs.readFileSync(filePath)
    const ext = path.extname(filePath).toLowerCase().replace('.', '')
    const mime =
      ext === 'png'
        ? 'image/png'
        : ext === 'gif'
          ? 'image/gif'
          : ext === 'webp'
            ? 'image/webp'
            : 'image/jpeg'
    return `data:${mime};base64,${buffer.toString('base64')}`
  })

  // ─── MangaDex API ─────────────────────────────────────────────────────────────
  ipcMain.handle(
    'mangadex:search',
    async (
      _e,
      query: string,
      filters: {
        status?: string[]
        genres?: string[]
        demographic?: string[]
        language?: string
        limit?: number
        offset?: number
      }
    ) => {
      try {
        const trimmedQuery = (query || '').trim()
        const params: Record<string, any> = {
          limit: filters.limit || 24,
          offset: filters.offset || 0,
          'includes[]': ['cover_art', 'author'],
          'contentRating[]': ['safe', 'suggestive', 'erotica']
        }
        if (trimmedQuery) {
          params.title = trimmedQuery
          params['order[relevance]'] = 'desc'
        } else {
          params['order[followedCount]'] = 'desc'
        }
        if (filters.status && filters.status.length > 0) {
          params['status[]'] = filters.status
        }
        if (filters.genres && filters.genres.length > 0) {
          params['includedTags[]'] = filters.genres
        }
        if (filters.demographic && filters.demographic.length > 0) {
          params['publicationDemographic[]'] = filters.demographic
        }
        if (shouldFilterLanguage(filters.language)) {
          params['availableTranslatedLanguage[]'] = [filters.language]
        }
        return await mangadexGet('/manga', params)
      } catch (err: any) {
        throw new Error(formatAxiosError(err, 'Erro ao buscar no MangaDex'))
      }
    }
  )

  ipcMain.handle('mangadex:getManga', async (_e, id: string) => {
    try {
      const data = await mangadexGet(`/manga/${id}`, {
        'includes[]': ['cover_art', 'author', 'artist']
      })
      return data.data
    } catch (err: any) {
      throw new Error(formatAxiosError(err, 'Erro ao buscar mangá'))
    }
  })

  ipcMain.handle(
    'mangadex:getChapters',
    async (
      _e,
      mangaId: string,
      lang = 'pt-br',
      limit = 100,
      offset = 0
    ) => {
      try {
        const pageLimit = Math.min(Math.max(limit || 100, 1), MANGADEX_FEED_LIMIT)
        const params: Record<string, any> = {
          limit: pageLimit,
          offset,
          'order[chapter]': 'asc',
          'order[publishAt]': 'asc',
          'includes[]': ['scanlation_group', 'user'],
          includeExternalUrl: 0,
          includeEmptyPages: 0
        }
        if (shouldFilterLanguage(lang)) {
          params['translatedLanguage[]'] = [lang]
        }

        return await mangadexGet(`/manga/${mangaId}/feed`, params)
      } catch (err: any) {
        throw new Error(formatAxiosError(err, 'Erro ao buscar capítulos'))
      }
    }
  )

  ipcMain.handle('mangadex:getChapterImages', async (_e, chapterId: string) => {
    try {
      const { baseUrl, chapter } = await mangadexGet(`/at-home/server/${chapterId}`)
      const data = Array.isArray(chapter?.data) ? chapter.data : []
      const saver = Array.isArray(chapter?.dataSaver) ? chapter.dataSaver : []
      if (!baseUrl || !chapter?.hash || (data.length === 0 && saver.length === 0)) {
        throw new Error('Este capitulo nao possui paginas hospedadas no MangaDex.')
      }
      const pages = buildMangaDexPageUrls(baseUrl, chapter.hash, data, 'data')
      const dataSaver = buildMangaDexPageUrls(baseUrl, chapter.hash, saver, 'data-saver')
      return { pages, dataSaver }
    } catch (err: any) {
      throw new Error(formatAxiosError(err, 'Erro ao buscar imagens do capítulo'))
    }
  })

  ipcMain.handle('mangadex:getImageDataUrl', async (_e, imageUrl: string) => {
    try {
      assertMangaDexImageUrl(imageUrl)
      let lastError: any
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const imageRes = await axios.get(imageUrl, {
            responseType: 'arraybuffer',
            timeout: 25000,
            headers: {
              ...getMangaDexHeaders(),
              Referer: 'https://mangadex.org/'
            }
          })
          const contentType = imageRes.headers['content-type'] || 'image/jpeg'
          return `data:${contentType};base64,${Buffer.from(imageRes.data).toString('base64')}`
        } catch (err: any) {
          lastError = err
          const status = err?.response?.status
          if (status && status < 500 && status !== 429 && status !== 403) break
          if (attempt < 2) {
            await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)))
          }
        }
      }
      throw lastError
    } catch (err: any) {
      throw new Error(formatAxiosError(err, 'Erro ao recuperar imagem do MangaDex'))
    }
  })

  ipcMain.handle(
    'mangadex:getTrending',
    async () => {
      try {
        return await mangadexGet('/manga', {
          limit: 12,
          'includes[]': ['cover_art'],
          'order[followedCount]': 'desc',
          'contentRating[]': ['safe', 'suggestive'],
          hasAvailableChapters: true
        })
      } catch (err: any) {
        throw new Error(formatAxiosError(err, 'Erro ao buscar destaques'))
      }
    }
  )

  // ─── Download Chapter as CBZ ──────────────────────────────────────────────────
  ipcMain.handle(
    'mangadex:downloadChapter',
    async (_e, chapterId: string, mangaTitle: string, chapterNumber: string) => {
      try {
        // Get image URLs
        const { baseUrl, chapter } = await mangadexGet(`/at-home/server/${chapterId}`)
        const data = Array.isArray(chapter?.data) ? chapter.data : []
        const saver = Array.isArray(chapter?.dataSaver) ? chapter.dataSaver : []
        const quality = data.length > 0 ? 'data' : 'data-saver'
        const files = data.length > 0 ? data : saver
        if (!baseUrl || !chapter?.hash || files.length === 0) {
          throw new Error('Este capitulo nao possui paginas hospedadas no MangaDex.')
        }
        const imageUrls = buildMangaDexPageUrls(baseUrl, chapter.hash, files, quality)

        // Download all images
        const zip = new JSZip()
        const folder = zip.folder(`${mangaTitle} - Chapter ${chapterNumber}`)!
        for (let i = 0; i < imageUrls.length; i++) {
          const imgRes = await axios.get(imageUrls[i], {
            responseType: 'arraybuffer',
            timeout: 30000,
            headers: {
              ...getMangaDexHeaders(),
              Referer: 'https://mangadex.org/'
            }
          })
          const ext = path.extname(imageUrls[i]).split('?')[0] || '.jpg'
          folder.file(`page_${String(i + 1).padStart(3, '0')}${ext}`, imgRes.data)
        }

        // Save CBZ
        const downloadsPath = app.getPath('downloads')
        const safeName = `${mangaTitle} - Ch.${chapterNumber}`
          .replace(/[<>:"/\\|?*]/g, '_')
        const outputPath = path.join(downloadsPath, `${safeName}.cbz`)

        const content = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
        fs.writeFileSync(outputPath, content)

        return { success: true, path: outputPath }
      } catch (err: any) {
        return { success: false, error: formatAxiosError(err, 'Erro ao baixar capítulo') }
      }
    }
  )

  console.log('[MiloDex] IPC handlers registered')
}
