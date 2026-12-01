-- Crie o banco de dados (execute apenas se ainda não existir):
-- CREATE DATABASE TaskFlowHub;
-- Conecte-se ao banco TaskFlowHub antes de executar as tabelas abaixo (\c TaskFlowHub).

CREATE TABLE IF NOT EXISTS TaskFlowUsers (
  id SERIAL PRIMARY KEY,
  "nameUser" VARCHAR(255) NOT NULL,
  "emailUser" VARCHAR(255) NOT NULL UNIQUE,
  "passwordUser" VARCHAR(255) NOT NULL
);

CREATE TABLE IF NOT EXISTS password_recovery_codes (
  email_user VARCHAR(255) PRIMARY KEY,
  code VARCHAR(6) NOT NULL,
  expires_at BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
