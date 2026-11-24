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
} from 'lucide-react';

import { getLayoutedElements } from './layout';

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

const getWsBackendUrl = (): string => {
  const meta = import.meta as unknown as { env?: { VITE_WS_URL?: string } };
  if (meta.env?.VITE_WS_URL) {
    return meta.env.VITE_WS_URL;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const rawHost = window.location.hostname && window.location.hostname !== '' ? window.location.hostname : '127.0.0.1';
  const hostname = rawHost === 'localhost' ? '127.0.0.1' : rawHost;
  return `${protocol}//${hostname}:8000/ws/voice`;
};

const getHttpBackendUrl = (): string => {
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
  const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:';
  const rawHost = window.location.hostname && window.location.hostname !== '' ? window.location.hostname : '127.0.0.1';
  const hostname = rawHost === 'localhost' ? '127.0.0.1' : rawHost;
  return `${protocol}//${hostname}:8000`;
};

const WS_BACKEND_URL = getWsBackendUrl();
const HTTP_BACKEND_URL = getHttpBackendUrl();

function DiagramCanvas() {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const { fitView } = useReactFlow();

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

  const wsRef = useRef<WebSocket | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioInputRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);

  // Playback queue for sequential, non-overlapping TTS playback
  const audioPlayQueue = useRef<ArrayBuffer[]>([]);
  const isPlayingAudio = useRef<boolean>(false);
  const playbackContextRef = useRef<AudioContext | null>(null);

  const nodeTypes = useMemo(
    () => ({
      default: ArchitectureNodeComponent,
    }),
    []
  );

  // Stop and purge queued TTS audio playback immediately
  const stopAudioPlayback = useCallback(() => {
    audioPlayQueue.current = [];
    if (playbackContextRef.current && playbackContextRef.current.state !== 'closed') {
      try {
        playbackContextRef.current.close();
      } catch (e) {
        // AudioContext close error ignore
      }
      playbackContextRef.current = null;
    }
    isPlayingAudio.current = false;
    setAgentState(isMicActive ? 'listening' : 'idle');
  }, [isMicActive]);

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
    setPartialTranscript('');
    setIsMicActive(false);
    setMicLevel(0);
    setAgentState('idle');
  }, [clearThinkingTimeout]);

  // Process and play incoming audio buffers sequentially (AudioContext with HTMLAudioElement fallback)
  const playNextAudio = useCallback(async () => {
    if (audioPlayQueue.current.length === 0) {
      isPlayingAudio.current = false;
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
        audio.onended = () => {
          URL.revokeObjectURL(url);
          playNextAudio();
        };
        audio.onerror = (e) => {
          console.warn('HTMLAudio fallback playback error:', e);
          URL.revokeObjectURL(url);
          playNextAudio();
        };
        audio.play().catch((err) => {
          console.warn('HTMLAudio play() was prevented by browser autoplay policy:', err);
          URL.revokeObjectURL(url);
          playNextAudio();
        });
      } catch (err) {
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
        await ctx.resume();
      }

      // Preserve a slice copy because decodeAudioData neuters arrayBuffer on error/detach
      const bufferCopy = arrayBuffer.slice(0);
      ctx.decodeAudioData(
        arrayBuffer,
        (audioBuffer) => {
          try {
            const source = ctx.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(ctx.destination);
            source.onended = () => {
              playNextAudio();
            };
            source.start(0);
          } catch (sourceErr) {
            console.warn('Web Audio source node playback failed, using HTMLAudio fallback:', sourceErr);
            playViaHtmlAudio(bufferCopy);
          }
        },
        (decodeErr) => {
          console.warn('AudioContext decodeAudioData error, falling back to HTMLAudioElement:', decodeErr);
          playViaHtmlAudio(bufferCopy);
        }
      );
    } catch (e) {
      console.warn('AudioContext setup error, falling back to HTMLAudioElement:', e);
      playViaHtmlAudio(arrayBuffer);
    }
  }, []);

  const queueAudioForPlayback = useCallback((base64Wav: string) => {
    try {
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
      setAgentState('idle');
    }
  }, [playNextAudio]);

  // Apply automatic Dagre layout
  const applyLayout = useCallback(
    (rawNodes: Node[], rawEdges: Edge[]) => {
      const layouted = getLayoutedElements(rawNodes, rawEdges, { direction: 'LR' });
      setNodes([...layouted.nodes]);
      setEdges([...layouted.edges]);
      setTimeout(() => {
        fitView({ padding: 0.25, duration: 400 });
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
        style: { stroke: '#38bdf8', strokeWidth: 2 },
      }));

      applyLayout(rawNodes, rawEdges);
    },
    [applyLayout]
  );

  // Connect to WebSocket backend with clean reconnection
  useEffect(() => {
    let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
    let isCleanedUp = false;

    const connectWebSocket = () => {
      if (isCleanedUp) return;
      setWsStatus('connecting');
      const ws = new WebSocket(WS_BACKEND_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        if (isCleanedUp) {
          ws.close();
          return;
        }
        setWsStatus('connected');
        setWsNotice(null);
        console.log('Connected to NodeVox backend WebSocket at', WS_BACKEND_URL);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'diagram_update') {
            clearThinkingTimeout();
            updateDiagramFromData(data.diagram);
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
            if (data.text) {
              setTranscript(data.text);
            }
          } else if (data.type === 'agent_reply') {
            clearThinkingTimeout();
            if (data.text) {
              setAgentReply(data.text);
              setIsSubmitting(false);
            }
          } else if (data.type === 'audio') {
            clearThinkingTimeout();
            if (data.data) {
              queueAudioForPlayback(data.data);
            }
          } else if (data.type === 'error') {
            clearThinkingTimeout();
            setAgentState(isMicActive ? 'listening' : 'idle');
            setIsSubmitting(false);
            if (data.message) {
              setAgentReply(`Notice: ${data.message}`);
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
        setWsNotice(`Backend unreachable at ${WS_BACKEND_URL}. Reconnecting in 3s (HTTP prompt fallback available).`);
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
  }, [clearThinkingTimeout, queueAudioForPlayback, stopAudioPlayback, stopMicrophone, updateDiagramFromData]);

  // Start microphone streaming (16kHz mono 16-bit PCM with linear interpolation downsampling)
  const startMicrophone = async () => {
    clearThinkingTimeout();
    stopAudioPlayback();
    setMicError(null);

    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      const msg = `Backend is disconnected (${WS_BACKEND_URL}). Please start uvicorn backend.main:app first.`;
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
          sampleRate: { ideal: 16000 },
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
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
        setMicLevel(Math.min(100, Math.round(rms * 450)));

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

      source.connect(processor);
      processor.connect(audioCtx.destination);
      setIsMicActive(true);
      setAgentState('listening');
      setPartialTranscript('');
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
    setAgentReply('Diagram reset. Start describing a system.');
    setAgentState('idle');
    setNodes([]);
    setEdges([]);

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'reset' }));
    } else {
      try {
        await fetch(`${HTTP_BACKEND_URL}/api/reset`, { method: 'POST' });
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

    // Immediately clear input, display prompt under "You Said", and update status to thinking
    setManualText('');
    setTranscript(query);
    setAgentState('thinking');
    setIsSubmitting(true);
    setMicError(null);
    stopAudioPlayback();

    // 1. Try sending over WebSocket if open
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'text', text: query }));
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
        },
        body: JSON.stringify({ text: query }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const result = await response.json();
      if (result.diagram) {
        updateDiagramFromData(result.diagram);
      }
      if (result.reply) {
        setAgentReply(result.reply);
      }
      if (result.audio) {
        queueAudioForPlayback(result.audio);
      } else {
        setAgentState('idle');
      }
    } catch (err) {
      console.error('Prompt submission error:', err);
      setAgentReply('Could not connect to backend. Please verify backend server is running.');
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
      return { label: 'Speaking', class: 'speaking' };
    }
    if (isMicActive) {
      return { label: 'Listening', class: 'listening' };
    }
    return { label: 'Ready', class: 'ready' };
  }, [agentState, isMicActive]);

  return (
    <div className="nodevox-app">
      {/* Header Bar */}
      <header className="nodevox-header">
        <div className="brand-section">
          <div className="logo-badge">
            <Sparkles size={18} color="#ffffff" />
          </div>
          <span className="brand-title">NodeVox</span>
          <span className="brand-tag">100% Local</span>
        </div>

        {/* Status Hub */}
        <div className="header-status-hub">
          <div className={`status-pill ${displayState.class}`}>
            <span className="pulsing-dot" />
            <span>{displayState.label}</span>
            {isMicActive && (
              <span className="mic-meter-wrapper" title={`Mic RMS Level: ${micLevel}%`}>
                <span className="mic-meter-bar" style={{ height: `${Math.max(15, Math.min(100, micLevel * 0.7))}%` }} />
                <span className="mic-meter-bar" style={{ height: `${Math.max(25, Math.min(100, micLevel * 1.3))}%` }} />
                <span className="mic-meter-bar" style={{ height: `${Math.max(15, Math.min(100, micLevel * 0.9))}%` }} />
              </span>
            )}
          </div>

          {micError && (
            <div
              className="status-pill error"
              style={{
                borderColor: 'rgba(239, 68, 68, 0.5)',
                color: '#f87171',
                fontSize: '0.75rem',
                cursor: 'pointer',
              }}
              title={micError}
            >
              ⚠ Mic Issue
            </div>
          )}

          <div
            className={`status-pill ws-${wsStatus}`}
            style={{
              borderColor:
                wsStatus === 'connected'
                  ? 'rgba(52, 211, 153, 0.4)'
                  : wsStatus === 'connecting'
                  ? 'rgba(251, 191, 36, 0.4)'
                  : 'rgba(239, 68, 68, 0.4)',
              color:
                wsStatus === 'connected'
                  ? '#34d399'
                  : wsStatus === 'connecting'
                  ? '#fbbf24'
                  : '#f87171',
              fontSize: '0.75rem',
            }}
            title={
              wsStatus === 'connected'
                ? `Connected to ${WS_BACKEND_URL}`
                : wsStatus === 'connecting'
                ? `Connecting to ${WS_BACKEND_URL}...`
                : `Disconnected from ${WS_BACKEND_URL} (Auto-reconnecting)`
            }
          >
            ● {wsStatus === 'connected' ? 'Connected' : wsStatus === 'connecting' ? 'Connecting...' : 'Disconnected'}
          </div>
        </div>

        {/* Action Controls */}
        <div className="header-actions">
          <button
            onClick={toggleMic}
            className={`action-btn mic-btn ${isMicActive ? 'active' : ''}`}
            title={isMicActive ? 'Stop Microphone Capture' : 'Start Microphone Voice Capture'}
          >
            {isMicActive ? <Mic size={16} /> : <MicOff size={16} />}
            <span>{isMicActive ? 'Stop Mic' : 'Start Mic'}</span>
          </button>

          <button onClick={() => applyLayout(nodes, edges)} className="action-btn" title="Re-arrange diagram layout">
            <Layers size={14} />
            <span>Re-layout</span>
          </button>

          <button onClick={handleCopyJson} className="action-btn" title="Copy diagram JSON">
            {copied ? <Check size={14} color="#34d399" /> : <Copy size={14} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button onClick={handleExportJson} className="action-btn" title="Export diagram JSON file">
            <Download size={14} />
            <span>Export</span>
          </button>

          <button onClick={handleResetDiagram} className="action-btn danger" title="Clear entire diagram">
            <Trash2 size={14} />
            <span>Clear</span>
          </button>
        </div>
      </header>

      {/* Main Flow Canvas */}
      <main className="canvas-container">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          nodeTypes={nodeTypes}
          fitView
          colorMode="dark"
          proOptions={{ hideAttribution: true }}
        >
          <Background color="#1e293b" gap={20} size={1.5} variant={BackgroundVariant.Dots} />
          <Controls />
          <MiniMap
            nodeColor={(n) => {
              const cat = (n.data?.category as string) || 'service';
              if (cat === 'database') return '#34d399';
              if (cat === 'cache') return '#fbbf24';
              if (cat === 'queue') return '#fb923c';
              if (cat === 'api' || cat === 'gateway') return '#a855f7';
              return '#38bdf8';
            }}
            maskColor="rgba(10, 14, 23, 0.75)"
            style={{
              background: '#0f172a',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: 8,
            }}
          />
        </ReactFlow>

        {/* Bottom Voice & Transcript HUD */}
        <div className="voice-hud">
          <div className="hud-conversation">
            {partialTranscript && (
              <div
                className="hud-bubble hud-user live-partial"
                style={{
                  borderLeftColor: '#38bdf8',
                  background: 'rgba(56, 189, 248, 0.08)',
                }}
              >
                <span className="hud-bubble-label" style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#38bdf8' }}>
                  <span className="pulsing-dot" style={{ width: 6, height: 6, background: '#38bdf8', display: 'inline-block' }} />
                  Listening (Live Speech)
                </span>
                <span className="hud-text" style={{ fontStyle: 'italic', color: '#e2e8f0' }}>
                  "{partialTranscript}..."
                </span>
              </div>
            )}
            {transcript && (
              <div className="hud-bubble hud-user">
                <span className="hud-bubble-label">You Said</span>
                <span className="hud-text">"{transcript}"</span>
              </div>
            )}
            <div className="hud-bubble hud-agent">
              <span className="hud-bubble-label">NodeVox</span>
              <span className="hud-text">{agentReply}</span>
            </div>
          </div>

          {/* Notice banner for WS disconnection or Mic error */}
          {wsNotice && wsStatus === 'disconnected' && (
            <div className="hud-notice ws-notice">
              <span>{wsNotice}</span>
            </div>
          )}
          {micError && (
            <div className="hud-notice mic-notice">
              <span>{micError}</span>
            </div>
          )}

          {/* Text Query Input & Send button */}
          <form className="hud-input-row" onSubmit={handleSendText}>
            <input
              type="text"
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
                  ? "Listening live... Speak your architecture, or type updates here..."
                  : "Or type system updates: 'Add a Redis cache between API and Database'..."
              }
              className="hud-text-input"
              disabled={isSubmitting}
            />
            <button
              type="submit"
              className="action-btn send-btn"
              disabled={!manualText.trim() || isSubmitting}
              title={
                isSubmitting
                  ? 'Processing request...'
                  : !manualText.trim()
                  ? 'Type a prompt to send'
                  : 'Send prompt (Enter)'
              }
              style={{ padding: '6px 14px' }}
            >
              <Send size={14} />
              <span>{isSubmitting ? 'Sending...' : 'Send'}</span>
            </button>
          </form>
        </div>
      </main>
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
