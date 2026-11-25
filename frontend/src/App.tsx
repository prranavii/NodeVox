import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Node,
  Edge,
  Handle,
  Position,
  useNodesState,
  useEdgesState,
  ReactFlowProvider,
  useReactFlow,
  BackgroundVariant,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import {
  Mic,
  MicOff,
  Activity,
  Layers,
  Trash2,
  Download,
  Copy,
  Check,
  Send,
  Database,
  Cpu,
  Server,
  Cloud,
  Radio,
  Lock,
  HardDrive,
  Workflow,
  Sparkles,
  MessageSquare,
  Bot,
  User,
  Volume2,
  VolumeX,
  RotateCcw,
  PanelRightClose,
  PanelLeftClose,
  Keyboard,
  FolderGit2,
  Plus,
  Edit2,
  FileText,
  X,
  LogOut,
  UserCheck,
  UserPlus,
  Shield,
  ChevronDown,
} from 'lucide-react';

import { getLayoutedElements } from './layout';
import { LandingPage } from './LandingPage';

// Icon mapping per architecture category
const getCategoryIcon = (category: string) => {
  switch (category) {
    case 'database':
      return <Database size={14} />;
    case 'cache':
      return <Cpu size={14} />;
    case 'queue':
      return <Radio size={14} />;
    case 'client':
      return <Activity size={14} />;
    case 'gateway':
    case 'api':
      return <Workflow size={14} />;
    case 'auth':
      return <Lock size={14} />;
    case 'storage':
      return <HardDrive size={14} />;
    case 'cloud':
      return <Cloud size={14} />;
    default:
      return <Server size={14} />;
  }
};

// Custom React Flow Node Component
interface ArchitectureNodeData {
  label: string;
  category: string;
  metadata?: Record<string, unknown>;
}

const ArchitectureNodeComponent: React.FC<{ data: ArchitectureNodeData; id: string }> = ({
  data,
  id,
}) => {
  const category = (data.category || 'service').toLowerCase();
  const icon = getCategoryIcon(category);

  return (
    <div className={`nodevox-node node-${category}`}>
      <Handle type="target" position={Position.Left} />
      <div className="node-header">
        <span className="node-category-tag" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {icon}
          {category}
        </span>
      </div>
      <div className="node-label" title={data.label}>
        {data.label || id}
      </div>
      <div className="node-subtext">id: {id}</div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
};

export const getWsBackendUrl = (userId?: string): string => {
  const meta = import.meta as unknown as { env?: { VITE_WS_URL?: string } };
  let base = '';
  if (meta.env?.VITE_WS_URL) {
    base = meta.env.VITE_WS_URL;
  } else {
    const isLocal =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname === '');
    if (isLocal) {
      base = 'ws://127.0.0.1:8000/ws/voice';
    } else {
      const protocol = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const host = typeof window !== 'undefined' && window.location.host ? window.location.host : '127.0.0.1:8000';
      base = `${protocol}//${host}/ws/voice`;
    }
  }
  if (userId) {
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}user_id=${encodeURIComponent(userId)}`;
  }
  return base;
};

export const getHttpBackendUrl = (): string => {
  const meta = import.meta as unknown as { env?: { VITE_API_URL?: string; VITE_WS_URL?: string } };
  if (meta.env?.VITE_API_URL) {
    return meta.env.VITE_API_URL.replace(/\/+$/, '');
  }
  if (meta.env?.VITE_WS_URL) {
    try {
      const parsed = new URL(meta.env.VITE_WS_URL);
      const httpProto = parsed.protocol === 'wss:' ? 'https:' : 'http:';
      return `${httpProto}//${parsed.host}`;
    } catch {
      // fallback
    }
  }
  const isLocal =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === '');
  if (isLocal) {
    return 'http://127.0.0.1:8000';
  }
  return typeof window !== 'undefined' && window.location.origin ? window.location.origin : 'http://127.0.0.1:8000';
};

export const HTTP_BACKEND_URL = getHttpBackendUrl();

export interface UserProfile {
  id: string;
  name: string;
  email?: string;
  isGuest?: boolean;
  avatarColor?: string;
  createdAt: number;
}

const USERS_LIST_STORAGE_KEY = 'nodevox_users_v1';
const ACTIVE_USER_ID_STORAGE_KEY = 'nodevox_active_user_id_v1';

const AVATAR_COLORS = [
  '#4f46e5', '#2563eb', '#0284c7', '#0d9488',
  '#059669', '#d97706', '#dc2626', '#7c3aed', '#db2777'
];

export const getRandomAvatarColor = (name: string): string => {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % AVATAR_COLORS.length;
  return AVATAR_COLORS[index];
};

export const createGuestUser = (): UserProfile => {
  const randomSuffix = Math.random().toString(36).substring(2, 8);
  const id = `guest_${randomSuffix}`;
  return {
    id,
    name: `Guest (${randomSuffix})`,
    isGuest: true,
    avatarColor: getRandomAvatarColor(id),
    createdAt: Date.now(),
  };
};

export const loadStoredUsers = (): { users: UserProfile[]; activeUser: UserProfile } => {
  try {
    const raw = localStorage.getItem(USERS_LIST_STORAGE_KEY);
    let list: UserProfile[] = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) list = [];

    const savedActiveId = localStorage.getItem(ACTIVE_USER_ID_STORAGE_KEY);
    let active = list.find((u) => u.id === savedActiveId);

    if (!active) {
      if (list.length > 0) {
        active = list[0];
      } else {
        active = createGuestUser();
        list = [active];
        localStorage.setItem(USERS_LIST_STORAGE_KEY, JSON.stringify(list));
      }
      localStorage.setItem(ACTIVE_USER_ID_STORAGE_KEY, active.id);
    }
    return { users: list, activeUser: active };
  } catch (err) {
    console.warn('Failed to load user profiles from localStorage:', err);
    const guest = createGuestUser();
    return { users: [guest], activeUser: guest };
  }
};

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: 'voice' | 'typed';
  timestamp: string;
  audioBase64?: string;
}

export interface CanvasFile {
  id: string;
  title: string;
  nodes: Node[];
  edges: Edge[];
  messages: ChatMessage[];
  updatedAt: number;
  layoutDirection?: 'LR' | 'TB';
}

export const getUserCanvasesStorageKey = (userId: string) => `nodevox:user:${userId}:canvases_v1`;
export const getUserActiveCanvasStorageKey = (userId: string) => `nodevox:user:${userId}:active_canvas_id_v1`;

