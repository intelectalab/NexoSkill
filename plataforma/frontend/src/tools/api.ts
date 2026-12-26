import { request } from '../http';

export interface ToolInput {
  name: string;
  login_url: string;
  launch_url: string;
  keys_url: string;
  sends_names: boolean;
}
export interface Tool extends ToolInput {
  id: string;
  open: boolean;
  uses: number;
}
export interface Ours {
  issuer: string;
  auth_url: string;
  token_url: string;
  keys_url: string;
  deployment_id: string;
}
export interface Registry {
  ours: Ours;
  tools: Tool[];
}
export interface ToolChoice {
  id: string;
  name: string;
  scores: boolean;
  names: boolean;
}
export type ToolPolicy = 'LAST' | 'NONE';
export interface ExternalSettings {
  tool_id: string | null;
  tool?: { name: string; open: boolean; names: boolean } | null;
  url: string;
  text: string;
  policy: ToolPolicy;
  weight: number | '';
}
export const emptyExternal: ExternalSettings = {
  tool_id: null,
  url: '',
  text: '',
  policy: 'LAST',
  weight: 10,
};
export type ToolState = 'NEW' | 'OPEN' | 'REVIEW' | 'DONE';
export interface ToolCover {
  text: string;
  policy: ToolPolicy;
  closed: boolean;
  tool: string;
  open: boolean;
  names: boolean;
  state: ToolState;
  percent: number | null;
}
export interface ToolResult {
  id: string;
  name: string;
  state: 'OPEN' | 'REVIEW' | 'DONE' | null;
  percent: number | null;
  at: string | null;
}

interface Data<T> {
  data: T;
}
const get = <T>(path: string, signal: AbortSignal) =>
  request<Data<T>>('GET', path, { signal }).then(({ data }) => data);
const send = <T>(method: 'POST' | 'PUT', path: string, body?: unknown) =>
  request<Data<T>>(method, path, body === undefined ? {} : { body }).then(({ data }) => data);

export const tools = {
  all: (signal: AbortSignal) => get<Registry>('/tools', signal),
  add: (tool: ToolInput) => send<{ id: string }>('POST', '/tools', tool),
  change: (id: string, what: ToolInput | { open: boolean }) =>
    send<Registry>('PUT', `/tools/${id}`, what),
  choices: (signal: AbortSignal) => get<ToolChoice[]>('/tool-choices', signal),
  cover: (course: string, item: string, signal: AbortSignal) =>
    get<ToolCover>(`/learn/courses/${course}/items/${item}/tool`, signal),
  open: (course: string, item: string) =>
    send<{ url: string }>('POST', `/learn/courses/${course}/items/${item}/tool`),
  look: (course: string, item: string) =>
    send<{ url: string }>('POST', `/courses/${course}/items/${item}/tool`),
  results: (course: string, item: string, signal: AbortSignal) =>
    get<ToolResult[]>(`/courses/${course}/items/${item}/tool/results`, signal),
};
