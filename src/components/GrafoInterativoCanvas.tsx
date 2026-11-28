"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Crosshair,
  GitBranchPlus,
  Lock,
  Maximize2,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

export interface GrafoNodoVisual {
  id: string;
  titulo: string;
  subtitulo?: string;
  badge: string;
  corHex: string;
  x: number;
  y: number;
  oculto?: boolean;
  destaque?: boolean;
  statusTexto?: string;
}

export interface GrafoArestaVisual {
  id: string;
  origemId: string;
  destinoId: string;
  rotulo: string;
  corHex: string;
  tracejado?: boolean;
  oculto?: boolean;
}

interface GrafoInterativoProps {
  nodos: GrafoNodoVisual[];
  arestas: GrafoArestaVisual[];
  selecionadoId: string | null;
  onSelecionarNodo: (id: string | null) => void;
  somenteLeitura?: boolean;
  onMoverNodo?: (id: string, x: number, y: number) => void;
  onAplicarLayoutFisica?: (
    posicoes: Record<string, { x: number; y: number }>
  ) => void;
  onCriarConexaoVisual?: (origemId: string, destinoId: string) => void;
  alturaClass?: string;
  mensagemVazia?: string;
}

export function calcularLayoutForceDirected(
  nodos: GrafoNodoVisual[],
  arestas: GrafoArestaVisual[]
): Record<string, { x: number; y: number }> {
  const n = nodos.length;
  const resultado: Record<string, { x: number; y: number }> = {};
  if (n === 0) return resultado;

  const pos = nodos.map((nodo, i) => {
    const ang = (i / Math.max(n, 1)) * Math.PI * 2;
    const raio = 180 + (i % 3) * 75;
    return {
      id: nodo.id,
      x:
        Number.isFinite(nodo.x) && (nodo.x !== 0 || nodo.y !== 0)
          ? nodo.x
          : Math.cos(ang) * raio,
      y:
        Number.isFinite(nodo.y) && (nodo.x !== 0 || nodo.y !== 0)
          ? nodo.y
          : Math.sin(ang) * raio,
      vx: 0,
      vy: 0,
    };
  });

  const idxPorId = new Map<string, number>();
  pos.forEach((p, idx) => idxPorId.set(p.id, idx));

  const iteracoes = 140;
  const repulsao = 58000;
  const distIdeal = 230;
  const kMola = 0.045;
  const gravidade = 0.012;

  for (let step = 0; step < iteracoes; step++) {
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = pos[i].x - pos[j].x;
        let dy = pos[i].y - pos[j].y;
        const distSq = dx * dx + dy * dy + 1;
        const dist = Math.sqrt(distSq);
        if (dist < 1) {
          dx = (Math.random() - 0.5) * 2;
          dy = (Math.random() - 0.5) * 2;
        }
        const forca = repulsao / distSq;
        const fx = (dx / dist) * forca;
        const fy = (dy / dist) * forca;
        pos[i].vx += fx;
        pos[i].vy += fy;
        pos[j].vx -= fx;
        pos[j].vy -= fy;
      }
    }

    for (const ar of arestas) {
      const ia = idxPorId.get(ar.origemId);
      const ib = idxPorId.get(ar.destinoId);
      if (ia === undefined || ib === undefined || ia === ib) continue;
      const dx = pos[ib].x - pos[ia].x;
      const dy = pos[ib].y - pos[ia].y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const desloc = dist - distIdeal;
      const fx = (dx / dist) * desloc * kMola;
      const fy = (dy / dist) * desloc * kMola;
      pos[ia].vx += fx;
      pos[ia].vy += fy;
      pos[ib].vx -= fx;
      pos[ib].vy -= fy;
    }

    const resfriamento = 1 - step / (iteracoes * 1.15);
    for (let i = 0; i < n; i++) {
      pos[i].vx = (pos[i].vx - pos[i].x * gravidade) * 0.72 * resfriamento;
      pos[i].vy = (pos[i].vy - pos[i].y * gravidade) * 0.72 * resfriamento;
      pos[i].x += Math.max(-45, Math.min(45, pos[i].vx));
      pos[i].y += Math.max(-45, Math.min(45, pos[i].vy));
    }
  }

  for (const p of pos) {
    resultado[p.id] = {
      x: Math.round(p.x),
      y: Math.round(p.y),
    };
  }
  return resultado;
}