export const createDefaultCanvas = (title = 'Untitled Architecture 1'): CanvasFile => ({
  id: `canvas-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
  title,
  nodes: [],
  edges: [],
  messages: [
    {
      id: 'welcome-message',
      role: 'assistant',
      text: "Hello! I'm NodeVox, your real-time voice system design partner. Speak into your microphone or type architecture updates, and I'll mutate and lay out your live diagram.",
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ],
  updatedAt: Date.now(),
});

export const formatCanvasDate = (timestamp: number): string => {
  const diff = Date.now() - timestamp;
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  return new Date(timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' });
};

export const loadInitialCanvasesForUser = (userId: string): { canvases: CanvasFile[]; activeId: string } => {
  try {
    const raw = localStorage.getItem(getUserCanvasesStorageKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const savedActiveId = localStorage.getItem(getUserActiveCanvasStorageKey(userId));
        const activeExists = parsed.some((c) => c.id === savedActiveId);
        return {
          canvases: parsed,
          activeId: activeExists ? savedActiveId! : parsed[0].id,
        };
      }
    }
  } catch (err) {
    console.warn(`Failed to load canvases for user ${userId} from localStorage:`, err);
  }
  const defaultCanvas = createDefaultCanvas('Untitled Architecture 1');
  return {
    canvases: [defaultCanvas],
    activeId: defaultCanvas.id,
  };
};

export const cleanAssistantReply = (text: string): string => {
  if (!text) return 'Updated the diagram.';
  // Strip raw JSON tool-call blocks if present
  if (
    text.includes('"add_or_update_node"') ||
    text.includes('"connect_nodes"') ||
    text.includes('"remove_node"') ||
    text.includes('"reset_diagram"')
  ) {
    const labelMatch = text.match(/"label"\s*:\s*"([^"]+)"/);
    const sourceMatch = text.match(/"source_id"\s*:\s*"([^"]+)"/);
    const targetMatch = text.match(/"target_id"\s*:\s*"([^"]+)"/);
    if (labelMatch) {
      if (sourceMatch && targetMatch) {
        return `Added ${labelMatch[1]} and connected ${sourceMatch[1]} to ${targetMatch[1]}.`;
      }
      return `Added ${labelMatch[1]}.`;
    }
    if (sourceMatch && targetMatch) {
      return `Connected ${sourceMatch[1]} to ${targetMatch[1]}.`;
    }
    return 'Updated the architecture diagram.';
  }
  return text.replace(/```(?:json)?/g, '').replace(/```/g, '').trim();
};

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'welcome-message',
    role: 'assistant',
    text: "Hello! I'm NodeVox, your real-time voice system design partner. Speak into your microphone or type architecture updates, and I'll mutate and lay out your live diagram.",
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  },
];

function DiagramCanvas() {
  const [userState, setUserState] = useState(() => loadStoredUsers());
  const [users, setUsers] = useState<UserProfile[]>(userState.users);
  const [activeUser, setActiveUser] = useState<UserProfile>(userState.activeUser);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState<boolean>(false);
  const [newProfileName, setNewProfileName] = useState<string>('');
  const [newProfileEmail, setNewProfileEmail] = useState<string>('');

  const activeUserRef = useRef<UserProfile>(activeUser);
  useEffect(() => {
    activeUserRef.current = activeUser;
  }, [activeUser]);

  const [initialData] = useState(() => loadInitialCanvasesForUser(activeUser.id));
  const [canvases, setCanvases] = useState<CanvasFile[]>(initialData.canvases);
  const [activeCanvasId, setActiveCanvasId] = useState<string>(initialData.activeId);
  const [isFilesOpen, setIsFilesOpen] = useState<boolean>(true);

  // Active canvas accessor
  const activeCanvas = useMemo(() => {
    return canvases.find((c) => c.id === activeCanvasId) || canvases[0] || initialData.canvases[0];
  }, [canvases, activeCanvasId, initialData.canvases]);

  const activeCanvasIdRef = useRef<string>(activeCanvasId);
  useEffect(() => {
    activeCanvasIdRef.current = activeCanvasId;
  }, [activeCanvasId]);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(activeCanvas.nodes || []);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(activeCanvas.edges || []);
  const { fitView } = useReactFlow();

  // Dedicated Chat Sidebar state
  const [isChatOpen, setIsChatOpen] = useState<boolean>(true);
  const [messages, setMessages] = useState<ChatMessage[]>(
    activeCanvas.messages && activeCanvas.messages.length > 0 ? activeCanvas.messages : INITIAL_MESSAGES
  );
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Inline rename state for canvases
  const [editingCanvasId, setEditingCanvasId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState<string>('');

  // Persist active canvas data into canvases array
  useEffect(() => {
    setCanvases((prev) =>
      prev.map((c) =>
        c.id === activeCanvasId
          ? { ...c, nodes, edges, messages, updatedAt: Date.now() }
          : c
      )
    );
  }, [nodes, edges, messages, activeCanvasId]);

  // Persist canvases list and active ID to localStorage scoped by user
  useEffect(() => {
    try {
      localStorage.setItem(getUserCanvasesStorageKey(activeUser.id), JSON.stringify(canvases));
    } catch (err) {
      console.warn(`Failed to save canvases for user ${activeUser.id} to localStorage:`, err);
    }
  }, [canvases, activeUser.id]);

  useEffect(() => {
    try {
      localStorage.setItem(getUserActiveCanvasStorageKey(activeUser.id), activeCanvasId);
    } catch (err) {
      console.warn(`Failed to save active canvas ID for user ${activeUser.id} to localStorage:`, err);
    }
  }, [activeCanvasId, activeUser.id]);

  // Persist users list & active user ID
  useEffect(() => {
    try {
      localStorage.setItem(USERS_LIST_STORAGE_KEY, JSON.stringify(users));
      localStorage.setItem(ACTIVE_USER_ID_STORAGE_KEY, activeUser.id);
    } catch (err) {
      console.warn('Failed to save users to localStorage:', err);
    }
  }, [users, activeUser.id]);

  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'disconnected'>('disconnected');
  const [wsNotice, setWsNotice] = useState<string | null>(null);
  const [agentState, setAgentState] = useState<'idle' | 'listening' | 'thinking' | 'speaking'>('idle');
  const [isMicActive, setIsMicActive] = useState<boolean>(false);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [transcript, setTranscript] = useState<string>('');
  const [partialTranscript, setPartialTranscript] = useState<string>('');
  const [agentReply, setAgentReply] = useState<string>('Ready to diagram. Speak or type your architecture.');
  const [manualText, setManualText] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [synthesizingMsgId, setSynthesizingMsgId] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [isCanvasMenuOpen, setIsCanvasMenuOpen] = useState<boolean>(false);
  const canvasMenuRef = useRef<HTMLDivElement | null>(null);

  // Close canvas actions dropdown when clicking outside
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (canvasMenuRef.current && !canvasMenuRef.current.contains(e.target as HTMLElement)) {
        setIsCanvasMenuOpen(false);
      }
    };
    if (isCanvasMenuOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isCanvasMenuOpen]);

  // View mode switcher: 'landing' (Overview / Landing Page) or 'studio' (live canvas workspace)
  // Defaults strictly to 'landing' (Overview) on initial load on /
  // Only opens Studio directly if the URL explicitly includes #studio or ?view=studio / ?studio=true
  const [viewMode, setViewMode] = useState<'landing' | 'studio'>(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('nodevox_view_mode');
      } catch {}
      const urlParams = new URLSearchParams(window.location.search);
      if (
        urlParams.get('studio') === 'true' ||
        urlParams.get('view') === 'studio' ||
        window.location.hash === '#studio'
      ) {
        return 'studio';
      }
    }
    return 'landing';
  });

  const handleReturnToOverview = useCallback(() => {
    setViewMode('landing');
    if (typeof window !== 'undefined' && (window.location.hash || window.location.search)) {
      try {
        window.history.replaceState(null, '', window.location.pathname);
      } catch {}
    }
  }, []);

  // Track typed prompts to prevent duplicate voice bubbles from backend echoes
  const recentTypedPromptRef = useRef<string>('');
  const recentTypedTimeRef = useRef<number>(0);
  const lastMicStopTimeRef = useRef<number>(0);
  const lastTurnModalityRef = useRef<'voice' | 'text'>('voice');

  const wsRef = useRef<WebSocket | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioInputRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);

  // Voice Replies (Speaker toggle) state - defaults to true (enabled)
  const [isVoiceRepliesEnabled, setIsVoiceRepliesEnabled] = useState<boolean>(true);
  const isVoiceRepliesEnabledRef = useRef<boolean>(true);
  useEffect(() => {
    isVoiceRepliesEnabledRef.current = isVoiceRepliesEnabled;
  }, [isVoiceRepliesEnabled]);

  // Playback queue for sequential, non-overlapping TTS playback
  const audioPlayQueue = useRef<ArrayBuffer[]>([]);
  const isPlayingAudio = useRef<boolean>(false);
  const playbackContextRef = useRef<AudioContext | null>(null);
  const currentSourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const currentAudioElementRef = useRef<HTMLAudioElement | null>(null);

  // Pre-emptively unlock and resume AudioContext on user gestures (e.g. Start Mic, Send)
  const unlockAudioContext = useCallback(() => {
    try {
      const AudioCtxClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!playbackContextRef.current || playbackContextRef.current.state === 'closed') {
        playbackContextRef.current = new AudioCtxClass();
      }
      if (playbackContextRef.current.state === 'suspended') {
        playbackContextRef.current.resume().catch(() => {});
      }
    } catch (e) {
      console.debug('AudioContext unlock notice:', e);
    }
  }, []);

  const handleOpenStudio = useCallback(() => {
    unlockAudioContext();
    setViewMode('studio');
  }, [unlockAudioContext]);

  const handleLaunchStudio = useCallback(
    (initialPrompt?: string) => {
      unlockAudioContext();
      setViewMode('studio');
      if (initialPrompt) {
        setManualText(initialPrompt);
        setTimeout(() => {
          if (textareaRef.current) {
            textareaRef.current.focus();
          }
        }, 150);
      }
    },
    [unlockAudioContext]
  );

  const scrollToBottom = useCallback((smooth = true) => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
    }
  }, []);

  useEffect(() => {
    scrollToBottom(true);
  }, [messages, partialTranscript, agentState, scrollToBottom]);

  const handleClearChat = useCallback(() => {
    setMessages(INITIAL_MESSAGES);
    setTranscript('');
    setPartialTranscript('');
  }, []);

  const nodeTypes = useMemo(
    () => ({
      default: ArchitectureNodeComponent,
    }),
    []
  );

  // Stop and purge queued TTS audio playback immediately (clean barge-in)
  const stopAudioPlayback = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    audioPlayQueue.current = [];
    if (currentAudioElementRef.current) {
      try {
        currentAudioElementRef.current.pause();
        currentAudioElementRef.current.currentTime = 0;
      } catch {}
      currentAudioElementRef.current = null;
    }
    if (currentSourceNodeRef.current) {
      try {
        currentSourceNodeRef.current.stop();
        currentSourceNodeRef.current.disconnect();
      } catch {}
      currentSourceNodeRef.current = null;
    }
    // Note: Do not close playbackContextRef.current!
    // Closing AudioContext destroys user-gesture authorization required for smooth auto-play.
    isPlayingAudio.current = false;
    setSpeakingMsgId(null);
    setAgentState(isMicActive ? 'listening' : 'idle');
  }, [isMicActive]);

  const toggleVoiceReplies = useCallback(() => {
    setIsVoiceRepliesEnabled((prev) => {
      const next = !prev;
      if (!next) {
        stopAudioPlayback();
      }
      return next;
    });
  }, [stopAudioPlayback]);

  const thinkingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearThinkingTimeout = useCallback(() => {
    if (thinkingTimeoutRef.current) {
      clearTimeout(thinkingTimeoutRef.current);
      thinkingTimeoutRef.current = null;
    }
  }, []);

  // Stop microphone voice capture, notify backend, and return UI straight to Ready
  const stopMicrophone = useCallback(() => {
    // 1. Send stop_mic over WebSocket
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'stop_mic' }));
      } catch (err) {
        console.warn('Failed to send stop_mic over WebSocket:', err);
      }
    }

    // 2. Cleanly stop audio processor, source, stream tracks, and close context immediately
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {}
      processorRef.current = null;
    }
    if (audioInputRef.current) {
      try {
        audioInputRef.current.disconnect();
      } catch {}
      audioInputRef.current = null;
    }
    if (audioStreamRef.current) {
      try {
        audioStreamRef.current.getTracks().forEach((track) => track.stop());
      } catch {}
      audioStreamRef.current = null;
    }
    if (audioContextRef.current) {
      try {
        audioContextRef.current.close();
      } catch {}
      audioContextRef.current = null;
    }

    // 3. Clear partial text and reset state immediately to Ready
    clearThinkingTimeout();
    lastMicStopTimeRef.current = Date.now();
    setPartialTranscript('');
    setIsMicActive(false);
    setMicLevel(0);
    setAgentState('idle');
  }, [clearThinkingTimeout]);

  // Process and play incoming audio buffers sequentially (AudioContext with HTMLAudioElement fallback)
  const playNextAudio = useCallback(async () => {
    if (audioPlayQueue.current.length === 0) {
      isPlayingAudio.current = false;
      setSpeakingMsgId(null);
      setAgentState(isMicActive ? 'listening' : 'idle');
      return;
    }

    isPlayingAudio.current = true;
    setAgentState('speaking');
    const arrayBuffer = audioPlayQueue.current.shift()!;

    // Resilient HTMLAudio fallback for WebSocket-received audio buffers in Chrome
    const playViaHtmlAudio = (buf: ArrayBuffer) => {
      try {
        const blob = new Blob([buf], { type: 'audio/wav' });
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        currentAudioElementRef.current = audio;
        audio.onended = () => {
          currentAudioElementRef.current = null;
          URL.revokeObjectURL(url);
          playNextAudio();
        };
        audio.onerror = (e) => {
          currentAudioElementRef.current = null;
          console.warn('HTMLAudio fallback playback error:', e);
          URL.revokeObjectURL(url);
          playNextAudio();
        };
        audio.play().catch((err) => {
          currentAudioElementRef.current = null;
          console.warn('HTMLAudio play() was prevented by browser autoplay policy:', err);
          URL.revokeObjectURL(url);
          playNextAudio();
        });
      } catch (err) {
        currentAudioElementRef.current = null;
        console.error('HTMLAudio fallback initialization error:', err);
        playNextAudio();
      }
    };

    try {
      const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!playbackContextRef.current || playbackContextRef.current.state === 'closed') {
        playbackContextRef.current = new AudioCtxClass();
      }
      const ctx = playbackContextRef.current;
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      // Preserve a slice copy because decodeAudioData neuters arrayBuffer on error/detach
      const bufferCopy = arrayBuffer.slice(0);
      ctx.decodeAudioData(
        arrayBuffer,
        (audioBuffer) => {
          try {
            const source = ctx.createBufferSource();
            currentSourceNodeRef.current = source;
            source.buffer = audioBuffer;
            source.connect(ctx.destination);
            source.onended = () => {
              currentSourceNodeRef.current = null;
              playNextAudio();
            };
            source.start(0);
          } catch (sourceErr) {
            currentSourceNodeRef.current = null;
            console.warn('Web Audio source node playback failed, using HTMLAudio fallback:', sourceErr);
            playViaHtmlAudio(bufferCopy);
          }
        },
        (decodeErr) => {
          currentSourceNodeRef.current = null;
          console.warn('AudioContext decodeAudioData error, falling back to HTMLAudioElement:', decodeErr);
          playViaHtmlAudio(bufferCopy);
        }
      );
    } catch (e) {
      console.warn('AudioContext setup error, falling back to HTMLAudioElement:', e);
      playViaHtmlAudio(arrayBuffer);
    }
  }, [isMicActive]);

  const queueAudioForPlayback = useCallback((base64Wav: string, msgId?: string) => {
    try {
      if (msgId) {
        setSpeakingMsgId(msgId);
      }
      const binaryString = window.atob(base64Wav);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      audioPlayQueue.current.push(bytes.buffer);
      if (!isPlayingAudio.current) {
        playNextAudio();
      }
    } catch (err) {
      console.error('Failed to parse incoming audio payload:', err);
      setSpeakingMsgId(null);
      setAgentState('idle');
    }
  }, [playNextAudio]);

  const speakViaBrowserSynthesis = useCallback(
    (text: string, msgId?: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setSpeakingMsgId(null);
        setAgentState(isMicActive ? 'listening' : 'idle');
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const clean = text.replace(/[*#`_]/g, '').trim();
        if (!clean) {
          setSpeakingMsgId(null);
          setAgentState(isMicActive ? 'listening' : 'idle');
          return;
        }
        const utterance = new SpeechSynthesisUtterance(clean);
        utterance.rate = 1.0;
        utterance.pitch = 1.0;
        utterance.onstart = () => {
          setAgentState('speaking');
          if (msgId) {
            setSpeakingMsgId(msgId);
          }
        };
        utterance.onend = () => {
          setSpeakingMsgId(null);
          setAgentState(isMicActive ? 'listening' : 'idle');
        };
        utterance.onerror = () => {
          setSpeakingMsgId(null);
          setAgentState(isMicActive ? 'listening' : 'idle');
        };
        window.speechSynthesis.speak(utterance);
      } catch (err) {
        console.warn('Browser SpeechSynthesis error:', err);
        setSpeakingMsgId(null);
        setAgentState(isMicActive ? 'listening' : 'idle');
      }
    },
    [isMicActive]
  );

  const handleReplayAudio = useCallback(
    (audioBase64?: string, msgId?: string) => {
      if (!audioBase64) return;
      stopAudioPlayback();
      queueAudioForPlayback(audioBase64, msgId);
    },
    [queueAudioForPlayback, stopAudioPlayback]
  );

  const handleReplayMessage = useCallback(
    async (msg: ChatMessage) => {
      unlockAudioContext();
      stopAudioPlayback();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {}
      }

      // 1. If audio base64 is already cached on this message, play immediately!
      if (msg.audioBase64) {
        setSpeakingMsgId(msg.id);
        queueAudioForPlayback(msg.audioBase64, msg.id);
        return;
      }

      // 2. Request on-demand TTS audio from backend
      setSynthesizingMsgId(msg.id);
      try {
        setAgentState('speaking');
        const res = await fetch(`${HTTP_BACKEND_URL}/api/tts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: msg.text }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.audio) {
            setMessages((prev) =>
              prev.map((m) => (m.id === msg.id ? { ...m, audioBase64: data.audio } : m))
            );
            setSynthesizingMsgId(null);
            setSpeakingMsgId(msg.id);
            queueAudioForPlayback(data.audio, msg.id);
            return;
          }
        }
      } catch (err) {
        console.warn('Backend on-demand TTS failed, falling back to browser synthesis:', err);
      } finally {
        setSynthesizingMsgId(null);
      }

      // 3. Fallback: Speak aloud using browser's native SpeechSynthesis
      speakViaBrowserSynthesis(msg.text, msg.id);
    },
    [queueAudioForPlayback, speakViaBrowserSynthesis, stopAudioPlayback, unlockAudioContext]
  );

  // Apply automatic Dagre layout
  const applyLayout = useCallback(
    (rawNodes: Node[], rawEdges: Edge[]) => {
      const layouted = getLayoutedElements(rawNodes, rawEdges, { direction: 'LR' });
      setNodes([...layouted.nodes]);
      setEdges([...layouted.edges]);
      setCanvases((prev) =>
        prev.map((c) =>
          c.id === activeCanvasIdRef.current
            ? { ...c, nodes: layouted.nodes, edges: layouted.edges, updatedAt: Date.now() }
            : c
        )
      );
      setTimeout(() => {
        fitView({ padding: 0.25, duration: 250 });
      }, 50);
    },
    [fitView, setNodes, setEdges]
  );

  // Converts diagram payload dictionary to React Flow nodes/edges and applies layout
  const updateDiagramFromData = useCallback(
    (diagramData?: { nodes?: any[]; edges?: any[] }) => {
      if (!diagramData) return;
      const rawNodes: Node[] = (diagramData.nodes || []).map((n: { id: string; data: ArchitectureNodeData }) => ({
        id: n.id,
        type: 'default',
        data: {
          label: n.data?.label || n.id,
          category: n.data?.category || 'service',
          metadata: n.data?.metadata || {},
        },
        position: { x: 0, y: 0 },
      }));

      const rawEdges: Edge[] = (diagramData.edges || []).map((e: { id: string; source: string; target: string; label?: string }) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label || '',
        animated: true,
        style: { stroke: '#94a3b8', strokeWidth: 2 },
        labelStyle: { fill: '#111315', fontWeight: 600, fontSize: 12 },
        labelBgStyle: { fill: '#ffffff', stroke: '#e2e8f0', strokeWidth: 1 },
        labelBgPadding: [6, 4],
        labelBgBorderRadius: 6,
      }));

      applyLayout(rawNodes, rawEdges);
    },
    [applyLayout]
  );

  // User profile switching & management handlers
  const handleSwitchUser = useCallback(
    (targetUser: UserProfile) => {
      if (targetUser.id === activeUserRef.current.id) {
        setIsProfileModalOpen(false);
        return;
      }
      stopAudioPlayback();
      if (isMicActive) {
        stopMicrophone();
      }

      // 1. Immediately switch active user
      setActiveUser(targetUser);
      activeUserRef.current = targetUser;

      // 2. Load the isolated user's canvases and chats from scoped storage
      const userData = loadInitialCanvasesForUser(targetUser.id);
      setCanvases(userData.canvases);
      setActiveCanvasId(userData.activeId);
      activeCanvasIdRef.current = userData.activeId;

      const activeC = userData.canvases.find((c) => c.id === userData.activeId) || userData.canvases[0];
      applyLayout(activeC.nodes || [], activeC.edges || []);
      setMessages(activeC.messages && activeC.messages.length > 0 ? activeC.messages : INITIAL_MESSAGES);
      setTranscript('');
      setPartialTranscript('');
      setAgentState('idle');
      setIsProfileModalOpen(false);

      // 3. Notify backend over WebSocket about user switch
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(
            JSON.stringify({
              type: 'set_user',
              user_id: targetUser.id,
            })
          );
          wsRef.current.send(
            JSON.stringify({
              type: 'set_canvas',
              user_id: targetUser.id,
              canvas_id: activeC.id,
              nodes: (activeC.nodes || []).map((n) => ({ id: n.id, data: n.data })),
              edges: (activeC.edges || []).map((e) => ({
                id: e.id,
                source: e.source,
                target: e.target,
                label: e.label,
              })),
            })
          );
        } catch (err) {
          console.warn('Failed to notify backend of user switch:', err);
        }
      }

      setTimeout(() => {
        fitView({ padding: 0.25, duration: 250 });
      }, 50);
    },
    [fitView, isMicActive, stopAudioPlayback, stopMicrophone]
  );

  const handleCreateProfile = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const cleanName = newProfileName.trim();
      if (!cleanName) return;

      const newId = `user_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const newUser: UserProfile = {
        id: newId,
        name: cleanName,
        email: newProfileEmail.trim() || undefined,
        isGuest: false,
        avatarColor: getRandomAvatarColor(cleanName),
        createdAt: Date.now(),
      };

      setUsers((prev) => [...prev, newUser]);
      setNewProfileName('');
      setNewProfileEmail('');
      handleSwitchUser(newUser);
    },
    [handleSwitchUser, newProfileEmail, newProfileName]
  );

  const handleSignOut = useCallback(() => {
    stopAudioPlayback();
    if (isMicActive) {
      stopMicrophone();
    }
    const freshGuest = createGuestUser();
    setUsers((prev) => [...prev, freshGuest]);
    handleSwitchUser(freshGuest);
  }, [handleSwitchUser, isMicActive, stopAudioPlayback, stopMicrophone]);

  // Canvas Switch Handler
  const handleSelectCanvas = useCallback(
    (canvasId: string) => {
      if (canvasId === activeCanvasIdRef.current) return;
      stopAudioPlayback();
      if (isMicActive) {
        stopMicrophone();
      }
      const target = canvases.find((c) => c.id === canvasId);
      if (!target) return;

      setActiveCanvasId(canvasId);
      activeCanvasIdRef.current = canvasId;
      applyLayout(target.nodes || [], target.edges || []);
      setMessages(target.messages && target.messages.length > 0 ? target.messages : INITIAL_MESSAGES);
      setTranscript('');
      setPartialTranscript('');
      setAgentState('idle');

      // Sync active canvas with backend over WebSocket
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(
            JSON.stringify({
              type: 'set_canvas',
              user_id: activeUserRef.current.id,
              canvas_id: canvasId,
              nodes: (target.nodes || []).map((n) => ({ id: n.id, data: n.data })),
              edges: (target.edges || []).map((e) => ({
                id: e.id,
                source: e.source,
                target: e.target,
                label: e.label,
              })),
            })
          );
        } catch (err) {
          console.warn('Failed to sync canvas switch over WebSocket:', err);
        }
      }

      // Sync active canvas with backend HTTP endpoint
      fetch(`${HTTP_BACKEND_URL}/api/canvas?user_id=${encodeURIComponent(activeUserRef.current.id)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-User-Id': activeUserRef.current.id,
        },
        body: JSON.stringify({
          user_id: activeUserRef.current.id,
          canvas_id: canvasId,
          nodes: (target.nodes || []).map((n) => ({ id: n.id, data: n.data })),
          edges: (target.edges || []).map((e) => ({
            id: e.id,
            source: e.source,
            target: e.target,
            label: e.label,
          })),
        }),
      }).catch(() => {});

      setTimeout(() => {
        fitView({ padding: 0.25, duration: 250 });
      }, 50);
    },
    [canvases, fitView, isMicActive, stopAudioPlayback, stopMicrophone]
  );

  // Create New Canvas Handler
  const handleCreateCanvas = useCallback(() => {
    stopAudioPlayback();
    if (isMicActive) {
      stopMicrophone();
    }
    const nextNum = canvases.length + 1;
    const newCanvas = createDefaultCanvas(`Untitled Architecture ${nextNum}`);
    setCanvases((prev) => [newCanvas, ...prev]);
    setActiveCanvasId(newCanvas.id);
    activeCanvasIdRef.current = newCanvas.id;
    setNodes([]);
    setEdges([]);
    setMessages(newCanvas.messages);
    setTranscript('');
    setPartialTranscript('');
    setAgentState('idle');

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(
          JSON.stringify({
            type: 'set_canvas',
            user_id: activeUserRef.current.id,
            canvas_id: newCanvas.id,
            nodes: [],
            edges: [],
          })
        );
      } catch {}
    }

    fetch(`${HTTP_BACKEND_URL}/api/canvas?user_id=${encodeURIComponent(activeUserRef.current.id)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': activeUserRef.current.id,
      },
      body: JSON.stringify({
        user_id: activeUserRef.current.id,
        canvas_id: newCanvas.id,
        nodes: [],
        edges: [],
      }),
    }).catch(() => {});
  }, [canvases.length, isMicActive, stopAudioPlayback, stopMicrophone]);

  // Inline Rename Handlers
  const handleStartRename = useCallback((canvas: CanvasFile, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingCanvasId(canvas.id);
    setEditingTitle(canvas.title);
  }, []);

  const handleSaveRename = useCallback(
    (canvasId: string) => {
      const cleanTitle = editingTitle.trim() || 'Untitled Architecture';
      setCanvases((prev) =>
        prev.map((c) => (c.id === canvasId ? { ...c, title: cleanTitle, updatedAt: Date.now() } : c))
      );
      setEditingCanvasId(null);
      setEditingTitle('');
    },
    [editingTitle]
  );

  // Delete Canvas Handler
  const handleDeleteCanvas = useCallback(
    (canvasId: string, e: React.MouseEvent) => {
      e.stopPropagation();
      const targetCanvas = canvases.find((c) => c.id === canvasId);
      const name = targetCanvas ? targetCanvas.title : 'this canvas';
      if (!window.confirm(`Are you sure you want to delete "${name}"?`)) {
        return;
      }

      const remaining = canvases.filter((c) => c.id !== canvasId);
      if (remaining.length === 0) {
        const fresh = createDefaultCanvas('Untitled Architecture 1');
        setCanvases([fresh]);
        setActiveCanvasId(fresh.id);
        activeCanvasIdRef.current = fresh.id;
        setNodes([]);
        setEdges([]);
        setMessages(fresh.messages);
      } else {
        setCanvases(remaining);
        if (canvasId === activeCanvasIdRef.current) {
          const nextActive = remaining[0];
          setActiveCanvasId(nextActive.id);
          activeCanvasIdRef.current = nextActive.id;
          setNodes(nextActive.nodes || []);
          setEdges(nextActive.edges || []);
          setMessages(nextActive.messages && nextActive.messages.length > 0 ? nextActive.messages : INITIAL_MESSAGES);
        }
      }
    },
    [canvases]
  );

  // Connect to WebSocket backend with clean reconnection
  useEffect(() => {
    let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
    let isCleanedUp = false;

    const connectWebSocket = () => {
      if (isCleanedUp) return;
      setWsStatus('connecting');
      const wsUrl = getWsBackendUrl(activeUser.id);
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (isCleanedUp) {
          ws.close();
          return;
        }
        setWsStatus('connected');
        setWsNotice(null);
        console.log('Connected to NodeVox backend WebSocket at', wsUrl);

        // Sync active canvas with backend on connection
        try {
          ws.send(
            JSON.stringify({
              type: 'set_canvas',
              user_id: activeUser.id,
              canvas_id: activeCanvasIdRef.current,
            })
          );
        } catch {}
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'diagram_update') {
            clearThinkingTimeout();
            if (data.canvas_id && data.canvas_id !== activeCanvasIdRef.current) {
              // Update background canvas in memory
              setCanvases((prev) =>
                prev.map((c) =>
                  c.id === data.canvas_id
                    ? {
                        ...c,
                        nodes: (data.diagram?.nodes || []).map((n: any) => ({
                          id: n.id,
                          type: 'default',
                          data: {
                            label: n.data?.label || n.id,
                            category: n.data?.category || 'service',
                            metadata: n.data?.metadata || {},
                          },
                          position: { x: 0, y: 0 },
                        })),
                        edges: (data.diagram?.edges || []).map((e: any) => ({
                          id: e.id,
                          source: e.source,
                          target: e.target,
                          label: e.label || '',
                          animated: true,
                          style: { stroke: '#94a3b8', strokeWidth: 2 },
                          labelStyle: { fill: '#111315', fontWeight: 600, fontSize: 12 },
                          labelBgStyle: { fill: '#ffffff', stroke: '#e2e8f0', strokeWidth: 1 },
                          labelBgPadding: [6, 4],
                          labelBgBorderRadius: 6,
                        })),
                        updatedAt: Date.now(),
                      }
                    : c
                )
              );
            } else {
              updateDiagramFromData(data.diagram);
            }
          } else if (data.type === 'partial_transcript') {
            if (data.text) {
              setPartialTranscript(data.text);
            }
          } else if (data.type === 'status') {
            const nextState = data.state || data.status;
            if (nextState === 'thinking' || nextState === 'speaking') {
              setAgentState(nextState);
            } else if (nextState === 'listening') {
              clearThinkingTimeout();
              setAgentState('listening');
            } else {
              clearThinkingTimeout();
              setAgentState(isMicActive ? 'listening' : 'idle');
            }
          } else if (data.type === 'transcript') {
            clearThinkingTimeout();
            setPartialTranscript('');
            const textClean = (data.text || '').trim();
            if (!textClean) return;

            // 1. Guard against echoes of typed prompts sent within 20s
            const isRecentTypedEcho =
              recentTypedPromptRef.current &&
              (Date.now() - recentTypedTimeRef.current < 20000) &&
              (textClean.toLowerCase() === recentTypedPromptRef.current ||
                recentTypedPromptRef.current.includes(textClean.toLowerCase()) ||
                textClean.toLowerCase().includes(recentTypedPromptRef.current));

            // 2. Guard: Voice bubble requires the microphone to have been active
            const wasMicUsed = isMicActive || (Date.now() - lastMicStopTimeRef.current < 12000);

            if (isRecentTypedEcho || !wasMicUsed) {
              console.log('Ignored non-voice transcript echo from backend:', textClean);
              return;
            }

            // 3. Deduplicate: Never create duplicate identical user messages consecutively
            lastTurnModalityRef.current = 'voice';
            setMessages((prev) => {
              const lastMsg = prev[prev.length - 1];
              if (lastMsg && lastMsg.role === 'user' && lastMsg.text.trim().toLowerCase() === textClean.toLowerCase()) {
                return prev;
              }
              return [
                ...prev,
                {
                  id: `voice-${Date.now()}`,
                  role: 'user',
                  text: textClean,
                  source: 'voice',
                  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                },
              ];
            });
            setTranscript(textClean);
          } else if (data.type === 'agent_reply') {
            clearThinkingTimeout();
            if (data.diagram) {
              if (data.canvas_id && data.canvas_id !== activeCanvasIdRef.current) {
                // Update background canvas in memory
                setCanvases((prev) =>
                  prev.map((c) =>
                    c.id === data.canvas_id
                      ? {
                          ...c,
                          nodes: (data.diagram?.nodes || []).map((n: any) => ({
                            id: n.id,
                            type: 'default',
                            data: {
                              label: n.data?.label || n.id,
                              category: n.data?.category || 'service',
                              metadata: n.data?.metadata || {},
                            },
                            position: { x: 0, y: 0 },
                          })),
                          edges: (data.diagram?.edges || []).map((e: any) => ({
                            id: e.id,
                            source: e.source,
                            target: e.target,
                            label: e.label || '',
                            animated: true,
                          })),
                          updatedAt: Date.now(),
                        }
                      : c
                  )
                );
              } else {
                updateDiagramFromData(data.diagram);
              }
            }
            const turnModality: 'voice' | 'text' =
              data.input_mode === 'voice' || data.input_mode === 'text'
                ? data.input_mode
                : lastTurnModalityRef.current;
            const newAssistantMsgId = `assistant-${Date.now()}`;
            if (data.text) {
              const friendlyReply = cleanAssistantReply(data.text);
              setAgentReply(friendlyReply);
              setIsSubmitting(false);
              setMessages((prev) => [
                ...prev,
                {
                  id: newAssistantMsgId,
                  role: 'assistant',
                  text: friendlyReply,
                  source: turnModality === 'voice' ? 'voice' : 'typed',
                  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                },
              ]);

              // On voice turns with speaker enabled:
              // Backend sends Kokoro audio within 1-2s. If backend audio doesn't arrive within 2.2s,
              // synthesize via browser SpeechSynthesis fallback so the user always hears their spoken reply!
              if (turnModality === 'voice' && isVoiceRepliesEnabledRef.current) {
                setTimeout(() => {
                  setMessages((currentMsgs) => {
                    const msg = currentMsgs.find((m) => m.id === newAssistantMsgId);
                    if (msg && !msg.audioBase64 && !isPlayingAudio.current) {
                      setSpeakingMsgId(msg.id);
                      speakViaBrowserSynthesis(msg.text, msg.id);
                    }
                    return currentMsgs;
                  });
                }, 2200);
              }
            }
            if (turnModality === 'text') {
              setAgentState(isMicActive ? 'listening' : 'idle');
            }
          } else if (data.type === 'audio') {
            clearThinkingTimeout();
            if (data.data) {
              if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                try {
                  window.speechSynthesis.cancel();
                } catch {}
              }
              let targetMsgId: string | undefined;
              setMessages((prev) => {
                const updated = [...prev];
                for (let i = updated.length - 1; i >= 0; i--) {
                  if (updated[i].role === 'assistant') {
                    updated[i] = { ...updated[i], audioBase64: data.data };
                    targetMsgId = updated[i].id;
                    break;
                  }
                }
                return updated;
              });

              const isVoiceTurn =
                data.input_mode === 'voice' ||
                (data.input_mode !== 'text' && lastTurnModalityRef.current === 'voice');
              if (isVoiceRepliesEnabledRef.current && isVoiceTurn) {
                if (targetMsgId) {
                  setSpeakingMsgId(targetMsgId);
                }
                queueAudioForPlayback(data.data, targetMsgId);
              }
            }
          } else if (data.type === 'error') {
            clearThinkingTimeout();
            setAgentState(isMicActive ? 'listening' : 'idle');
            setIsSubmitting(false);
            if (data.message) {
              setAgentReply(`Notice: ${data.message}`);
              setMessages((prev) => [
                ...prev,
                {
                  id: `err-${Date.now()}`,
                  role: 'assistant',
                  text: `Notice: ${data.message}`,
                  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                },
              ]);
            }
          }
        } catch (err) {
          console.error('Error handling WebSocket message:', err);
        }
      };

      ws.onclose = () => {
        if (isCleanedUp) return;
        clearThinkingTimeout();
        setWsStatus('disconnected');
        setAgentState('idle');
        setIsSubmitting(false);
        stopAudioPlayback();
        stopMicrophone();
        setWsNotice(`Backend unreachable. Reconnecting in 3s (HTTP prompt fallback available).`);
        if (reconnectTimeout) {
          clearTimeout(reconnectTimeout);
        }
        reconnectTimeout = setTimeout(connectWebSocket, 3000);
      };

      ws.onerror = () => {
        // onclose is fired automatically by browser to handle disconnect and scheduled reconnect
      };
    };

    connectWebSocket();

    return () => {
      isCleanedUp = true;
      clearThinkingTimeout();
      if (reconnectTimeout) {
        clearTimeout(reconnectTimeout);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [activeUser.id, clearThinkingTimeout, queueAudioForPlayback, stopAudioPlayback, stopMicrophone, updateDiagramFromData]);

  // Start microphone streaming (16kHz mono 16-bit PCM with linear interpolation downsampling)
  const startMicrophone = async () => {
    unlockAudioContext();
    lastTurnModalityRef.current = 'voice';
    clearThinkingTimeout();
    stopAudioPlayback();
    setMicError(null);

    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      const wsUrl = getWsBackendUrl(activeUserRef.current.id);
      const msg = `Backend is disconnected (${wsUrl}). Please start uvicorn backend.main:app first.`;
      setMicError(msg);
      setAgentReply(msg);
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const msg = 'Microphone API (getUserMedia) not supported in this browser or context. Please use localhost or HTTPS.';
      setMicError(msg);
      setAgentReply(msg);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });

      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack || audioTrack.readyState !== 'live' || !audioTrack.enabled) {
        throw new Error('Microphone audio track is not active or enabled.');
      }
      audioStreamRef.current = stream;

      const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtxClass();
      audioContextRef.current = audioCtx;

      // Explicitly resume AudioContext inside the user interaction click turn
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      const sourceSampleRate = audioCtx.sampleRate;
      const targetSampleRate = 16000;
      console.log(`Mic capture active: source sampleRate=${sourceSampleRate}Hz, streaming 16000Hz mono PCM16`);

      const source = audioCtx.createMediaStreamSource(stream);
      audioInputRef.current = source;

      // 4096 frames (~85ms at 48kHz, ~92ms at 44.1kHz, ~256ms at 16kHz)
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (e) => {
        const inputData = e.inputBuffer.getChannelData(0);

        // 1. Calculate live RMS energy for UI meter
        let sumSquares = 0;
        for (let i = 0; i < inputData.length; i++) {
          sumSquares += inputData[i] * inputData[i];
        }
        const rms = Math.sqrt(sumSquares / inputData.length);
        setMicLevel(Math.min(100, Math.round(rms * 500)));

        // 2. If TTS is actively playing and user speaks loudly, interrupt TTS immediately
        if (rms > 0.03 && isPlayingAudio.current) {
          stopAudioPlayback();
        }

        // Avoid streaming microphone input while TTS is playing to prevent self-echo
        if (isPlayingAudio.current) {
          return;
        }

        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;

        // 3. High quality downsampling from sourceSampleRate (e.g. 48kHz) to 16kHz
        let downsampled: Float32Array;
        if (sourceSampleRate === targetSampleRate) {
          downsampled = inputData;
        } else {
          const ratio = sourceSampleRate / targetSampleRate;
          const newLength = Math.round(inputData.length / ratio);
          downsampled = new Float32Array(newLength);
          for (let i = 0; i < newLength; i++) {
            const originIdx = i * ratio;
            const idx0 = Math.floor(originIdx);
            const idx1 = Math.min(idx0 + 1, inputData.length - 1);
            const frac = originIdx - idx0;
            downsampled[i] = inputData[idx0] * (1 - frac) + inputData[idx1] * frac;
          }
        }

        // 4. Convert downsampled float32 [-1.0, 1.0] to signed int16 PCM [-32768, 32767]
        const pcm16 = new Int16Array(downsampled.length);
        for (let i = 0; i < downsampled.length; i++) {
          const s = Math.max(-1, Math.min(1, downsampled[i]));
          pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
        }

        wsRef.current.send(pcm16.buffer);
      };

      // Route processor through zero-gain node so Web Audio keeps ticking without feeding speaker echo back
      const muteNode = audioCtx.createGain();
      muteNode.gain.setValueAtTime(0, audioCtx.currentTime);
      source.connect(processor);
      processor.connect(muteNode);
      muteNode.connect(audioCtx.destination);

      setIsMicActive(true);
      setAgentState('listening');
      setPartialTranscript('');
      setMicError(null);
      setMicError(null);

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ type: 'start_mic' }));
        } catch {}
      }
    } catch (err: unknown) {
      console.error('Microphone capture error:', err);
      setIsMicActive(false);
      setMicLevel(0);

      let msg = 'Failed to access microphone.';
      if (err instanceof DOMException) {
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          msg = 'Microphone permission denied. Please allow microphone access in your browser settings.';
        } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
          msg = 'No microphone device was found on this system.';
        } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
          msg = 'Microphone is already in use by another application.';
        } else {
          msg = `Microphone error (${err.name}): ${err.message}`;
        }
      } else if (err instanceof Error) {
        msg = `Microphone error: ${err.message}`;
      }

      setMicError(msg);
      setAgentReply(msg);
    }
  };

  const toggleMic = () => {
    unlockAudioContext();
    if (isMicActive) {
      stopMicrophone();
    } else {
      startMicrophone();
    }
  };

  // Reset diagram via WebSocket or HTTP fallback
  const handleResetDiagram = async () => {
    stopAudioPlayback();
    setTranscript('');
    setPartialTranscript('');
    setMessages(INITIAL_MESSAGES);
    setAgentReply('Diagram reset. Start describing a system.');
    setAgentState('idle');
    setNodes([]);
    setEdges([]);

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'reset',
          user_id: activeUserRef.current.id,
          canvas_id: activeCanvasIdRef.current,
        })
      );
    } else {
      try {
        await fetch(
          `${HTTP_BACKEND_URL}/api/reset?user_id=${encodeURIComponent(activeUserRef.current.id)}&canvas_id=${encodeURIComponent(activeCanvasIdRef.current)}`,
          {
            method: 'POST',
            headers: { 'X-User-Id': activeUserRef.current.id },
          }
        );
      } catch (err) {
        console.warn('HTTP reset fallback failed:', err);
      }
    }
  };

  // Export JSON file
  const handleExportJson = () => {
    const exportData = {
      app: 'NodeVox',
      timestamp: new Date().toISOString(),
      nodes: nodes.map((n) => ({ id: n.id, data: n.data })),
      edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.label })),
    };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nodevox-architecture-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Copy JSON to clipboard
  const handleCopyJson = () => {
    const exportData = {
      nodes: nodes.map((n) => ({ id: n.id, data: n.data })),
      edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.label })),
    };
    navigator.clipboard.writeText(JSON.stringify(exportData, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Submit typed prompt query (WebSocket with HTTP fallback)
  const handleSendText = async (e?: React.FormEvent) => {
    if (e) {
      e.preventDefault();
    }
    const query = manualText.trim();
    if (!query || isSubmitting) return;

    unlockAudioContext();
    lastTurnModalityRef.current = 'text';

    // Immediately clear input, display prompt under "You Said", and update status to thinking
    setManualText('');
    setTranscript(query);
    setAgentState('thinking');
    setIsSubmitting(true);
    setMicError(null);
    stopAudioPlayback();

    recentTypedPromptRef.current = query.trim().toLowerCase();
    recentTypedTimeRef.current = Date.now();

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: query,
      source: 'typed',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setMessages((prev) => [...prev, userMsg]);

    // 1. Try sending over WebSocket if open
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(
          JSON.stringify({
            type: 'text',
            user_id: activeUserRef.current.id,
            text: query,
            canvas_id: activeCanvasIdRef.current,
            input_mode: 'text',
          })
        );
        return;
      } catch (err) {
        console.warn('WebSocket send failed, falling back to HTTP /api/prompt:', err);
      }
    }

    // 2. HTTP Fallback endpoint if WebSocket is reconnecting or unavailable
    try {
      const response = await fetch(`${HTTP_BACKEND_URL}/api/prompt`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-User-Id': activeUserRef.current.id,
        },
        body: JSON.stringify({
          user_id: activeUserRef.current.id,
          text: query,
          canvas_id: activeCanvasIdRef.current,
          input_mode: 'text',
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const result = await response.json();
      if (result.diagram) {
        updateDiagramFromData(result.diagram);
      }
      if (result.reply) {
        const friendlyReply = cleanAssistantReply(result.reply);
        setAgentReply(friendlyReply);
        setMessages((prev) => [
          ...prev,
          {
            id: `assistant-${Date.now()}`,
            role: 'assistant',
            text: friendlyReply,
            source: 'typed',
            audioBase64: result.audio,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      }
      // For typed text turn, do NOT auto-play audio! Keep state idle
      setAgentState('idle');
    } catch (err) {
      console.error('Prompt submission error:', err);
      const errMsg = 'Could not connect to backend. Please verify backend server is running.';
      setAgentReply(errMsg);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: errMsg,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      setAgentState('idle');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Compute accurate status indicator: never show Listening unless mic is active
  const displayState = useMemo(() => {
    if (agentState === 'thinking') {
      return { label: 'Thinking...', class: 'thinking' };
    }
    if (agentState === 'speaking') {
      return { label: 'Speaking...', class: 'speaking' };
    }
    if (isMicActive) {
      return { label: 'Listening', class: 'listening' };
    }
    return { label: 'Ready', class: 'ready' };
  }, [agentState, isMicActive]);

  if (viewMode === 'landing') {
    return <LandingPage onLaunchStudio={handleLaunchStudio} canvasesCount={canvases.length} />;
  }

  return (
    <div className="nodevox-app studio-shell">
      {/* Header Bar */}
      <header className="nodevox-header">
        {/* Left Zone: Logo & Overview/Studio Mode Switcher */}
        <div className="header-zone-left">
          <div
            className="logo-badge"
            onClick={handleReturnToOverview}
            style={{ cursor: 'pointer' }}
            title="Return to Overview & Download"
          >
            <Sparkles size={17} color="#ffffff" />
          </div>
          <span
            className="brand-title"
            onClick={handleReturnToOverview}
            style={{ cursor: 'pointer' }}
            title="Return to Overview & Download"
          >
            NodeVox
          </span>

          {/* Mode Switcher Tabs */}
          <div className="view-mode-tabs">
            <button
              type="button"
              onClick={handleReturnToOverview}
              className="view-mode-tab"
              title="Return to Overview & Local Download"
            >
              Overview
            </button>
            <button
              type="button"
              onClick={handleOpenStudio}
              className="view-mode-tab active"
              title="Live Architecture Studio"
            >
              Studio
            </button>
          </div>
        </div>

        {/* Center Zone: Active Canvas Title & Single Compact Status Pill */}
        <div className="header-zone-center">
          <div className="active-canvas-badge" title={`Active Canvas: ${activeCanvas.title}`}>
            <FileText size={13} className="active-canvas-icon" />
            <span className="active-canvas-badge-name">{activeCanvas.title}</span>
          </div>

          <div
            className={`status-pill ${
              wsStatus === 'disconnected'
                ? 'ws-disconnected'
                : displayState.class === 'thinking' || displayState.class === 'speaking' || displayState.class === 'listening'
                ? displayState.class
                : wsStatus === 'connecting'
                ? 'ws-connecting'
                : 'ws-connected'
            }`}
            title={
              wsStatus === 'disconnected'
                ? `Offline: Backend unreachable (${activeUser.id})`
                : micError
                ? `Mic Issue: ${micError}`
                : wsStatus === 'connecting'
                ? 'Connecting to backend...'
                : isMicActive
                ? `Listening (${displayState.label}) - Mic RMS: ${micLevel}%`
                : `Connected (${activeUser.id}) - Ready`
            }
          >
            <span className="pulsing-dot" />
            <span>
              {wsStatus === 'disconnected'
                ? 'Offline'
                : micError
                ? 'Mic Issue'
                : wsStatus === 'connecting'
                ? 'Connecting...'
                : displayState.class === 'listening'
                ? 'Listening'
                : displayState.class === 'thinking'
                ? 'Thinking...'
                : displayState.class === 'speaking'
                ? 'Speaking...'
                : 'Connected'}
            </span>
            {isMicActive && (
              <span className="mic-meter-wrapper" title={`Mic RMS Level: ${micLevel}%`}>
                <span className="mic-meter-bar" style={{ height: `${Math.max(15, Math.min(100, micLevel * 0.7))}%` }} />
                <span className="mic-meter-bar" style={{ height: `${Math.max(25, Math.min(100, micLevel * 1.3))}%` }} />
                <span className="mic-meter-bar" style={{ height: `${Math.max(15, Math.min(100, micLevel * 0.9))}%` }} />
              </span>
            )}
          </div>
        </div>

        {/* Right Zone: Re-layout + Canvas Actions Dropdown + User Profile */}
        <div className="header-zone-right">
          <button
            onClick={() => applyLayout(nodes, edges)}
            className="action-btn relayout-btn"
            title="Re-arrange diagram layout with Dagre algorithm"
          >
            <Layers size={14} />
            <span>Re-layout</span>
          </button>

          {/* Canvas Utilities Dropdown */}
          <div className="canvas-menu-wrapper" ref={canvasMenuRef}>
            <button
              type="button"
              onClick={() => setIsCanvasMenuOpen((prev) => !prev)}
              className={`action-btn canvas-dropdown-btn ${isCanvasMenuOpen ? 'active' : ''}`}
              title="Canvas options (Copy JSON, Export file, Clear)"
            >
              <span>Canvas</span>
              <ChevronDown size={13} className={`dropdown-chevron ${isCanvasMenuOpen ? 'open' : ''}`} />
            </button>

            {isCanvasMenuOpen && (
              <div className="canvas-dropdown-menu">
                <button
                  type="button"
                  onClick={() => {
                    handleCopyJson();
                    setIsCanvasMenuOpen(false);
                  }}
                  className="canvas-menu-item"
                  title="Copy diagram JSON to clipboard"
                >
                  {copied ? <Check size={14} color="#10B981" /> : <Copy size={14} />}
                  <span>{copied ? 'Copied JSON!' : 'Copy JSON'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleExportJson();
                    setIsCanvasMenuOpen(false);
                  }}
                  className="canvas-menu-item"
                  title="Export architecture JSON file"
                >
                  <Download size={14} />
                  <span>Export Diagram</span>
                </button>

                <div className="canvas-menu-divider" />

                <button
                  type="button"
                  onClick={() => {
                    handleResetDiagram();
                    setIsCanvasMenuOpen(false);
                  }}
                  className="canvas-menu-item danger"
                  title="Clear entire diagram canvas"
                >
                  <Trash2 size={14} />
                  <span>Clear Canvas</span>
                </button>
              </div>
            )}
          </div>

          {/* User Profile / Account Switcher Button */}
          <button
            onClick={() => setIsProfileModalOpen(true)}
            className="action-btn user-profile-btn"
            title={`Signed in as ${activeUser.name} (${activeUser.isGuest ? 'Guest' : 'User'}) - Click to switch profile or sign out`}
          >
            <div
              className="user-profile-avatar"
              style={{ backgroundColor: activeUser.avatarColor || '#4f46e5' }}
            >
              {activeUser.name.charAt(0).toUpperCase()}
            </div>
            <div className="user-profile-info">
              <span className="user-profile-name">{activeUser.name}</span>
              {activeUser.isGuest ? (
                <span className="user-profile-badge-tag guest">Guest</span>
              ) : (
                <span className="user-profile-badge-tag verified">Personal</span>
              )}
            </div>
            <ChevronDown size={13} className="user-profile-arrow" />
          </button>
        </div>
      </header>

      {/* Workspace Split: Files Sidebar on Left + Flow Canvas in Center + Dedicated Chat Sidebar on Right */}
      <div className="workspace-container">
        {/* Canvases / Files Sidebar on Left */}
        {isFilesOpen && (
          <aside className="canvases-sidebar">
            <div className="canvases-sidebar-header">
              <div className="canvases-title-group">
                <div className="canvases-folder-icon">
                  <FolderGit2 size={16} />
                </div>
                <div className="canvases-title-text">
                  <h3>Canvases</h3>
                  <span className="canvases-subtitle">{canvases.length} files</span>
                </div>
              </div>
              <button
                onClick={() => setIsFilesOpen(false)}
                className="chat-icon-btn"
                title="Collapse Canvases Sidebar"
              >
                <PanelLeftClose size={15} />
              </button>
            </div>

            <div className="canvases-action-bar">
              <button
                onClick={handleCreateCanvas}
                className="new-canvas-btn"
                title="Create a new architecture canvas"
              >
                <Plus size={14} />
                <span>New Canvas</span>
              </button>
            </div>

            <div className="canvases-list">
              {canvases.map((c) => {
                const isActive = c.id === activeCanvasId;
                const isEditing = editingCanvasId === c.id;

                return (
                  <div
                    key={c.id}
                    onClick={() => handleSelectCanvas(c.id)}
                    className={`canvas-list-item ${isActive ? 'active' : ''}`}
                    title={c.title}
                  >
                    <div className="canvas-item-icon">
                      <FileText size={15} />
                    </div>

                    <div className="canvas-item-content">
                      {isEditing ? (
                        <input
                          autoFocus
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              handleSaveRename(c.id);
                            } else if (e.key === 'Escape') {
                              setEditingCanvasId(null);
                            }
                          }}
                          onBlur={() => handleSaveRename(c.id)}
                          onClick={(e) => e.stopPropagation()}
                          className="canvas-rename-input"
                        />
                      ) : (
                        <span
                          className="canvas-item-title"
                          onDoubleClick={(e) => handleStartRename(c, e)}
                        >
                          {c.title}
                        </span>
                      )}
                      <span className="canvas-item-stats">
                        {c.nodes?.length || 0} nodes • {formatCanvasDate(c.updatedAt)}
                      </span>
                    </div>

                    <div className="canvas-item-actions">
                      <button
                        onClick={(e) => handleStartRename(c, e)}
                        className="canvas-action-btn"
                        title="Rename canvas"
                      >
                        <Edit2 size={12} />
                      </button>
                      <button
                        onClick={(e) => handleDeleteCanvas(c.id, e)}
                        className="canvas-action-btn delete"
                        title="Delete canvas"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {/* Main Flow Canvas */}
        <main className="canvas-container">
          {/* Floating Pill when Canvases Sidebar is collapsed */}
          {!isFilesOpen && (
            <button
              onClick={() => setIsFilesOpen(true)}
              className="canvases-floating-open-btn"
              title="Open Canvases Sidebar"
            >
              <FolderGit2 size={15} />
              <span>Canvases</span>
              <span className="action-pill-count">{canvases.length}</span>
            </button>
          )}
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            nodeTypes={nodeTypes}
            fitView
            colorMode="light"
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#CBD5E1" gap={24} size={1.2} variant={BackgroundVariant.Dots} style={{ backgroundColor: '#FAF9F6' }} />
            <Controls position="bottom-left" showInteractive={false} />
            <MiniMap
              position="bottom-left"
              nodeColor={(n) => {
                const cat = ((n.data?.category as string) || (n.data?.type as string) || 'service').toLowerCase();
                if (cat === 'database') return '#10B981';
                if (cat === 'cache') return '#F59E0B';
                if (cat === 'queue') return '#F97316';
                if (cat === 'api' || cat === 'gateway') return '#8B5CF6';
                if (cat === 'client') return '#0EA5E9';
                if (cat === 'auth') return '#EC4899';
                return '#3B82F6';
              }}
              nodeStrokeColor="#FFFFFF"
              nodeStrokeWidth={1.5}
              nodeBorderRadius={3}
              maskColor="rgba(15, 23, 42, 0.08)"
              maskStrokeColor="#94A3B8"
              maskStrokeWidth={1.5}
              style={{
                background: '#FFFFFF',
                border: '1px solid #E5E7EB',
                borderRadius: 10,
                marginBottom: 120,
                boxShadow: '0 4px 16px rgba(17, 19, 21, 0.06)',
              }}
            />
          </ReactFlow>

          {/* Studio Backend/Ollama Connection Guide Banner */}
          {wsStatus === 'disconnected' && (
            <div className="backend-offline-banner">
              <div className="offline-banner-content">
                <div className="offline-banner-header">
                  <div className="offline-banner-title">
                    <span className="offline-dot" />
                    <strong>Local Backend &amp; SLM Disconnected</strong>
                    <span className="offline-sub">Reconnecting automatically...</span>
                  </div>
                  <div className="offline-banner-actions">
                    <a
                      href="/downloads/start-nodevox.ps1"
                      download="start-nodevox.ps1"
                      className="offline-banner-btn primary"
                      title="Download one-click PowerShell launcher script"
                    >
                      <Download size={13} />
                      <span>Launcher (.ps1)</span>
                    </a>
                    <a
                      href="/downloads/start-nodevox.bat"
                      download="start-nodevox.bat"
                      className="offline-banner-btn"
                      title="Download Windows Command Batch script"
                    >
                      <Download size={13} />
                      <span>.bat</span>
                    </a>
                    <button
                      onClick={handleReturnToOverview}
                      className="offline-banner-btn-text"
                      title="View complete local setup guide"
                    >
                      Setup Guide
                    </button>
                  </div>
                </div>
                <div className="offline-banner-instructions">
                  <span>To interact via voice and synthesize AI diagrams locally, start the backend and Ollama:</span>
                  <div className="offline-cmd-row">
                    <code className="offline-cmd-pill">uvicorn backend.main:app --host 127.0.0.1 --port 8000</code>
                    <span className="offline-cmd-sep">&amp;</span>
                    <code className="offline-cmd-pill">ollama run qwen2.5:1.5b</code>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Floating canvas notices for connection or mic error */}
          {((wsNotice && wsStatus === 'disconnected') || micError) && (
            <div className="canvas-notices-container">
              {wsNotice && wsStatus === 'disconnected' && (
                <div className="canvas-notice ws-notice">
                  <span>{wsNotice}</span>
                </div>
              )}
              {micError && (
                <div className="canvas-notice mic-notice">
                  <span>{micError}</span>
                </div>
              )}
            </div>
          )}

          {/* Collapsed Chat Floating Pill when sidebar is closed */}
          {!isChatOpen && (
            <button
              onClick={() => setIsChatOpen(true)}
              className="chat-floating-open-btn"
              title="Open Voice Agent Chat"
            >
              <MessageSquare size={16} />
              <span>Voice Agent Chat</span>
              {messages.length > 1 && <span className="action-pill-count">{messages.length}</span>}
            </button>
          )}
        </main>

        {/* Dedicated Voice Agent Chat Sidebar on Right */}
        {isChatOpen && (
          <aside className="chat-sidebar">
            {/* Sidebar Header */}
            <div className="chat-sidebar-header">
              <div className="chat-title-group">
                <div className="chat-bot-icon">
                  <Bot size={16} />
                </div>
                <div className="chat-title-text">
                  <h3>Voice Agent Chat</h3>
                  <span className="chat-subtitle" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span>{displayState.label}</span>
                    {isMicActive && (
                      <span className="mic-meter-wrapper" title={`Mic RMS Level: ${micLevel}%`}>
                        <span className="mic-meter-bar" style={{ height: `${Math.max(15, Math.min(100, micLevel * 0.7))}%` }} />
                        <span className="mic-meter-bar" style={{ height: `${Math.max(25, Math.min(100, micLevel * 1.3))}%` }} />
                        <span className="mic-meter-bar" style={{ height: `${Math.max(15, Math.min(100, micLevel * 0.9))}%` }} />
                      </span>
                    )}
                    <span>• {messages.length} messages</span>
                  </span>
                </div>
              </div>
              <div className="chat-header-actions">
                <button
                  onClick={toggleVoiceReplies}
                  className={`chat-icon-btn voice-toggle-btn ${isVoiceRepliesEnabled ? 'voice-on' : 'voice-off'}`}
                  title={isVoiceRepliesEnabled ? 'Voice Replies: ON (click to mute)' : 'Voice Replies: OFF (click to unmute)'}
                >
                  {isVoiceRepliesEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
                </button>
                <button
                  onClick={handleClearChat}
                  className="chat-icon-btn"
                  title="Clear conversation history"
                >
                  <RotateCcw size={14} />
                </button>
                <button
                  onClick={() => setIsChatOpen(false)}
                  className="chat-icon-btn"
                  title="Collapse sidebar"
                >
                  <PanelRightClose size={15} />
                </button>
              </div>
            </div>

            {/* Scrollable Messages Thread */}
            <div className="chat-messages-container">
              {messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`chat-msg ${isUser ? 'user-msg' : 'assistant-msg'}`}
                  >
                    <div className="msg-header">
                      <div className="msg-author">
                        {isUser ? (
                          <>
                            <User size={13} className="msg-author-icon" />
                            <span>You</span>
                            {msg.source && (
                              <span className={`source-tag ${msg.source}`}>
                                {msg.source === 'voice' ? '🎙️ Voice' : '⌨️ Typed'}
                              </span>
                            )}
                          </>
                        ) : (
                          <>
                            <Bot size={13} className="msg-author-icon" />
                            <span>NodeVox</span>
                            {agentState === 'speaking' && (speakingMsgId === msg.id || (!speakingMsgId && idx === messages.length - 1)) && (
                              <span
                                className="speaking-tag"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  fontSize: '0.68rem',
                                  color: '#7C3AED',
                                  background: '#F5F3FF',
                                  border: '1px solid #DDD6FE',
                                  padding: '1px 6px',
                                  borderRadius: 12,
                                  fontWeight: 600,
                                }}
                              >
                                <Volume2 size={11} />
                                Speaking...
                              </span>
                            )}
                            <button
                              onClick={() => handleReplayMessage(msg)}
                              className={`msg-speaker-icon-btn ${speakingMsgId === msg.id ? 'active-speaking' : ''}`}
                              title="Speak or replay response aloud"
                              disabled={synthesizingMsgId === msg.id}
                            >
                              <Volume2 size={12} />
                            </button>
                          </>
                        )}
                      </div>
                      <span className="msg-time">{msg.timestamp}</span>
                    </div>

                    <div className="msg-body">
                      <p>{msg.text}</p>
                    </div>

                    {!isUser && (
                      <div className="msg-audio-bar">
                        <button
                          onClick={() => handleReplayMessage(msg)}
                          className={`msg-replay-btn ${speakingMsgId === msg.id ? 'active-speaking' : ''}`}
                          title="Speak or replay response aloud"
                          disabled={synthesizingMsgId === msg.id}
                        >
                          <Volume2 size={13} />
                          <span>
                            {synthesizingMsgId === msg.id
                              ? 'Synthesizing...'
                              : speakingMsgId === msg.id
                              ? 'Speaking...'
                              : msg.audioBase64
                              ? 'Replay Audio'
                              : 'Speak Aloud'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Live Streaming Speech Bubble (Transcribing in real-time while mic active) */}
              {isMicActive && partialTranscript && (
                <div className="chat-msg user-msg live-msg">
                  <div className="msg-header">
                    <div className="msg-author">
                      <span className="pulsing-dot" />
                      <span style={{ color: '#38bdf8' }}>Transcribing Live...</span>
                      <span className="source-tag voice live-transcribing-tag">
                        🎙️ Speaking
                      </span>
                    </div>
                  </div>
                  <div className="msg-body live-body">
                    <p className="live-transcript-text">"{partialTranscript}..."</p>
                  </div>
                </div>
              )}

              {/* Thinking / Agent Processing Indicator */}
              {(agentState === 'thinking' || isSubmitting) && (
                <div className="chat-msg assistant-msg thinking-msg">
                  <div className="msg-header">
                    <div className="msg-author">
                      <Bot size={13} className="msg-author-icon" />
                      <span>NodeVox is updating architecture...</span>
                    </div>
                  </div>
                  <div className="msg-body">
                    <div className="typing-indicator">
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                    </div>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} style={{ height: 1 }} />
            </div>

            {/* Unified Input & Voice Controls Footer */}
            <div className="chat-input-container">
              <form
                className="chat-input-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendText();
                }}
              >
                <div className="chat-input-box">
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={manualText}
                    onChange={(e) => setManualText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendText();
                      }
                    }}
                    placeholder={
                      isMicActive && partialTranscript
                        ? `🎙️ ${partialTranscript}...`
                        : isMicActive
                        ? 'Listening live... Speak architecture or type here...'
                        : "Describe system updates (e.g., 'Add Kafka queue')... Enter to send"
                    }
                    className="chat-textarea"
                    disabled={isSubmitting}
                  />

                  <div className="chat-input-actions">
                    <button
                      type="button"
                      onClick={toggleMic}
                      className={`chat-panel-mic-btn ${isMicActive ? 'active' : ''}`}
                      title={isMicActive ? 'Stop Microphone Capture' : 'Start Microphone Voice Capture'}
                    >
                      {isMicActive ? <Mic size={15} /> : <MicOff size={15} />}
                      <span>{isMicActive ? 'Stop Mic' : 'Start Mic'}</span>
                      {isMicActive && (
                        <span className="mic-meter-wrapper" style={{ height: 12, marginLeft: 4 }} title={`Mic Level: ${micLevel}%`}>
                          <span className="mic-meter-bar" style={{ height: `${Math.max(20, Math.min(100, micLevel * 0.7))}%`, backgroundColor: '#38bdf8' }} />
                          <span className="mic-meter-bar" style={{ height: `${Math.max(30, Math.min(100, micLevel * 1.3))}%`, backgroundColor: '#38bdf8' }} />
                          <span className="mic-meter-bar" style={{ height: `${Math.max(20, Math.min(100, micLevel * 0.9))}%`, backgroundColor: '#38bdf8' }} />
                        </span>
                      )}
                    </button>

                    <button
                      type="submit"
                      className="chat-panel-send-btn"
                      disabled={!manualText.trim() || isSubmitting}
                      title="Send message (Enter)"
                    >
                      <Send size={14} />
                    </button>
                  </div>
                </div>
                <div className="chat-hint">
                  <span>Press <kbd>Enter</kbd> to send, <kbd>Shift + Enter</kbd> for newline</span>
                </div>
              </form>
            </div>
          </aside>
        )}
      </div>

      {/* User Account / Profile Switcher Modal */}
      {isProfileModalOpen && (
        <div className="user-modal-overlay" onClick={() => setIsProfileModalOpen(false)}>
          <div className="user-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="user-modal-header">
              <div className="user-modal-title">
                <Shield size={18} className="user-modal-title-icon" />
                <h3>Account & Data Isolation</h3>
              </div>
              <button
                type="button"
                className="user-modal-close-btn"
                onClick={() => setIsProfileModalOpen(false)}
                title="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="user-modal-body">
              {/* Active Profile Banner */}
              <div className="active-profile-card">
                <div
                  className="active-profile-avatar"
                  style={{ backgroundColor: activeUser.avatarColor || '#4f46e5' }}
                >
                  {activeUser.name.charAt(0).toUpperCase()}
                </div>
                <div className="active-profile-meta">
                  <div className="active-profile-name-row">
                    <span className="active-profile-name">{activeUser.name}</span>
                    <span className="active-badge">Active</span>
                  </div>
                  <span className="active-profile-id">User ID: {activeUser.id}</span>
                  {activeUser.email && (
                    <span className="active-profile-email">{activeUser.email}</span>
                  )}
                </div>
              </div>

              <div className="isolation-notice">
                <Shield size={14} />
                <span>
                  All canvases, chat history, and voice sessions are strictly isolated under this user account.
                </span>
              </div>

              {/* Profiles Switcher List */}
              <div className="profiles-section">
                <label className="profiles-section-label">Profiles on this device</label>
                <div className="profiles-list">
                  {users.map((u) => {
                    const isCurrent = u.id === activeUser.id;
                    return (
                      <div
                        key={u.id}
                        className={`profile-item ${isCurrent ? 'selected' : ''}`}
                        onClick={() => handleSwitchUser(u)}
                      >
                        <div
                          className="profile-item-avatar"
                          style={{ backgroundColor: u.avatarColor || '#4f46e5' }}
                        >
                          {u.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="profile-item-details">
                          <span className="profile-item-name">{u.name}</span>
                          <span className="profile-item-meta">
                            {u.isGuest ? 'Guest Session' : u.email || 'Local Profile'}
                          </span>
                        </div>
                        {isCurrent ? (
                          <span className="profile-check-tag">
                            <Check size={14} /> Active
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="profile-switch-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSwitchUser(u);
                            }}
                          >
                            Switch
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Create New Profile Form */}
              <div className="create-profile-section">
                <label className="profiles-section-label">
                  <UserPlus size={14} /> Create New Profile / Account
                </label>
                <form onSubmit={handleCreateProfile} className="create-profile-form">
                  <input
                    type="text"
                    value={newProfileName}
                    onChange={(e) => setNewProfileName(e.target.value)}
                    placeholder="Profile name (e.g. Alex, Work, Personal)"
                    className="profile-input"
                    required
                  />
                  <input
                    type="email"
                    value={newProfileEmail}
                    onChange={(e) => setNewProfileEmail(e.target.value)}
                    placeholder="Optional email"
                    className="profile-input"
                  />
                  <button
                    type="submit"
                    className="create-profile-submit-btn"
                    disabled={!newProfileName.trim()}
                  >
                    <Plus size={14} /> Create & Switch
                  </button>
                </form>
              </div>
            </div>

            <div className="user-modal-footer">
              <button
                type="button"
                className="sign-out-btn"
                onClick={handleSignOut}
                title="Sign out and start a fresh isolated guest session"
              >
                <LogOut size={14} />
                <span>Sign Out (New Guest)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <DiagramCanvas />
    </ReactFlowProvider>
  );
}
