import { useState } from 'react'
import type { FormEvent } from 'react'
import { FileText, Layers, Pencil, Plus, Share2, Upload } from 'lucide-react'
import { registryApi } from '../api'
import { findRevision, formatDate, formatValue, indicatorKey, territoryName } from '../model'
import type { DocumentRecord, Id, Indicator, MetricDefinition, RegistryTemplate, TemplateInput, TemplateVersion, Territory } from '../model'
import { Badge, Button, Empty, Field, MatchesText, Modal, Notice, PageHeader, RequestError, Table } from '../ui'

interface Inputs {
  documents: DocumentRecord[]
  territories: Territory[]
  indicators: Indicator[]
  metrics: MetricDefinition[]
}
interface EditorState {
  template?: RegistryTemplate
  from?: TemplateVersion
  edit?: boolean
}

export function Templates(props: Inputs & { templates: RegistryTemplate[]; userId: Id; compare: () => void }) {
  const { templates, territories, metrics, documents, userId, compare } = props
  const [territory, setTerritory] = useState('')
  const [selectedId, setSelectedId] = useState<Id>()
  const [versionId, setVersionId] = useState<Id>()
  const [editor, setEditor] = useState<EditorState>()
  const [publishing, setPublishing] = useState<TemplateVersion>()
  const [sharing, setSharing] = useState(false)
  const [publish, request] = registryApi.usePublishMutation()
  const selected = templates.find((item) => item.id === selectedId)
  const latest = selected?.versions.at(-1)
  const version = selected?.versions.find((item) => item.id === versionId) ?? latest
  const owns = selected?.ownerId === userId
  const filtered = templates.filter((item) => !territory || item.territoryId === territory)

  return <>
    <PageHeader title="Шаблоны ТЭП" description="Подготовка, публикация и доступ к версиям расчётных шаблонов"
      actions={<Button variant="primary" onClick={() => setEditor({})} disabled={!territories.length}><Plus size={18} /> Создать шаблон</Button>} />
    <section className="r-panel" aria-label="Список шаблонов">
      <div className="r-panel-heading"><h2>Шаблоны</h2><span className="r-counter">{filtered.length}</span></div>
      <div className="r-toolbar"><select aria-label="Территория шаблона" value={territory} onChange={(event) => setTerritory(event.target.value)}>
        <option value="">Все территории</option>
        {territories.map((item) => <option value={item.id} key={item.id}>{territoryName(item)}</option>)}
      </select></div>
      {filtered.length ? <Table header={['Шаблон', 'Территория', 'Последняя версия', 'Доступ', '']}>
        {filtered.map((item) => {
          const last = item.versions.at(-1)
          return <tr key={item.id}>
            <td><div className="r-cell-with-icon"><div className="r-cell-icon"><Layers size={17} aria-hidden="true" /></div>
              <div><MatchesText title={item.name} subtitle={item.versions.length + ' верс.'} /></div></div></td>
            <td>{territoryName(territories.find((entry) => entry.id === item.territoryId))}</td>
            <td><Badge tone={last?.publishedAt ? 'green' : 'neutral'}>{last?.publishedAt ? 'Опубликована' : 'Черновик'}{last && ' · v' + last.version}</Badge></td>
            <td>{item.ownerId !== userId ? 'Поделились со мной' : item.sharedWith.length ? 'Есть общий доступ' : 'Только владелец'}</td>
            <td><Button onClick={() => { setSelectedId(item.id); setVersionId(undefined) }}>Открыть</Button></td>
          </tr>
        })}
      </Table> : <Empty title="Шаблоны не найдены" text="Создайте шаблон из подтверждённых показателей." />}
    </section>
    {selected && version && <section className="r-panel r-section-gap" aria-label="Карточка шаблона">
      <div className="r-panel-heading r-wrap">
        <div><h2>{selected.name}</h2><p>{territoryName(territories.find((item) => item.id === selected.territoryId))} · {formatDate(version.publishedAt ?? version.createdAt)}</p></div>
        <div className="r-actions">
          {owns && selected.versions.some((item) => item.publishedAt) && <Button onClick={() => setSharing(true)}><Share2 size={16} /> Доступ</Button>}
          {owns && latest?.publishedAt && <Button onClick={() => setEditor({ template: selected, from: latest })}><Plus size={17} /> Новая версия</Button>}
          {owns && latest?.id === version.id && !version.publishedAt && <>
            <Button onClick={() => setEditor({ template: selected, from: version, edit: true })}><Pencil size={16} /> Редактировать</Button>
            <Button variant="primary" onClick={() => { request.reset(); setPublishing(version) }}><Upload size={17} /> Опубликовать</Button>
          </>}
        </div>
      </div>
      <div className="r-toolbar">
        <select aria-label="Версия шаблона" value={version.id} onChange={(event) => setVersionId(event.target.value)}>
          {[...selected.versions].reverse().map((item) => <option key={item.id} value={item.id}>
            Версия {item.version} · {item.publishedAt ? 'Опубликована' : 'Черновик'}
          </option>)}
        </select>
        {selected.versions.length > 1 && <Button onClick={compare}>Сравнить версии</Button>}
      </div>
      <Table header={['Показатель', 'Коэффициент', 'Параметр ТЭП', 'Зависимость', 'Источник']}>
        {version.items.map(({ indicator, parameter, formula, selectionReason }) => {
          const metric = metrics.find((item) => item.key === indicator.metricKey)
          const origin = findRevision(documents, indicator.revisionId)
          return <tr key={indicator.id}>
            <td><MatchesText title={metric?.name ?? indicator.originalName}
              subtitle={[indicator.zone, indicator.conditions].filter(Boolean).join(' · ')} /></td>
            <td><MatchesText title={formatValue(indicator.value)} subtitle={indicator.unit} /></td>
            <td><code>{parameter}</code></td><td>{formula}</td>
            <td><MatchesText title={origin ? origin.doc.type + ' № ' + origin.doc.number + ' · ред. ' + origin.revision.version : indicator.revisionId}
              subtitle={selectionReason || indicator.source.reference || (indicator.source.page ? 'Стр. ' + indicator.source.page : undefined)} /></td>
          </tr>
        })}
      </Table>
    </section>}
    {editor && <TemplateForm {...props} editor={editor} close={() => setEditor(undefined)} onSave={(template) => {
      setSelectedId(template.id); setVersionId(template.versions.at(-1)?.id); setEditor(undefined)
    }} />}
    {publishing && selected && <Modal title={'Опубликовать версию ' + publishing.version + '?'} onClose={() => setPublishing(undefined)}>
      <div className="r-form"><p>Версия сохранится для расчётов. Для последующих изменений создайте новую версию.</p>
        <RequestError error={request.error} />
        <div className="r-form-actions"><Button onClick={() => setPublishing(undefined)}>Отмена</Button>
          <Button variant="primary" disabled={request.isLoading} onClick={async () => {
            try { await publish({ id: selected.id, versionId: publishing.id }).unwrap(); setPublishing(undefined) } catch { /* shown above */ }
          }}>Подтвердить публикацию</Button></div></div>
    </Modal>}
    {sharing && selected && <ShareForm template={selected} close={() => setSharing(false)} />}
  </>
}

