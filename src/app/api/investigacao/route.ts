import { randomUUID } from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { masterQuadrosInvestigacao } from "@/db/schema";
import { obterUsuarioSessao } from "@/lib/auth";
import type {
  ConexaoInvestigacao,
  NodoInvestigacao,
  QuadroInvestigacao,
} from "@/types/ficha";

let tabelaVerificada = false;

async function garantirTabelaInvestigacao() {
  if (tabelaVerificada) return;
  const db = getDb();
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS master_quadros_investigacao (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      campanha_id uuid,
      subgrupo_id uuid REFERENCES cronica_subgrupos(id) ON DELETE SET NULL,
      subgrupo_nome text NOT NULL DEFAULT '',
      titulo text NOT NULL,
      descricao text NOT NULL DEFAULT '',
      visivel_jogadores boolean NOT NULL DEFAULT true,
      permitir_edicao_jogadores boolean NOT NULL DEFAULT true,
      nodos jsonb NOT NULL DEFAULT '[]'::jsonb,
      conexoes jsonb NOT NULL DEFAULT '[]'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  tabelaVerificada = true;
}

function sanitizarQuadroParaJogador(
  row: typeof masterQuadrosInvestigacao.$inferSelect,
  isAdmin: boolean
): QuadroInvestigacao {
  const todosNodos = Array.isArray(row.nodos) ? row.nodos : [];
  const todasConexoes = Array.isArray(row.conexoes) ? row.conexoes : [];

  const nodosVisiveis = isAdmin
    ? todosNodos
    : todosNodos.filter((n) => !n.ocultoJogadores);
  const idsVisiveis = new Set(nodosVisiveis.map((n) => n.id));
  const conexoesVisiveis = isAdmin
    ? todasConexoes
    : todasConexoes.filter(
        (c) =>
          !c.ocultoJogadores &&
          idsVisiveis.has(c.origemId) &&
          idsVisiveis.has(c.destinoId)
      );

  return {
    id: row.id,
    campanhaId: row.campanhaId ?? null,
    subgrupoId: row.subgrupoId ?? null,
    subgrupoNome: row.subgrupoNome ?? "",
    titulo: row.titulo,
    descricao: row.descricao ?? "",
    visivelJogadores: Boolean(row.visivelJogadores),
    permitirEdicaoJogadores: Boolean(row.permitirEdicaoJogadores),
    nodos: nodosVisiveis,
    conexoes: conexoesVisiveis,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function GET(request: Request) {
  try {
    const user = await obterUsuarioSessao();
    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    await garantirTabelaInvestigacao();
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const subgrupoId = searchParams.get("subgrupoId")?.trim() || "";

    const rows = await db
      .select()
      .from(masterQuadrosInvestigacao)
      .orderBy(desc(masterQuadrosInvestigacao.updatedAt));

    const filtrados = rows.filter((q) => {
      if (user.isAdmin) return true;
      if (!q.visivelJogadores) return false;
      if (!q.subgrupoId) return true;
      return Boolean(subgrupoId && q.subgrupoId === subgrupoId);
    });

    return NextResponse.json({
      quadros: filtrados.map((r) => sanitizarQuadroParaJogador(r, user.isAdmin)),
    });
  } catch (erro) {
    console.error("Erro em GET /api/investigacao:", erro);
    return NextResponse.json(
      { error: "Erro ao carregar mural de investigação." },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const user = await obterUsuarioSessao();
    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    await garantirTabelaInvestigacao();
    const body = await request.json();
    const quadroId = body?.quadroId as string;
    const acao = body?.acao as string;
    const autorNome = (body?.autorNome as string)?.trim() || user.email;

    if (!quadroId || !acao) {
      return NextResponse.json(
        { error: "quadroId e acao são obrigatórios." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [quadro] = await db
      .select()
      .from(masterQuadrosInvestigacao)
      .where(eq(masterQuadrosInvestigacao.id, quadroId))
      .limit(1);

    if (!quadro) {
      return NextResponse.json(
        { error: "Quadro não encontrado." },
        { status: 404 }
      );
    }

    if (!user.isAdmin && (!quadro.visivelJogadores || !quadro.permitirEdicaoJogadores)) {
      return NextResponse.json(
        { error: "O Mestre bloqueou edições neste mural no momento." },
        { status: 403 }
      );
    }

    let novosNodos: NodoInvestigacao[] = Array.isArray(quadro.nodos)
      ? [...quadro.nodos]
      : [];
    let novasConexoes: ConexaoInvestigacao[] = Array.isArray(quadro.conexoes)
      ? [...quadro.conexoes]
      : [];

    if (acao === "mover_nodo") {
      const { nodoId, x, y } = body;
      novosNodos = novosNodos.map((n) =>
        n.id === nodoId && (user.isAdmin || !n.ocultoJogadores)
          ? { ...n, x: Number(x) || 0, y: Number(y) || 0 }
          : n
      );
    } else if (acao === "aplicar_layout") {
      const mapa = (body?.posicoes || {}) as Record<
        string,
        { x: number; y: number }
      >;
      novosNodos = novosNodos.map((n) =>
        mapa[n.id] && (user.isAdmin || !n.ocultoJogadores)
          ? { ...n, x: mapa[n.id].x, y: mapa[n.id].y }
          : n
      );
    } else if (acao === "adicionar_nodo") {
      const titulo = String(body?.titulo || "").trim();
      if (!titulo) {
        return NextResponse.json(
          { error: "Informe o título da pista ou hipótese." },
          { status: 400 }
        );
      }
      const ang = Math.random() * Math.PI * 2;
      novosNodos.push({
        id: randomUUID(),
        titulo,
        subtitulo: String(body?.subtitulo || "").trim(),
        descricao: String(body?.descricao || "").trim(),
        categoria: body?.categoria || "hipotese",
        status: body?.status || "hipotese",
        x: Math.round(Math.cos(ang) * 160),
        y: Math.round(Math.sin(ang) * 140),
        ocultoJogadores: false,
        criadoPor: autorNome,
      });
    } else if (acao === "adicionar_conexao") {
      if (!body?.origemId || !body?.destinoId) {
        return NextResponse.json(
          { error: "Origem e destino obrigatórios." },
          { status: 400 }
        );
      }
      novasConexoes.push({
        id: randomUUID(),
        origemId: String(body.origemId),
        destinoId: String(body.destinoId),
        rotulo: String(body?.rotulo || "Suspeita").trim(),
        cor: body?.cor || "vermelho",
        tracejado: !user.isAdmin,
        ocultoJogadores: false,
        criadoPor: autorNome,
      });
    } else if (acao === "remover_nodo") {
      const alvo = novosNodos.find((n) => n.id === body?.nodoId);
      if (alvo && (user.isAdmin || alvo.criadoPor !== "Mestre")) {
        novosNodos = novosNodos.filter((n) => n.id !== alvo.id);
        novasConexoes = novasConexoes.filter(
          (c) => c.origemId !== alvo.id && c.destinoId !== alvo.id
        );
      } else {
        return NextResponse.json(
          { error: "Apenas o Mestre pode remover pistas oficiais do cenário." },
          { status: 403 }
        );
      }
    } else if (acao === "remover_conexao") {
      const con = novasConexoes.find((c) => c.id === body?.conexaoId);
      if (con && (user.isAdmin || con.criadoPor !== "Mestre")) {
        novasConexoes = novasConexoes.filter((c) => c.id !== con.id);
      } else {
        return NextResponse.json(
          { error: "Apenas o Mestre pode remover fios oficiais." },
          { status: 403 }
        );
      }
    }

    const [atualizado] = await db
      .update(masterQuadrosInvestigacao)
      .set({
        nodos: novosNodos,
        conexoes: novasConexoes,
        updatedAt: new Date(),
      })
      .where(eq(masterQuadrosInvestigacao.id, quadro.id))
      .returning();

    return NextResponse.json({
      quadro: sanitizarQuadroParaJogador(atualizado, user.isAdmin),
    });
  } catch (erro) {
    console.error("Erro em PUT /api/investigacao:", erro);
    return NextResponse.json(
      { error: "Erro ao atualizar mural de investigação." },
      { status: 500 }
    );
  }
}
