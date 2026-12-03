import { useState } from 'react'
import type { FormEvent } from 'react'
import { FileText, Plus, ScanText, Upload } from 'lucide-react'
import { registryApi } from '../api'
import { PdfPreview } from '../PdfPreview'
import { documentTypes, formatDate, lastRevision, processingLabels, territoryName } from '../model'
import type { DocumentInput, DocumentRecord, DocumentType, Id, ProcessingStatus, RevisionInput, Territory } from '../model'
import { Badge, Button, Empty, Field, MatchesText, Modal, Notice, PageHeader, RequestError, SearchField, Table, matchesSearch } from '../ui'

const tones = { idle: 'neutral', queued: 'blue', processing: 'blue', ready: 'green', failed: 'red' } as const
export function ProcessingBadge({ status }: { status: ProcessingStatus }) {
  return <Badge tone={tones[status]}>{processingLabels[status]}</Badge>
}

export function Documents({ territories, documents, initialTerritory, openReview }: {
  territories: Territory[]; documents: DocumentRecord[]; initialTerritory: string; openReview: (revisionId: Id) => void
}) {
  const [territory, setTerritory] = useState(initialTerritory)
  const [query, setQuery] = useState('')
  const [type, setType] = useState('')
  const [selectedId, setSelectedId] = useState<Id>()
  const [revisionId, setRevisionId] = useState<Id>()
  const [upload, setUpload] = useState<'new' | 'revision'>()
  const [recognize, recognition] = registryApi.useRecognizeMutation()
  const selected = documents.find((item) => item.id === selectedId)
  const revision = selected?.revisions.find((item) => item.id === revisionId) ?? (selected && lastRevision(selected))
  const filtered = documents.filter((item) => (!territory || item.territoryId === territory) && (!type || item.type === type)
    && matchesSearch(query, item.title, item.type, item.number))
  function openDocument(id: Id) {
    recognition.reset()
    setSelectedId(id)
    setRevisionId(undefined)
  }
  async function startRecognition(id: Id) {
    try { await recognize(id).unwrap(); openReview(id) } catch { /* shown below */ }
  }

  return <>
    <PageHeader title="Нормативные документы" description="Загрузка PDF, работа с источниками и редакциями"
      actions={<Button variant="primary" onClick={() => setUpload('new')} disabled={!territories.length}><Upload size={18} /> Загрузить документ</Button>} />
    <section className="r-panel" aria-label="Список документов">
      <div className="r-panel-heading"><h2>Документы</h2><span className="r-counter">{filtered.length}</span></div>
      <div className="r-toolbar">
        <SearchField value={query} onChange={setQuery} label="Поиск по документам" placeholder="Поиск по названию или номеру" />
        <select aria-label="Территория документа" value={territory} onChange={(event) => setTerritory(event.target.value)}>
          <option value="">Все территории</option>
          {territories.map((item) => <option value={item.id} key={item.id}>{territoryName(item)}</option>)}
        </select>
        <select aria-label="Тип документа" value={type} onChange={(event) => setType(event.target.value)}>
          <option value="">Все типы</option>{documentTypes.map((item) => <option key={item}>{item}</option>)}
        </select>
      </div>
      {filtered.length ? <Table header={['Документ', 'Территория', 'Редакции', 'Последняя редакция', '']}>
        {filtered.map((item) => <tr key={item.id}>
          <td><div className="r-cell-with-icon"><div className="r-cell-icon"><FileText size={17} aria-hidden="true" /></div>
            <div><MatchesText title={item.title} subtitle={item.type + ' № ' + item.number} /></div>
          </div></td>
          <td>{territoryName(territories.find((entry) => entry.id === item.territoryId))}</td>
          <td>{item.revisions.length}</td>
          <td>{lastRevision(item) && <ProcessingBadge status={lastRevision(item)!.processing.status} />}</td>
          <td><Button onClick={() => openDocument(item.id)}>Открыть</Button></td>
        </tr>)}
      </Table> : <Empty title="Документы не найдены" text={territory ? 'Загрузите документ для этой территории или смените фильтры.' : 'Загрузите PDF или измените параметры поиска.'} />}
    </section>
    {selected && revision && <section className="r-panel r-section-gap" aria-label="Карточка документа">
      <div className="r-panel-heading r-wrap">
        <div><h2>{selected.title}</h2><p>{selected.type} № {selected.number} · {formatDate(revision.approvedAt)}</p></div>
        <div className="r-actions"><ProcessingBadge status={revision.processing.status} /><Button onClick={() => setUpload('revision')}><Plus size={17} /> Добавить редакцию</Button></div>
      </div>
      <div className="r-toolbar">
        <select aria-label="Редакция документа" value={revision.id} onChange={(event) => { setRevisionId(event.target.value); recognition.reset() }}>
          {[...selected.revisions].reverse().map((entry) => <option key={entry.id} value={entry.id}>Редакция {entry.version} · {formatDate(entry.approvedAt)}</option>)}
        </select>
        {['idle', 'failed'].includes(revision.processing.status)
          ? <Button variant="primary" disabled={recognition.isLoading} onClick={() => void startRecognition(revision.id)}><ScanText size={17} /> Запустить распознавание</Button>
          : <Button onClick={() => openReview(revision.id)}><ScanText size={17} /> Открыть распознавание</Button>}
      </div>
      <RequestError error={recognition.error} />
      {revision.processing.message && <Notice>{revision.processing.message}</Notice>}
      <PdfPreview revision={revision} />
    </section>}
    {upload && <UploadForm
      territories={territories} preselected={territory} document={upload === 'revision' ? selected : undefined}
      close={() => setUpload(undefined)} onUploaded={(documentId, newRevisionId) => {
        openDocument(documentId); setRevisionId(newRevisionId); setUpload(undefined)
      }} />}
  </>
}

