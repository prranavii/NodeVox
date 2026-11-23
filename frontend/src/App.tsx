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
  const hostname = window.location.hostname || '127.0.0.1';
  return `${protocol}//${hostname}:8000/ws/voice`;
};

const WS_BACKEND_URL = getWsBackendUrl();

function DiagramCanvas() {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const { fitView } = useReactFlow();

  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'disconnected'>('disconnected');
  const [agentState, setAgentState] = useState<'listening' | 'thinking' | 'speaking'>('listening');
  const [isMicActive, setIsMicActive] = useState<boolean>(false);
  const [transcript, setTranscript] = useState<string>('');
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
  }, []);

  // Process and play incoming audio buffers sequentially
  const playNextAudio = useCallback(async () => {
    if (audioPlayQueue.current.length === 0) {
      isPlayingAudio.current = false;
      setAgentState('listening');
      return;
    }

    isPlayingAudio.current = true;
    setAgentState('speaking');
    const arrayBuffer = audioPlayQueue.current.shift()!;

    try {
      if (!playbackContextRef.current || playbackContextRef.current.state === 'closed') {
        playbackContextRef.current = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      }
      const ctx = playbackContextRef.current;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);
      source.onended = () => {
        playNextAudio();
      };
      source.start();
    } catch (e) {
      console.warn('Audio decoding or playback failed:', e);
      playNextAudio();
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
      setAgentState('listening');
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

  // Connect to WebSocket backend
  useEffect(() => {
    let reconnectTimeout: ReturnType<typeof setTimeout>;

    const connectWebSocket = () => {
      setWsStatus('connecting');
      const ws = new WebSocket(WS_BACKEND_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsStatus('connected');
        console.log('Connected to NodeVox backend WebSocket.');
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'diagram_update') {
            const rawNodes: Node[] = (data.diagram?.nodes || []).map((n: { id: string; data: ArchitectureNodeData }) => ({
              id: n.id,
              type: 'default',
              data: {
                label: n.data?.label || n.id,
                category: n.data?.category || 'service',
                metadata: n.data?.metadata || {},
              },
              position: { x: 0, y: 0 },
            }));

            const rawEdges: Edge[] = (data.diagram?.edges || []).map((e: { id: string; source: string; target: string; label?: string }) => ({
              id: e.id,
              source: e.source,
              target: e.target,
              label: e.label || '',
              animated: true,
              style: { stroke: '#38bdf8', strokeWidth: 2 },
            }));

            applyLayout(rawNodes, rawEdges);
          } else if (data.type === 'status') {
            if (data.state) {
              setAgentState(data.state);
            }
          } else if (data.type === 'transcript') {
            if (data.text) {
              setTranscript(data.text);
            }
          } else if (data.type === 'agent_reply') {
            if (data.text) {
              setAgentReply(data.text);
            }
          } else if (data.type === 'audio') {
            if (data.data) {
              queueAudioForPlayback(data.data);
            }
          } else if (data.type === 'error') {
            setAgentState('listening');
            if (data.message) {
              setAgentReply(`Notice: ${data.message}`);
            }
          }
        } catch (err) {
          console.error('Error handling WebSocket message:', err);
        }
      };

      ws.onclose = () => {
        setWsStatus('disconnected');
        setAgentState('listening');
        stopAudioPlayback();
        reconnectTimeout = setTimeout(connectWebSocket, 3000);
      };

      ws.onerror = () => {
        setWsStatus('disconnected');
        setAgentState('listening');
        stopAudioPlayback();
        ws.close();
      };
    };

    connectWebSocket();

    return () => {
      clearTimeout(reconnectTimeout);
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [applyLayout, queueAudioForPlayback, stopAudioPlayback]);

  // Start microphone streaming (16kHz mono 16-bit PCM)
  const startMicrophone = async () => {
    stopAudioPlayback();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      audioStreamRef.current = stream;

      const audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)({
        sampleRate: 16000,
      });
      audioContextRef.current = audioCtx;

      const source = audioCtx.createMediaStreamSource(stream);
      audioInputRef.current = source;

      // Buffer audio into 16-bit signed PCM chunks
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (e) => {
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
        const inputData = e.inputBuffer.getChannelData(0);

        // Convert float32 [-1.0, 1.0] to int16 PCM [-32768, 32767]
        const pcm16 = new Int16Array(inputData.length);
        for (let i = 0; i < inputData.length; i++) {
          const s = Math.max(-1, Math.min(1, inputData[i]));
          pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
        }

        wsRef.current.send(pcm16.buffer);
      };

      source.connect(processor);
      processor.connect(audioCtx.destination);
      setIsMicActive(true);
    } catch (err) {
      console.error('Microphone capture error:', err);
      alert('Unable to access microphone. Please ensure microphone permissions are granted.');
    }
  };

  // Stop microphone streaming
  const stopMicrophone = () => {
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (audioInputRef.current) {
      audioInputRef.current.disconnect();
      audioInputRef.current = null;
    }
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach((track) => track.stop());
      audioStreamRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
    setIsMicActive(false);
  };

  const toggleMic = () => {
    if (isMicActive) {
      stopMicrophone();
    } else {
      startMicrophone();
    }
  };

  // Reset diagram
  const handleResetDiagram = () => {
    stopAudioPlayback();
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'reset' }));
      setTranscript('');
      setAgentReply('Diagram reset. Start describing a system.');
      setAgentState('listening');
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

  // Submit text fallback query
  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualText.trim() || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    stopAudioPlayback();
    wsRef.current.send(JSON.stringify({ type: 'text_query', text: manualText.trim() }));
    setTranscript(manualText.trim());
    setManualText('');
  };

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
          <div className={`status-pill ${agentState}`}>
            <span className="pulsing-dot" />
            <span>
              {agentState === 'listening' && 'Listening'}
              {agentState === 'thinking' && 'Thinking...'}
              {agentState === 'speaking' && 'Speaking'}
            </span>
          </div>

          <div
            className="status-pill"
            style={{
              borderColor: wsStatus === 'connected' ? 'rgba(52, 211, 153, 0.4)' : 'rgba(239, 68, 68, 0.4)',
              color: wsStatus === 'connected' ? '#34d399' : '#f87171',
              fontSize: '0.75rem',
            }}
          >
            ● {wsStatus === 'connected' ? 'Connected' : 'Connecting...'}
          </div>
        </div>

        {/* Action Controls */}
        <div className="header-actions">
          <button
            onClick={toggleMic}
            className={`action-btn mic-btn ${isMicActive ? 'active' : ''}`}
            title={isMicActive ? 'Mute Microphone' : 'Start Spoken Input'}
          >
            {isMicActive ? <Mic size={16} /> : <MicOff size={16} />}
            <span>{isMicActive ? 'Mic Active' : 'Start Mic'}</span>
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

          {/* Text Query Fallback */}
          <form className="hud-input-row" onSubmit={handleSendText}>
            <input
              type="text"
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder="Or type system updates: 'Add a Redis cache between API and Database'..."
              className="hud-text-input"
            />
            <button type="submit" className="action-btn" style={{ padding: '6px 14px' }}>
              <Send size={14} />
              <span>Send</span>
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
