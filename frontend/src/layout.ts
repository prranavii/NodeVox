/**
 * layout.ts - Automatic non-overlapping node positioning engine using Dagre.
 * Arranges system nodes into clean, readable left-to-right architectural layers.
 */

import dagre from 'dagre';
import { Node, Edge, Position } from '@xyflow/react';

export interface LayoutOptions {
  direction?: 'LR' | 'TB';
  nodeWidth?: number;
  nodeHeight?: number;
  nodeSep?: number;
  rankSep?: number;
}

const DEFAULT_OPTIONS: LayoutOptions = {
  direction: 'LR',
  nodeWidth: 230,
  nodeHeight: 92,
  nodeSep: 60,
  rankSep: 90,
};

/**
 * Computes non-overlapping positions for React Flow nodes using Dagre.
 */
export function getLayoutedElements(
  nodes: Node[],
  edges: Edge[],
  options: LayoutOptions = {}
): { nodes: Node[]; edges: Edge[] } {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));

  dagreGraph.setGraph({
    rankdir: opts.direction,
    nodesep: opts.nodeSep,
    ranksep: opts.rankSep,
    marginx: 40,
    marginy: 40,
  });

  nodes.forEach((node) => {
    dagreGraph.setNode(node.id, {
      width: opts.nodeWidth,
      height: opts.nodeHeight,
    });
  });

  edges.forEach((edge) => {
    dagreGraph.setEdge(edge.source, edge.target);
  });

  dagre.layout(dagreGraph);

  const isHorizontal = opts.direction === 'LR';

  const layoutedNodes: Node[] = nodes.map((node, idx) => {
    const nodeWithPosition = dagreGraph.node(node.id);
    const hasValidCoords =
      nodeWithPosition &&
      typeof nodeWithPosition.x === 'number' &&
      Number.isFinite(nodeWithPosition.x) &&
      typeof nodeWithPosition.y === 'number' &&
      Number.isFinite(nodeWithPosition.y);

    const fallbackX = isHorizontal ? 60 + idx * ((opts.nodeWidth || 230) + (opts.nodeSep || 60)) : 60;
    const fallbackY = isHorizontal ? 80 : 60 + idx * ((opts.nodeHeight || 92) + (opts.rankSep || 90));

    const x = hasValidCoords
      ? nodeWithPosition.x - (opts.nodeWidth! / 2)
      : fallbackX;
    const y = hasValidCoords
      ? nodeWithPosition.y - (opts.nodeHeight! / 2)
      : fallbackY;

    return {
      ...node,
      targetPosition: isHorizontal ? Position.Left : Position.Top,
      sourcePosition: isHorizontal ? Position.Right : Position.Bottom,
      position: {
        x: Number.isFinite(x) ? x : 60 + idx * 260,
        y: Number.isFinite(y) ? y : 80,
      },
    };
  });

  return { nodes: layoutedNodes, edges };
}

