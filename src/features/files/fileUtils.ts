import { File, FileArchive, FileCode, FileImage, FileText, Folder, Link2 } from 'lucide-react-native'
import type { NativeFileEntry } from '../../../modules/lockin-ssh'
import type { FileSort } from '../../store/useLockinStore'
import type { IconType } from '../../ui'

const CODE = /\.(js|jsx|ts|tsx|py|rb|go|rs|java|kt|c|h|cpp|cs|php|sh|bash|zsh|json|ya?ml|toml|ini|conf|env|sql|html|css|scss|lua|swift|vue|svelte|dockerfile|xml)$/i
const IMAGE = /\.(png|jpe?g|gif|webp|svg|bmp|ico|heic)$/i
const ARCHIVE = /\.(zip|tar|gz|tgz|bz2|xz|7z|rar|zst)$/i
const TEXT = /\.(txt|md|log|csv|rst)$/i
const BINARY = /\.(png|jpe?g|gif|webp|bmp|ico|heic|zip|tar|gz|tgz|bz2|xz|7z|rar|zst|mp3|mp4|mov|mkv|wav|flac|pdf|so|o|a|bin|exe|dll|class|jar|apk|iso|img|db|sqlite)$/i

export function iconFor(e: NativeFileEntry): IconType {
  if (e.type === 'dir') return Folder
  if (e.type === 'symlink') return Link2
  if (CODE.test(e.name) || /^(Makefile|Dockerfile|\.bashrc|\.profile|\.zshrc)$/.test(e.name)) return FileCode
  if (IMAGE.test(e.name)) return FileImage
  if (ARCHIVE.test(e.name)) return FileArchive
  if (TEXT.test(e.name)) return FileText
  return File
}

export function isLikelyBinary(e: NativeFileEntry) {
  return BINARY.test(e.name)
}

export function parentOf(path: string) {
  if (path === '/' || !path) return '/'
  const trimmed = path.replace(/\/+$/, '')
  const idx = trimmed.lastIndexOf('/')
  return idx <= 0 ? '/' : trimmed.slice(0, idx)
}

export function joinPath(dir: string, name: string) {
  return dir === '/' ? `/${name}` : `${dir.replace(/\/+$/, '')}/${name}`
}

export function baseName(path: string) {
  if (path === '/') return '/'
  return path.replace(/\/+$/, '').split('/').pop() || '/'
}

export function shellQuote(s: string) {
  return `'${s.replace(/'/g, `'\\''`)}'`
}

export function sortEntries(entries: NativeFileEntry[], sort: FileSort) {
  return [...entries].sort((a, b) => {
    const ad = a.type === 'dir' ? 0 : 1
    const bd = b.type === 'dir' ? 0 : 1
    if (ad !== bd) return ad - bd
    if (sort === 'size' && a.size !== b.size) return b.size - a.size
    if (sort === 'modified' && a.modifiedAt !== b.modifiedAt) return b.modifiedAt - a.modifiedAt
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  })
}
