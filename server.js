import 'dotenv/config';
import { exec } from 'node:child_process';
import express from 'express';
import { executarTurnoAgente } from './agente.js';
import db from './database.js';

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '10mb' }));
app.use(express.static('public'));

const sessoes = new Map();

// ============================================================================
// 1. ROTAS DO AGENTE DE SUPORTE
// ============================================================================

app.post('/chat', async (req, res) => {
  const { mensagem = '', imagem = null, sessionId = 'padrao' } = req.body;

  if (!mensagem.trim() && !imagem) {
    return res.status(400).json({ erro: 'Envie uma mensagem ou uma imagem.' });
  }

  if (!sessoes.has(sessionId)) {
    sessoes.set(sessionId, []);
  }
  const historicoSessao = sessoes.get(sessionId);

  try {
    const textoParaAgente = mensagem.trim() || 'Analise o erro mostrado nesta imagem.';
    const respostaAgente = await executarTurnoAgente(textoParaAgente, historicoSessao, imagem);
    res.json({ resposta: respostaAgente });
  } catch (erro) {
    console.error('Erro na rota /chat:', erro);
    res.status(500).json({ erro: 'Falha ao processar a resposta do agente.' });
  }
});

app.post('/reset', (req, res) => {
  const { sessionId = 'padrao' } = req.body;
  sessoes.delete(sessionId);
  res.json({ sucesso: true });
});

// ============================================================================
// 2. ROTAS REST DE CHAMADOS (CRUD Completo)
// ============================================================================

// Listar todos os chamados
app.get('/api/chamados', (req, res) => {
  try {
    const chamados = db.prepare('SELECT * FROM chamados ORDER BY id DESC').all();
    res.json(chamados);
  } catch (erro) {
    res.status(500).json({ erro: 'Falha ao consultar os chamados.' });
  }
});

// Buscar um chamado específico pelo protocolo
app.get('/api/chamados/:protocolo', (req, res) => {
  const protocolo = req.params.protocolo.toUpperCase().trim();
  const chamado = db.prepare('SELECT * FROM chamados WHERE protocolo = ?').get(protocolo);

  if (!chamado) {
    return res.status(404).json({ erro: `Protocolo ${protocolo} não encontrado.` });
  }

  res.json(chamado);
});

// Criar chamado diretamente via API
app.post('/api/chamados', (req, res) => {
  const { cliente, categoria, prioridade = 'Média', descricao } = req.body;

  if (!cliente || !categoria || !descricao) {
    return res.status(400).json({ erro: 'Campos obrigatórios: cliente, categoria e descricao.' });
  }

  const protocolo = `SUP-${Math.floor(1000 + Math.random() * 9000)}`;
  const criadoEm = new Date().toLocaleString('pt-BR');

  db.prepare(`
    INSERT INTO chamados (protocolo, cliente, categoria, prioridade, descricao, status, criado_em)
    VALUES (?, ?, ?, ?, ?, 'Aberto', ?)
  `).run(protocolo, cliente.trim(), categoria.trim(), prioridade, descricao.trim(), criadoEm);

  res.status(201).json({ protocolo, cliente, categoria, prioridade, descricao, status: 'Aberto', criadoEm });
});

// Atualizar status de um chamado
app.patch('/api/chamados/:protocolo/status', (req, res) => {
  const protocolo = req.params.protocolo.toUpperCase().trim();
  const { status } = req.body;
  const statusPermitidos = ['Aberto', 'Em Andamento', 'Resolvido'];

  if (!statusPermitidos.includes(status)) {
    return res.status(400).json({
      erro: `Status inválido. Use: ${statusPermitidos.join(', ')}`,
    });
  }

  const info = db.prepare('UPDATE chamados SET status = ? WHERE protocolo = ?').run(status, protocolo);

  if (info.changes === 0) {
    return res.status(404).json({ erro: `Protocolo ${protocolo} não encontrado.` });
  }

  res.json({ protocolo, status });
});

// Excluir chamado pelo protocolo
app.delete('/api/chamados/:protocolo', (req, res) => {
  const protocolo = req.params.protocolo.toUpperCase().trim();
  const info = db.prepare('DELETE FROM chamados WHERE protocolo = ?').run(protocolo);

  if (info.changes === 0) {
    return res.status(404).json({ erro: `Protocolo ${protocolo} não encontrado.` });
  }

  res.json({ sucesso: true, mensagem: `Chamado ${protocolo} excluído.` });
});

// ============================================================================
// INICIALIZAÇÃO DO SERVIDOR
// ============================================================================


app.listen(PORT, '0.0.0.0', () => {
  const url = `http://localhost:${PORT}`;
  console.log(`Servidor de Suporte rodando em ${url}`);

  // Só tenta abrir o navegador automaticamente se estiver rodando localmente no seu PC
  if (!process.env.PORT) {
    const comando =
      process.platform === 'win32'
        ? `start "" "${url}"`
        : process.platform === 'darwin'
        ? `open "${url}"`
        : `xdg-open "${url}"`;

    exec(comando);
  }
});