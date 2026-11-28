"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Lightbulb,
  Network,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import {
  GrafoInterativoCanvas,
  type GrafoArestaVisual,
  type GrafoNodoVisual,
} from "@/components/GrafoInterativoCanvas";
import type {
  CategoriaNodoInvestigacao,
  CorFioInvestigacao,
  FichaDados,
  QuadroInvestigacao,
} from "@/types/ficha";

interface AbaInvestigacaoProps {
  ficha: FichaDados;
  subgrupoId: string;
  subgrupoNome: string;
  autenticado: boolean;
  isAdmin: boolean;
  onNotify: (msg: string, tipo?: "erro" | "info" | "sucesso") => void;
}

const COR_CATEGORIA: Record<CategoriaNodoInvestigacao, string> = {
  pista: "#f08b21",
  evidencia: "#eab308",
  suspeito: "#34d399",
  local: "#38bdf8",
  faccao: "#c084fc",
  alvo: "#ef4444",
  hipotese: "#a78bfa",
  pilar: "#fb923c",
};

const LABEL_CATEGORIA: Record<CategoriaNodoInvestigacao, string> = {
  pista: "Pista",
  evidencia: "Evidência / Doc",
  suspeito: "Suspeito / NPC",
  local: "Local",
  faccao: "Facção / Org",
  alvo: "Alvo / Anomalia",
  hipotese: "Hipótese da Célula",
  pilar: "Pilar",
};

const HEX_FIO: Record<CorFioInvestigacao, string> = {
  vermelho: "#ef4444",
  ambar: "#f08b21",
  azul: "#38bdf8",
  verde: "#34d399",
  roxo: "#c084fc",
  cinza: "#71717a",
};

