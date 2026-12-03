import { useEffect, useMemo, useRef, useState } from 'react'
import { Provider } from 'react-redux'
import { ClipboardList, FileText, GitCompare, Layers, MapPin, ScanText, ShieldCheck } from 'lucide-react'
import { createRegistryStore, registryApi } from './api'
import type { RegistryOptions } from './api'
import { RegistrySettings } from './settings'
import { Documents } from './pages/Documents'
import { History } from './pages/History'
import { Indicators, Review } from './pages/Indicators'
import { Templates } from './pages/Templates'
import { Territories } from './pages/Territories'
import { Button, Notice, RequestError } from './ui'
import './styles.css'

export const registryPages = ['territories', 'documents', 'review', 'indicators', 'templates', 'history'] as const
export type RegistryPage = typeof registryPages[number]

export interface RegistryModuleProps extends RegistryOptions {
  page?: RegistryPage
  onPageChange?: (page: RegistryPage) => void
}

const pages = [
  { id: 'territories', title: 'Территории', icon: MapPin },
  { id: 'documents', title: 'Документы', icon: FileText },
  { id: 'review', title: 'Распознавание', icon: ScanText },
  { id: 'indicators', title: 'Показатели', icon: ClipboardList },
  { id: 'templates', title: 'Шаблоны ТЭП', icon: Layers },
  { id: 'history', title: 'История изменений', icon: GitCompare },
] as const
type NavigationOptions = { territory?: string; revision?: string; indicator?: string; history?: 'documents' | 'templates' }

export function RegistryModule({ mode = 'http', apiBase, page, onPageChange }: RegistryModuleProps) {
  const settings = useMemo(() => ({ mode, apiBase }), [mode, apiBase])
  const store = useMemo(() => createRegistryStore(settings), [settings])
  return <Provider store={store}>
    <RegistrySettings.Provider value={settings}>
      <RegistryLayout page={page} onPageChange={onPageChange} mock={mode === 'mock'} />
    </RegistrySettings.Provider>
  </Provider>
}

function RegistryLayout({ page, onPageChange, mock }: Pick<RegistryModuleProps, 'page' | 'onPageChange'> & { mock: boolean }) {
  const [uncontrolledPage, setPage] = useState<RegistryPage>('territories')
  const [focusedTerritory, setFocusedTerritory] = useState('')
  const [focusedRevision, setFocusedRevision] = useState('')
  const [focusedIndicator, setFocusedIndicator] = useState<string>()
  const [historyMode, setHistoryMode] = useState<'documents' | 'templates'>('documents')
  const active = page ?? uncontrolledPage
  const nav = pages.find((item) => item.id === active)
  const session = registryApi.useSessionQuery(undefined, { refetchOnMountOrArgChange: true })
  const identity = session.data
  const initials = identity?.displayName.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toLocaleUpperCase('ru')

  function navigate(next: RegistryPage, options?: NavigationOptions) {
    setFocusedTerritory(options?.territory ?? '')
    setFocusedRevision(options?.revision ?? '')
    setFocusedIndicator(options?.indicator)
    setHistoryMode(options?.history ?? 'documents')
    if (page === undefined) setPage(next)
    onPageChange?.(next)
  }

  return <div className="r-registry" lang="ru">
    <aside className="r-sidebar">
      <div className="r-brand">
        <span className="r-brand-icon"><Layers size={23} strokeWidth={2.25} aria-hidden="true" /></span>
        <div><strong>UrbanSketch.pro</strong><span>Реестр нормативов</span></div>
      </div>
      {identity?.canManageRegistry && <nav aria-label="Разделы реестра">
        <div className="r-nav-group">Реестр</div>
        {pages.map(({ id, title, icon: Icon }, index) => <div key={id}>
          {index === 4 && <div className="r-nav-group r-nav-separator">Шаблоны и версии</div>}
          <button type="button" className={'r-nav-item' + (active === id ? ' r-nav-active' : '')}
            aria-current={active === id ? 'page' : undefined} onClick={() => navigate(id)}>
            <Icon size={19} aria-hidden="true" /><span>{title}</span>
          </button>
        </div>)}
      </nav>}
      {identity && <div className="r-account">
        <div className="r-avatar" aria-hidden="true">{initials}</div>
        <div className="reg:min-w-0"><strong>{identity.displayName}</strong><span>{identity.canManageRegistry ? 'Администратор' : 'Пользователь'}</span></div>
      </div>}
    </aside>
    <div className="r-body">
      <div className="r-topbar">
        <div className="r-breadcrumb" aria-label="Текущий раздел">
          <span>Реестр нормативов</span><span className="r-breadcrumb-slash" aria-hidden="true">/</span><strong>{nav?.title}</strong>
        </div>
        {mock && <div className="r-demo"><span /> Демо-режим</div>}
      </div>
      <main className="r-main">
        {session.isLoading ? <Notice>Загружаем данные сессии…</Notice>
          : session.isError ? <RequestError error={session.error} onRetry={() => void session.refetch()} />
            : identity?.canManageRegistry ? <Workspace active={active} mock={mock} userId={identity.userId}
              focusedTerritory={focusedTerritory} focusedRevision={focusedRevision} focusedIndicator={focusedIndicator}
              historyMode={historyMode} navigate={navigate} />
              : <section className="r-panel r-denied"><ShieldCheck size={26} aria-hidden="true" /><h1>Доступ ограничен</h1>
                <p>Для управления реестром нужна роль администратора UrbanSketch.pro.</p>
                <Button onClick={() => void session.refetch()}>Проверить доступ</Button></section>}
      </main>
    </div>
  </div>
}