function UploadForm({ territories, preselected, document, close, onUploaded }: {
  territories: Territory[]; preselected: Id; document?: DocumentRecord; close: () => void
  onUploaded: (documentId: Id, revisionId?: Id) => void
}) {
  const [method, setMethod] = useState<'file' | 'url'>('file')
  const [addDocument, creation] = registryApi.useAddDocumentMutation()
  const [addRevision, update] = registryApi.useAddRevisionMutation()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const input: RevisionInput = {
      approvedAt: String(form.get('approvedAt')),
      source: method === 'file' ? { file: form.get('file') as File } : { url: String(form.get('url')).trim() },
    }
    try {
      if (document) {
        const revision = await addRevision({ documentId: document.id, input }).unwrap()
        onUploaded(document.id, revision.id)
      } else {
        const newDocument: DocumentInput = {
          ...input, title: String(form.get('title')).trim(), number: String(form.get('number')).trim(),
          territoryId: String(form.get('territory')), type: form.get('type') as DocumentType,
        }
        const result = await addDocument(newDocument).unwrap()
        onUploaded(result.id, lastRevision(result)?.id)
      }
    } catch { /* shown below */ }
  }
  return <Modal title={document ? 'Новая редакция документа' : 'Загрузка нормативного документа'} onClose={close}>
    <form className="r-form" onSubmit={submit}>
      <div className="r-fields">
        {!document && <>
          <Field label="Название документа" wide><input name="title" required maxLength={250} /></Field>
          <Field label="Территория"><select name="territory" defaultValue={preselected || territories[0]?.id} required>
            {territories.map((item) => <option value={item.id} key={item.id}>{territoryName(item)}</option>)}
          </select></Field>
          <Field label="Тип документа"><select name="type">{documentTypes.map((type) => <option key={type}>{type}</option>)}</select></Field>
          <Field label="Номер"><input name="number" maxLength={80} required placeholder="УЧ-01" /></Field>
        </>}
        <Field label="Дата утверждения"><input name="approvedAt" type="date" required /></Field>
        <Field label="Источник PDF" wide><select value={method} onChange={(event) => setMethod(event.target.value as 'file' | 'url')}>
          <option value="file">Файл с компьютера</option><option value="url">Прямая ссылка</option>
        </select></Field>
        {method === 'file' ? <Field label="Файл PDF" wide><input name="file" type="file" accept=".pdf,application/pdf" required /></Field>
          : <Field label="Ссылка на PDF" wide><input name="url" type="url" placeholder="https://…" required /></Field>}
      </div>
      <RequestError error={creation.error || update.error} />
      <div className="r-form-actions"><Button onClick={close}>Отмена</Button>
        <Button type="submit" variant="primary" disabled={creation.isLoading || update.isLoading}>Загрузить PDF</Button></div>
    </form>
  </Modal>
}
