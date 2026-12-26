export const REPO = {
  name: 'NodeVox',
  url: 'https://github.com/prranavii/NodeVox',
  gitUrl: 'https://github.com/prranavii/NodeVox.git',
  issuesUrl: 'https://github.com/prranavii/NodeVox/issues',
  developerName: 'Pranavi Jain',
  developerGitHub: 'https://github.com/prranavii',
  license: 'MIT',
};

export interface CoreFeature {
  title: string;
  description: string;
  icon: 'mic' | 'cpu' | 'wrench' | 'radio' | 'layout' | 'layers';
}

export const CORE_FEATURES: CoreFeature[] = [
  {
    icon: 'mic',
    title: 'Voice & Text Input',
    description: 'Speak via 16kHz PCM mic streaming (Silero VAD + faster-whisper) or type commands directly.',
  },
  {
    icon: 'cpu',
    title: 'Local Ollama Inference',
    description: 'Runs Qwen 2.5 models locally (1.5B default or 7B) with zero external API keys or cloud costs.',
  },
  {
    icon: 'wrench',
    title: 'Resilient Tool Calling',
    description: 'Executes native tool calls with JSON extraction and fallback parsing so small models mutate graphs reliably.',
  },
  {
    icon: 'radio',
    title: 'Real-Time Sync & TTS',
    description: 'Full-duplex FastAPI WebSocket updates the graph live; Kokoro TTS (24kHz WAV) replies on voice turns only.',
  },
  {
    icon: 'layout',
    title: 'Auto-Layout Canvas',
    description: 'React Flow v12 and Dagre organize 11 node categories cleanly in LR or TB layout with JSON export.',
  },
  {
    icon: 'layers',
    title: 'Multi-Canvas Isolation',
    description: 'Separate canvases and local profiles stay isolated across backend memory and browser localStorage.',
  },
];

export const COMPACT_STACK = [
  { group: 'Frontend', items: ['React 18', 'TypeScript', 'Vite 6', 'React Flow v12', 'Dagre', 'Web Audio API'] },
  { group: 'Backend', items: ['FastAPI', 'Uvicorn', 'WebSockets', 'Pydantic', 'HTTPX'] },
  { group: 'Local AI & Voice', items: ['Ollama (Qwen 2.5)', 'Silero VAD', 'faster-whisper', 'Kokoro TTS', 'eSpeak-NG'] },
];

export interface ShortTroubleshooting {
  issue: string;
  fix: string;
  command?: string;
}

export const COMMON_ISSUES: ShortTroubleshooting[] = [
  {
    issue: 'Cannot reach Ollama (connection refused)',
    fix: 'Make sure the Ollama daemon is running on localhost:11434 before sending prompts.',
    command: 'ollama serve',
  },
  {
    issue: 'Model not found (HTTP 404)',
    fix: 'Pull the tag matching OLLAMA_MODEL. Code/launchers default to qwen2.5:1.5b; .env.example sets qwen2.5:7b.',
    command: 'ollama pull qwen2.5:1.5b',
  },
  {
    issue: 'No Kokoro TTS audio / eSpeak-NG missing',
    fix: 'Install eSpeak-NG (Windows MSI, apt install espeak-ng, or brew install espeak-ng). Text-to-diagram still works without it.',
  },
  {
    issue: 'Mic blocked or WebSocket disconnected',
    fix: 'Open http://127.0.0.1:5173 (browsers allow mic on localhost), grant mic access, and confirm backend health.',
    command: 'curl http://127.0.0.1:8000/health',
  },
];

export interface ShowcaseScenario {
  id: string;
  title: string;
  prompt: string;
  inputMode: 'voice' | 'text';
  reply: string;
  nodes: { id: string; label: string; category: string; col: number; row: number }[];
  edges: { from: string; to: string; label: string }[];
}

export const SHOWCASE_SCENARIOS: ShowcaseScenario[] = [
  {
    id: 'api-redis-pg',
    title: 'API + Cache + DB',
    prompt: 'Connect Web Client to API Gateway and Backend Service with Redis cache and PostgreSQL',
    inputMode: 'voice',
    reply: "Placed the API Gateway between Web Client and Backend Service, wired to Redis Cache and PostgreSQL.",
    nodes: [
      { id: 'web_client', label: 'Web Client', category: 'client', col: 0, row: 1 },
      { id: 'api_gateway', label: 'API Gateway', category: 'gateway', col: 1, row: 1 },
      { id: 'backend_api', label: 'Backend Service', category: 'service', col: 2, row: 1 },
      { id: 'redis_cache', label: 'Redis Cache', category: 'cache', col: 3, row: 0 },
      { id: 'postgres_db', label: 'PostgreSQL', category: 'database', col: 3, row: 2 },
    ],
    edges: [
      { from: 'web_client', to: 'api_gateway', label: 'HTTPS' },
      { from: 'api_gateway', to: 'backend_api', label: 'gRPC' },
      { from: 'backend_api', to: 'redis_cache', label: 'Cache' },
      { from: 'backend_api', to: 'postgres_db', label: 'SQL' },
    ],
  },
  {
    id: 'event-kafka',
    title: 'Kafka Queue',
    prompt: 'Add Kafka message queue between Order Service and Notification Worker with Analytics DB',
    inputMode: 'text',
    reply: 'Connected Kafka between Order Service, Notification Worker, and Analytics DB.',
    nodes: [
      { id: 'order_service', label: 'Order Service', category: 'service', col: 0, row: 1 },
      { id: 'kafka_queue', label: 'Kafka Queue', category: 'queue', col: 1, row: 1 },
      { id: 'notif_worker', label: 'Notification Worker', category: 'worker', col: 2, row: 0 },
      { id: 'analytics_db', label: 'Analytics DB', category: 'database', col: 2, row: 2 },
    ],
    edges: [
      { from: 'order_service', to: 'kafka_queue', label: 'Publish' },
      { from: 'kafka_queue', to: 'notif_worker', label: 'Consume' },
      { from: 'kafka_queue', to: 'analytics_db', label: 'Sink' },
    ],
  },
  {
    id: 'auth-storage',
    title: 'Auth + Storage',
    prompt: 'Add Auth Service with JWT and Object Storage connected from Media Backend',
    inputMode: 'voice',
    reply: 'Added Auth Service for JWT verification and linked Media Backend to Object Storage.',
    nodes: [
      { id: 'mobile_app', label: 'Mobile App', category: 'client', col: 0, row: 1 },
      { id: 'auth_service', label: 'Auth Service', category: 'auth', col: 1, row: 0 },
      { id: 'media_backend', label: 'Media Backend', category: 'api', col: 1, row: 2 },
      { id: 'object_storage', label: 'Object Storage', category: 'storage', col: 2, row: 2 },
    ],
    edges: [
      { from: 'mobile_app', to: 'auth_service', label: 'JWT' },
      { from: 'mobile_app', to: 'media_backend', label: 'Bearer' },
      { from: 'media_backend', to: 'object_storage', label: 'PUT' },
    ],
  },
];
