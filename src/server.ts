import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { type Content } from '@google/genai';
import { executarTurnoAgente, type Chamado, type ImagemPayload } from './agente.js';
import db from './database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '10mb' }));

// Serve o build do React (gerado em /public na raiz do projeto)
const publicPath = path.resolve(__dirname, '../public');
app.use(express.static(publicPath));

const sessoes = new Map<string, Content[]>();

// ============================================================================
// ROTAS DO AGENTE
// ============================================================================

app.post('/chat', async (req: Request, res: Response) => {
  const {
    mensagem = '',
    imagem = null,
    sessionId = 'padrao',
  } = req.body as { mensagem?: string; imagem?: ImagemPayload | null; sessionId?: string };

  if (!mensagem.trim() && !imagem) {
    res.status(400).json({ erro: 'Envie uma mensagem ou uma imagem.' });
    return;
  }

  if (!sessoes.has(sessionId)) {
    sessoes.set(sessionId, []);
  }
  const historicoSessao = sessoes.get(sessionId)!;

  try {
    const textoParaAgente = mensagem.trim() || 'Analise o erro mostrado nesta imagem.';
    const respostaAgente = await executarTurnoAgente(textoParaAgente, historicoSessao, imagem);
    res.json({ resposta: respostaAgente });
  } catch (erro) {
    console.error('Erro na rota /chat:', erro);
    res.status(500).json({ erro: 'Falha ao processar a resposta do agente.' });
  }
});

app.post('/reset', (req: Request, res: Response) => {
  const { sessionId = 'padrao' } = req.body as { sessionId?: string };
  sessoes.delete(sessionId);
  res.json({ sucesso: true });
});

// ============================================================================
// ROTAS REST DE CHAMADOS
// ============================================================================

app.get('/api/chamados', (_req: Request, res: Response) => {
  try {
    const chamados = db.prepare('SELECT * FROM chamados ORDER BY id DESC').all() as unknown as Chamado[];
    res.json(chamados);
  } catch {
    res.status(500).json({ erro: 'Falha ao consultar os chamados.' });
  }
});

app.patch('/api/chamados/:protocolo/status', (req: Request, res: Response) => {
  const protocolo = String(req.params.protocolo).toUpperCase().trim();
  const { status } = req.body as { status: string };
  const statusPermitidos = ['Aberto', 'Em Andamento', 'Resolvido'];

  if (!statusPermitidos.includes(status)) {
    res.status(400).json({ erro: `Status inválido. Use: ${statusPermitidos.join(', ')}` });
    return;
  }

  const info = db.prepare('UPDATE chamados SET status = ? WHERE protocolo = ?').run(status, protocolo);
  if (info.changes === 0) {
    res.status(404).json({ erro: `Protocolo ${protocolo} não encontrado.` });
    return;
  }

  res.json({ protocolo, status });
});

app.delete('/api/chamados/:protocolo', (req: Request, res: Response) => {
  const protocolo = String(req.params.protocolo).toUpperCase().trim();
  const info = db.prepare('DELETE FROM chamados WHERE protocolo = ?').run(protocolo);

  if (info.changes === 0) {
    res.status(404).json({ erro: `Protocolo ${protocolo} não encontrado.` });
    return;
  }

  res.json({ sucesso: true, mensagem: `Chamado ${protocolo} excluído.` });
});

// Fallback SPA para o React
app.get('/{*splat}', (_req: Request, res: Response) => {
  res.sendFile(path.join(publicPath, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor Service Desk TypeScript rodando em http://localhost:${PORT}`);
});