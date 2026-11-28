/** Types mirroring the REHANVIP AI API contract (see ARCHITECTURE.md). */

export interface User {
  id: string | number
  email: string
  name?: string
  role?: 'owner' | 'admin' | 'user' | string
  is_premium?: boolean
  premium_until?: string | null
  memory_enabled?: boolean
  enabled?: boolean
  created_at?: string
}

export interface AuthResponse {
  token: string
  user: User
}

export interface Health {
  status: string
  name: string
  version: string
  features?: Record<string, unknown> | string[]
}

export interface ModelInfo {
  id: string
  name?: string
  provider?: string
  configured?: boolean
}

export interface ModelsResponse {
  models: ModelInfo[]
  configured_providers?: string[] | Record<string, boolean>
}

export interface Session {
  id: string | number
  title?: string
  model?: string | null
  created_at?: string
  updated_at?: string
  pinned?: boolean
}

export interface Attachment {
  id?: string
  name?: string
  mime?: string
  size?: number
  url?: string
}

export interface Message {
  id: string | number
  role: 'user' | 'assistant' | 'system' | string
  content: string
  attachments?: Attachment[] | string[]
  created_at?: string
  tool_steps?: unknown[]
  usage?: unknown
}

export interface UploadedFile {
  id: string | number
  name: string
  mime?: string
  size?: number
  extracted_text?: string | null
}

export interface ChatRequest {
  session_id?: string | number | null
  message: string
  model?: string
  agent?: boolean
  files?: Array<string | number>
  approve?: boolean
}

export interface ChatResponse {
  message: Message
  usage?: unknown
  tool_steps?: unknown[]
}

export type StreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'step'; step: unknown }
  | { type: 'done'; message?: Message; usage?: unknown; tool_steps?: unknown[] }
  | { type: 'error'; message?: string }
  | { type: string; [key: string]: unknown }

export interface Project {
  id: string | number
  name: string
  description?: string
  created_at?: string
  updated_at?: string
}

export interface ProjectFileEntry {
  path: string
  content?: string
}

export type ProjectFiles = Record<string, string> | ProjectFileEntry[]

export interface ProjectDetailResponse {
  project: Project
  files: ProjectFiles
}

export interface VoiceStatus {
  stt?: string[]
  tts?: string[]
  hindi?: boolean
  [key: string]: unknown
}

export interface Voice {
  id: string
  name?: string
  language?: string
  provider?: string
}

export interface MediaItem {
  id: string | number
  kind?: 'image' | 'video' | string
  prompt?: string
  model?: string
  provider?: string
  status?: string
  url?: string
  download_url?: string
  thumbnail_url?: string
  created_at?: string
  error?: string
  [key: string]: unknown
}

export interface TaskStep {
  id?: string
  title?: string
  description?: string
  status?: string
  result?: string
  error?: string
  [key: string]: unknown
}

export interface Task {
  id: string | number
  title?: string
  prompt?: string
  status?: 'pending' | 'running' | 'completed' | 'failed' | string
  scheduled_at?: string | null
  steps?: TaskStep[] | string[]
  result?: string
  error?: string
  created_at?: string
  updated_at?: string
  [key: string]: unknown
}

export interface AppNotification {
  id: string | number
  title?: string
  message?: string
  body?: string
  type?: string
  read?: boolean
  created_at?: string
  [key: string]: unknown
}

export interface ToolInfo {
  id: string
  name?: string
  description?: string
  connected?: boolean
  configured?: boolean
  auth_type?: string
  scopes?: string[] | string
  last_test?: string | Record<string, unknown> | null
  error?: string | null
}

export interface UsageItem {
  id?: string | number
  event?: string
  type?: string
  provider?: string
  model?: string
  tokens?: number
  cost?: number
  success?: boolean
  created_at?: string
  detail?: string
  [key: string]: unknown
}

export interface Memory {
  id: string | number
  content: string
  category?: string
  approved?: boolean
  created_at?: string
  updated_at?: string
}

export interface Plan {
  id: string | number
  months?: number
  price_inr?: number
  label?: string
  [key: string]: unknown
}

export interface PlansResponse {
  plans: Plan[]
  upi_id?: string
  qr_url?: string
  support?: string
}

export interface Payment {
  id: string | number
  plan_id?: string | number
  plan_label?: string
  upi_ref?: string
  amount?: number
  status?: 'pending' | 'approved' | 'rejected' | string
  created_at?: string
  user_email?: string
  [key: string]: unknown
}

export interface AdminOverview {
  users?: number
  active_users?: number
  premium_users?: number
  revenue_pending?: number
  requests_today?: number
  errors_today?: number
  health?: unknown
  [key: string]: unknown
}

export interface AdminSettings {
  [key: string]: unknown
}

export interface AdminProvider {
  id?: string
  name?: string
  configured?: boolean
  enabled?: boolean
  key_masked?: string
  model?: string
  [key: string]: unknown
}
