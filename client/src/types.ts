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
  categoria: string;
  prioridade: string;
  descricao: string;
  status: 'Aberto' | 'Em Andamento' | 'Resolvido';
  criado_em: string;
}