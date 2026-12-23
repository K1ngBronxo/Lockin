import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { FlashList } from '@shopify/flash-list'
import * as DocumentPicker from 'expo-document-picker'
import * as Clipboard from 'expo-clipboard'
import * as Sharing from 'expo-sharing'
import {
  ArrowUp,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  FilePlus2,
  FileText,
  FolderOpen,
  FolderPlus,
  House,
  Info,
  LayoutGrid,
  List,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Share2,
  SlidersHorizontal,
  SquareTerminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react-native'
import type { NativeFileEntry } from '../../../modules/lockin-ssh'
import { useTheme } from '../../theme/useTheme'
import { useLayout } from '../../hooks/useLayout'
import { useBackHandler } from '../../hooks/useBackHandler'
import { haptic } from '../../hooks/useHaptics'
import { useBottomSpace } from '../../hooks/useBottomSpace'
import { radius, space } from '../../theme/tokens'
import { hostKey, useLockinStore, type FileSort } from '../../store/useLockinStore'
import { formatBytes, formatRelativeTime, sshClient } from '../../services/sshClient'
import {
  Button,
  Divider,
  EmptyState,
  IconButton,
  Input,
  ListRow,
  Page,
  Section,
  Segmented,
  Sheet,
  sheetsClosed,
  T,
  ToggleRow,
} from '../../ui'
import { baseName, iconFor, isLikelyBinary, joinPath, parentOf, shellQuote, sortEntries } from './fileUtils'
import { EditorSheet } from './EditorSheet'

interface PickedFile {
  name: string
  uri: string
  size: number
  selected: boolean
}

export function FilesScreen({ active }: { active: boolean }) {
  const p = useTheme()
  const { size, width, gutter } = useLayout()
  const session = useLockinStore((s) => s.session)
  const sessionId = session?.sessionId
  const homeDir = session?.homeDir || '/'
  const prefs = useLockinStore((s) => s.prefs)
  const setPrefs = useLockinStore((s) => s.setPrefs)
  const enqueueUploads = useLockinStore((s) => s.enqueueUploads)
  const notify = useLockinStore((s) => s.notify)
  const toggleBookmark = useLockinStore((s) => s.toggleBookmark)
  const runInTerminal = useLockinStore((s) => s.runInTerminal)
  const transfers = useLockinStore((s) => s.transfers)

  const [currentPath, setCurrentPath] = useState(homeDir)
  const [entries, setEntries] = useState<NativeFileEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const bottomSpace = useBottomSpace()
  const historyRef = useRef<string[]>([])
  const requestRef = useRef(0)
  const loadedRef = useRef(false)

  const [viewSheet, setViewSheet] = useState(false)
  const [newSheet, setNewSheet] = useState<null | 'menu' | 'folder' | 'file'>(null)
  const [newName, setNewName] = useState('')
  const [uploadSheet, setUploadSheet] = useState(false)
  const [picked, setPicked] = useState<PickedFile[]>([])
  const [actionEntry, setActionEntry] = useState<NativeFileEntry | null>(null)
  const [infoEntry, setInfoEntry] = useState<NativeFileEntry | null>(null)
  const [renameTarget, setRenameTarget] = useState<NativeFileEntry | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [editorEntry, setEditorEntry] = useState<NativeFileEntry | null>(null)

  const bookmarks = session ? prefs.bookmarks[hostKey(session)] ?? [] : []
  const isBookmarked = bookmarks.includes(currentPath)

  /**
   * Loads a directory. Out-of-order responses are dropped so a slow listing
   * never overwrites the folder you navigated to after it.
   */
  const load = useCallback(
    async (target: string, opts: { push?: boolean } = {}) => {
      if (!sessionId) return
      const req = ++requestRef.current
      setLoading(true)
      setLoadError(null)
      try {
        const res = await sshClient.listDirectory(sessionId, target)
        if (req !== requestRef.current) return
        setCurrentPath((prev) => {
          if (opts.push && prev !== res.path) historyRef.current.push(prev)
          return res.path
        })
        setEntries(res.entries)
        if (opts.push) setSearch('')
      } catch (err) {
        if (req !== requestRef.current) return
        const msg = err instanceof Error ? err.message : 'Unable to open folder'
        if (opts.push) notify(msg, 'negative', 3600)
        else setLoadError(msg)
      } finally {
        if (req === requestRef.current) setLoading(false)
      }
    },
    [sessionId, notify],
  )

  // Load home once per session. Depends on the session id only: latency
  // updates replace the session object and must not reset the folder.
  useEffect(() => {
    if (!sessionId) return
    // After a reconnect, stay in the folder that was open.
    if (loadedRef.current) {
      void load(currentPath)
      return
    }
    loadedRef.current = true
    void load(homeDir)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId])

  // Refresh the folder when an upload into it finishes
  const completedHere = transfers.filter((t) => t.status === 'complete' && t.destDir === currentPath).length
  const lastCompleted = useRef(completedHere)
  useEffect(() => {
    if (completedHere > lastCompleted.current) void load(currentPath)
    lastCompleted.current = completedHere
  }, [completedHere, currentPath, load])

  const open = (path: string) => void load(path, { push: true })
  const goUp = () => {
    if (currentPath === '/') return
    void load(parentOf(currentPath), { push: true })
  }

  useBackHandler(active && (historyRef.current.length > 0 || currentPath !== homeDir), () => {
    const prev = historyRef.current.pop()
    if (prev) {
      void load(prev)
      return true
    }
    if (currentPath !== homeDir) {
      void load(homeDir)
      return true
    }
    return false
  })

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    let list = prefs.showHidden ? entries : entries.filter((e) => !e.name.startsWith('.'))
    if (q) list = list.filter((e) => e.name.toLowerCase().includes(q))
    return sortEntries(list, prefs.fileSort)
  }, [entries, search, prefs.showHidden, prefs.fileSort])

  const hiddenCount = useMemo(() => entries.filter((e) => e.name.startsWith('.')).length, [entries])

  const crumbs = useMemo(() => {
    const parts = currentPath.split('/').filter(Boolean)
    return parts.map((seg, i) => ({ seg, path: `/${parts.slice(0, i + 1).join('/')}` }))
  }, [currentPath])

  const gridColumns = Math.max(2, Math.floor((Math.min(width, 1200) - gutter * 2) / 168))
  const isGrid = prefs.fileView === 'grid'

  // ---------- actions ----------

  const pickFiles = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: Platform.OS === 'ios', type: '*/*' })
      if (result.canceled) return
      setPicked((prev) => [...prev, ...result.assets.map((a) => ({ name: a.name, uri: a.uri, size: a.size ?? 0, selected: true }))])
    } catch (err) {
      Alert.alert('Could not open picker', err instanceof Error ? err.message : 'Try again')
    }
  }

  const sendPicked = async () => {
    const selected = picked.filter((f) => f.selected)
    if (!selected.length) return
    setUploadSheet(false)
    setPicked([])
    await enqueueUploads(selected, currentPath)
  }

  const createItem = async () => {
    if (!sessionId || (newSheet !== 'folder' && newSheet !== 'file') || !newName.trim()) return
    const name = newName.trim()
    try {
      if (newSheet === 'folder') await sshClient.mkdir(sessionId, currentPath, name)
      else await sshClient.touch(sessionId, currentPath, name)
      notify(`Created ${name}`, 'positive')
      setNewSheet(null)
      setNewName('')
      await load(currentPath)
    } catch (err) {
      Alert.alert('Could not create', err instanceof Error ? err.message : 'Try again')
    }
  }

  const rename = async () => {
    if (!sessionId || !renameTarget || !renameDraft.trim()) return
    const target = renameTarget
    const next = joinPath(parentOf(target.path), renameDraft.trim())
    try {
      await sshClient.rename(sessionId, target.path, next)
      setRenameTarget(null)
      notify(`Renamed to ${renameDraft.trim()}`, 'positive')
      await load(currentPath)
    } catch (err) {
      Alert.alert('Could not rename', err instanceof Error ? err.message : 'Try again')
    }
  }

  const remove = (entry: NativeFileEntry) => {
    if (!sessionId) return
    Alert.alert(`Delete ${entry.name}?`, entry.type === 'dir' ? 'The folder and everything in it is removed from the server.' : 'The file is removed from the server.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await sshClient.deletePath(sessionId, entry.path)
              notify(`Deleted ${entry.name}`)
              await load(currentPath)
            } catch (err) {
              Alert.alert('Could not delete', err instanceof Error ? err.message : 'Try again')
            }
          })()
        },
      },
    ])
  }

  const download = async (entry: NativeFileEntry, share = false) => {
    if (!sessionId) return
    try {
      useLockinStore.getState().setProgressNotice(`Downloading ${entry.name}`)
      const saved = await sshClient.downloadFile(sessionId, entry.path)
      if (share && (await Sharing.isAvailableAsync())) {
        useLockinStore.getState().clearNotice()
        await sheetsClosed()
        await Sharing.shareAsync(saved.startsWith('file://') ? saved : `file://${saved}`, { dialogTitle: entry.name })
      } else {
        notify(Platform.OS === 'ios' ? `Saved ${entry.name}. Find it in Files, under Lock in` : `Saved ${entry.name} to Lock in downloads`, 'positive', 3200)
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Download failed', 'negative', 3600)
    }
  }

  const openEntry = (e: NativeFileEntry) => {
    haptic('select')
    if (e.type === 'dir') open(e.path)
    else if (isLikelyBinary(e)) setActionEntry(e)
    else setEditorEntry(e)
  }

  const copyPath = async (path: string) => {
    await Clipboard.setStringAsync(path)
    notify('Path copied')
  }

  // ---------- render ----------

  const renderRow = ({ item }: { item: NativeFileEntry }) => {
    const Icon = iconFor(item)
    const meta =
      item.type === 'dir'
        ? `${formatRelativeTime(item.modifiedAt)}`
        : `${formatBytes(item.size)} · ${formatRelativeTime(item.modifiedAt)}`
    if (isGrid) {
      return (
        <View style={{ padding: space.xs, flex: 1, width: '100%' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.name}, ${item.type === 'dir' ? 'folder' : formatBytes(item.size)}`}
            onPress={() => openEntry(item)}
            onLongPress={() => {
              haptic('medium')
              setActionEntry(item)
            }}
            style={({ pressed }) => [
              styles.tile,
              { backgroundColor: pressed ? p.raised : p.card, borderColor: p.hairline },
            ]}
          >
            <View style={[styles.tileIcon, { backgroundColor: p.raised }]}>
              <Icon size={20} color={item.type === 'dir' ? p.text : p.textSecondary} strokeWidth={1.75} />
            </View>
            <View style={{ gap: 2 }}>
              <T variant="label" numberOfLines={1}>
                {item.name}
              </T>
              <T variant="meta" tone="muted" mono numberOfLines={1}>
                {item.type === 'dir' ? 'Folder' : formatBytes(item.size)}
              </T>
            </View>
          </Pressable>
        </View>
      )
    }
    return (
      <ListRow
        leading={
          <View style={styles.rowIcon}>
            <Icon size={18} color={item.type === 'dir' ? p.text : p.textMuted} strokeWidth={1.75} />
          </View>
        }
        title={item.name}
        subtitle={meta}
        monoSubtitle
        onPress={() => openEntry(item)}
        onLongPress={() => {
          haptic('medium')
          setActionEntry(item)
        }}
        trailing={
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {size !== 'compact' ? (
              <T variant="meta" mono tone="muted" style={{ marginRight: space.sm }}>
                {item.permissions}
              </T>
            ) : null}
            <IconButton icon={MoreVertical} label={`Actions for ${item.name}`} size={36} tone="muted" onPress={() => setActionEntry(item)} />
          </View>
        }
      />
    )
  }

  const header = (
    <Page style={{ gap: space.md, paddingTop: size === 'compact' ? space.lg : space.xxl, paddingBottom: space.sm, paddingHorizontal: isGrid ? space.xs : space.sm }}>
      <View style={styles.titleRow}>
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="title" weight="medium" numberOfLines={1}>
            {currentPath === homeDir ? 'Home' : baseName(currentPath)}
          </T>
          <T variant="meta" mono tone="muted" numberOfLines={1}>
            {visible.length} {visible.length === 1 ? 'item' : 'items'}
            {!prefs.showHidden && hiddenCount ? ` · ${hiddenCount} hidden` : ''}
          </T>
        </View>
        <IconButton icon={Search} label="Search this folder" active={searchOpen} onPress={() => setSearchOpen((v) => !v)} />
        <IconButton icon={isBookmarked ? BookmarkCheck : Bookmark} label={isBookmarked ? 'Remove bookmark' : 'Bookmark this folder'} tone={isBookmarked ? 'accent' : 'default'} onPress={() => toggleBookmark(currentPath)} />
        <IconButton icon={SlidersHorizontal} label="View options" onPress={() => setViewSheet(true)} />
      </View>

      <View style={[styles.pathBar, { backgroundColor: p.card, borderColor: p.hairline }]}>
        <IconButton icon={ArrowUp} label="Up one folder" size={36} disabled={currentPath === '/'} onPress={goUp} />
        <View style={[styles.pathDivider, { backgroundColor: p.hairline }]} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.crumbs}>
          <Pressable accessibilityRole="button" accessibilityLabel="Root folder" onPress={() => open('/')} hitSlop={6} style={styles.crumb}>
            <T variant="caption" mono tone={crumbs.length === 0 ? 'primary' : 'muted'}>
              /
            </T>
          </Pressable>
          {crumbs.map((c, i) => (
            <View key={c.path} style={styles.crumbItem}>
              {i > 0 ? <ChevronRight size={12} color={p.textMuted} strokeWidth={1.75} /> : null}
              <Pressable accessibilityRole="button" accessibilityLabel={`Open ${c.seg}`} onPress={() => open(c.path)} hitSlop={6} style={styles.crumb}>
                <T variant="caption" mono weight={i === crumbs.length - 1 ? 'medium' : 'regular'} tone={i === crumbs.length - 1 ? 'primary' : 'secondary'}>
                  {c.seg}
                </T>
              </Pressable>
            </View>
          ))}
        </ScrollView>
        <IconButton icon={House} label="Home folder" size={36} disabled={currentPath === homeDir} onPress={() => open(homeDir)} />
      </View>

      {searchOpen ? (
        <Input
          icon={Search}
          value={search}
          onChangeText={setSearch}
          placeholder="Filter by name"
          autoFocus
          trailing={search ? <IconButton icon={X} label="Clear search" size={32} onPress={() => setSearch('')} /> : null}
        />
      ) : null}

      {bookmarks.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
          {bookmarks.map((b) => {
            const here = b === currentPath
            return (
              <Pressable
                key={b}
                accessibilityRole="button"
                accessibilityLabel={`Open bookmark ${b}`}
                onPress={() => open(b)}
                onLongPress={() => void copyPath(b)}
                style={[styles.chip, { backgroundColor: here ? p.raised : 'transparent', borderColor: here ? p.hairlineStrong : p.hairline }]}
              >
                <Bookmark size={12} color={here ? p.accentInk : p.textMuted} strokeWidth={1.75} />
                <T variant="meta" mono tone={here ? 'primary' : 'secondary'}>
                  {baseName(b)}
                </T>
              </Pressable>
            )
          })}
        </ScrollView>
      ) : null}

      <View style={styles.toolbar}>
        <Button label="Upload" icon={Upload} variant="accent" size="sm" onPress={() => setUploadSheet(true)} />
        <Button label="New" icon={Plus} variant="secondary" size="sm" onPress={() => setNewSheet('menu')} />
        <View style={{ flex: 1 }} />
        <Segmented
          compact
          value={prefs.fileView}
          onChange={(v) => setPrefs({ fileView: v })}
          options={[
            { value: 'list', label: 'List', icon: List },
            { value: 'grid', label: 'Grid', icon: LayoutGrid },
          ]}
        />
      </View>
    </Page>
  )

  const selectedCount = picked.filter((f) => f.selected).length

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <FlashList
        key={isGrid ? `grid-${gridColumns}` : 'list'}
        data={visible}
        numColumns={isGrid ? gridColumns : 1}
        estimatedItemSize={isGrid ? 120 : 60}
        keyExtractor={(item) => item.path}
        ListHeaderComponent={header}
        renderItem={renderRow}
        contentContainerStyle={{ paddingHorizontal: Math.max(gutter - (isGrid ? space.xs : space.sm), 0) + Math.max(0, (width - 1200) / 2), paddingBottom: space.x3 + bottomSpace }}
        scrollIndicatorInsets={{ bottom: bottomSpace }}
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load(currentPath)} tintColor={p.accent} colors={[p.accent]} progressBackgroundColor={p.card} />}
        ListEmptyComponent={
          loading ? null : loadError ? (
            <EmptyState icon={FolderOpen} title="Could not open this folder" body={loadError} action={<Button label="Try again" size="sm" onPress={() => void load(currentPath)} />} />
          ) : search ? (
            <EmptyState icon={Search} title="No matches" body={`Nothing named like “${search}” here`} />
          ) : (
            <EmptyState
              icon={FolderOpen}
              title="This folder is empty"
              body={!prefs.showHidden && hiddenCount ? `${hiddenCount} hidden items. Turn on hidden files in view options.` : 'Upload from your phone or create a file'}
            />
          )
        }
      />

      {/* View options */}
      <Sheet visible={viewSheet} onClose={() => setViewSheet(false)} title="View options">
        <Section title="Sort by">
          <Segmented<FileSort>
            value={prefs.fileSort}
            onChange={(v) => setPrefs({ fileSort: v })}
            options={[
              { value: 'name', label: 'Name' },
              { value: 'modified', label: 'Modified' },
              { value: 'size', label: 'Size' },
            ]}
          />
        </Section>
        <Section title="Layout">
          <Segmented
            value={prefs.fileView}
            onChange={(v) => setPrefs({ fileView: v })}
            options={[
              { value: 'list', label: 'List', icon: List },
              { value: 'grid', label: 'Grid', icon: LayoutGrid },
            ]}
          />
        </Section>
        <ToggleRow title="Show hidden files" subtitle="Names that start with a dot" value={prefs.showHidden} onChange={(v) => setPrefs({ showHidden: v })} />
        <Divider />
        <ListRow icon={Copy} title="Copy folder path" subtitle={currentPath} monoSubtitle onPress={() => { setViewSheet(false); void copyPath(currentPath) }} />
        <ListRow icon={SquareTerminal} title="Open in terminal" subtitle={`cd ${currentPath}`} monoSubtitle onPress={() => { setViewSheet(false); runInTerminal(`cd ${shellQuote(currentPath)}`) }} />
      </Sheet>

      {/* New menu and name entry */}
      <Sheet
        visible={newSheet !== null}
        onClose={() => setNewSheet(null)}
        title={newSheet === 'folder' ? 'New folder' : newSheet === 'file' ? 'New file' : 'Create'}
        subtitle={`In ${currentPath}`}
        footer={
          newSheet === 'folder' || newSheet === 'file' ? (
            <>
              <Button label="Cancel" variant="secondary" onPress={() => setNewSheet(null)} flex />
              <Button label="Create" variant="primary" disabled={!newName.trim()} onPress={() => void createItem()} flex />
            </>
          ) : undefined
        }
      >
        {newSheet === 'menu' ? (
          <View>
            <ListRow icon={FolderPlus} title="Folder" onPress={() => { setNewName(''); setNewSheet('folder') }} />
            <ListRow icon={FilePlus2} title="Empty file" onPress={() => { setNewName(''); setNewSheet('file') }} />
            <ListRow icon={Upload} title="Upload from phone" onPress={() => { setNewSheet(null); setUploadSheet(true) }} />
          </View>
        ) : (
          <Input
            label="Name"
            value={newName}
            onChangeText={setNewName}
            placeholder={newSheet === 'folder' ? 'backups' : 'notes.txt'}
            autoFocus
            mono
            onSubmitEditing={() => void createItem()}
          />
        )}
      </Sheet>

      {/* Upload */}
      <Sheet
        visible={uploadSheet}
        onClose={() => setUploadSheet(false)}
        title="Upload to server"
        subtitle={`Files go to ${currentPath}`}
        footer={
          <>
            <Button label="Cancel" variant="secondary" onPress={() => { setUploadSheet(false); setPicked([]) }} flex />
            <Button
              label={selectedCount ? `Upload ${selectedCount} ${selectedCount === 1 ? 'file' : 'files'}` : 'Upload'}
              variant="accent"
              disabled={!selectedCount}
              onPress={() => void sendPicked()}
              flex
            />
          </>
        }
      >
        <Button label={picked.length ? 'Add more files' : 'Choose files'} icon={Plus} variant="secondary" onPress={() => void pickFiles()} />
        {picked.length > 0 ? (
          <View>
            {picked.map((f, idx) => (
              <ListRow
                key={`${f.uri}-${idx}`}
                leading={
                  <View style={[styles.check, { borderColor: f.selected ? p.accent : p.hairlineStrong, backgroundColor: f.selected ? p.accent : 'transparent' }]}>
                    {f.selected ? <Check size={12} color={p.onAccent} strokeWidth={2.5} /> : null}
                  </View>
                }
                title={f.name}
                subtitle={formatBytes(f.size)}
                monoSubtitle
                selected={false}
                onPress={() => setPicked((prev) => prev.map((x, i) => (i === idx ? { ...x, selected: !x.selected } : x)))}
              />
            ))}
          </View>
        ) : (
          <T variant="caption" tone="muted">
            Pick one or more files from this device. Progress shows in the status bar at the top.
          </T>
        )}
      </Sheet>

      {/* Entry actions */}
      <Sheet visible={Boolean(actionEntry)} onClose={() => setActionEntry(null)} title={actionEntry?.name} subtitle={actionEntry?.path}>
        {actionEntry ? (
          <View>
            {actionEntry.type === 'dir' ? (
              <ListRow icon={FolderOpen} title="Open" onPress={() => { const e = actionEntry; setActionEntry(null); open(e.path) }} />
            ) : (
              <ListRow icon={FileText} title={isLikelyBinary(actionEntry) ? 'Open as text' : 'Open in editor'} onPress={() => { const e = actionEntry; setActionEntry(null); setEditorEntry(e) }} />
            )}
            {actionEntry.type !== 'dir' ? (
              <>
                <ListRow icon={Share2} title="Share or save to…" onPress={() => { const e = actionEntry; setActionEntry(null); void download(e, true) }} />
                <ListRow icon={Download} title="Download to phone" onPress={() => { const e = actionEntry; setActionEntry(null); void download(e) }} />
              </>
            ) : (
              <ListRow
                icon={bookmarks.includes(actionEntry.path) ? BookmarkCheck : Bookmark}
                title={bookmarks.includes(actionEntry.path) ? 'Remove bookmark' : 'Bookmark'}
                onPress={() => { const e = actionEntry; setActionEntry(null); toggleBookmark(e.path) }}
              />
            )}
            <ListRow icon={Pencil} title="Rename" onPress={() => { const e = actionEntry; setActionEntry(null); setRenameDraft(e.name); setRenameTarget(e) }} />
            <ListRow icon={Copy} title="Copy path" onPress={() => { const e = actionEntry; setActionEntry(null); void copyPath(e.path) }} />
            <ListRow
              icon={SquareTerminal}
              title="Open in terminal"
              onPress={() => {
                const e = actionEntry
                setActionEntry(null)
                runInTerminal(`cd ${shellQuote(e.type === 'dir' ? e.path : parentOf(e.path))}`)
              }}
            />
            <ListRow icon={Info} title="Details" onPress={() => { const e = actionEntry; setActionEntry(null); setInfoEntry(e) }} />
            <Divider />
            <ListRow icon={Trash2} title="Delete" tone="danger" onPress={() => { const e = actionEntry; setActionEntry(null); remove(e) }} />
          </View>
        ) : null}
      </Sheet>

      {/* Details */}
      <Sheet visible={Boolean(infoEntry)} onClose={() => setInfoEntry(null)} title={infoEntry?.name}>
        {infoEntry ? (
          <View style={{ gap: space.md }}>
            {[
              ['Path', infoEntry.path],
              ['Type', infoEntry.type === 'dir' ? 'Folder' : infoEntry.type === 'symlink' ? 'Symlink' : 'File'],
              ['Size', infoEntry.type === 'dir' ? '—' : `${formatBytes(infoEntry.size)} (${infoEntry.size.toLocaleString()} bytes)`],
              ['Modified', infoEntry.modifiedAt ? new Date(infoEntry.modifiedAt).toLocaleString() : '—'],
              ['Permissions', `${infoEntry.permissions}  ${infoEntry.octal}`],
            ].map(([k, v]) => (
              <View key={k} style={styles.detailRow}>
                <T variant="caption" tone="muted" style={{ width: 96 }}>
                  {k}
                </T>
                <T variant="caption" mono selectable style={{ flex: 1 }}>
                  {v}
                </T>
              </View>
            ))}
          </View>
        ) : null}
      </Sheet>

      {/* Rename */}
      <Sheet
        visible={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="Rename"
        subtitle={renameTarget?.path}
        footer={
          <>
            <Button label="Cancel" variant="secondary" onPress={() => setRenameTarget(null)} flex />
            <Button label="Rename" variant="primary" disabled={!renameDraft.trim() || renameDraft.trim() === renameTarget?.name} onPress={() => void rename()} flex />
          </>
        }
      >
        <Input label="New name" value={renameDraft} onChangeText={setRenameDraft} autoFocus mono selectTextOnFocus onSubmitEditing={() => void rename()} />
      </Sheet>

      <EditorSheet entry={editorEntry} onClose={() => setEditorEntry(null)} onSaved={() => void load(currentPath)} />
    </View>
  )
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 40 },
  pathBar: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.control + 2, paddingHorizontal: space.xs, height: 44 },
  pathDivider: { width: 1, height: 20, marginHorizontal: space.xs },
  crumbs: { alignItems: 'center', paddingHorizontal: space.xs },
  crumbItem: { flexDirection: 'row', alignItems: 'center' },
  crumb: { paddingHorizontal: space.xs, paddingVertical: space.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2, height: 32, paddingHorizontal: space.md, borderRadius: radius.control, borderWidth: 1 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  rowIcon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  tile: { width: '100%', borderWidth: 1, borderRadius: radius.card, padding: space.md, gap: space.md, minHeight: 112 },
  tileIcon: { width: 36, height: 36, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  check: { width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginHorizontal: 6 },
  detailRow: { flexDirection: 'row', gap: space.md },
})
