export type AnimEntry = 'pop' | 'slide' | 'fade';
export type IdleAnim = 'none' | 'float' | 'pulse' | 'shake' | 'wiggle' | 'bounce' | 'glow' | 'swing';
export type AlignH = 'left' | 'center' | 'right';
export type AlignV = 'top' | 'center' | 'bottom';
export type SoundPreset = 'milky' | 'bubble' | 'chime' | 'coin' | 'sparkle' | 'softbell' | 'pop';

export interface AlertConfig {
  template: string;
  show_message: boolean;
  min_amount: number;
  duration: number;
  sound: boolean;
  volume: number;
  bg_from: string;
  bg_to: string;
  text_color: string;
  accent_color: string;
  radius: number;
  animation: AnimEntry;
  idle_anim: IdleAnim;
  align_h: AlignH;
  align_v: AlignV;
  show_bg: boolean;
  image_id: string;
  image_size: number;
  sound_source: 'preset' | 'custom';
  sound_preset: SoundPreset;
  sound_id: string;
}

export interface Milestone {
  amount: number;
  label: string;
}

export interface GoalConfig {
  title: string;
  target: number;
  bg_from: string;
  bg_to: string;
  bar_from: string;
  bar_to: string;
  text_color: string;
  show_percent: boolean;
  radius: number;
  milestones: Milestone[];
  celebrate: boolean;
  sound: boolean;
  align_h: AlignH;
  align_v: AlignV;
}

export interface QrConfig {
  title: string;
  subtitle: string;
  bg_from: string;
  bg_to: string;
  text_color: string;
  qr_dark: string;
  qr_light: string;
  size: number;
  radius: number;
  show_link: boolean;
  float_anim: boolean;
  align_h: AlignH;
  align_v: AlignV;
}

export interface MessageConfig {
  enabled: boolean;
  label: string;
  placeholder: string;
  max_length: number;
  min_amount: number;
  blocked_words: string[];
}

export type UiSoundPreset = 'none' | 'thock' | 'glass' | 'paper' | 'matte' | 'wood';

export interface UiSoundConfig {
  enabled: boolean;
  source: 'preset' | 'custom';
  preset: UiSoundPreset;
  sound_id: string;
  sound_name: string;
  volume: number;
}

export interface Settings {
  creator_name: string;
  greeting: string;
  min_amount: number;
  presets: number[];
  qris_payload: string;
  qris_merchant: string;
  overlay_key: string;
  goal_started_at: string;
  goal_test_at: string;
  alert: AlertConfig;
  goal: GoalConfig;
  qr: QrConfig;
  message: MessageConfig;
  automation?: AutomationConfig;
  discount?: DiscountConfig;
  audio?: AudioConfig;
  ui_sound?: UiSoundConfig;
}

export interface AudioConfig {
  open: boolean;
  hero_title: string;
  hero_sub: string;
  eta_note: string;
  max_days_per_order: number;
  raw_price_per_5: number;
  sfx_price_per_5: number;
  d8_price_flat: number;
  s1_title: string;
  s1_cap: string;
  s2_title: string;
  s2_cap: string;
  sfw_desc: string;
  nsfw_desc: string;
  raw_desc: string;
  sfx_desc: string;
  d8_desc: string;
  theme_hint: string;
  rights_note: string;
  limits: string[];
  discord_url: string;
  contact_email: string;
}

export interface AudioOrder {
  id: string;
  tip_id: string;
  rating: 'SFW' | 'NSFW';
  name: string;
  pkg: 'raw' | 'sfx';
  pkg_label: string;
  minutes: number;
  is_8d: boolean;
  format: 'MP3' | 'WAV';
  style: 'improv' | 'script';
  theme: string;
  script: string;
  avoid: string;
  channel: 'discord' | 'email';
  contact: string;
  total: number;
  status: 'awaiting_payment' | 'queue' | 'progress' | 'done';
  drive_link: string;
  created_at: string;
  updated_at: string;
}

export interface AudioConsult {
  id: string;
  name: string;
  contact: string;
  budget: string;
  note: string;
  deal_price: number | null;
  deal_note: string;
  created_at: string;
}

export interface AudioTestimonial {
  id: string;
  name: string;
  rating: number;
  message: string;
  visible: boolean;
  created_at: string;
}

export interface AudioAdminPayload {
  config: AudioConfig;
  orders: AudioOrder[];
  consults: AudioConsult[];
  testimonials: AudioTestimonial[];
}

export interface DiscountConfig {
  enabled: boolean;
  title: string;
  description: string;
  discount_type: 'percent' | 'fixed';
  value: number;
  scope: 'all' | 'single' | 'multiple';
  content_ids: string[];
  button_label: string;
}

export interface AutomationConfig {
  enabled: boolean;
  webhook_key: string;
  has_hmac_secret: boolean;
  provider: 'gopay_merchant' | 'any';
  match_waiting: boolean;
  max_age_minutes: number;
  gdrive_enabled?: boolean;
  gdrive_script_url?: string;
  gdrive_secret?: string;
  has_gdrive_secret?: boolean;
  gdrive_auto_send?: boolean;
}

export interface GDrivePayload {
  gdrive_enabled: boolean;
  gdrive_script_url: string;
  gdrive_secret: string;
  has_gdrive_secret: boolean;
  gdrive_auto_send: boolean;
  url_valid: boolean;
}

export interface WebhookLog {
  id: string;
  received_at: string;
  app: string;
  title: string;
  text: string;
  amount: number | null;
  status: 'matched' | 'unmatched' | 'ignored' | 'error';
  note: string;
  tip_id: string;
  tip_name: string;
}

export interface AutomationPayload {
  automation: AutomationConfig;
  webhook_url: string;
  logs: WebhookLog[];
}

export interface Links {
  base: string;
  tip_url: string;
  content_url: string;
  alert_url: string;
  goal_url: string;
  qr_url: string;
  is_preview: boolean;
}

export interface Tip {
  id: string;
  name: string;
  amount: number;
  unique_code: number;
  total: number;
  message: string;
  status: 'waiting' | 'pending' | 'approved' | 'rejected';
  is_test: boolean;
  kind: 'tip' | 'content' | 'audio';
  content_id: string;
  content_title: string;
  email: string;
  created_at: string;
  claimed_at: string | null;
  approved_at: string | null;
  gdrive_status?: 'sent' | 'failed' | 'skipped';
  gdrive_sent_at?: string | null;
  gdrive_error?: string;
}

export interface Stats {
  pending: number;
  today_total: number;
  today_count: number;
  goal_current: number;
  goal_target: number;
}

export interface MonthRow {
  month: string;
  total: number;
  count: number;
  rejected: number;
}

export interface MonthDetail {
  month: string;
  status: 'approved' | 'rejected';
  total: number;
  count: number;
  average: number;
  top_supporter: { name: string; total: number } | null;
  tips: Tip[];
}

export interface MediaItem {
  id: string;
  kind: 'image' | 'audio';
  name: string;
  mime: string;
  size: number;
  created_at: string;
}

export interface ContentItem {
  id: string;
  thumbnail_id: string;
  thumbnail_data?: string;
  title: string;
  caption: string;
  description: string;
  price: number;
  drive_link: string;
  active: boolean;
  created_at: string;
}

export interface AuthStatus {
  configured: boolean;
  source: 'env' | 'claimed' | 'none';
}

export type AppRoute =
  | { name: 'tabs'; tab: 'verify' | 'overlay' | 'audio' | 'history' | 'settings' }
  | { name: 'content-list' }
  | { name: 'content-edit'; id?: string };