export function GrafoInterativoCanvas({
  nodos,
  arestas,
  selecionadoId,
  onSelecionarNodo,
  somenteLeitura = false,
  onMoverNodo,
  onAplicarLayoutFisica,
  onCriarConexaoVisual,
  alturaClass = "h-[520px]",
  mensagemVazia = "Nenhuma pista disponível neste quadro ainda.",
}: GrafoInterativoProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(0.92);
  const [posicoesLocais, setPosicoesLocais] = useState<
    Record<string, { x: number; y: number }>
  >({});

  const [arrastandoCamera, setArrastandoCamera] = useState<{
    startX: number;
    startY: number;
    panInicialX: number;
    panInicialY: number;
  } | null>(null);

  const [arrastandoNodo, setArrastandoNodo] = useState<{
    id: string;
    startClientX: number;
    startClientY: number;
    nodoInicialX: number;
    nodoInicialY: number;
    moveu: boolean;
  } | null>(null);

  const [modoConectar, setModoConectar] = useState(false);
  const [origemConexaoId, setOrigemConexaoId] = useState<string | null>(null);
  const [cursorMundo, setCursorMundo] = useState<{ x: number; y: number } | null>(
    null
  );

  useEffect(() => {
    if (nodos.length === 0) {
      setPosicoesLocais({});
      return;
    }
    const todosZero =
      nodos.length > 1 && nodos.every((n) => n.x === 0 && n.y === 0);
    if (todosZero) {
      setPosicoesLocais(calcularLayoutForceDirected(nodos, arestas));
      return;
    }
    const mapa: Record<string, { x: number; y: number }> = {};
    for (const n of nodos) {
      mapa[n.id] = { x: n.x, y: n.y };
    }
    setPosicoesLocais(mapa);
  }, [nodos, arestas]);

  const vizinhosSelecionado = useMemo(() => {
    const set = new Set<string>();
    if (!selecionadoId) return set;
    set.add(selecionadoId);
    for (const a of arestas) {
      if (a.origemId === selecionadoId) set.add(a.destinoId);
      if (a.destinoId === selecionadoId) set.add(a.origemId);
    }
    return set;
  }, [selecionadoId, arestas]);

  function clientParaMundo(clientX: number, clientY: number) {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    return {
      x: (clientX - rect.left - cx - pan.x) / zoom,
      y: (clientY - rect.top - cy - pan.y) / zoom,
    };
  }

  function handleWheel(e: React.WheelEvent) {
    e.preventDefault();
    const fator = e.deltaY < 0 ? 1.1 : 0.9;
    setZoom((z) =>
      Math.max(0.35, Math.min(2.4, Number((z * fator).toFixed(3))))
    );
  }

  function iniciarPanFundo(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest("[data-nodo-card='true']")) return;
    setArrastandoCamera({
      startX: e.clientX,
      startY: e.clientY,
      panInicialX: pan.x,
      panInicialY: pan.y,
    });
  }

  function moverPonteiro(e: React.PointerEvent) {
    if (modoConectar && origemConexaoId) {
      setCursorMundo(clientParaMundo(e.clientX, e.clientY));
    }

    if (arrastandoNodo) {
      const dx = (e.clientX - arrastandoNodo.startClientX) / zoom;
      const dy = (e.clientY - arrastandoNodo.startClientY) / zoom;
      const moveuSignificativo = Math.abs(dx) > 3 || Math.abs(dy) > 3;
      const nx = Math.round(arrastandoNodo.nodoInicialX + dx);
      const ny = Math.round(arrastandoNodo.nodoInicialY + dy);

      setPosicoesLocais((prev) => ({
        ...prev,
        [arrastandoNodo.id]: { x: nx, y: ny },
      }));
      if (moveuSignificativo && !arrastandoNodo.moveu) {
        setArrastandoNodo({ ...arrastandoNodo, moveu: true });
      }
      return;
    }

    if (arrastandoCamera) {
      const dx = e.clientX - arrastandoCamera.startX;
      const dy = e.clientY - arrastandoCamera.startY;
      setPan({
        x: arrastandoCamera.panInicialX + dx,
        y: arrastandoCamera.panInicialY + dy,
      });
    }
  }

  function finalizarPonteiro() {
    if (arrastandoNodo) {
      const posFinal = posicoesLocais[arrastandoNodo.id];
      if (arrastandoNodo.moveu && posFinal && onMoverNodo && !somenteLeitura) {
        onMoverNodo(arrastandoNodo.id, posFinal.x, posFinal.y);
      }
      setArrastandoNodo(null);
    }
    if (arrastandoCamera) {
      setArrastandoCamera(null);
    }
  }

  function centralizarVisao() {
    if (nodos.length === 0) {
      setPan({ x: 0, y: 0 });
      setZoom(1);
      return;
    }
    const xs = nodos.map((n) => posicoesLocais[n.id]?.x ?? n.x);
    const ys = nodos.map((n) => posicoesLocais[n.id]?.y ?? n.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    const rect = containerRef.current?.getBoundingClientRect();
    const w = rect?.width || 800;
    const h = rect?.height || 500;
    const spanX = Math.max(maxX - minX + 340, 400);
    const spanY = Math.max(maxY - minY + 260, 320);
    const novoZoom = Math.max(
      0.42,
      Math.min(1.15, Math.min(w / spanX, h / spanY))
    );

    setZoom(Number(novoZoom.toFixed(2)));
    setPan({ x: -midX * novoZoom, y: -midY * novoZoom });
  }

  function rodarAutoLayout() {
    const base = nodos.map((n) => ({
      ...n,
      x: (Math.random() - 0.5) * 320,
      y: (Math.random() - 0.5) * 260,
    }));
    const novoMapa = calcularLayoutForceDirected(base, arestas);
    setPosicoesLocais(novoMapa);
    setPan({ x: 0, y: 0 });
    setZoom(0.9);
    onAplicarLayoutFisica?.(novoMapa);
  }

  function clicarNodo(e: React.MouseEvent, nodo: GrafoNodoVisual) {
    e.stopPropagation();
    if (modoConectar && onCriarConexaoVisual && !somenteLeitura) {
      if (!origemConexaoId) {
        setOrigemConexaoId(nodo.id);
        const pos = posicoesLocais[nodo.id] || { x: nodo.x, y: nodo.y };
        setCursorMundo(pos);
      } else if (origemConexaoId !== nodo.id) {
        onCriarConexaoVisual(origemConexaoId, nodo.id);
        setOrigemConexaoId(null);
        setCursorMundo(null);
        setModoConectar(false);
      } else {
        setOrigemConexaoId(null);
      }
      return;
    }
    onSelecionarNodo(nodo.id === selecionadoId ? null : nodo.id);
  }

  const origemTempPos = origemConexaoId
    ? posicoesLocais[origemConexaoId]
    : null;

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onPointerDown={iniciarPanFundo}
      onPointerMove={moverPonteiro}
      onPointerUp={finalizarPonteiro}
      onPointerLeave={finalizarPonteiro}
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest("[data-nodo-card='true']")) {
          if (modoConectar) {
            setOrigemConexaoId(null);
            setCursorMundo(null);
          } else {
            onSelecionarNodo(null);
          }
        }
      }}
      className={`relative w-full ${alturaClass} overflow-hidden rounded-xl border border-zinc-800/90 bg-[#09090b] select-none touch-none ${
        arrastandoCamera ? "cursor-grabbing" : "cursor-grab"
      }`}
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-30"
        style={{
          backgroundImage:
            "radial-gradient(circle, #3f3f46 1px, transparent 1px)",
          backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
          backgroundPosition: `calc(50% + ${pan.x}px) calc(50% + ${pan.y}px)`,
        }}
      />

      <div
        data-nodo-card="true"
        onClick={(e) => e.stopPropagation()}
        className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-800/90 bg-[#141416]/95 p-1.5 shadow-xl backdrop-blur-md"
      >
        <button
          type="button"
          onClick={() =>
            setZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))
          }
          className="rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer"
          title="Aproximar Zoom"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <span className="px-1 text-[11px] font-bold text-zinc-400">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() =>
            setZoom((z) => Math.max(0.35, Number((z - 0.15).toFixed(2))))
          }
          className="rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer"
          title="Afastar Zoom"
        >
          <ZoomOut className="h-4 w-4" />
        </button>

        <div className="h-4 w-px bg-zinc-800" />

        <button
          type="button"
          onClick={centralizarVisao}
          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer"
        >
          <Maximize2 className="h-3.5 w-3.5 text-[#f08b21]" />
          Enquadrar
        </button>

        {!somenteLeitura && (
          <button
            type="button"
            onClick={rodarAutoLayout}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#f08b21]" />
            Auto-Grafo
          </button>
        )}

        {!somenteLeitura && onCriarConexaoVisual && (
          <button
            type="button"
            onClick={() => {
              setModoConectar((v) => !v);
              setOrigemConexaoId(null);
              setCursorMundo(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition cursor-pointer ${
              modoConectar
                ? "bg-red-500 text-white shadow"
                : "border border-red-500/40 bg-red-950/40 text-red-300 hover:border-red-400"
            }`}
          >
            <GitBranchPlus className="h-3.5 w-3.5" />
            {modoConectar
              ? origemConexaoId
                ? "Clique no Destino..."
                : "Clique na Origem..."
              : "Puxar Fio"}
          </button>
        )}
      </div>

      {nodos.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
          <Crosshair className="h-9 w-9 text-zinc-700" />
          <p className="mt-2 text-sm text-zinc-500">{mensagemVazia}</p>
        </div>
      )}

      <div
        className="absolute top-1/2 left-1/2 origin-center"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
        }}
      >
        <svg
          width="6000"
          height="6000"
          viewBox="-3000 -3000 6000 6000"
          className="pointer-events-none absolute -top-[3000px] -left-[3000px] overflow-visible"
        >
          {arestas.map((ar) => {
            const p1 = posicoesLocais[ar.origemId];
            const p2 = posicoesLocais[ar.destinoId];
            if (!p1 || !p2) return null;

            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const mx = (p1.x + p2.x) / 2;
            const my = (p1.y + p2.y) / 2;
            const cx = mx - dy * 0.08;
            const cy = my + dx * 0.08;

            const relevante =
              !selecionadoId ||
              ar.origemId === selecionadoId ||
              ar.destinoId === selecionadoId;

            return (
              <g key={ar.id} opacity={relevante ? 0.95 : 0.22}>
                <path
                  d={`M ${p1.x} ${p1.y} Q ${cx} ${cy} ${p2.x} ${p2.y}`}
                  fill="none"
                  stroke={ar.corHex}
                  strokeWidth={
                    selecionadoId &&
                    (ar.origemId === selecionadoId ||
                      ar.destinoId === selecionadoId)
                      ? 3
                      : 2
                  }
                  strokeDasharray={
                    ar.tracejado || ar.oculto ? "6 5" : undefined
                  }
                />
                <circle cx={p1.x} cy={p1.y} r={4} fill={ar.corHex} />
                <circle cx={p2.x} cy={p2.y} r={4} fill={ar.corHex} />

                {ar.rotulo && (
                  <g transform={`translate(${cx}, ${cy})`}>
                    <rect
                      x={-Math.min(ar.rotulo.length * 3.6 + 10, 95)}
                      y={-10}
                      width={Math.min(ar.rotulo.length * 7.2 + 20, 190)}
                      height={20}
                      rx={6}
                      fill="#09090b"
                      stroke={ar.corHex}
                      strokeOpacity={0.5}
                      strokeWidth={1}
                    />
                    <text
                      x={0}
                      y={3.5}
                      textAnchor="middle"
                      fill="#e4e4e7"
                      fontSize="10.5"
                      fontWeight="600"
                    >
                      {ar.rotulo.length > 26
                        ? `${ar.rotulo.slice(0, 24)}…`
                        : ar.rotulo}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {modoConectar && origemTempPos && cursorMundo && (
            <line
              x1={origemTempPos.x}
              y1={origemTempPos.y}
              x2={cursorMundo.x}
              y2={cursorMundo.y}
              stroke="#ef4444"
              strokeWidth={2.5}
              strokeDasharray="6 4"
            />
          )}
        </svg>

        {nodos.map((nodo) => {
          const pos = posicoesLocais[nodo.id] || { x: nodo.x, y: nodo.y };
          const ativo = selecionadoId === nodo.id;
          const origemAtiva = origemConexaoId === nodo.id;
          const esmaecido =
            Boolean(selecionadoId) && !vizinhosSelecionado.has(nodo.id);

          return (
            <div
              key={nodo.id}
              data-nodo-card="true"
              onPointerDown={(e) => {
                e.stopPropagation();
                if (modoConectar || somenteLeitura) return;
                setArrastandoNodo({
                  id: nodo.id,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  nodoInicialX: pos.x,
                  nodoInicialY: pos.y,
                  moveu: false,
                });
              }}
              onClick={(e) => clicarNodo(e, nodo)}
              style={{
                transform: `translate(${pos.x - 96}px, ${pos.y - 44}px)`,
                borderColor: ativo || origemAtiva ? nodo.corHex : undefined,
              }}
              className={`absolute top-0 left-0 w-48 rounded-xl border bg-[#141416]/95 p-3 shadow-2xl transition-opacity ${
                ativo || origemAtiva
                  ? "z-20 ring-2 ring-[#f08b21]/50"
                  : "z-10 border-zinc-800 hover:border-zinc-600"
              } ${esmaecido ? "opacity-30" : "opacity-100"} ${
                somenteLeitura
                  ? "cursor-pointer"
                  : "cursor-grab active:cursor-grabbing"
              }`}
            >
              <div
                className="mx-auto -mt-4 mb-2 h-2.5 w-2.5 rounded-full border border-zinc-950 shadow"
                style={{ backgroundColor: nodo.corHex }}
              />

              <div className="flex items-center justify-between gap-1">
                <span
                  className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider"
                  style={{
                    backgroundColor: `${nodo.corHex}22`,
                    color: nodo.corHex,
                  }}
                >
                  {nodo.badge}
                </span>
                <div className="flex items-center gap-1">
                  {nodo.statusTexto && (
                    <span className="text-[9px] font-semibold uppercase text-zinc-400">
                      {nodo.statusTexto}
                    </span>
                  )}
                  {nodo.oculto && <Lock className="h-3 w-3 text-amber-400" />}
                </div>
              </div>

              <h4 className="mt-1.5 line-clamp-2 font-display text-base leading-tight font-bold uppercase tracking-wide text-zinc-100">
                {nodo.titulo}
              </h4>

              {nodo.subtitulo && (
                <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-zinc-400">
                  {nodo.subtitulo}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
