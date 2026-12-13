import 'dotenv/config';
import { GoogleGenAI, Type, type Content, type FunctionDeclaration, type Part } from '@google/genai';
import db from './database.js';

const ai = new GoogleGenAI({});

export interface ImagemPayload {
  data: string;
  mimeType: string;
}

export interface Chamado {
  id?: number;
  protocolo: string;
  cliente: string;
  categoria: string;
  prioridade: string;
  descricao: string;
  status: 'Aberto' | 'Em Andamento' | 'Resolvido';
  criado_em: string;
}

interface RegistrarChamadoArgs {
  cliente: string;
  categoria: string;
  prioridade?: string;
  descricao: string;
}

interface ConsultarChamadoArgs {
  protocolo: string;
}

interface AtualizarStatusArgs {
  protocolo: string;
  status: 'Aberto' | 'Em Andamento' | 'Resolvido';
}

// ============================================================================
// FERRAMENTAS DE SUPORTE TÉCNICO (SQLite)
// ============================================================================

function registrarChamado({ cliente, categoria, prioridade = 'Média', descricao }: RegistrarChamadoArgs) {
  const protocolo = `SUP-${Math.floor(1000 + Math.random() * 9000)}`;
  const criadoEm = new Date().toLocaleString('pt-BR');

  const stmt = db.prepare(`
    INSERT INTO chamados (protocolo, cliente, categoria, prioridade, descricao, status, criado_em)
    VALUES (?, ?, ?, ?, ?, 'Aberto', ?)
  `);

  stmt.run(protocolo, cliente, categoria, prioridade, descricao, criadoEm);

  return {
    sucesso: true,
    chamado: { protocolo, cliente, categoria, prioridade, descricao, status: 'Aberto', criado_em: criadoEm },
  };
}

function consultarChamado({ protocolo }: ConsultarChamadoArgs) {
  const stmt = db.prepare('SELECT * FROM chamados WHERE protocolo = ?');
  const chamado = stmt.get(protocolo.toUpperCase().trim()) as Chamado | undefined;

  if (!chamado) {
    return { encontrado: false, mensagem: `Protocolo ${protocolo} não localizado no sistema.` };
  }

  return { encontrado: true, chamado };
}

function atualizarStatusChamado({ protocolo, status }: AtualizarStatusArgs) {
  const code = protocolo.toUpperCase().trim();
  const statusPermitidos = ['Aberto', 'Em Andamento', 'Resolvido'];

  if (!statusPermitidos.includes(status)) {
    return { sucesso: false, mensagem: `Status inválido. Use: ${statusPermitidos.join(', ')}.` };
  }

  const info = db.prepare('UPDATE chamados SET status = ? WHERE protocolo = ?').run(status, code);

  if (info.changes === 0) {
    return { sucesso: false, mensagem: `Protocolo ${code} não encontrado.` };
  }

  return { sucesso: true, protocolo: code, novoStatus: status };
}

const funcoesDisponiveis: Record<string, (args: any) => Record<string, unknown>> = {
  registrarChamado,
  consultarChamado,
  atualizarStatusChamado,
};

// ============================================================================
// DECLARAÇÃO DAS FERRAMENTAS PARA O GEMINI
// ============================================================================

const declaracoesFerramentas: FunctionDeclaration[] = [
  {
    name: 'registrarChamado',
    description: 'Abre um novo chamado técnico no banco de dados e gera um número de protocolo.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        cliente: { type: Type.STRING, description: 'Nome completo do solicitante.' },
        categoria: {
          type: Type.STRING,
          description: 'Área técnica do incidente: Hardware, Rede, Software ou Acesso.',
        },
        prioridade: {
          type: Type.STRING,
          description: 'Nível de urgência: Baixa, Média ou Alta.',
        },
        descricao: { type: Type.STRING, description: 'Resumo técnico claro do problema relatado.' },
      },
      required: ['cliente', 'categoria', 'prioridade', 'descricao'],
    },
  },
  {
    name: 'consultarChamado',
    description: 'Consulta o status, prioridade e detalhes de um chamado técnico pelo protocolo.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        protocolo: { type: Type.STRING, description: 'Código do protocolo no formato SUP-XXXX.' },
      },
      required: ['protocolo'],
    },
  },
  {
    name: 'atualizarStatusChamado',
    description: 'Atualiza o status de um chamado existente para Aberto, Em Andamento ou Resolvido.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        protocolo: { type: Type.STRING, description: 'Código do protocolo (ex: SUP-1234).' },
        status: {
          type: Type.STRING,
          description: 'Novo status: Aberto, Em Andamento ou Resolvido.',
        },
      },
      required: ['protocolo', 'status'],
    },
  },
];

// ============================================================================
// MOTOR DO AGENTE
// ============================================================================

const instrucaoSistema = `
Você é um Analista de Suporte Técnico (Service Desk N1) cordial, objetivo e eficiente.
- Seu papel é diagnosticar problemas básicos (inclusive analisando prints de erro), registrar chamados técnicos, consultar protocolos e atualizar o status de atendimentos.
- Antes de chamar registrarChamado, garanta que você possui o nome completo do solicitante, a categoria (Hardware, Rede, Software ou Acesso) e uma descrição clara do problema. Defina a prioridade (Baixa, Média ou Alta) com base na urgência relatada.
- Sempre que registrar um novo chamado com registrarChamado, informe o número do protocolo gerado e finalize a mensagem pedindo ao usuário para aguardar no chat que logo será atendido por um analista do suporte técnico.
- Nunca invente números de protocolo ou status; utilize sempre as ferramentas disponíveis.
- Responda sempre em português do Brasil.
`;

export async function executarTurnoAgente(
  mensagemUsuario: string,
  historico: Content[],
  imagem: ImagemPayload | null = null
): Promise<string> {
  const partesUsuario: Part[] = [];

  if (mensagemUsuario && mensagemUsuario.trim()) {
    partesUsuario.push({ text: mensagemUsuario });
  }

  if (imagem && imagem.data && imagem.mimeType) {
    partesUsuario.push({
      inlineData: {
        data: imagem.data,
        mimeType: imagem.mimeType,
      },
    });
  }

  historico.push({
    role: 'user',
    parts: partesUsuario,
  });

  while (true) {
    const resposta = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: historico,
      config: {
        systemInstruction: instrucaoSistema,
        tools: [{ functionDeclarations: declaracoesFerramentas }],
        temperature: 0.2,
      },
    });

    const conteudoModelo = resposta.candidates?.[0]?.content;
    if (conteudoModelo) {
      historico.push(conteudoModelo);
    }

    const chamadas = resposta.functionCalls;
    if (!chamadas || chamadas.length === 0) {
      return resposta.text ?? 'Não foi possível gerar uma resposta.';
    }

    const respostasDasFuncoes: Part[] = [];
    for (const chamada of chamadas) {
      const nomeFuncao = chamada.name ?? '';
      console.log(`[SQLite Suporte] Executando ${nomeFuncao}:`, chamada.args);
      const funcaoAlvo = funcoesDisponiveis[nomeFuncao];
      const resultado = funcaoAlvo
        ? funcaoAlvo(chamada.args)
        : { erro: `Ferramenta ${nomeFuncao} não encontrada.` };

      respostasDasFuncoes.push({
        functionResponse: {
          name: nomeFuncao,
          response: resultado,
        },
      });
    }

    historico.push({
      role: 'user',
      parts: respostasDasFuncoes,
    });
  }
}