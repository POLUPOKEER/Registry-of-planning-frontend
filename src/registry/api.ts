import { configureStore } from '@reduxjs/toolkit'
import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react'
import type { BaseQueryFn, FetchArgs, FetchBaseQueryError } from '@reduxjs/toolkit/query'
import type {
  DocumentInput, DocumentRecord, Id, Indicator, IndicatorInput, MetricDefinition, RegistryTemplate,
  Revision, RevisionInput, Session, TemplateInput, Territory, TerritoryInput,
} from './model'

export interface RegistryOptions {
  mode?: 'mock' | 'http'
  apiBase?: string
}

export const defaultApiBase = '/registry/api/v1'

export function getApiBase(apiBase = defaultApiBase) {
  if (!/^\/(?!\/)[a-zA-Z0-9_/-]+$/.test(apiBase)) {
    throw new Error('Укажите путь API на текущем домене, например /registry/api/v1.')
  }
  return apiBase.replace(/\/+$/, '')
}

export const pathId = (id: Id) => encodeURIComponent(id)
export const originalPath = (revisionId: Id) => '/revisions/' + pathId(revisionId) + '/original'

const httpQuery = fetchBaseQuery({
  credentials: 'same-origin',
  redirect: 'error',
  prepareHeaders: (headers, { arg }) => {
    if (typeof arg !== 'string' && arg.method && arg.method !== 'GET') headers.set('X-Registry-Request', '1')
    return headers
  },
})

const registryQuery: BaseQueryFn<FetchArgs, unknown, FetchBaseQueryError> = async (args, api, extraOptions) => {
  const options = api.extra as RegistryOptions
  try {
    if (options.mode === 'mock') {
      const { mockRequest } = await import('./mock/transport')
      return await mockRequest(args)
    }
    return await httpQuery({ ...args, url: getApiBase(options.apiBase) + args.url }, api, extraOptions)
  } catch (error) {
    return { error: { status: 'CUSTOM_ERROR', error: error instanceof Error ? error.message : 'Ошибка запроса.' } }
  }
}

function revisionForm(input: DocumentInput | RevisionInput) {
  const form = new FormData()
  form.set('approvedAt', input.approvedAt)
  if ('file' in input.source) form.set('file', input.source.file)
  else form.set('url', input.source.url)
  if ('title' in input) {
    form.set('territoryId', input.territoryId)
    form.set('type', input.type)
    form.set('title', input.title)
    form.set('number', input.number)
  }
  return form
}

export const registryApi = createApi({
  reducerPath: 'urbanPlanningRegistryApi',
  baseQuery: registryQuery,
  tagTypes: ['Territory', 'Document', 'Indicator', 'Template'],
  endpoints: (build) => ({
    session: build.query<Session, void>({ query: () => ({ url: '/session' }) }),
    territories: build.query<Territory[], void>({
      query: () => ({ url: '/territories' }),
      providesTags: ['Territory'],
    }),
    saveTerritory: build.mutation<Territory, { id?: Id; input: TerritoryInput }>({
      query: ({ id, input }) => ({ url: id ? '/territories/' + pathId(id) : '/territories', method: id ? 'PUT' : 'POST', body: input }),
      invalidatesTags: ['Territory'],
    }),
    documents: build.query<DocumentRecord[], void>({
      query: () => ({ url: '/documents' }),
      providesTags: ['Document'],
    }),
    addDocument: build.mutation<DocumentRecord, DocumentInput>({
      query: (input) => ({ url: '/documents', method: 'POST', body: revisionForm(input) }),
      invalidatesTags: ['Document'],
    }),
    addRevision: build.mutation<Revision, { documentId: Id; input: RevisionInput }>({
      query: ({ documentId, input }) => ({ url: '/documents/' + pathId(documentId) + '/revisions', method: 'POST', body: revisionForm(input) }),
      invalidatesTags: ['Document'],
    }),
    recognize: build.mutation<Revision, Id>({
      query: (id) => ({ url: '/revisions/' + pathId(id) + '/recognition', method: 'POST' }),
      invalidatesTags: ['Document', 'Indicator'],
    }),
    metrics: build.query<MetricDefinition[], void>({ query: () => ({ url: '/metrics' }) }),
    indicators: build.query<Indicator[], void>({
      query: () => ({ url: '/indicators' }),
      providesTags: ['Indicator'],
    }),
    saveIndicator: build.mutation<Indicator, { id?: Id; input: IndicatorInput }>({
      query: ({ id, input }) => ({ url: id ? '/indicators/' + pathId(id) : '/indicators', method: id ? 'PUT' : 'POST', body: input }),
      invalidatesTags: ['Indicator'],
    }),
    deleteIndicator: build.mutation<void, Id>({
      query: (id) => ({ url: '/indicators/' + pathId(id), method: 'DELETE' }),
      invalidatesTags: ['Indicator'],
    }),
    templates: build.query<RegistryTemplate[], void>({
      query: () => ({ url: '/templates' }),
      providesTags: ['Template'],
    }),
    saveTemplate: build.mutation<RegistryTemplate, { id?: Id; versionId?: Id; input: TemplateInput }>({
      query: ({ id, versionId, input }) => ({
        url: id ? '/templates/' + pathId(id) + '/versions' + (versionId ? '/' + pathId(versionId) : '') : '/templates',
        method: versionId ? 'PUT' : 'POST',
        body: input,
      }),
      invalidatesTags: ['Template'],
    }),
    publish: build.mutation<TemplateVersionResult, { id: Id; versionId: Id }>({
      query: ({ id, versionId }) => ({
        url: '/templates/' + pathId(id) + '/versions/' + pathId(versionId) + '/publication',
        method: 'PUT',
      }),
      invalidatesTags: ['Template'],
    }),
    share: build.mutation<RegistryTemplate, { id: Id; userIds: Id[] }>({
      query: ({ id, userIds }) => ({ url: '/templates/' + pathId(id) + '/sharing', method: 'PUT', body: { userIds } }),
      invalidatesTags: ['Template'],
    }),
  }),
})

type TemplateVersionResult = RegistryTemplate['versions'][number]

export function createRegistryStore(options: RegistryOptions) {
  return configureStore({
    reducer: { [registryApi.reducerPath]: registryApi.reducer },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware({
      thunk: { extraArgument: options },
    }).concat(registryApi.middleware),
  })
}

export function errorMessage(error: unknown) {
  if (typeof error === 'object' && error && 'status' in error) {
    if (error.status === 401) return 'Сессия истекла. Войдите в UrbanSketch.pro и повторите запрос.'
    if (error.status === 403) return 'Для этого действия недостаточно прав.'
    if ('data' in error && typeof error.data === 'object' && error.data && 'detail' in error.data && typeof error.data.detail === 'string') {
      return error.data.detail
    }
    if (error.status === 'FETCH_ERROR') return 'Сервис реестра недоступен. Проверьте подключение и повторите запрос.'
    if (error.status === 'PARSING_ERROR') return 'Сервис реестра вернул ответ в неожиданном формате.'
    if ('error' in error && typeof error.error === 'string') return error.error
  }
  return error instanceof Error ? error.message : 'Не удалось выполнить запрос.'
}