interface WorkspaceProps {
  active: RegistryPage
  mock: boolean
  userId: string
  focusedTerritory: string
  focusedRevision: string
  focusedIndicator?: string
  historyMode: 'documents' | 'templates'
  navigate: (next: RegistryPage, options?: NavigationOptions) => void
}

function Workspace({ active, mock, userId, focusedTerritory, focusedRevision, focusedIndicator, historyMode, navigate }: WorkspaceProps) {
  const cachedDocs = registryApi.endpoints.documents.useQueryState()
  const pending = cachedDocs.data?.some((doc) => doc.revisions.some((revision) =>
    ['queued', 'processing'].includes(revision.processing.status))) ?? false
  const documentsQuery = registryApi.useDocumentsQuery(undefined, { pollingInterval: pending ? 1200 : 0 })
  const indicatorsQuery = registryApi.useIndicatorsQuery()
  const territoriesQuery = registryApi.useTerritoriesQuery()
  const templatesQuery = registryApi.useTemplatesQuery()
  const metricsQuery = registryApi.useMetricsQuery()
  const previouslyPending = useRef(pending)
  const refetchIndicators = indicatorsQuery.refetch
  useEffect(() => {
    if (previouslyPending.current && !pending) void refetchIndicators()
    previouslyPending.current = pending
  }, [pending, refetchIndicators])

  const queries = [documentsQuery, indicatorsQuery, territoriesQuery, templatesQuery, metricsQuery]
  const error = queries.find((query) => query.isError)?.error
  if (error) return <RequestError error={error} onRetry={() => queries.forEach((query) => { if (query.isError) void query.refetch() })} />
  const documents = documentsQuery.data
  const indicators = indicatorsQuery.data
  const territories = territoriesQuery.data
  const templates = templatesQuery.data
  const metrics = metricsQuery.data
  if (!documents || !indicators || !territories || !templates || !metrics) return <Notice>Загружаем реестр…</Notice>
  const data = { documents, indicators, territories, templates, metrics }

  switch (active) {
    case 'territories': return <Territories {...data} openDocuments={(territory) => navigate('documents', { territory })} />
    case 'documents': return <Documents {...data} key={focusedTerritory} initialTerritory={focusedTerritory} openReview={(revision) => navigate('review', { revision })} />
    case 'review': return <Review {...data} key={focusedIndicator ?? focusedRevision} initialRevision={focusedRevision}
      initialIndicator={focusedIndicator} mock={mock} openDocuments={() => navigate('documents')} />
    case 'indicators': return <Indicators {...data} openReview={(revision, indicator) => navigate('review', { revision, indicator })} />
    case 'templates': return <Templates {...data} userId={userId} compare={() => navigate('history', { history: 'templates' })} />
    case 'history': return <History {...data} key={historyMode} initialMode={historyMode} />
  }
}