export function AbaInvestigacao({
  ficha,
  subgrupoId,
  subgrupoNome,
  autenticado,
  isAdmin,
  onNotify,
}: AbaInvestigacaoProps) {
  const [quadros, setQuadros] = useState<QuadroInvestigacao[]>([]);
  const [quadroAtivoId, setQuadroAtivoId] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [nodoSelecionadoId, setNodoSelecionadoId] = useState<string | null>(
    null
  );
  const [busca, setBusca] = useState("");
  const [filtroCat, setFiltroCat] = useState<
    CategoriaNodoInvestigacao | "todas"
  >("todas");

  // Formulário para o jogador adicionar Hipótese / Pista da Célula
  const [novoTitulo, setNovoTitulo] = useState("");
  const [novaCategoria, setNovaCategoria] =
    useState<CategoriaNodoInvestigacao>("hipotese");
  const [novaDescricao, setNovaDescricao] = useState("");
  const [salvandoItem, setSalvandoItem] = useState(false);

  const autorCacador =
    ficha.identidade.nome.trim() ||
    ficha.identidade.jogador.trim() ||
    "Caçador";

  const carregarQuadros = useCallback(async () => {
    if (!autenticado) return;
    setCarregando(true);
    try {
      const qs = subgrupoId
        ? `?subgrupoId=${encodeURIComponent(subgrupoId)}`
        : "";
      const res = await fetch(`/api/investigacao${qs}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const lista = Array.isArray(data.quadros) ? data.quadros : [];
      setQuadros(lista);
      setQuadroAtivoId((atual) =>
        atual && lista.some((q: QuadroInvestigacao) => q.id === atual)
          ? atual
          : lista[0]?.id ?? null
      );
    } finally {
      setCarregando(false);
    }
  }, [autenticado, subgrupoId]);

  useEffect(() => {
    carregarQuadros();
  }, [carregarQuadros]);

  const quadroAtivo = useMemo(
    () => quadros.find((q) => q.id === quadroAtivoId) || quadros[0] || null,
    [quadros, quadroAtivoId]
  );

  const podeEditar = Boolean(
    quadroAtivo && (isAdmin || quadroAtivo.permitirEdicaoJogadores)
  );

  const nodosFiltrados = useMemo(() => {
    if (!quadroAtivo) return [];
    return quadroAtivo.nodos.filter((n) => {
      if (filtroCat !== "todas" && n.categoria !== filtroCat) return false;
      if (busca.trim()) {
        const q = busca.toLowerCase();
        if (
          !`${n.titulo} ${n.subtitulo} ${n.descricao}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [quadroAtivo, filtroCat, busca]);

  const idsVisiveis = useMemo(
    () => new Set(nodosFiltrados.map((n) => n.id)),
    [nodosFiltrados]
  );

  const nodosVisuais = useMemo<GrafoNodoVisual[]>(
    () =>
      nodosFiltrados.map((n) => ({
        id: n.id,
        titulo: n.titulo,
        subtitulo: n.subtitulo || n.descricao,
        badge: LABEL_CATEGORIA[n.categoria] || "Pista",
        corHex: COR_CATEGORIA[n.categoria] || "#f08b21",
        x: n.x,
        y: n.y,
        oculto: n.ocultoJogadores,
        statusTexto: n.status !== "confirmado" ? n.status : undefined,
      })),
    [nodosFiltrados]
  );

  const arestasVisuais = useMemo<GrafoArestaVisual[]>(() => {
    if (!quadroAtivo) return [];
    return quadroAtivo.conexoes
      .filter((c) => idsVisiveis.has(c.origemId) && idsVisiveis.has(c.destinoId))
      .map((c) => ({
        id: c.id,
        origemId: c.origemId,
        destinoId: c.destinoId,
        rotulo: c.rotulo,
        corHex: HEX_FIO[c.cor] || "#ef4444",
        tracejado: c.tracejado,
        oculto: c.ocultoJogadores,
      }));
  }, [quadroAtivo, idsVisiveis]);

  const nodoSelecionado = useMemo(
    () => quadroAtivo?.nodos.find((n) => n.id === nodoSelecionadoId) || null,
    [quadroAtivo, nodoSelecionadoId]
  );

  async function executarMutacao(payload: Record<string, unknown>) {
    if (!quadroAtivo) return;
    const res = await fetch("/api/investigacao", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        quadroId: quadroAtivo.id,
        autorNome: autorCacador,
        ...payload,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onNotify(data.error || "Não foi possível atualizar o mural.", "erro");
      return;
    }
    setQuadros((prev) =>
      prev.map((q) => (q.id === data.quadro.id ? data.quadro : q))
    );
  }

  async function adicionarHipoteseJogador() {
    if (!novoTitulo.trim()) return;
    setSalvandoItem(true);
    try {
      await executarMutacao({
        acao: "adicionar_nodo",
        titulo: novoTitulo.trim(),
        categoria: novaCategoria,
        status: novaCategoria === "hipotese" ? "hipotese" : "confirmado",
        subtitulo: `Anotado por ${autorCacador}`,
        descricao: novaDescricao.trim(),
      });
      setNovoTitulo("");
      setNovaDescricao("");
      onNotify("Cartão fixado no mural da célula!", "sucesso");
    } finally {
      setSalvandoItem(false);
    }
  }

  if (!autenticado) {
    return (
      <section className="rounded-xl border border-zinc-800/90 bg-[#141416] p-6 text-center space-y-2">
        <Network className="mx-auto h-8 w-8 text-[#f08b21]" />
        <h2 className="font-display text-xl font-bold uppercase text-zinc-100">
          Mural de Investigação Online
        </h2>
        <p className="text-sm text-zinc-400">
          Entre na sua conta para sincronizar o grafo de pistas compartilhado pelo Mestre com a sua célula.
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      {/* BARRA SUPERIOR DO MURAL NA FICHA */}
      <div className="rounded-xl border border-zinc-800/90 bg-[#141416] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Network className="h-4 w-4 text-[#f08b21]" />
              <span className="text-[11px] font-bold uppercase tracking-widest text-[#f08b21]">
                Quadro de Pistas · {subgrupoNome || "Crônica"}
              </span>
            </div>
            <h2 className="mt-0.5 font-display text-2xl font-bold uppercase tracking-wide text-zinc-100">
              {quadroAtivo ? quadroAtivo.titulo : "Investigação da Célula"}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {quadros.length > 1 && (
              <select
                value={quadroAtivo?.id || ""}
                onChange={(e) => {
                  setQuadroAtivoId(e.target.value);
                  setNodoSelecionadoId(null);
                }}
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-zinc-100"
              >
                {quadros.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.titulo}
                  </option>
                ))}
              </select>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-zinc-500" />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar pista..."
                className="w-40 rounded-lg border border-zinc-800 bg-zinc-950 py-1.5 pr-2.5 pl-8 text-xs text-zinc-100 focus:border-[#f08b21] focus:outline-none"
              />
            </div>

            <select
              value={filtroCat}
              onChange={(e) =>
                setFiltroCat(
                  e.target.value as CategoriaNodoInvestigacao | "todas"
                )
              }
              className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-300"
            >
              <option value="todas">Todas as Categorias</option>
              <option value="pista">Pistas</option>
              <option value="evidencia">Evidências</option>
              <option value="suspeito">Suspeitos / NPCs</option>
              <option value="local">Locais</option>
              <option value="alvo">Alvos / Anomalias</option>
              <option value="hipotese">Hipóteses da Célula</option>
            </select>

            <button
              type="button"
              onClick={carregarQuadros}
              disabled={carregando}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:border-[#f08b21] cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  carregando ? "animate-spin text-[#f08b21]" : "text-[#f08b21]"
                }`}
              />
              Sincronizar
            </button>
          </div>
        </div>

        {quadroAtivo?.descricao && (
          <p className="text-xs text-zinc-400">{quadroAtivo.descricao}</p>
        )}
      </div>

      {quadroAtivo ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <GrafoInterativoCanvas
              nodos={nodosVisuais}
              arestas={arestasVisuais}
              selecionadoId={nodoSelecionadoId}
              onSelecionarNodo={setNodoSelecionadoId}
              somenteLeitura={!podeEditar}
              onMoverNodo={(nodoId, x, y) => {
                executarMutacao({ acao: "mover_nodo", nodoId, x, y });
              }}
              onAplicarLayoutFisica={(posicoes) => {
                executarMutacao({ acao: "aplicar_layout", posicoes });
              }}
              onCriarConexaoVisual={(origemId, destinoId) => {
                const rotulo =
                  window.prompt(
                    "Qual é a conexão/teoria entre estas pistas?",
                    "Possível ligação"
                  ) || "Possível ligação";
                executarMutacao({
                  acao: "adicionar_conexao",
                  origemId,
                  destinoId,
                  rotulo,
                  cor: "vermelho",
                });
              }}
              mensagemVazia="O Mestre ainda não revelou pistas neste mural."
            />
          </div>

          <div className="lg:col-span-4 space-y-4">
            {/* DETALHES DA PISTA CLICADA */}
            {nodoSelecionado ? (
              <div className="rounded-xl border border-zinc-800/90 bg-[#141416] p-4 space-y-3">
                <div className="flex items-start justify-between gap-2 border-b border-zinc-800 pb-2.5">
                  <div>
                    <span
                      className="rounded px-2 py-0.5 text-[10px] font-bold uppercase"
                      style={{
                        backgroundColor: `${COR_CATEGORIA[nodoSelecionado.categoria]}22`,
                        color: COR_CATEGORIA[nodoSelecionado.categoria],
                      }}
                    >
                      {LABEL_CATEGORIA[nodoSelecionado.categoria]}
                    </span>
                    <h3 className="mt-1.5 font-display text-xl font-bold uppercase text-zinc-100">
                      {nodoSelecionado.titulo}
                    </h3>
                    {nodoSelecionado.subtitulo && (
                      <p className="text-xs text-zinc-400">
                        {nodoSelecionado.subtitulo}
                      </p>
                    )}
                  </div>
                  {(isAdmin || nodoSelecionado.criadoPor !== "Mestre") && (
                    <button
                      type="button"
                      onClick={() => {
                        executarMutacao({
                          acao: "remover_nodo",
                          nodoId: nodoSelecionado.id,
                        });
                        setNodoSelecionadoId(null);
                      }}
                      className="rounded p-1 text-zinc-500 hover:text-red-400 cursor-pointer"
                      title="Remover anotação da célula"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <p className="whitespace-pre-wrap text-sm text-zinc-200 leading-relaxed">
                  {nodoSelecionado.descricao || "Sem detalhes extras."}
                </p>

                {/* Conexões deste item */}
                <div className="border-t border-zinc-800 pt-2.5 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase text-zinc-500">
                    Fios Conectados
                  </span>
                  {quadroAtivo.conexoes
                    .filter(
                      (c) =>
                        c.origemId === nodoSelecionado.id ||
                        c.destinoId === nodoSelecionado.id
                    )
                    .map((c) => {
                      const outroId =
                        c.origemId === nodoSelecionado.id
                          ? c.destinoId
                          : c.origemId;
                      const outro = quadroAtivo.nodos.find(
                        (n) => n.id === outroId
                      );
                      return (
                        <div
                          key={c.id}
                          className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => setNodoSelecionadoId(outroId)}
                            className="text-left text-zinc-300 hover:text-[#f08b21] cursor-pointer"
                          >
                            <strong className="text-[#f08b21]">
                              {c.rotulo}
                            </strong>{" "}
                            ↔ {outro?.titulo || "Pista"}
                          </button>
                          {(isAdmin || c.criadoPor !== "Mestre") && (
                            <button
                              type="button"
                              onClick={() =>
                                executarMutacao({
                                  acao: "remover_conexao",
                                  conexaoId: c.id,
                                })
                              }
                              className="text-zinc-500 hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-zinc-800/90 bg-[#141416] p-4 text-xs text-zinc-400">
                Clique em qualquer cartão no grafo para ler os detalhes da pista, ou use o botão{" "}
                <strong className="text-red-300">Puxar Fio</strong> no canto superior do grafo para conectar duas pistas!
              </div>
            )}

            {/* ADICIONAR HIPÓTESE / DESCOBERTA PELA FICHA */}
            {podeEditar && (
              <div className="rounded-xl border border-zinc-800/90 bg-[#141416] p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#f08b21]">
                  <Lightbulb className="h-4 w-4" />
                  Nova Hipótese / Nota da Célula
                </div>

                <select
                  value={novaCategoria}
                  onChange={(e) =>
                    setNovaCategoria(
                      e.target.value as CategoriaNodoInvestigacao
                    )
                  }
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-200"
                >
                  <option value="hipotese">Hipótese / Teoria da Célula</option>
                  <option value="pista">Pista Encontrada</option>
                  <option value="suspeito">Suspeito / Contato</option>
                  <option value="local">Local Investigado</option>
                </select>

                <input
                  value={novoTitulo}
                  onChange={(e) => setNovoTitulo(e.target.value)}
                  placeholder="Título da hipótese ou pista..."
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-[#f08b21] focus:outline-none"
                />

                <textarea
                  rows={3}
                  value={novaDescricao}
                  onChange={(e) => setNovaDescricao(e.target.value)}
                  placeholder="O que sabemos ou suspeitamos até agora?"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-[#f08b21] focus:outline-none"
                />

                <button
                  type="button"
                  disabled={salvandoItem}
                  onClick={adicionarHipoteseJogador}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#f08b21] px-4 py-2 text-xs font-bold uppercase tracking-wider text-zinc-950 hover:bg-[#ff9c33] disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {salvandoItem ? "Fixando..." : "Fixar no Mural da Célula"}
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-zinc-800/90 bg-[#141416] p-8 text-center space-y-2">
          <Network className="mx-auto h-8 w-8 text-zinc-600" />
          <p className="text-sm text-zinc-400">
            Nenhum quadro de investigação ativo foi publicado pelo Mestre para sua célula ainda.
          </p>
          {ficha.cacada.pistas && (
            <div className="mx-auto mt-4 max-w-lg rounded-lg border border-zinc-800 bg-zinc-950 p-4 text-left text-xs text-zinc-300">
              <strong className="block uppercase text-[#f08b21] mb-1">
                Pistas Anotadas na Sua Ficha ({ficha.cacada.presa || "Caçada"}):
              </strong>
              <div className="whitespace-pre-wrap">{ficha.cacada.pistas}</div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
