import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
import type { Chamado, ImagemAnexada, MensagemChat } from './types';
import './App.css';

const MENSAGEM_BOAS_VINDAS =
  'Olá! Sou o assistente de Suporte Técnico. Descreva o problema ou anexe um print do erro que eu analiso e abro o chamado técnico para você. Após a abertura do protocolo, basta aguardar no chat que logo você será atendido pelo suporte técnico.';

export function App() {
  const [abaMobile, setAbaMobile] = useState<'chat' | 'fila'>('chat');
  const [mensagens, setMensagens] = useState<MensagemChat[]>([
    { id: 'inicial', remetente: 'bot', texto: MENSAGEM_BOAS_VINDAS },
  ]);
  const [textoInput, setTextoInput] = useState('');
  const [imagemAnexada, setImagemAnexada] = useState<ImagemAnexada | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [chamados, setChamados] = useState<Chamado[]>([]);

  const sessionIdRef = useRef('sessao-' + Math.random().toString(36).substring(2, 9));
  const fimChatRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function carregarChamados() {
    try {
      const res = await fetch('/api/chamados');
      const dados: Chamado[] = await res.json();
      setChamados(dados);
    } catch (erro) {
      console.error('Erro ao carregar chamados:', erro);
    }
  }

  useEffect(() => {
    carregarChamados();
  }, []);

  useEffect(() => {
    fimChatRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [mensagens, enviando]);

  function ajustarAlturaTextarea() {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const novaAltura = Math.max(50, Math.min(el.scrollHeight, 140));
    el.style.height = `${novaAltura}px`;
    el.style.overflowY = el.scrollHeight > 140 ? 'auto' : 'hidden';
  }

  function processarArquivoImagem(arquivo?: File | null) {
    if (!arquivo || !arquivo.type.startsWith('image/')) return;
    const leitor = new FileReader();
    leitor.onload = () => {
      const dataUrl = leitor.result as string;
      const base64 = dataUrl.split(',')[1];
      setImagemAnexada({ data: base64, mimeType: arquivo.type, dataUrl });
    };
    leitor.readAsDataURL(arquivo);
  }

  function handlePaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const itens = e.clipboardData?.items;
    if (!itens) return;
    for (const item of itens) {
      if (item.type.startsWith('image/')) {
        processarArquivoImagem(item.getAsFile());
        break;
      }
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      enviarMensagem();
    }
  }

  async function enviarMensagem(e?: FormEvent) {
    e?.preventDefault();
    const texto = textoInput.trim();
    if ((!texto && !imagemAnexada) || enviando) return;

    const novaMsgUsuario: MensagemChat = {
      id: crypto.randomUUID(),
      remetente: 'user',
      texto: texto || 'Imagem enviada',
      imagemUrl: imagemAnexada?.dataUrl,
    };

    const payloadImagem = imagemAnexada
      ? { data: imagemAnexada.data, mimeType: imagemAnexada.mimeType }
      : null;

    setMensagens((prev) => [...prev, novaMsgUsuario]);
    setTextoInput('');
    setImagemAnexada(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (textareaRef.current) {
      textareaRef.current.style.height = '50px';
      textareaRef.current.style.overflowY = 'hidden';
    }

    setEnviando(true);

    try {
      const res = await fetch('/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mensagem: texto,
          imagem: payloadImagem,
          sessionId: sessionIdRef.current,
        }),
      });
      const dados = await res.json();

      setMensagens((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          remetente: 'bot',
          texto: dados.resposta || dados.erro || 'Erro desconhecido.',
        },
      ]);

      if (dados.resposta) {
        await carregarChamados();
      }
    } catch {
      setMensagens((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          remetente: 'bot',
          texto: 'Erro de conexão com o servidor.',
        },
      ]);
    } finally {
      setEnviando(false);
      textareaRef.current?.focus();
    }
  }

  async function reiniciarConversa() {
    await fetch('/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sessionIdRef.current }),
    });
    setMensagens([{ id: crypto.randomUUID(), remetente: 'bot', texto: MENSAGEM_BOAS_VINDAS }]);
    setImagemAnexada(null);
  }

  const abertos = chamados.filter((c) => c.status === 'Aberto').length;
  const andamento = chamados.filter((c) => c.status === 'Em Andamento').length;
  const resolvidos = chamados.filter((c) => c.status === 'Resolvido').length;

  return (
    <div className={`app-layout ${abaMobile === 'fila' ? 'mostrar-fila' : ''}`}>
      <div className="mobile-tabs">
        <button
          type="button"
          className={`tab-btn ${abaMobile === 'chat' ? 'active' : ''}`}
          onClick={() => setAbaMobile('chat')}
        >
          💬 Atendimento IA
        </button>
        <button
          type="button"
          className={`tab-btn ${abaMobile === 'fila' ? 'active' : ''}`}
          onClick={() => {
            setAbaMobile('fila');
            carregarChamados();
          }}
        >
          📋 Chamados ({chamados.length})
        </button>
      </div>

      <div className="chat-container">
        <header>
          <h1>Service Desk IA</h1>
          <button type="button" onClick={reiniciarConversa}>
            Nova Conversa
          </button>
        </header>

        <div className="mensagens">
          {mensagens.map((msg) => (
            <div key={msg.id} className={`msg ${msg.remetente}`}>
              {msg.texto}
              {msg.imagemUrl && <img src={msg.imagemUrl} alt="Anexo do usuário" />}
            </div>
          ))}
          {enviando && <div className="msg bot typing">Analisando solicitação...</div>}
          <div ref={fimChatRef} />
        </div>

        {imagemAnexada && (
          <div className="preview-container">
            <img src={imagemAnexada.dataUrl} alt="Prévia do erro" className="preview-img" />
            <button
              type="button"
              className="btn-remover-img"
              onClick={() => {
                setImagemAnexada(null);
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
            >
              ×
            </button>
          </div>
        )}

        <form onSubmit={enviarMensagem}>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => processarArquivoImagem(e.target.files?.[0])}
          />
          <button
            type="button"
            className="btn-anexar"
            title="Anexar print ou foto do erro"
            onClick={() => fileInputRef.current?.click()}
          >
            📎
          </button>
          <textarea
            ref={textareaRef}
            rows={1}
            placeholder="Mensagem..."
            value={textoInput}
            disabled={enviando}
            onChange={(e) => {
              setTextoInput(e.target.value);
              ajustarAlturaTextarea();
            }}
            onPaste={handlePaste}
            onKeyDown={handleKeyDown}
          />
          <button type="submit" disabled={enviando}>
            Enviar
          </button>
        </form>
      </div>

      <div className="painel-db">
        <header>
          <h1>Fila de Chamados</h1>
          <button type="button" onClick={carregarChamados}>
            Atualizar
          </button>
        </header>

        <div className="resumo-status">
          <div className="stat-box">
            <strong>{abertos}</strong>
            <span>Abertos</span>
          </div>
          <div className="stat-box">
            <strong style={{ color: '#f59e0b' }}>{andamento}</strong>
            <span>Andamento</span>
          </div>
          <div className="stat-box">
            <strong style={{ color: '#10b981' }}>{resolvidos}</strong>
            <span>Resolvidos</span>
          </div>
        </div>

        <div className="painel-conteudo">
          {chamados.length === 0 ? (
            <p className="vazio-texto">Nenhum chamado registrado ainda.</p>
          ) : (
            chamados.map((c) => {
              const classeStatus =
                c.status === 'Resolvido' ? 'resolvido' : c.status === 'Em Andamento' ? 'andamento' : '';
              return (
                <div key={c.protocolo} className={`card-chamado ${classeStatus}`}>
                  <div className="card-chamado-topo">
                    <span>
                      {c.protocolo} • {c.categoria}
                    </span>
                    <span className="badge">
                      {c.status} • {c.prioridade}
                    </span>
                  </div>
                  <p>
                    <strong>Solicitante:</strong> {c.cliente}
                  </p>
                  <p>{c.descricao}</p>
                  <small>Aberto em: {c.criado_em}</small>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export default App;