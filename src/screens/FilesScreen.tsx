import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { FlashList } from '@shopify/flash-list'
import * as DocumentPicker from 'expo-document-picker'
import * as Haptics from 'expo-haptics'
import {
  Check,
  ChevronRight,
  Download,
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react-native'
import type { NativeFileEntry } from '../../modules/lockin-ssh'
import { LiquidGlassButton } from '../components/LiquidGlassButton'
import { formatBytes, formatRelativeTime, sshClient } from '../services/sshClient'
import { useLockinStore } from '../store/useLockinStore'

interface PickedUploadFile {
  name: string
  uri: string
  size: number
  selected: boolean
}

export function FilesScreen() {
  const palette = useLockinStore((s) => s.palette)
  const session = useLockinStore((s) => s.session)
  const enqueueUploads = useLockinStore((s) => s.enqueueUploads)
  const flashIslandMessage = useLockinStore((s) => s.flashIslandMessage)

  const [currentPath, setCurrentPath] = useState(session?.homeDir || '/')
  const [entries, setEntries] = useState<NativeFileEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')

  // Modals & sheets
  const [sendSheetOpen, setSendSheetOpen] = useState(false)
  const [pickedFiles, setPickedFiles] = useState<PickedUploadFile[]>([])

  const [createModal, setCreateModal] = useState<null | 'folder' | 'file'>(null)
  const [createName, setCreateName] = useState('')

  const [actionEntry, setActionEntry] = useState<NativeFileEntry | null>(null)
  const [renameTarget, setRenameTarget] = useState<NativeFileEntry | null>(null)
  const [renameDraft, setRenameDraft] = useState('')

  // In-app text/code editor modal
  const [editorEntry, setEditorEntry] = useState<NativeFileEntry | null>(null)
  const [editorContent, setEditorContent] = useState('')
  const [editorLoading, setEditorLoading] = useState(false)
  const [editorSaving, setEditorSaving] = useState(false)

  const loadDirectory = useCallback(
    async (targetPath: string) => {
      if (!session) return
      setLoading(true)
      try {
        const res = await sshClient.listDirectory(session.sessionId, targetPath)
        setCurrentPath(res.path)
        setEntries(res.entries)
      } catch (err) {
        Alert.alert('Directory error', err instanceof Error ? err.message : 'Unable to open folder.')
      } finally {
        setLoading(false)
      }
    },
    [session],
  )

  useEffect(() => {
    if (session) {
      void loadDirectory(session.homeDir || '/')
    }
  }, [session, loadDirectory])

  const visibleEntries = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = q ? entries.filter((e) => e.name.toLowerCase().includes(q)) : entries
    return [...filtered].sort((a, b) => {
      if (a.type === 'dir' && b.type !== 'dir') return -1
      if (a.type !== 'dir' && b.type === 'dir') return 1
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    })
  }, [entries, search])

  const breadcrumbs = useMemo(() => {
    if (currentPath === '/') return []
    return currentPath.split('/').filter(Boolean)
  }, [currentPath])

  const handlePickFiles = async () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    try {
      const result = await DocumentPicker.getDocumentAsync({
        multiple: true,
        copyToCacheDirectory: false,
        type: '*/*',
      })
      if (result.canceled) return
      const mapped: PickedUploadFile[] = result.assets.map((a) => ({
        name: a.name,
        uri: a.uri,
        size: a.size ?? 0,
        selected: true,
      }))
      setPickedFiles((prev) => [...prev, ...mapped])
    } catch (err) {
      Alert.alert('Picker error', err instanceof Error ? err.message : 'Could not open file picker.')
    }
  }

  const handleSendPickedFiles = async () => {
    const selected = pickedFiles.filter((f) => f.selected)
    if (selected.length === 0) return
    setSendSheetOpen(false)
    setPickedFiles([])
    await enqueueUploads(selected, currentPath)
    await loadDirectory(currentPath)
  }

  const handleCreateSubmit = async () => {
    if (!session || !createModal || !createName.trim()) return
    const name = createName.trim()
    try {
      if (createModal === 'folder') {
        await sshClient.mkdir(session.sessionId, currentPath, name)
        flashIslandMessage(`Created ${name}`)
      } else {
        await sshClient.touch(session.sessionId, currentPath, name)
        flashIslandMessage(`Created ${name}`)
      }
      setCreateModal(null)
      setCreateName('')
      await loadDirectory(currentPath)
    } catch (err) {
      Alert.alert('Create failed', err instanceof Error ? err.message : 'Could not create item.')
    }
  }

  const handleRenameSubmit = async () => {
    if (!session || !renameTarget || !renameDraft.trim()) return
    const parent = currentPath === '/' ? '' : currentPath
    const nextPath = `${parent}/${renameDraft.trim()}`
    try {
      await sshClient.rename(session.sessionId, renameTarget.path, nextPath)
      setRenameTarget(null)
      flashIslandMessage(`Renamed to ${renameDraft.trim()}`)
      await loadDirectory(currentPath)
    } catch (err) {
      Alert.alert('Rename failed', err instanceof Error ? err.message : 'Could not rename item.')
    }
  }

  const handleDelete = (entry: NativeFileEntry) => {
    if (!session) return
    Alert.alert(
      `Delete ${entry.name}?`,
      'This permanently removes the item from your VPS.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await sshClient.deletePath(session.sessionId, entry.path)
                flashIslandMessage(`Deleted ${entry.name}`)
                await loadDirectory(currentPath)
              } catch (err) {
                Alert.alert('Delete failed', err instanceof Error ? err.message : 'Delete failed.')
              }
            })()
          },
        },
      ],
    )
  }

  const handleDownload = async (entry: NativeFileEntry) => {
    if (!session) return
    try {
      flashIslandMessage(`Downloading ${entry.name}...`, 1600)
      const saved = await sshClient.downloadFile(session.sessionId, entry.path)
      flashIslandMessage(`Saved ${entry.name}`, 2400)
      Alert.alert('Download complete', `Saved to:\n${saved}`)
    } catch (err) {
      Alert.alert('Download failed', err instanceof Error ? err.message : 'Could not download file.')
    }
  }

  const openEditor = async (entry: NativeFileEntry) => {
    if (!session) return
    setEditorEntry(entry)
    setEditorLoading(true)
    setEditorContent('')
    try {
      const content = await sshClient.readFile(session.sessionId, entry.path)
      setEditorContent(content)
    } catch (err) {
      Alert.alert('Cannot open file', err instanceof Error ? err.message : 'Unable to read file.')
      setEditorEntry(null)
    } finally {
      setEditorLoading(false)
    }
  }

  const saveEditor = async () => {
    if (!session || !editorEntry || editorSaving) return
    setEditorSaving(true)
    try {
      await sshClient.writeFile(session.sessionId, editorEntry.path, editorContent)
      flashIslandMessage(`Saved ${editorEntry.name}`)
      await loadDirectory(currentPath)
    } catch (err) {
      Alert.alert('Save failed', err instanceof Error ? err.message : 'Could not save file.')
    } finally {
      setEditorSaving(false)
    }
  }

  const insertEditorToken = (token: string) => {
    void Haptics.selectionAsync()
    setEditorContent((prev) => prev + token)
  }

  const selectedUploadCount = pickedFiles.filter((f) => f.selected).length

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      {/* Top Bar Header (matches 04-files.jpg) */}
      <View style={[styles.headerRow, { borderBottomColor: palette.border }]}>
        <Text style={[styles.brandSmall, { color: palette.ink }]}>lock in</Text>
        <Text numberOfLines={1} style={[styles.connMeta, { color: palette.inkMuted }]}>
          Connected: {session?.host} • {session?.username}
        </Text>
      </View>

      {/* Horizontal Breadcrumbs */}
      <View style={styles.sectionPad}>
        <View
          style={[
            styles.breadcrumbPill,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.crumbScroll}>
            <Pressable onPress={() => void loadDirectory('/')}>
              <Text style={[styles.crumbText, { color: currentPath === '/' ? palette.ink : palette.inkMuted }]}>
                /
              </Text>
            </Pressable>
            {breadcrumbs.map((seg, idx) => {
              const target = `/${breadcrumbs.slice(0, idx + 1).join('/')}`
              const isLast = idx === breadcrumbs.length - 1
              return (
                <View key={target} style={styles.crumbItem}>
                  <ChevronRight size={13} color={palette.inkMuted} />
                  <Pressable onPress={() => void loadDirectory(target)}>
                    <Text
                      style={[
                        styles.crumbText,
                        {
                          color: isLast ? palette.ink : palette.inkSecondary,
                          fontWeight: isLast ? '600' : '400',
                        },
                      ]}
                    >
                      {seg}
                    </Text>
                  </Pressable>
                </View>
              )
            })}
          </ScrollView>
        </View>

        {/* Send from Device + Folder / File / Refresh Row */}
        <View style={styles.actionsRow}>
          <LiquidGlassButton
            label="Send from Device"
            sublabel="(Upload to VPS)"
            variant="glass"
            onPress={() => setSendSheetOpen(true)}
            iconLeft={<Smartphone size={18} color={palette.ink} strokeWidth={1.8} />}
            height={48}
            borderRadius={14}
            style={{ flex: 1 }}
          />

          <Pressable
            onPress={() => {
              setCreateName('')
              setCreateModal('folder')
            }}
            style={styles.quickAction}
          >
            <FolderPlus size={18} color={palette.ink} strokeWidth={1.7} />
            <Text style={[styles.quickActionLabel, { color: palette.inkSecondary }]}>Folder</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              setCreateName('')
              setCreateModal('file')
            }}
            style={styles.quickAction}
          >
            <FilePlus2 size={18} color={palette.ink} strokeWidth={1.7} />
            <Text style={[styles.quickActionLabel, { color: palette.inkSecondary }]}>File</Text>
          </Pressable>

          <Pressable onPress={() => void loadDirectory(currentPath)} style={styles.quickAction}>
            <RefreshCw size={17} color={palette.ink} strokeWidth={1.7} />
            <Text style={[styles.quickActionLabel, { color: palette.inkSecondary }]}>Refresh</Text>
          </Pressable>
        </View>

        {/* Search Input */}
        <View
          style={[
            styles.searchBar,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <Search size={15} color={palette.inkMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search files and folders..."
            placeholderTextColor={palette.inkMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.searchInput, { color: palette.ink }]}
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <X size={14} color={palette.inkMuted} />
            </Pressable>
          )}
        </View>
      </View>

      {/* 120Hz FlashList File Browser */}
      <View style={{ flex: 1 }}>
        <FlashList
          data={visibleEntries}
          estimatedItemSize={64}
          keyExtractor={(item) => item.path}
          contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 90 }}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={() => void loadDirectory(currentPath)}
              tintColor={palette.ink}
            />
          }
          ListEmptyComponent={
            !loading ? (
              <View style={styles.emptyBox}>
                <Folder size={28} color={palette.inkMuted} strokeWidth={1.5} />
                <Text style={[styles.emptyText, { color: palette.inkMuted }]}>
                  {search ? 'No matching files' : 'Empty directory'}
                </Text>
              </View>
            ) : null
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync()
                if (item.type === 'dir') {
                  void loadDirectory(item.path)
                } else {
                  void openEditor(item)
                }
              }}
              onLongPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
                setActionEntry(item)
              }}
              style={({ pressed }) => [
                styles.fileRow,
                {
                  borderBottomColor: palette.border,
                  backgroundColor: pressed ? palette.surfaceSubtle : 'transparent',
                },
              ]}
            >
              {item.type === 'dir' ? (
                <Folder size={20} color={palette.ink} strokeWidth={1.6} />
              ) : (
                <FileText size={19} color={palette.inkSecondary} strokeWidth={1.6} />
              )}

              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={[styles.fileName, { color: palette.ink }]}>
                  {item.name}
                </Text>
                <Text numberOfLines={1} style={[styles.fileMeta, { color: palette.inkMuted }]}>
                  {item.type === 'dir'
                    ? `Folder • ${formatRelativeTime(item.modifiedAt)}`
                    : `${formatBytes(item.size)} • ${formatRelativeTime(item.modifiedAt)} • ${item.permissions}`}
                </Text>
              </View>

              <Pressable
                hitSlop={12}
                onPress={() => setActionEntry(item)}
                style={{ padding: 6 }}
              >
                <MoreHorizontal size={17} color={palette.inkMuted} />
              </Pressable>
            </Pressable>
          )}
        />

        {/* Floating Glass + FAB */}
        <View style={styles.fabPos}>
          <LiquidGlassButton
            variant="fab"
            height={52}
            onPress={() => setSendSheetOpen(true)}
            iconLeft={<Plus size={22} color="#FFFFFF" strokeWidth={2.2} />}
          />
        </View>
      </View>

      {/* Send from Device Bottom Sheet (matches 01-transfers.jpg) */}
      <Modal
        visible={sendSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSendSheetOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setSendSheetOpen(false)}>
          <Pressable
            style={[
              styles.sheetCard,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
            onPress={() => {}}
          >
            <View style={[styles.sheetHandle, { backgroundColor: palette.borderStrong }]} />
            <Text style={[styles.sheetTitle, { color: palette.ink }]}>
              Send to {session?.host ?? 'instabox.sh'}
            </Text>
            <Text style={[styles.sheetSubtitle, { color: palette.inkMuted }]}>
              Send files from this device to {currentPath}
            </Text>

            <LiquidGlassButton
              label="Choose Files from Phone"
              variant="glass"
              height={46}
              borderRadius={13}
              onPress={() => void handlePickFiles()}
              iconLeft={<Upload size={16} color={palette.ink} />}
              style={{ marginTop: 14 }}
            />

            {pickedFiles.length > 0 && (
              <ScrollView style={{ maxHeight: 190, marginTop: 14 }}>
                {pickedFiles.map((file, idx) => (
                  <Pressable
                    key={`${file.uri}-${idx}`}
                    onPress={() =>
                      setPickedFiles((prev) =>
                        prev.map((f, i) => (i === idx ? { ...f, selected: !f.selected } : f)),
                      )
                    }
                    style={styles.pickedRow}
                  >
                    <View
                      style={[
                        styles.checkCircle,
                        {
                          backgroundColor: file.selected ? palette.ink : 'transparent',
                          borderColor: palette.ink,
                        },
                      ]}
                    >
                      {file.selected && <Check size={11} color={palette.bg} strokeWidth={3} />}
                    </View>
                    <Text numberOfLines={1} style={[styles.pickedName, { color: palette.ink }]}>
                      {file.name}
                    </Text>
                    <Text style={[styles.pickedSize, { color: palette.inkMuted }]}>
                      {formatBytes(file.size)}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}

            <View style={styles.sheetFooter}>
              <Pressable
                onPress={() => {
                  setSendSheetOpen(false)
                  setPickedFiles([])
                }}
                style={[styles.cancelBtn, { borderColor: palette.borderStrong }]}
              >
                <Text style={[styles.cancelText, { color: palette.ink }]}>Cancel</Text>
              </Pressable>

              <LiquidGlassButton
                label={
                  selectedUploadCount > 0
                    ? `Send ${selectedUploadCount} ${selectedUploadCount === 1 ? 'File' : 'Files'}`
                    : 'Send Files'
                }
                variant="dark"
                height={46}
                borderRadius={13}
                disabled={selectedUploadCount === 0}
                onPress={() => void handleSendPickedFiles()}
                style={{ flex: 1 }}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* File Context Actions Sheet */}
      <Modal
        visible={Boolean(actionEntry)}
        transparent
        animationType="fade"
        onRequestClose={() => setActionEntry(null)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setActionEntry(null)}>
          {actionEntry && (
            <View
              style={[
                styles.sheetCard,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <Text numberOfLines={1} style={[styles.sheetTitle, { color: palette.ink }]}>
                {actionEntry.name}
              </Text>
              <Text style={[styles.sheetSubtitle, { color: palette.inkMuted }]}>
                {actionEntry.path} • {actionEntry.permissions}
              </Text>

              <View style={{ marginTop: 14, gap: 4 }}>
                {actionEntry.type !== 'dir' && (
                  <Pressable
                    onPress={() => {
                      const target = actionEntry
                      setActionEntry(null)
                      void openEditor(target)
                    }}
                    style={styles.menuRow}
                  >
                    <FileText size={17} color={palette.ink} />
                    <Text style={[styles.menuText, { color: palette.ink }]}>View / Edit File</Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={() => {
                    const target = actionEntry
                    setActionEntry(null)
                    setRenameDraft(target.name)
                    setRenameTarget(target)
                  }}
                  style={styles.menuRow}
                >
                  <Pencil size={17} color={palette.ink} />
                  <Text style={[styles.menuText, { color: palette.ink }]}>Rename</Text>
                </Pressable>

                {actionEntry.type !== 'dir' && (
                  <Pressable
                    onPress={() => {
                      const target = actionEntry
                      setActionEntry(null)
                      void handleDownload(target)
                    }}
                    style={styles.menuRow}
                  >
                    <Download size={17} color={palette.ink} />
                    <Text style={[styles.menuText, { color: palette.ink }]}>Download to Phone</Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={() => {
                    const target = actionEntry
                    setActionEntry(null)
                    handleDelete(target)
                  }}
                  style={styles.menuRow}
                >
                  <Trash2 size={17} color={palette.danger} />
                  <Text style={[styles.menuText, { color: palette.danger }]}>Delete</Text>
                </Pressable>
              </View>
            </View>
          )}
        </Pressable>
      </Modal>

      {/* Create Folder / File Modal */}
      <Modal
        visible={Boolean(createModal)}
        transparent
        animationType="fade"
        onRequestClose={() => setCreateModal(null)}
      >
        <Pressable style={styles.centerBackdrop} onPress={() => setCreateModal(null)}>
          <Pressable
            style={[styles.dialogCard, { backgroundColor: palette.card, borderColor: palette.border }]}
            onPress={() => {}}
          >
            <Text style={[styles.sheetTitle, { color: palette.ink }]}>
              {createModal === 'folder' ? 'New Folder' : 'New File'}
            </Text>
            <TextInput
              value={createName}
              onChangeText={setCreateName}
              placeholder={createModal === 'folder' ? 'folder-name' : 'config.json'}
              placeholderTextColor={palette.inkMuted}
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              style={[
                styles.dialogInput,
                { color: palette.ink, backgroundColor: palette.surfaceSubtle, borderColor: palette.borderStrong },
              ]}
            />
            <View style={styles.sheetFooter}>
              <Pressable
                onPress={() => setCreateModal(null)}
                style={[styles.cancelBtn, { borderColor: palette.borderStrong }]}
              >
                <Text style={[styles.cancelText, { color: palette.ink }]}>Cancel</Text>
              </Pressable>
              <LiquidGlassButton
                label="Create"
                variant="dark"
                height={42}
                borderRadius={11}
                disabled={!createName.trim()}
                onPress={() => void handleCreateSubmit()}
                style={{ flex: 1 }}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Inline Rename Modal */}
      <Modal
        visible={Boolean(renameTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setRenameTarget(null)}
      >
        <Pressable style={styles.centerBackdrop} onPress={() => setRenameTarget(null)}>
          <Pressable
            style={[styles.dialogCard, { backgroundColor: palette.card, borderColor: palette.border }]}
            onPress={() => {}}
          >
            <Text style={[styles.sheetTitle, { color: palette.ink }]}>Rename</Text>
            <TextInput
              value={renameDraft}
              onChangeText={setRenameDraft}
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              style={[
                styles.dialogInput,
                { color: palette.ink, backgroundColor: palette.surfaceSubtle, borderColor: palette.borderStrong },
              ]}
            />
            <View style={styles.sheetFooter}>
              <Pressable
                onPress={() => setRenameTarget(null)}
                style={[styles.cancelBtn, { borderColor: palette.borderStrong }]}
              >
                <Text style={[styles.cancelText, { color: palette.ink }]}>Cancel</Text>
              </Pressable>
              <LiquidGlassButton
                label="Save Name"
                variant="dark"
                height={42}
                borderRadius={11}
                disabled={!renameDraft.trim()}
                onPress={() => void handleRenameSubmit()}
                style={{ flex: 1 }}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* In-App Text / Code Editor with Keyboard Accessory Bar */}
      <Modal
        visible={Boolean(editorEntry)}
        animationType="slide"
        onRequestClose={() => setEditorEntry(null)}
      >
        <View style={[styles.editorRoot, { backgroundColor: palette.terminalBg }]}>
          <View style={[styles.editorHeader, { borderBottomColor: 'rgba(255,255,255,0.1)' }]}>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={styles.editorTitle}>
                {editorEntry?.name}
              </Text>
              <Text numberOfLines={1} style={styles.editorPath}>
                {editorEntry?.path}
              </Text>
            </View>
            <Pressable onPress={() => setEditorEntry(null)} style={styles.editorClose}>
              <X size={18} color="#F5F5F7" />
            </Pressable>
          </View>

          <TextInput
            value={editorLoading ? 'Loading file over SFTP...' : editorContent}
            onChangeText={setEditorContent}
            editable={!editorLoading}
            multiline
            textAlignVertical="top"
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.editorArea}
          />

          {/* Editor Keyboard Accessory Bar */}
          <View style={styles.accessoryBar}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.accessoryRow}>
              {[
                { label: 'Tab', insert: '  ' },
                { label: '{ }', insert: '{}' },
                { label: '( )', insert: '()' },
                { label: '/', insert: '/' },
                { label: '"', insert: '"' },
                { label: ';', insert: ';' },
              ].map((k) => (
                <Pressable
                  key={k.label}
                  onPress={() => insertEditorToken(k.insert)}
                  style={styles.accKey}
                >
                  <Text style={styles.accKeyText}>{k.label}</Text>
                </Pressable>
              ))}
              <Pressable
                onPress={() => void saveEditor()}
                disabled={editorSaving}
                style={[styles.accKey, { backgroundColor: '#F5F5F7' }]}
              >
                <Text style={[styles.accKeyText, { color: '#141416', fontWeight: '700' }]}>
                  {editorSaving ? 'Saving...' : 'Save'}
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  brandSmall: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  connMeta: {
    fontSize: 12,
    maxWidth: '68%',
  },
  sectionPad: {
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 10,
  },
  breadcrumbPill: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    height: 36,
    justifyContent: 'center',
  },
  crumbScroll: {
    alignItems: 'center',
    gap: 4,
  },
  crumbItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  crumbText: {
    fontSize: 12.5,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quickAction: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    height: 46,
    gap: 3,
  },
  quickActionLabel: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 40,
    marginBottom: 4,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 0,
  },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 13,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  fileName: {
    fontSize: 14.5,
    fontWeight: '600',
    letterSpacing: -0.15,
  },
  fileMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 8,
  },
  emptyText: {
    fontSize: 13,
  },
  fabPos: {
    position: 'absolute',
    right: 16,
    bottom: 14,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.42)',
    justifyContent: 'flex-end',
  },
  centerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.42)',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  sheetCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    padding: 20,
    paddingBottom: 28,
  },
  dialogCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
  },
  dialogInput: {
    marginTop: 14,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 14,
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  sheetSubtitle: {
    fontSize: 12.5,
    marginTop: 3,
  },
  pickedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
  },
  checkCircle: {
    width: 19,
    height: 19,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickedName: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '500',
  },
  pickedSize: {
    fontSize: 12,
  },
  sheetFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 18,
  },
  cancelBtn: {
    height: 46,
    paddingHorizontal: 18,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  menuText: {
    fontSize: 14.5,
    fontWeight: '500',
  },
  editorRoot: {
    flex: 1,
    paddingTop: 36,
  },
  editorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  editorTitle: {
    color: '#F5F5F7',
    fontSize: 15,
    fontWeight: '600',
  },
  editorPath: {
    color: '#8E8E9B',
    fontSize: 11.5,
    marginTop: 2,
  },
  editorClose: {
    padding: 8,
  },
  editorArea: {
    flex: 1,
    color: '#ECECF0',
    fontFamily: 'monospace',
    fontSize: 13,
    lineHeight: 20,
    padding: 14,
  },
  accessoryBar: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
    backgroundColor: '#18181D',
    paddingVertical: 8,
  },
  accessoryRow: {
    paddingHorizontal: 12,
    gap: 8,
    alignItems: 'center',
  },
  accKey: {
    backgroundColor: '#26262E',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  accKeyText: {
    color: '#F5F5F7',
    fontSize: 12.5,
    fontWeight: '600',
  },
})
