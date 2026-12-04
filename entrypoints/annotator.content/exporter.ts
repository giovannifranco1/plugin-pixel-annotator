import { strToU8, zipSync, type Zippable } from 'fflate'
import type { AnnotationStore } from '@/lib/store'
import { renderCompactMarkdown, renderMarkdown } from '@/lib/markdown'
import { shotFiles, zipName } from '@/lib/export-names'
import { buildManifest, MANIFEST_FILE } from '@/lib/manifest'
import type { UiHost } from './ui/host'
import { showToast } from './ui/toast'
import { defineMessages } from '@/lib/i18n'

const m = defineMessages(
  {
    zipExported: 'Zip exported',
    exportFailed: 'Export failed',
    annotationCopied: (n: number) => `Annotation ${n} copied`,
    markdownCopied: 'Markdown copied',
    copyFailed: "Couldn't copy. Use Export .zip.",
  },
  {
    zipExported: 'Zip exportado',
    exportFailed: 'Falha ao exportar',
    annotationCopied: (n) => `Anotação ${n} copiada`,
    markdownCopied: 'Markdown copiado',
    copyFailed: 'Não consegui copiar. Use Exportar .zip.',
  },
)

const origin = () => location.host || location.origin

export async function buildZip(store: AnnotationStore, now: Date, originLabel: string, pageOrigin = location.origin): Promise<Uint8Array> {
  const list = store.list()
  const shots = await Promise.all(
    list.flatMap(shotFiles).map(async ({ name, blob }) => [name, new Uint8Array(await blob.arrayBuffer())] as const),
  )
  const files: Zippable = {
    'feedback.md': strToU8(renderMarkdown(list, { origin: originLabel, generatedAt: now })),
    [MANIFEST_FILE]: strToU8(JSON.stringify(buildManifest(list, { origin: pageOrigin, exportedAt: now }), null, 2)),
  }
  // PNG já é comprimido: guardar sem deflate evita travar a página à toa.
  for (const [name, bytes] of shots) files[name] = [bytes, { level: 0 }]
  return zipSync(files)
}

/** Baixa o .zip via <a download> (sem permissão downloads) e marca como exportado (EXPO-01/04, AVIS-01). Devolve se deu certo. */
export async function exportZip(ui: UiHost, store: AnnotationStore, now = new Date()): Promise<boolean> {
  try {
    const bytes = await buildZip(store, now, origin())
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/zip' }))
    const a = document.createElement('a')
    a.href = url
    a.download = zipName(now)
    ui.root.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    store.markExported()
    showToast(ui, m('zipExported'))
    return true
  } catch {
    showToast(ui, m('exportFailed'))
    return false
  }
}

/** Copia a versão compacta do feedback (EXPO-03) de todas as anotações, ou só das `ids` (COPI-01: botão do item). Não conta como exportado. Devolve se deu certo. */
export async function copyMarkdown(ui: UiHost, store: AnnotationStore, ids?: readonly string[]): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) throw new Error('clipboard indisponível')
    const list = ids ? store.list().filter((a) => ids.includes(a.id)) : store.list()
    await navigator.clipboard.writeText(renderCompactMarkdown(list, { origin: origin() }))
    showToast(ui, ids && list.length === 1 ? m('annotationCopied')(list[0]!.number) : m('markdownCopied'))
    return true
  } catch {
    showToast(ui, m('copyFailed'))
    return false
  }
}