type Selection = TemplateInput['items'][number]

function TemplateForm({ editor, territories, indicators, documents, metrics, close, onSave }: Inputs & {
  editor: EditorState; close: () => void; onSave: (template: RegistryTemplate) => void
}) {
  const [territoryId, setTerritoryId] = useState(editor.template?.territoryId ?? territories[0]?.id ?? '')
  const [selected, setSelected] = useState<Record<string, Selection>>(() => Object.fromEntries(
    editor.from?.items.map((item) => [indicatorKey(item.indicator), {
      indicatorId: item.indicator.id, parameter: item.parameter, formula: item.formula, selectionReason: item.selectionReason,
    }]) ?? [],
  ))
  const [save, request] = registryApi.useSaveTemplateMutation()
  const candidates = indicators.filter((item) => item.status === 'confirmed'
    && findRevision(documents, item.revisionId)?.doc.territoryId === territoryId)
  const groups = new Map<string, Indicator[]>()
  for (const item of candidates) {
    const key = indicatorKey(item)
    const group = groups.get(key) ?? []
    group.push(item)
    groups.set(key, group)
  }

  function update(key: string, value: Selection | undefined) {
    setSelected((previous) => {
      const next = { ...previous }
      if (value) next[key] = value
      else delete next[key]
      return next
    })
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const input: TemplateInput = {
      territoryId, name: editor.template?.name ?? String(form.get('name')).trim(), items: Object.values(selected),
    }
    try {
      const result = await save({ id: editor.template?.id, versionId: editor.edit ? editor.from?.id : undefined, input }).unwrap()
      onSave(result)
    } catch { /* shown below */ }
  }

  const missing = Object.entries(selected).filter(([key, choice]) => !groups.get(key)?.some((item) => item.id === choice.indicatorId))
  return <Modal title={editor.edit ? 'Редактирование черновика' : editor.template ? 'Новая версия шаблона' : 'Новый шаблон ТЭП'} onClose={close} wide>
    <form className="r-form" onSubmit={submit}>
      <div className="r-fields">
        <Field label="Название шаблона"><input name="name" defaultValue={editor.template?.name} disabled={!!editor.template} required maxLength={150} /></Field>
        <Field label="Территория"><select value={territoryId} disabled={!!editor.template}
          onChange={(event) => { setTerritoryId(event.target.value); setSelected({}) }}>
          {territories.map((item) => <option key={item.id} value={item.id}>{territoryName(item)}</option>)}
        </select></Field>
      </div>
      {!!missing.length && <Notice>
        Часть показателей исходной версии больше недоступна для выбора. Удалите их из черновика или выберите действующие варианты.
        <Button variant="quiet" onClick={() => setSelected((current) => Object.fromEntries(
          Object.entries(current).filter(([key]) => !missing.some(([missingKey]) => missingKey === key)),
        ))}>Убрать недоступные</Button>
      </Notice>}
      <h3>Подтверждённые показатели</h3>
      {!groups.size && <Empty title="Нет подтверждённых показателей" text="Сначала проверьте показатели этой территории." />}
      {[...groups].map(([key, items]) => {
        const first = items[0]
        const metric = metrics.find((item) => item.key === first.metricKey)
        const title = metric?.name ?? first.originalName
        const current = selected[key]
        return <div className="r-builder-item" key={key}>
          <div className="r-builder-title"><strong>{title}</strong><span>{[first.zone, first.conditions].filter(Boolean).join(' · ') || 'Вся территория'}</span></div>
          <Field label="Вариант норматива"><select aria-label={'Вариант: ' + title} value={current?.indicatorId ?? ''} onChange={(event) => {
            const item = items.find((entry) => entry.id === event.target.value)
            update(key, item ? {
              indicatorId: item.id, parameter: current?.parameter || metric?.parameter || '',
              formula: item.formula || metric?.formula || '', selectionReason: '',
            } : undefined)
          }}>
            <option value="">Без этого показателя</option>
            {items.map((item) => {
              const origin = findRevision(documents, item.revisionId)
              return <option key={item.id} value={item.id}>
                {formatValue(item.value)} {item.unit} · {origin?.doc.type} № {origin?.doc.number}, ред. {origin?.revision.version}
              </option>
            })}
          </select></Field>
          {current && <div className="r-fields">
            <Field label="Параметр ТЭП"><input required value={current.parameter} onChange={(event) => update(key, { ...current, parameter: event.target.value })} maxLength={150} /></Field>
            <Field label="Зависимость"><input required value={current.formula} onChange={(event) => update(key, { ...current, formula: event.target.value })} maxLength={300} /></Field>
            {items.length > 1 && <Field label="Основание выбора источника" wide>
              <input required value={current.selectionReason} placeholder="Например, действующая редакция" maxLength={500}
                onChange={(event) => update(key, { ...current, selectionReason: event.target.value })} />
            </Field>}
          </div>}
        </div>
      })}
      <RequestError error={request.error} />
      <div className="r-form-actions"><Button onClick={close}>Отмена</Button>
        <Button type="submit" variant="primary" disabled={request.isLoading || !Object.keys(selected).length || !!missing.length}>Сохранить черновик</Button></div>
    </form>
  </Modal>
}

function ShareForm({ template, close }: { template: RegistryTemplate; close: () => void }) {
  const [share, request] = registryApi.useShareMutation()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = String(new FormData(event.currentTarget).get('ids'))
    const userIds = [...new Set(value.split(/[\s,]+/).filter(Boolean))]
    try { await share({ id: template.id, userIds }).unwrap(); close() } catch { /* shown below */ }
  }
  return <Modal title="Доступ к опубликованным версиям" onClose={close}>
    <form className="r-form" onSubmit={submit}>
      <div className="r-inline-icon"><FileText size={17} /><strong>{template.name}</strong></div>
      <p>Укажите идентификаторы пользователей UrbanSketch.pro. Пустое поле оставит доступ только владельцу.</p>
      <Field label="Идентификаторы через запятую"><textarea name="ids" defaultValue={template.sharedWith.join(', ')} rows={3} /></Field>
      <RequestError error={request.error} />
      <div className="r-form-actions"><Button onClick={close}>Отмена</Button>
        <Button type="submit" variant="primary" disabled={request.isLoading}>Сохранить доступ</Button></div>
    </form>
  </Modal>
}
