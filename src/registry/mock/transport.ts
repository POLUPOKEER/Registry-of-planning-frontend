import type { FetchArgs } from '@reduxjs/toolkit/query'
import { documentTypes, findRevision, indicatorKey, territoryLabels } from '../model'
import type {
  DocumentRecord, Id, Indicator, IndicatorInput, RegistryTemplate, Revision, TemplateInput,
  TemplateItem, TemplateVersion, Territory, TerritoryInput,
} from '../model'
import { demoIndicators, demoSession, metrics, seedDocuments, seedIndicators, seedTemplates, seedTerritories } from './seed'

interface State {
  territories: Territory[]
  documents: DocumentRecord[]
  indicators: Indicator[]
  templates: RegistryTemplate[]
  jobs: Record<Id, { startedAt: number; endsAt: number }>
}

class Problem extends Error {
  constructor(public status: number, message: string) { super(message) }
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('urban-planning-registry-demo', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('state')
      request.result.createObjectStore('files')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Problem(503, 'Хранилище демоданных недоступно в браузере.'))
  })
}

async function transaction<T>(operation: (state: State, files: IDBObjectStore) => { result: T; changed?: boolean }) {
  const database = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = database.transaction(['state', 'files'], 'readwrite')
      const store = tx.objectStore('state')
      const request = store.get('registry')
      let result: T
      let failure: unknown
      request.onsuccess = () => {
        try {
          const state = (request.result as State | undefined) ?? structuredClone({
            territories: seedTerritories, documents: seedDocuments, indicators: seedIndicators, templates: seedTemplates, jobs: {},
          })
          const jobsChanged = advanceJobs(state)
          const operationResult = operation(state, tx.objectStore('files'))
          result = operationResult.result
          if (jobsChanged || operationResult.changed) store.put(state, 'registry')
        } catch (error) {
          failure = error
          tx.abort()
        }
      }
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(failure ?? new Problem(503, 'Не удалось сохранить демоданные. Проверьте доступное место в браузере.'))
    })
  } finally {
    database.close()
  }
}

function advanceJobs(state: State) {
  let changed = false
  for (const [id, job] of Object.entries(state.jobs)) {
    const match = findRevision(state.documents, id)
    if (!match) continue
    const { revision } = match
    if (Date.now() >= job.endsAt) {
      revision.processing = { status: 'ready', message: 'Учебные кандидаты. Укажите источник по вашему PDF и проверьте значения.' }
      state.indicators.push(...demoIndicators(id, revision.version, false, false))
      delete state.jobs[id]
      changed = true
    } else if (Date.now() >= job.startedAt && revision.processing.status === 'queued') {
      revision.processing.status = 'processing'
      changed = true
    }
  }
  return changed
}

function lookup<T extends { id: Id }>(items: T[], id: Id | undefined) {
  const match = items.find((item) => item.id === id)
  if (!match) throw new Problem(404, 'Запись не найдена.')
  return match
}

const normalize = (value: string) => value.trim().toLocaleLowerCase('ru')

function saveTerritory(state: State, input: TerritoryInput, existing?: Territory) {
  if (!input.region.trim() || !(input.status in territoryLabels)) throw new Problem(422, 'Укажите регион и статус.')
  const duplicate = state.territories.some((item) => item.id !== existing?.id && (
    (normalize(item.region) === normalize(input.region) && normalize(item.city ?? '') === normalize(input.city ?? '')) ||
    (input.platformTerritoryId && item.platformTerritoryId === input.platformTerritoryId)
  ))
  if (duplicate) throw new Problem(409, 'Такая территория или идентификатор UrbanSketch.pro уже есть.')
  if (existing && state.indicators.some((indicator) => indicator.zone && !input.zones.includes(indicator.zone)
    && findRevision(state.documents, indicator.revisionId)?.doc.territoryId === existing.id)) {
    throw new Problem(409, 'Зона используется в нормативных показателях.')
  }
  const value = { ...input, id: existing?.id ?? crypto.randomUUID() }
  if (existing) Object.assign(existing, value)
  else state.territories.push(value)
  return value
}

