import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync('./suporte.db');

db.exec(`
  CREATE TABLE IF NOT EXISTS chamados (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    protocolo TEXT UNIQUE NOT NULL,
    cliente TEXT NOT NULL,
    categoria TEXT NOT NULL,
    prioridade TEXT DEFAULT 'Média',
    descricao TEXT NOT NULL,
    status TEXT DEFAULT 'Aberto',
    criado_em TEXT NOT NULL
  );
`);

export default db;