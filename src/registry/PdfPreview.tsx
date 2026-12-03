import { useContext, useEffect, useState } from 'react'
import { ExternalLink, FileText } from 'lucide-react'
import { getApiBase, originalPath } from './api'
import type { Revision } from './model'
import { RegistrySettings } from './settings'

type Preview = { url: string; objectUrl?: boolean } | null

export function PdfPreview({ revision, page }: { revision: Revision; page?: number | null }) {
  const { mode, apiBase } = useContext(RegistrySettings)
  const [preview, setPreview] = useState<{ id: string; value: Preview }>()
  const isMock = mode === 'mock'
  useEffect(() => {
    if (!isMock) return
    let cancelled = false
    let objectUrl: string | undefined
    void import('./mock/transport').then(({ mockOriginal }) => mockOriginal(revision)).then((value) => {
      objectUrl = value && 'objectUrl' in value && value.objectUrl ? value.url : undefined
      if (cancelled && objectUrl) URL.revokeObjectURL(objectUrl)
      if (!cancelled) setPreview({ id: revision.id, value })
    }).catch(() => { if (!cancelled) setPreview({ id: revision.id, value: null }) })
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [isMock, revision])

  const url = isMock ? (preview?.id === revision.id ? preview.value?.url : null) : getApiBase(apiBase) + originalPath(revision.id)
  if (!url) return <div className="r-preview-empty">
    <FileText size={28} aria-hidden="true" />
    <p>{preview?.id !== revision.id ? 'Открываем PDF…' : revision.sourceUrl ?
      'В деморежиме сохраняется адрес PDF. Загрузка по ссылке выполняется сервером при подключении API.' : 'PDF недоступен.'}</p>
  </div>
  const target = url + (page ? '#page=' + page : '')
  return <div className="r-pdf">
    <div className="r-pdf-bar"><span>{revision.filename}</span>
      <a href={target} target="_blank" rel="noopener noreferrer" className="r-text-button">
        <ExternalLink size={15} aria-hidden="true" /> Открыть PDF
      </a>
    </div>
    <iframe key={target} title={'Оригинал PDF, редакция ' + revision.version} src={target} />
  </div>
}
