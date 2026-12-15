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
  crop_mode: 'face_track' | 'split_blur' | 'center';
  manual_x_bias?: number | null;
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
  crop_mode: 'face_track' | 'split_blur' | 'center';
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
