export type CropMode =
  | 'auto_opus'
  | 'split_top_bottom'
  | 'face_track'
  | 'split_blur'
  | 'center';

export interface SplitNormBox {
  cx: number;
  cy: number;
  zoom: number;
}

export interface DynamicShotSegment {
  start: number;
  end: number;
  mode: string;
  reason?: string;
}

export interface LayoutPlanInfo {
  resolved_mode: string;
  sub_kind?: string;
  src_w: number;
  src_h: number;
  split_ratio?: number;
  top_box?: { x: number; y: number; w: number; h: number };
  bot_box?: { x: number; y: number; w: number; h: number };
  top_norm?: SplitNormBox;
  bot_norm?: SplitNormBox;
  top_fit_16_9?: boolean;
  recommended_caption_y?: number | null;
  faces_found?: number;
  shot_count?: number;
  segments?: DynamicShotSegment[];
}

export interface ViralityBreakdown {
  hook_score: number;
  engagement_score: number;
  value_score: number;
  shareability_score: number;
  total_score: number;
  hook_type?: string;
}

export interface ClipWord {
  text: string;
  start: number;
  end: number;
}

export interface ClipStyle {
  template_id: string;
  crop_mode: CropMode;
  manual_x_bias?: number | null;
  split_ratio?: number;
  swap_split?: boolean;
  top_box_manual?: SplitNormBox | null;
  bottom_box_manual?: SplitNormBox | null;
  top_fit_16_9?: boolean;
  last_layout?: LayoutPlanInfo | null;
  show_hook_title: boolean;
  include_captions: boolean;
  resolution: '720p' | '1080p';
  font_override?: string | null;
  font_size_override?: number | null;
  position_y_override?: number | null;
  primary_color_override?: string | null;
  highlight_color_override?: string | null;
}

export interface ClipItem {
  id: string;
  task_id: string;
  clip_index: number;
  title: string;
  start_sec: number;
  end_sec: number;
  duration: number;
  text: string;
  reasoning: string;
  virality: ViralityBreakdown;
  words: ClipWord[];
  style: ClipStyle;
  file_rel: string;
  thumb_rel: string;
  video_url: string;
  thumbnail_url: string;
  created_at: string;
  updated_at: string;
}

export interface TranscriptLine {
  start_ms: number;
  end_ms: number;
  start_sec: number;
  end_sec: number;
  start_time: string;
  end_time: string;
  text: string;
}

export interface TaskItem {
  id: string;
  title: string;
  source_type: 'url' | 'upload';
  source_url: string;
  source_path: string;
  source_video_url?: string;
  thumbnail_url: string;
  source_duration: number;
  status: 'queued' | 'processing' | 'completed' | 'error';
  stage: string;
  progress: number;
  message: string;
  caption_template: string;
  crop_mode: CropMode;
  clip_length: string;
  resolution: '720p' | '1080p';
  max_clips: number;
  range_start?: number | null;
  range_end?: number | null;
  instructions: string;
  summary: string;
  key_topics: string[];
  engine_used: string;
  error_message: string;
  clip_count?: number;
  top_score?: number;
  clips?: ClipItem[];
  transcript_lines?: TranscriptLine[];
  language_code?: string;
  created_at: string;
  updated_at: string;
}

export interface CaptionTemplate {
  id: string;
  name: string;
  description: string;
  font_file: string;
  font_size: number;
  font_color: string;
  highlight_color: string;
  emphasis_color?: string | null;
  stroke_color?: string | null;
  stroke_width: number;
  background: boolean;
  background_color?: string | null;
  word_box: boolean;
  word_box_color?: string | null;
  animation: string;
  word_pop: boolean;
  uppercase: boolean;
  glow: boolean;
  max_words_per_line: number;
  position_y: number;
}

export interface FontItem {
  id: string;
  name: string;
  file: string;
}

export interface OllamaStatus {
  installed: boolean;
  running: boolean;
  models: string[];
  base_url: string;
}

export interface AppSettings {
  transcription_provider: string;
  whisper_model: string;
  transcription_language: string;
  llm_provider: string;
  ollama_base_url: string;
  ollama_model: string;
  gemini_api_key: string;
  gemini_model: string;
  groq_api_key: string;
  groq_model: string;
  openrouter_api_key: string;
  openrouter_model: string;
  openai_api_key: string;
  openai_model: string;
  default_caption_template: string;
  default_crop_mode: string;
  output_resolution: string;
  default_clip_length: string;
  max_clips: number;
}
