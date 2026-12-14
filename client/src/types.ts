export interface MensagemChat {
  id: string;
  remetente: 'user' | 'bot';
  texto: string;
  imagemUrl?: string;
}

export interface ImagemAnexada {
  data: string;
  mimeType: string;
  dataUrl: string;
}

export interface Chamado {
  id: number;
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