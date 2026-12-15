import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Content } from '@google/genai';
import pool, { inicializarBanco } from './database.js';
import { executarTurnoAgente } from './agente.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '15mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

const sessoes = new Map<string, Content[]>();

app.get('/api/chamados', async (_req, res) => {
  try {
    const resultado = await pool.query('SELECT * FROM chamados ORDER BY id DESC');
    res.json(resultado.rows);
  } catch (erro) {
    console.error('Erro ao buscar chamados no PostgreSQL:', erro);
    res.status(500).json({ erro: 'Erro ao listar chamados' });
  }
});

app.post('/chat', async (req, res) => {
  try {
    const { mensagem, imagem, sessionId = 'padrao' } = req.body;
    if (!sessoes.has(sessionId)) sessoes.set(sessionId, []);
    const historico = sessoes.get(sessionId)!;

    const resposta = await executarTurnoAgente(mensagem, historico, imagem ?? null);
    res.json({ resposta });
  } catch (erro) {
    console.error('Erro no chat:', erro);
    res.status(500).json({ erro: 'Erro ao processar a solicitação com o agente.' });
  }
});

app.post('/reset', (req, res) => {
  const { sessionId = 'padrao' } = req.body;
  sessoes.delete(sessionId);
  res.json({ ok: true });
});

app.get('/{*splat}', (_req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

inicializarBanco()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Servidor Service Desk TypeScript rodando em http://localhost:${PORT}`);
    });
  })
  .catch((erro) => {
    console.error('Falha ao conectar no PostgreSQL (Neon):', erro);
    process.exit(1);
  });