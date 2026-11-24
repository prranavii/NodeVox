"""
diagram_state.py - In-memory session graph manager and SLM tool definitions.
Provides typed graph mutation operations and JSON schema definitions for Ollama function calling.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


def _sanitize_id(identifier: str) -> str:
    """Normalize node identifiers to clean snake_case/kebab-case strings."""
    cleaned = re.sub(r"[^\w\-_]", "_", identifier.strip().lower())
    return cleaned or "node"


class NodeData(BaseModel):
    id: str
    label: str
    category: str = "service"
    metadata: Dict[str, Any] = Field(default_factory=dict)


class EdgeData(BaseModel):
    id: str
    source: str
    target: str
    label: str = ""


class DiagramState:
    """Manages an in-memory directed graph of architecture/system components."""

    VALID_CATEGORIES = {
        "service",
        "api",
        "database",
        "cache",
        "queue",
        "client",
        "cloud",
        "gateway",
        "auth",
        "worker",
        "storage",
    }

    def __init__(self) -> None:
        self.nodes: Dict[str, NodeData] = {}
        self.edges: Dict[str, EdgeData] = {}

    def _normalize_category(self, category: str) -> str:
        cat = category.strip().lower()
        if cat in self.VALID_CATEGORIES:
            return cat
        # Fuzzy category mapping
        if any(term in cat for term in ["db", "sql", "postgres", "mongo", "data"]):
            return "database"
        if any(term in cat for term in ["cache", "redis", "memcache"]):
            return "cache"
        if any(term in cat for term in ["queue", "kafka", "rabbit", "pubsub", "topic"]):
            return "queue"
        if any(term in cat for term in ["ui", "frontend", "web", "mobile", "user", "browser", "app"]):
            return "client"
        if any(term in cat for term in ["gate", "proxy", "ingress", "load_balancer", "alb"]):
            return "gateway"
        if any(term in cat for term in ["auth", "jwt", "oauth", "cognito", "security"]):
            return "auth"
        if any(term in cat for term in ["s3", "bucket", "blob", "file"]):
            return "storage"
        return "service"

    def add_or_update_node(self, node_id: str, label: str, category: str = "service") -> str:
        """
        Add or update a node in the diagram.
        
        Args:
            node_id: Unique identifier for the node (e.g. 'auth_service', 'postgres_db').
            label: Human-readable display name (e.g. 'Auth Service', 'PostgreSQL').
            category: Component type: service, api, database, cache, queue, client, gateway, auth, storage.
        """
        clean_id = _sanitize_id(node_id)
        norm_cat = self._normalize_category(category)
        clean_label = label.strip() or clean_id.replace("_", " ").title()

        if clean_id in self.nodes:
            existing = self.nodes[clean_id]
            existing.label = clean_label
            existing.category = norm_cat
            return f"Updated existing node '{clean_id}' with label '{clean_label}' and category '{norm_cat}'."

        self.nodes[clean_id] = NodeData(id=clean_id, label=clean_label, category=norm_cat)
        return f"Added new node '{clean_id}' ('{clean_label}', category: '{norm_cat}')."

    def connect_nodes(self, source_id: str, target_id: str, label: str = "") -> str:
        """
        Connect two nodes with a directed edge. Missing endpoint nodes are automatically created.
        
        Args:
            source_id: Identifier of the origin/source node.
            target_id: Identifier of the destination/target node.
            label: Optional description of the connection or data flow (e.g. 'gRPC', 'queries', 'publishes').
        """
        clean_src = _sanitize_id(source_id)
        clean_dst = _sanitize_id(target_id)
        edge_label = label.strip()

        auto_created = []
        if clean_src not in self.nodes:
            self.nodes[clean_src] = NodeData(
                id=clean_src,
                label=clean_src.replace("_", " ").title(),
                category="service"
            )
            auto_created.append(f"source '{clean_src}'")

        if clean_dst not in self.nodes:
            self.nodes[clean_dst] = NodeData(
                id=clean_dst,
                label=clean_dst.replace("_", " ").title(),
                category="service"
            )
            auto_created.append(f"target '{clean_dst}'")

        edge_id = f"{clean_src}->{clean_dst}"
        self.edges[edge_id] = EdgeData(
            id=edge_id,
            source=clean_src,
            target=clean_dst,
            label=edge_label
        )

        created_notice = f" (auto-created missing: {', '.join(auto_created)})" if auto_created else ""
        label_notice = f" with label '{edge_label}'" if edge_label else ""
        return f"Connected '{clean_src}' -> '{clean_dst}'{label_notice}{created_notice}."

    def remove_node(self, node_id: str) -> str:
        """
        Remove a node and any connected edges from the diagram.
        
        Args:
            node_id: Identifier of the node to delete.
        """
        clean_id = _sanitize_id(node_id)
        if clean_id not in self.nodes:
            return f"Node '{clean_id}' does not exist in the diagram."

        del self.nodes[clean_id]

        # Prune associated edges
        removed_edges = []
        for edge_id, edge in list(self.edges.items()):
            if edge.source == clean_id or edge.target == clean_id:
                removed_edges.append(edge_id)
                del self.edges[edge_id]

        edge_info = f" along with {len(removed_edges)} connected edges" if removed_edges else ""
        return f"Removed node '{clean_id}'{edge_info}."

    def reset_diagram(self) -> str:
        """Reset the diagram, removing all nodes and edges."""
        count_nodes = len(self.nodes)
        count_edges = len(self.edges)
        self.nodes.clear()
        self.edges.clear()
        return f"Diagram cleared (removed {count_nodes} nodes and {count_edges} edges)."

    def to_dict(self) -> Dict[str, Any]:
        """Serialize diagram state into a frontend-friendly format for React Flow."""
        return {
            "nodes": [
                {
                    "id": n.id,
                    "data": {
                        "label": n.label,
                        "category": n.category,
                        "metadata": n.metadata
                    }
                }
                for n in self.nodes.values()
            ],
            "edges": [
                {
                    "id": e.id,
                    "source": e.source,
                    "target": e.target,
                    "label": e.label
                }
                for e in self.edges.values()
            ]
        }

    def load_from_dict(self, data: Dict[str, Any]) -> None:
        """Loads nodes and edges from a serialized dictionary or React Flow state."""
        self.nodes.clear()
        self.edges.clear()
        if not isinstance(data, dict):
            return

        raw_nodes = data.get("nodes", []) if isinstance(data.get("nodes"), list) else []
        raw_edges = data.get("edges", []) if isinstance(data.get("edges"), list) else []

        for n in raw_nodes:
            if isinstance(n, dict):
                nid = str(n.get("id") or "").strip()
                if not nid:
                    continue
                data_dict = n.get("data") if isinstance(n.get("data"), dict) else {}
                label = str(data_dict.get("label") or n.get("label") or nid).strip()
                cat = str(data_dict.get("category") or n.get("category") or "service").strip()
                meta = data_dict.get("metadata") if isinstance(data_dict.get("metadata"), dict) else {}
                self.nodes[nid] = NodeData(id=nid, label=label, category=self._normalize_category(cat), metadata=meta)

        for e in raw_edges:
            if isinstance(e, dict):
                src = str(e.get("source") or "").strip()
                dst = str(e.get("target") or "").strip()
                lbl = str(e.get("label") or "").strip()
                eid = str(e.get("id") or f"{src}->{dst}").strip()
                if src and dst:
                    self.edges[eid] = EdgeData(id=eid, source=src, target=dst, label=lbl)


# Ollama Native Tool / Function Definitions
OLLAMA_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "add_or_update_node",
            "description": "Add a new component/node or update an existing node in the architecture diagram.",
            "parameters": {
                "type": "object",
                "properties": {
                    "node_id": {
                        "type": "string",
                        "description": "Unique identifier in snake_case (e.g., 'user_client', 'auth_service', 'postgres_db')."
                    },
                    "label": {
                        "type": "string",
                        "description": "Display label for the component (e.g., 'User Web App', 'Auth Service', 'PostgreSQL')."
                    },
                    "category": {
                        "type": "string",
                        "enum": [
                            "service",
                            "api",
                            "database",
                            "cache",
                            "queue",
                            "client",
                            "cloud",
                            "gateway",
                            "auth",
                            "worker",
                            "storage"
                        ],
                        "description": "Functional category of the component."
                    }
                },
                "required": ["node_id", "label"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "connect_nodes",
            "description": "Create a directional connection/edge from a source node to a target node. Creates endpoint nodes automatically if they do not exist.",
            "parameters": {
                "type": "object",
                "properties": {
                    "source_id": {
                        "type": "string",
                        "description": "Identifier of the source node."
                    },
                    "target_id": {
                        "type": "string",
                        "description": "Identifier of the target node."
                    },
                    "label": {
                        "type": "string",
                        "description": "Optional label describing the interaction or protocol (e.g. 'HTTPS/REST', 'gRPC', 'async events', 'reads/writes')."
                    }
                },
                "required": ["source_id", "target_id"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "remove_node",
            "description": "Remove a component and all its connected edges from the architecture diagram.",
            "parameters": {
                "type": "object",
                "properties": {
                    "node_id": {
                        "type": "string",
                        "description": "Identifier of the node to remove."
                    }
                },
                "required": ["node_id"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "reset_diagram",
            "description": "Clear all components and connections from the diagram to start fresh.",
            "parameters": {
                "type": "object",
                "properties": {}
            }
        }
    }
]
