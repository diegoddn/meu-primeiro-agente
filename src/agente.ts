import 'dotenv/config';
import { GoogleGenAI, Type, type Content, type FunctionDeclaration, type Part } from '@google/genai';
import pool from './database.js';

const ai = new GoogleGenAI({});

export interface ImagemPayload {
  data: string;
  mimeType: string;
}

export interface Chamado {
  id?: number;
  protocolo: string;
  cliente: string;
  idioma: string;
  tipo_itil: 'Incidente' | 'Requisição de Serviço';
  categoria: string;
  impacto: 'Baixo' | 'Médio' | 'Alto';
  urgencia: 'Baixa' | 'Média' | 'Alta';
  prioridade: string;
  sla_horas: number;
  grupo_atendimento: string;
  descricao: string;
  diagnostico_n1?: string;
  status: 'Aberto' | 'Em Andamento' | 'Escalado' | 'Resolvido';
  criado_em: string;
}

interface RegistrarChamadoArgs {
  cliente: string;
  tipo_itil: 'Incidente' | 'Requisição de Serviço';
  categoria: string;
  impacto: 'Baixo' | 'Médio' | 'Alto';
  urgencia: 'Baixa' | 'Média' | 'Alta';
  grupo_atendimento: string;
  descricao: string;
  diagnostico_n1: string;
}

function calcularMatrizITIL(impacto: string, urgencia: string): { prioridade: string; sla_horas: number } {
  if (impacto === 'Alto' && urgencia === 'Alta') return { prioridade: 'P1 - Crítica', sla_horas: 1 };
  if ((impacto === 'Alto' && urgencia === 'Média') || (impacto === 'Médio' && urgencia === 'Alta')) {
    return { prioridade: 'P2 - Alta', sla_horas: 4 };
  }
  if (impacto === 'Baixo' && urgencia === 'Baixa') return { prioridade: 'P4 - Baixa', sla_horas: 24 };
  return { prioridade: 'P3 - Média', sla_horas: 8 };
}

async function registrarChamado(args: RegistrarChamadoArgs) {
  const prefixo = args.tipo_itil === 'Incidente' ? 'INC' : 'REQ';
  const protocolo = `${prefixo}-${Math.floor(1000 + Math.random() * 9000)}`;
  const criadoEm = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const { prioridade, sla_horas } = calcularMatrizITIL(args.impacto, args.urgencia);

  await pool.query(
    `
    INSERT INTO chamados (
      protocolo, cliente, idioma, tipo_itil, categoria, impacto, urgencia,
      prioridade, sla_horas, grupo_atendimento, descricao, diagnostico_n1, status, criado_em
    )
    VALUES ($1, $2, 'PT-BR', $3, $4, $5, $6, $7, $8, $9, $10, $11, 'Aberto', $12)
    `,
    [
      protocolo,
      args.cliente,
      args.tipo_itil,
      args.categoria,
      args.impacto,
      args.urgencia,
      prioridade,
      sla_horas,
      args.grupo_atendimento,
      args.descricao,
      args.diagnostico_n1,
      criadoEm,
    ]
  );

  return {
    sucesso: true,
    chamado: {
      protocolo,
      ...args,
      idioma: 'PT-BR',
      prioridade,
      sla_horas,
      status: 'Aberto',
      criado_em: criadoEm,
    },
  };
}

async function consultarChamado({ protocolo }: { protocolo: string }) {
  const res = await pool.query('SELECT * FROM chamados WHERE protocolo = $1', [
    protocolo.toUpperCase().trim(),
  ]);
  const chamado = res.rows[0] as Chamado | undefined;

  if (!chamado) {
    return { encontrado: false, mensagem: `Protocolo ${protocolo} não localizado no sistema.` };
  }
  return { encontrado: true, chamado };
}

async function atualizarChamado({
  protocolo,
  status,
  grupo_atendimento,
}: {
  protocolo: string;
  status: string;
  grupo_atendimento?: string;
}) {
  const code = protocolo.toUpperCase().trim();
  const statusPermitidos = ['Aberto', 'Em Andamento', 'Escalado', 'Resolvido'];

  if (!statusPermitidos.includes(status)) {
    return { sucesso: false, mensagem: `Status inválido. Use: ${statusPermitidos.join(', ')}.` };
  }

  const res = grupo_atendimento
    ? await pool.query('UPDATE chamados SET status = $1, grupo_atendimento = $2 WHERE protocolo = $3', [
        status,
        grupo_atendimento,
        code,
      ])
    : await pool.query('UPDATE chamados SET status = $1 WHERE protocolo = $2', [status, code]);

  if (res.rowCount === 0) {
    return { sucesso: false, mensagem: `Protocolo ${code} não encontrado.` };
  }

  return { sucesso: true, protocolo: code, novoStatus: status, grupo_atendimento };
}

async function analisarTendenciasOperacionais() {
  const porCategoria = await pool.query(
    'SELECT categoria, COUNT(*)::int as total FROM chamados GROUP BY categoria ORDER BY total DESC'
  );
  const criticos = await pool.query(
    "SELECT protocolo, categoria, descricao, status FROM chamados WHERE prioridade LIKE 'P1%' OR prioridade LIKE 'P2%'"
  );

  return {
    distribuicaoPorCategoria: porCategoria.rows,
    incidentesAltaPrioridade: criticos.rows,
  };
}

const funcoesDisponiveis: Record<string, (args: any) => Promise<Record<string, unknown>>> = {
  registrarChamado,
  consultarChamado,
  atualizarChamado,
  analisarTendenciasOperacionais,
};

