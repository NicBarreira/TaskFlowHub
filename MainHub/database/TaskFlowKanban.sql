-- Execute após criar o banco TaskFlowHub e a tabela TaskFlowUsers (\c TaskFlowHub).

CREATE TABLE IF NOT EXISTS tasks (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES TaskFlowUsers(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ideias' CHECK (status IN ('ideias', 'progresso', 'conclusao')),
  start_date DATE,
  due_date DATE,
  hours_spent NUMERIC(6, 2) NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subtasks (
  id SERIAL PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_tasks_user_status ON tasks(user_id, status, position);
CREATE INDEX IF NOT EXISTS idx_subtasks_task_id ON subtasks(task_id, position);