function appendRevision(doc: DocumentRecord, form: FormData, files: IDBObjectStore) {
  const approvedAt = String(form.get('approvedAt') ?? '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(approvedAt)) throw new Problem(422, 'Укажите дату утверждения.')
  const file = form.get('file')
  const url = form.get('url')
  if (!(file instanceof File) && typeof url !== 'string') throw new Problem(422, 'Выберите PDF или введите ссылку.')
  if (file instanceof File && (!file.size || !/\.pdf$/i.test(file.name))) throw new Problem(415, 'Выберите файл PDF.')
  if (file instanceof File && file.size > 25 * 1024 * 1024) throw new Problem(413, 'PDF превышает 25 МБ.')
  if (typeof url === 'string') {
    try {
      const parsed = new URL(url)
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error()
    } catch {
      throw new Problem(422, 'Введите прямой HTTP(S)-адрес PDF.')
    }
  }
  const version = (doc.revisions.at(-1)?.version ?? 0) + 1
  const revision: Revision = {
    id: crypto.randomUUID(), version, approvedAt, createdAt: new Date().toISOString(),
    filename: file instanceof File ? file.name : 'PDF по ссылке',
    sourceUrl: typeof url === 'string' ? url : null,
    processing: { status: 'idle', message: null },
  }
  if (file instanceof File) files.put(file.slice(0, file.size, 'application/pdf'), revision.id)
  doc.revisions.push(revision)
  return revision
}

function saveIndicator(state: State, input: IndicatorInput, existing?: Indicator) {
  const origin = findRevision(state.documents, input.revisionId)
  const territory = state.territories.find((item) => item.id === origin?.doc.territoryId)
  if (!origin || !metrics.some((metric) => metric.key === input.metricKey) || !input.originalName.trim() || !input.unit.trim()) {
    throw new Problem(422, 'Заполните исходное название, показатель, единицу измерения и редакцию.')
  }
  if (input.zone && !territory?.zones.includes(input.zone)) throw new Problem(422, 'Зона должна принадлежать выбранной территории.')
  if (input.value !== null && !Number.isFinite(input.value)) throw new Problem(422, 'Укажите числовое значение.')
  const page = input.source.page
  if (page !== null && (!Number.isInteger(page) || page < 1)) throw new Problem(422, 'Номер страницы должен быть целым положительным числом.')
  if (input.status === 'confirmed' && (input.value === null || (page === null && !input.source.reference.trim()))) {
    throw new Problem(422, 'Для подтверждения укажите значение и место в источнике.')
  }
  const indicator: Indicator = { ...input, id: existing?.id ?? crypto.randomUUID() }
  if (existing) Object.assign(existing, indicator)
  else state.indicators.push(indicator)
  return indicator
}

function snapshot(state: State, input: TemplateInput) {
  const name = input.name.trim()
  const territory = lookup(state.territories, input.territoryId)
  if (!name || !input.items.length) throw new Problem(422, 'Укажите название и добавьте подтверждённые показатели.')
  const candidates = state.indicators.filter((item) =>
    item.status === 'confirmed' && findRevision(state.documents, item.revisionId)?.doc.territoryId === territory.id)
  const used = new Set<string>()
  const items = input.items.map((item): TemplateItem => {
    const indicator = candidates.find((candidate) => candidate.id === item.indicatorId)
    if (!indicator) throw new Problem(422, 'Включите только подтверждённые нормативы этой территории.')
    if (!item.parameter.trim() || !item.formula.trim()) throw new Problem(422, 'Заполните параметр и зависимость для каждого показателя.')
    const key = indicatorKey(indicator)
    if (used.has(key)) throw new Problem(422, 'Для одного показателя с одинаковыми условиями выберите один источник.')
    if (candidates.filter((candidate) => indicatorKey(candidate) === key).length > 1 && !item.selectionReason.trim()) {
      throw new Problem(422, 'Укажите основание выбора там, где есть несколько источников.')
    }
    used.add(key)
    return {
      indicator: structuredClone(indicator),
      parameter: item.parameter,
      formula: item.formula,
      selectionReason: item.selectionReason,
    }
  })
  return { name, territory, items }
}

function saveTemplate(state: State, input: TemplateInput, existing?: RegistryTemplate, versionId?: Id) {
  const { name, territory, items } = snapshot(state, input)
  if (existing && existing.territoryId !== territory.id) throw new Problem(422, 'Территория сохранённого шаблона фиксирована.')
  if (existing && name !== existing.name) throw new Problem(422, 'Имя сохранённого шаблона фиксировано.')
  const template = existing ?? { id: crypto.randomUUID(), name, territoryId: territory.id, ownerId: demoSession.userId, sharedWith: [], versions: [] }
  const latest = template.versions.at(-1)
  if (versionId) {
    if (latest?.id !== versionId || latest.publishedAt) throw new Problem(409, 'Можно редактировать только текущий черновик.')
    latest.items = items
  } else {
    if (latest && !latest.publishedAt) throw new Problem(409, 'Сначала опубликуйте или отредактируйте текущий черновик.')
    template.versions.push({
      id: crypto.randomUUID(), version: (latest?.version ?? 0) + 1, createdAt: new Date().toISOString(),
      publishedAt: null, items,
    })
  }
  if (!existing) state.templates.push(template)
  return template
}

function publish(state: State, template: RegistryTemplate, version: TemplateVersion) {
  if (version.publishedAt) return version
  if (template.versions.at(-1)?.id !== version.id) throw new Problem(409, 'Опубликовать можно только текущую версию.')
  const current = snapshot(state, {
    name: template.name,
    territoryId: template.territoryId,
    items: version.items.map((item) => ({ ...item, indicatorId: item.indicator.id })),
  })
  if (current.items.some((item, index) => JSON.stringify(item.indicator) !== JSON.stringify(version.items[index].indicator))) {
    throw new Problem(409, 'Нормативы изменились. Откройте черновик, проверьте значения и сохраните его заново.')
  }
  version.publishedAt = new Date().toISOString()
  return version
}

function execute(state: State, files: IDBObjectStore, args: FetchArgs): { result: unknown; changed?: boolean } {
  const [resource, id, action, version, command] = args.url.split('/').slice(1).map(decodeURIComponent)
  const method = args.method ?? 'GET'
  if (method === 'GET') {
    switch (resource) {
      case 'territories': return { result: state.territories }
      case 'documents': return { result: state.documents }
      case 'indicators': return { result: state.indicators }
      case 'templates': return { result: state.templates }
    }
  }
  if (resource === 'territories') return {
    result: saveTerritory(state, args.body, id ? lookup(state.territories, id) : undefined), changed: true,
  }
  if (resource === 'documents' && method === 'POST') {
    const form = args.body as FormData
    if (id) return { result: appendRevision(lookup(state.documents, id), form, files), changed: true }
    const territory = lookup(state.territories, String(form.get('territoryId')))
    const type = documentTypes.find((item) => item === form.get('type'))
    const title = String(form.get('title') ?? '').trim()
    const number = String(form.get('number') ?? '').trim()
    if (!type || !title || !number) throw new Problem(422, 'Укажите тип, название и номер документа.')
    if (state.documents.some((item) => item.territoryId === territory.id && item.type === type && normalize(item.number) === normalize(number))) {
      throw new Problem(409, 'Документ с этим номером уже есть. Добавьте редакцию в его карточке.')
    }
    const doc: DocumentRecord = { id: crypto.randomUUID(), territoryId: territory.id, type, title, number, revisions: [] }
    appendRevision(doc, form, files)
    state.documents.push(doc)
    return { result: doc, changed: true }
  }
  if (resource === 'revisions' && id && action === 'recognition' && method === 'POST') {
    const revision = findRevision(state.documents, id)?.revision
    if (!revision) throw new Problem(404, 'Редакция не найдена.')
    if (revision.processing.status === 'idle' || revision.processing.status === 'failed') {
      revision.processing = { status: 'queued', message: null }
      state.jobs[id] = { startedAt: Date.now() + 700, endsAt: Date.now() + 2600 }
    }
    return { result: revision, changed: true }
  }
  if (resource === 'indicators') {
    if (method === 'DELETE') {
      lookup(state.indicators, id)
      state.indicators = state.indicators.filter((item) => item.id !== id)
      return { result: undefined, changed: true }
    }
    return { result: saveIndicator(state, args.body, id ? lookup(state.indicators, id) : undefined), changed: true }
  }
  if (resource === 'templates') {
    const template = id ? lookup(state.templates, id) : undefined
    if (template && command === 'publication') {
      return { result: publish(state, template, lookup(template.versions, version)), changed: true }
    }
    if (template && action === 'sharing') {
      if (!template.versions.some((item) => item.publishedAt)) throw new Problem(409, 'Сначала опубликуйте шаблон.')
      const userIds = (args.body as { userIds: Id[] }).userIds.map((userId) => userId.trim()).filter(Boolean)
      template.sharedWith = [...new Set(userIds)].filter((userId) => userId !== template.ownerId)
      return { result: template, changed: true }
    }
    return { result: saveTemplate(state, args.body, template, version), changed: true }
  }
  throw new Problem(404, 'Метод демо-API не найден.')
}

export async function mockRequest(args: FetchArgs) {
  try {
    if (args.url === '/session') return { data: demoSession }
    if (args.url === '/metrics') return { data: metrics }
    if (args.body instanceof FormData) {
      const file = args.body.get('file')
      if (file instanceof File && await file.slice(0, 5).text() !== '%PDF-') {
        throw new Problem(415, 'Файл не содержит заголовок PDF.')
      }
    }
    return { data: await transaction((state, files) => execute(state, files, args)) }
  } catch (error) {
    if (error instanceof Problem) return { error: { status: error.status, data: { detail: error.message } } }
    return { error: { status: 'CUSTOM_ERROR' as const, error: 'Ошибка локального хранилища демоданных.' } }
  }
}

export async function mockOriginal(revision: Revision) {
  if (revision.id === 'study-r1') return { url: new URL('./fixtures/uchebny-normativ-v1.pdf', import.meta.url).href }
  if (revision.id === 'study-r2') return { url: new URL('./fixtures/uchebny-normativ-v2.pdf', import.meta.url).href }
  if (revision.sourceUrl) return null
  const database = await openDatabase()
  try {
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const request = database.transaction('files').objectStore('files').get(revision.id)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    return blob ? { url: URL.createObjectURL(blob), objectUrl: true } : null
  } finally {
    database.close()
  }
}