const declaracoesFerramentas: FunctionDeclaration[] = [
  {
    name: 'registrarChamado',
    description: 'Registra e classifica um atendimento técnico (Incidente ou Requisição) no banco de dados.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        cliente: { type: Type.STRING, description: 'Nome completo do usuário solicitante.' },
        tipo_itil: {
          type: Type.STRING,
          description:
            '"Incidente" (falha, erro ou indisponibilidade) ou "Requisição de Serviço" (orientação, instalação, configuração ou acesso).',
        },
        categoria: {
          type: Type.STRING,
          description:
            'Escolha a categoria exata: "Sistema Operacional Windows", "Redes e Conectividade (TCP/IP)", "Videoconferência (Hardware/Software)", "Hardware e Periféricos" ou "Softwares e Acessos".',
        },
        impacto: { type: Type.STRING, description: 'Baixo (1 usuário), Médio (equipe/setor) ou Alto (operação crítica).' },
        urgencia: { type: Type.STRING, description: 'Baixa, Média ou Alta.' },
        grupo_atendimento: {
          type: Type.STRING,
          description:
            'Fila responsável: "N1 - Service Desk", "N2 - Infraestrutura e Redes", "N2 - Suporte Field" ou "N3 - Sistemas".',
        },
        descricao: { type: Type.STRING, description: 'Descrição clara do problema ou solicitação do usuário.' },
        diagnostico_n1: {
          type: Type.STRING,
          description: 'Verificações orientadas no primeiro atendimento e análise de eventual print.',
        },
      },
      required: [
        'cliente',
        'tipo_itil',
        'categoria',
        'impacto',
        'urgencia',
        'grupo_atendimento',
        'descricao',
        'diagnostico_n1',
      ],
    },
  },
  {
    name: 'consultarChamado',
    description: 'Consulta o status, diagnóstico, SLA e fila de um protocolo registrado.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        protocolo: { type: Type.STRING, description: 'Código do protocolo (ex: INC-1234 ou REQ-1234).' },
      },
      required: ['protocolo'],
    },
  },
  {
    name: 'atualizarChamado',
    description: 'Atualiza o status ou escalona um atendimento para outra fila técnica.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        protocolo: { type: Type.STRING, description: 'Código do protocolo.' },
        status: { type: Type.STRING, description: 'Novo status: Aberto, Em Andamento, Escalado ou Resolvido.' },
        grupo_atendimento: { type: Type.STRING, description: 'Nova fila técnica em caso de escalonamento.' },
      },
      required: ['protocolo', 'status'],
    },
  },
  {
    name: 'analisarTendenciasOperacionais',
    description: 'Gera um resumo dos chamados por categoria técnica e incidentes prioritários.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

const instrucaoSistema = `
Você é um Analista de Suporte Técnico e Infraestrutura de TI, com excelente comunicação em português, didático, paciente e objetivo.

SUAS RESPONSABILIDADES PRINCIPAIS:
1. Atendimento e Orientação ao Usuário:
   - Comunique-se sempre em português claro, cordial e sem excesso de termos técnicos difíceis quando falar com usuários finais.
   - Oriente o usuário na utilização dos recursos tecnológicos e analise prints de erro enviados.

2. Diagnóstico Técnico Guiado (Antes de abrir chamado):
   - **Sistema Operacional Windows (Windows 7, 10, 11):** Verifique mensagens de erro, travamentos, atualizações pendentes, espaço em disco, permissões de administrador ou necessidade de reinicialização.
   - **Redes e Conectividade (TCP/IP):** Verifique se o problema ocorre no Wi-Fi ou cabo de rede, se outros sites/sistemas abrem, status de VPN, IP/DNS (ex.: comandos ipconfig / ping quando aplicável) e falhas de proxy.
   - **Videoconferência (Hardware e Software - Teams, Meet, Zoom):** Verifique se câmera, microfone e fone/headset estão conectados e selecionados corretamente nas configurações do aplicativo e nas permissões de privacidade do Windows, além da estabilidade da conexão.
   - Sugira 1 ou 2 passos práticos de verificação antes de abrir o chamado. Caso o usuário já tenha testado, informe urgência ou o problema exija atuação técnica, registre o chamado imediatamente.

3. Registro e Acompanhamento de Demandas:
   - Solicite o nome completo do usuário caso ainda não tenha sido informado.
   - Classifique corretamente entre "Incidente" (INC) e "Requisição de Serviço" (REQ) e escolha a categoria técnica correspondente.
   - Documente no campo diagnostico_n1 tudo o que foi verificado na triagem e o que foi identificado em eventual print.
   - Ao concluir o registro, informe o número do protocolo, a categoria, a prioridade/SLA e a fila responsável, e peça ao usuário para aguardar no chat que logo será atendido pelo suporte técnico.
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
      inlineData: { data: imagem.data, mimeType: imagem.mimeType },
    });
  }

  historico.push({ role: 'user', parts: partesUsuario });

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
    if (conteudoModelo) historico.push(conteudoModelo);

    const chamadas = resposta.functionCalls;
    if (!chamadas || chamadas.length === 0) {
      return resposta.text ?? 'Não foi possível gerar uma resposta.';
    }

    const respostasDasFuncoes: Part[] = [];
    for (const chamada of chamadas) {
      const nomeFuncao = chamada.name ?? '';
      const funcaoAlvo = funcoesDisponiveis[nomeFuncao];
      const resultado = funcaoAlvo
        ? await funcaoAlvo(chamada.args)
        : { erro: `Ferramenta ${nomeFuncao} não encontrada.` };

      respostasDasFuncoes.push({
        functionResponse: { name: nomeFuncao, response: resultado },
      });
    }

    historico.push({ role: 'user', parts: respostasDasFuncoes });
  }
}