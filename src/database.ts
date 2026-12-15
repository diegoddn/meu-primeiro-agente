import 'dotenv/config';
import { Pool } from 'pg';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false,
  },
});

export async function inicializarBanco(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS chamados (
      id SERIAL PRIMARY KEY,
      protocolo TEXT UNIQUE NOT NULL,
      cliente TEXT NOT NULL,
      idioma TEXT DEFAULT 'PT-BR',
      tipo_itil TEXT DEFAULT 'Incidente',
      categoria TEXT NOT NULL,
      impacto TEXT DEFAULT 'Médio',
      urgencia TEXT DEFAULT 'Média',
      prioridade TEXT DEFAULT 'P3 - Média',
      sla_horas INTEGER DEFAULT 8,
      grupo_atendimento TEXT DEFAULT 'N1 - Service Desk',
      descricao TEXT NOT NULL,
      diagnostico_n1 TEXT,
      status TEXT DEFAULT 'Aberto',
      criado_em TEXT NOT NULL
    );
  `);
  console.log('Tabela chamados verificada/criada no PostgreSQL (Neon).');
}

export default pool;