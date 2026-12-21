// The server's endpoints, typed from the server itself. `./app openapi` writes web/openapi.json from the
// FastAPI routes, and `npm run api-types` (strata-react's strata-api-types) turns it into
// api.generated.ts, which is committed and never edited: a route or model change on the Python side
// shows up here as a type error, and CI fails a stale file on both sides (`app openapi --check`,
// `npm run api-types:check`).
//
// Reads go through useLoad and writes through useAsyncAction; both call `api`, a createTypedApi over the
// generated paths. It puts the app's base before every path, so the app works behind a reverse proxy, and
// a non-2xx answer throws HttpError with the server's own sentence (`detail`) as its `reason`.
import { createTypedApi, type Drawing } from 'strata-react'
import type { paths, Schema } from './api.generated'

export type Settings = Schema<'PenSettings'>
export type PictureSummary = Schema<'PictureSummary'>
export type PictureOut = Schema<'PictureOut'>
export type Worksheet = Schema<'WorksheetOut'>
export type Art = Schema<'Art'>
export type Marked = Schema<'Marked'>
export type PartResult = Schema<'PartResult'>
export type Folder = Schema<'Folder'>
/** `GET /api/system`: strata-python's SystemInfo plus this app's own numbers (src/app/system.py AppNumbers). */
export type SystemStatus = Schema<'StrataPenSystemInfo'>

export const api = createTypedApi<paths>()

/** The query keys the screens share, so a write can invalidate every read it changes. */
export const keys = {
  system: ['system'],
  settings: ['settings'],
  pictures: ['pictures'],
  worksheets: ['worksheets'],
} as const

/** A drawing as the server sends it, as strata-react holds it: the server writes absent fields as null. */
export function fromServer(drawing: PictureOut['drawing']): Drawing {
  return JSON.parse(JSON.stringify(drawing), (_, v: unknown) => (v === null ? undefined : v)) as Drawing
}

/** A drawing as the server takes it (the same JSON; only the TypeScript shapes differ). */
export const toServer = (drawing: Drawing) => drawing as unknown as PictureOut['drawing']
