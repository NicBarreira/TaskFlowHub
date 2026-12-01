import type { Response } from 'express';
import { pool } from '../../../LoginPage/backend/config/db.js';
import type { AuthenticatedRequest } from '../../../LoginPage/backend/middleware/authMiddleware.js';

const VALID_STATUSES = ['ideias', 'progresso', 'conclusao'] as const;
type TaskStatus = (typeof VALID_STATUSES)[number];

interface TaskRow {
  id: number;
  user_id: number;
  title: string;
  status: TaskStatus;
  start_date: string | null;
  due_date: string | null;
  hours_spent: string | number;
  position: number;
  created_at: Date;
  updated_at: Date;
}

interface SubtaskRow {
  id: number;
  task_id: number;
  title: string;
  completed: boolean;
  position: number;
}

interface SubtaskInput {
  title: string;
  completed: boolean;
}

const TASK_RETURNING_COLUMNS = `
  id,
  user_id,
  title,
  status,
  to_char(start_date, 'YYYY-MM-DD') AS start_date,
  to_char(due_date, 'YYYY-MM-DD') AS due_date,
  hours_spent,
  position,
  created_at,
  updated_at
`;

function getSingleParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parsePositiveInt(raw: string | string[] | undefined): number | null {
  const value = getSingleParam(raw);
  if (!value) return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

function isValidStatus(value: unknown): value is TaskStatus {
  return typeof value === 'string' && (VALID_STATUSES as readonly string[]).includes(value);
}

function parseOptionalDate(value: unknown): { valid: boolean; date: string | null } {
  if (value === undefined || value === null || value === '') {
    return { valid: true, date: null };
  }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return { valid: false, date: null };
  }
  return { valid: true, date: value };
}

function parseHoursSpent(value: unknown): { valid: boolean; hours: number } {
  if (value === undefined || value === null || value === '') {
    return { valid: true, hours: 0 };
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 9999.99) {
    return { valid: false, hours: 0 };
  }
  return { valid: true, hours: Math.round(num * 100) / 100 };
}

function parseSubtasksInput(raw: unknown): SubtaskInput[] | null {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return null;

  const parsed: SubtaskInput[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const title = item.trim();
      if (title) parsed.push({ title, completed: false });
    } else if (typeof item === 'object' && item !== null) {
      const candidate = item as { title?: unknown; completed?: unknown };
      if (typeof candidate.title === 'string') {
        const title = candidate.title.trim();
        if (title) {
          parsed.push({
            title,
            completed: Boolean(candidate.completed),
          });
        }
      }
    }
  }
  return parsed;
}

function mapSubtask(row: SubtaskRow) {
  return {
    id: row.id,
    taskId: row.task_id,
    title: row.title,
    completed: row.completed,
    position: row.position,
  };
}

function mapTask(row: TaskRow, subtasks: SubtaskRow[]) {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    startDate: row.start_date,
    dueDate: row.due_date,
    hoursSpent: Number(row.hours_spent),
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    subtasks: subtasks.map(mapSubtask),
  };
}

export const listTasks = async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ erro: 'Não autenticado.' });
  }

  try {
    const tasksResult = await pool.query<TaskRow>(
      `SELECT ${TASK_RETURNING_COLUMNS}
       FROM tasks
       WHERE user_id = $1
       ORDER BY position ASC, id ASC;`,
      [req.user.id]
    );

    const taskIds = tasksResult.rows.map((task) => task.id);
    const subtasksByTask = new Map<number, SubtaskRow[]>();

    if (taskIds.length > 0) {
      const subtasksResult = await pool.query<SubtaskRow>(
        `SELECT id, task_id, title, completed, position
         FROM subtasks
         WHERE task_id = ANY($1::int[])
         ORDER BY position ASC, id ASC;`,
        [taskIds]
      );

      for (const sub of subtasksResult.rows) {
        const list = subtasksByTask.get(sub.task_id) ?? [];
        list.push(sub);
        subtasksByTask.set(sub.task_id, list);
      }
    }

    const tasks = tasksResult.rows.map((task) =>
      mapTask(task, subtasksByTask.get(task.id) ?? [])
    );

    return res.json({ tasks });
  } catch (error) {
    console.error('Erro ao listar tarefas:', error);
    return res.status(500).json({ erro: 'Erro interno ao buscar tarefas.' });
  }
};

export const createTask = async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ erro: 'Não autenticado.' });
  }

  const { title, status = 'ideias', startDate, dueDate, hoursSpent, subtasks } = req.body;

  if (typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ erro: 'O título do projeto/tarefa é obrigatório.' });
  }

  if (!isValidStatus(status)) {
    return res.status(400).json({ erro: 'Status inválido. Use ideias, progresso ou conclusao.' });
  }

  const parsedStart = parseOptionalDate(startDate);
  const parsedDue = parseOptionalDate(dueDate);
  if (!parsedStart.valid || !parsedDue.valid) {
    return res.status(400).json({ erro: 'Formato de data inválido. Use AAAA-MM-DD.' });
  }

  const parsedHours = parseHoursSpent(hoursSpent);
  if (!parsedHours.valid) {
    return res.status(400).json({ erro: 'Horas investidas inválidas.' });
  }

  const parsedSubtasks = parseSubtasksInput(subtasks);
  if (parsedSubtasks === null) {
    return res.status(400).json({ erro: 'Formato de subtasks inválido.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const posResult = await client.query<{ next_pos: number }>(
      `SELECT COALESCE(MAX(position), -1) + 1 AS next_pos
       FROM tasks
       WHERE user_id = $1 AND status = $2;`,
      [req.user.id, status]
    );
    const nextPosition = posResult.rows[0]?.next_pos ?? 0;

    const insertTaskResult = await client.query<TaskRow>(
      `INSERT INTO tasks (user_id, title, status, start_date, due_date, hours_spent, position)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${TASK_RETURNING_COLUMNS};`,
      [
        req.user.id,
        title.trim(),
        status,
        parsedStart.date,
        parsedDue.date,
        parsedHours.hours,
        nextPosition,
      ]
    );

    const createdTask = insertTaskResult.rows[0];
    if (!createdTask) {
      throw new Error('Falha ao criar tarefa.');
    }

    const insertedSubtasks: SubtaskRow[] = [];
    for (let i = 0; i < parsedSubtasks.length; i++) {
      const sub = parsedSubtasks[i];
      if (!sub) continue;
      const subResult = await client.query<SubtaskRow>(
        `INSERT INTO subtasks (task_id, title, completed, position)
         VALUES ($1, $2, $3, $4)
         RETURNING id, task_id, title, completed, position;`,
        [createdTask.id, sub.title, sub.completed, i]
      );
      if (subResult.rows[0]) {
        insertedSubtasks.push(subResult.rows[0]);
      }
    }

    await client.query('COMMIT');
    return res.status(201).json({ task: mapTask(createdTask, insertedSubtasks) });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erro ao criar tarefa:', error);
    return res.status(500).json({ erro: 'Erro interno ao criar tarefa.' });
  } finally {
    client.release();
  }
};

export const reorderTasks = async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ erro: 'Não autenticado.' });
  }

  const { items } = req.body;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ erro: 'Informe uma lista válida de tarefas para reordenar.' });
  }

  const ids: number[] = [];
  const statuses: TaskStatus[] = [];
  const positions: number[] = [];

  for (const item of items) {
    if (typeof item !== 'object' || item === null) {
      return res.status(400).json({ erro: 'Item de reordenação inválido.' });
    }
    const candidate = item as { id?: unknown; status?: unknown; position?: unknown };
    const id = Number(candidate.id);
    const position = Number(candidate.position);

    if (
      !Number.isInteger(id) ||
      id <= 0 ||
      !isValidStatus(candidate.status) ||
      !Number.isInteger(position) ||
      position < 0
    ) {
      return res.status(400).json({ erro: 'Dados de reordenação inválidos.' });
    }

    ids.push(id);
    statuses.push(candidate.status);
    positions.push(position);
  }

  try {
    await pool.query(
      `UPDATE tasks AS t
       SET status = v.status, position = v.position, updated_at = NOW()
       FROM UNNEST($1::int[], $2::text[], $3::int[]) AS v(id, status, position)
       WHERE t.id = v.id AND t.user_id = $4;`,
      [ids, statuses, positions, req.user.id]
    );

    return res.json({ mensagem: 'Ordem das tarefas atualizada com sucesso.' });
  } catch (error) {
    console.error('Erro ao reordenar tarefas:', error);
    return res.status(500).json({ erro: 'Erro interno ao reordenar tarefas.' });
  }
};

export const updateTask = async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ erro: 'Não autenticado.' });
  }

  const taskId = parsePositiveInt(req.params.id);
  if (!taskId) {
    return res.status(400).json({ erro: 'ID da tarefa inválido.' });
  }

  const { title, status, startDate, dueDate, hoursSpent, position, subtasks } = req.body;

  const updates: string[] = [];
  const values: unknown[] = [];
  let paramIndex = 1;

  if (title !== undefined) {
    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ erro: 'O título não pode ser vazio.' });
    }
    updates.push(`title = $${paramIndex++}`);
    values.push(title.trim());
  }

  if (status !== undefined) {
    if (!isValidStatus(status)) {
      return res.status(400).json({ erro: 'Status inválido.' });
    }
    updates.push(`status = $${paramIndex++}`);
    values.push(status);
  }

  if (startDate !== undefined) {
    const parsedStart = parseOptionalDate(startDate);
    if (!parsedStart.valid) {
      return res.status(400).json({ erro: 'Data de início inválida.' });
    }
    updates.push(`start_date = $${paramIndex++}`);
    values.push(parsedStart.date);
  }

  if (dueDate !== undefined) {
    const parsedDue = parseOptionalDate(dueDate);
    if (!parsedDue.valid) {
      return res.status(400).json({ erro: 'Data de entrega inválida.' });
    }
    updates.push(`due_date = $${paramIndex++}`);
    values.push(parsedDue.date);
  }

  if (hoursSpent !== undefined) {
    const parsedHours = parseHoursSpent(hoursSpent);
    if (!parsedHours.valid) {
      return res.status(400).json({ erro: 'Horas investidas inválidas.' });
    }
    updates.push(`hours_spent = $${paramIndex++}`);
    values.push(parsedHours.hours);
  }

  if (position !== undefined) {
    const posNum = Number(position);
    if (!Number.isInteger(posNum) || posNum < 0) {
      return res.status(400).json({ erro: 'Posição inválida.' });
    }
    updates.push(`position = $${paramIndex++}`);
    values.push(posNum);
  }

  const shouldSyncSubtasks = subtasks !== undefined;
  const parsedSubtasks = shouldSyncSubtasks ? parseSubtasksInput(subtasks) : [];
  if (parsedSubtasks === null) {
    return res.status(400).json({ erro: 'Formato de subtasks inválido.' });
  }

  if (updates.length === 0 && !shouldSyncSubtasks) {
    return res.status(400).json({ erro: 'Nenhum campo válido informado para atualização.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let updatedTask: TaskRow | undefined;

    if (updates.length > 0) {
      updates.push('updated_at = NOW()');
      values.push(taskId, req.user.id);

      const updateResult = await client.query<TaskRow>(
        `UPDATE tasks
         SET ${updates.join(', ')}
         WHERE id = $${paramIndex++} AND user_id = $${paramIndex}
         RETURNING ${TASK_RETURNING_COLUMNS};`,
        values
      );
      updatedTask = updateResult.rows[0];
    } else {
      const existingResult = await client.query<TaskRow>(
        `UPDATE tasks
         SET updated_at = NOW()
         WHERE id = $1 AND user_id = $2
         RETURNING ${TASK_RETURNING_COLUMNS};`,
        [taskId, req.user.id]
      );
      updatedTask = existingResult.rows[0];
    }

    if (!updatedTask) {
      await client.query('ROLLBACK');
      return res.status(404).json({ erro: 'Tarefa não encontrada.' });
    }

    let taskSubtasks: SubtaskRow[] = [];
    if (shouldSyncSubtasks) {
      await client.query('DELETE FROM subtasks WHERE task_id = $1;', [taskId]);
      for (let i = 0; i < parsedSubtasks.length; i++) {
        const sub = parsedSubtasks[i];
        if (!sub) continue;
        const subResult = await client.query<SubtaskRow>(
          `INSERT INTO subtasks (task_id, title, completed, position)
           VALUES ($1, $2, $3, $4)
           RETURNING id, task_id, title, completed, position;`,
          [taskId, sub.title, sub.completed, i]
        );
        if (subResult.rows[0]) {
          taskSubtasks.push(subResult.rows[0]);
        }
      }
    } else {
      const subResult = await client.query<SubtaskRow>(
        `SELECT id, task_id, title, completed, position
         FROM subtasks
         WHERE task_id = $1
         ORDER BY position ASC, id ASC;`,
        [taskId]
      );
      taskSubtasks = subResult.rows;
    }

    await client.query('COMMIT');
    return res.json({ task: mapTask(updatedTask, taskSubtasks) });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erro ao atualizar tarefa:', error);
    return res.status(500).json({ erro: 'Erro interno ao atualizar tarefa.' });
  } finally {
    client.release();
  }
};

export const deleteTask = async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ erro: 'Não autenticado.' });
  }

  const taskId = parsePositiveInt(req.params.id);
  if (!taskId) {
    return res.status(400).json({ erro: 'ID da tarefa inválido.' });
  }

  try {
    const result = await pool.query<{ id: number }>(
      'DELETE FROM tasks WHERE id = $1 AND user_id = $2 RETURNING id;',
      [taskId, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ erro: 'Tarefa não encontrada.' });
    }

    return res.json({ mensagem: 'Tarefa removida com sucesso.', id: taskId });
  } catch (error) {
    console.error('Erro ao excluir tarefa:', error);
    return res.status(500).json({ erro: 'Erro interno ao excluir tarefa.' });
  }
};

export const addSubtask = async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ erro: 'Não autenticado.' });
  }

  const taskId = parsePositiveInt(req.params.id);
  if (!taskId) {
    return res.status(400).json({ erro: 'ID da tarefa inválido.' });
  }

  const { title } = req.body;
  if (typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ erro: 'O título da subtask é obrigatório.' });
  }

  try {
    const ownerCheck = await pool.query<{ id: number }>(
      'SELECT id FROM tasks WHERE id = $1 AND user_id = $2;',
      [taskId, req.user.id]
    );

    if (ownerCheck.rows.length === 0) {
      return res.status(404).json({ erro: 'Tarefa não encontrada.' });
    }

    const posResult = await pool.query<{ next_pos: number }>(
      'SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM subtasks WHERE task_id = $1;',
      [taskId]
    );
    const nextPosition = posResult.rows[0]?.next_pos ?? 0;

    const result = await pool.query<SubtaskRow>(
      `INSERT INTO subtasks (task_id, title, completed, position)
       VALUES ($1, $2, FALSE, $3)
       RETURNING id, task_id, title, completed, position;`,
      [taskId, title.trim(), nextPosition]
    );

    const created = result.rows[0];
    if (!created) {
      return res.status(500).json({ erro: 'Falha ao criar subtask.' });
    }

    return res.status(201).json({ subtask: mapSubtask(created) });
  } catch (error) {
    console.error('Erro ao adicionar subtask:', error);
    return res.status(500).json({ erro: 'Erro interno ao adicionar subtask.' });
  }
};

export const updateSubtask = async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ erro: 'Não autenticado.' });
  }

  const subtaskId = parsePositiveInt(req.params.subtaskId);
  if (!subtaskId) {
    return res.status(400).json({ erro: 'ID da subtask inválido.' });
  }

  const { title, completed } = req.body;
  const updates: string[] = [];
  const values: unknown[] = [];
  let paramIndex = 1;

  if (title !== undefined) {
    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ erro: 'O título da subtask não pode ser vazio.' });
    }
    updates.push(`title = $${paramIndex++}`);
    values.push(title.trim());
  }

  if (completed !== undefined) {
    if (typeof completed !== 'boolean') {
      return res.status(400).json({ erro: 'O campo completed deve ser booleano.' });
    }
    updates.push(`completed = $${paramIndex++}`);
    values.push(completed);
  }

  if (updates.length === 0) {
    return res.status(400).json({ erro: 'Nenhum campo válido informado para atualização.' });
  }

  values.push(subtaskId, req.user.id);

  try {
    const result = await pool.query<SubtaskRow>(
      `UPDATE subtasks s
       SET ${updates.join(', ')}
       FROM tasks t
       WHERE s.id = $${paramIndex++}
         AND s.task_id = t.id
         AND t.user_id = $${paramIndex}
       RETURNING s.id, s.task_id, s.title, s.completed, s.position;`,
      values
    );

    const updated = result.rows[0];
    if (!updated) {
      return res.status(404).json({ erro: 'Subtask não encontrada.' });
    }

    return res.json({ subtask: mapSubtask(updated) });
  } catch (error) {
    console.error('Erro ao atualizar subtask:', error);
    return res.status(500).json({ erro: 'Erro interno ao atualizar subtask.' });
  }
};

export const deleteSubtask = async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ erro: 'Não autenticado.' });
  }

  const subtaskId = parsePositiveInt(req.params.subtaskId);
  if (!subtaskId) {
    return res.status(400).json({ erro: 'ID da subtask inválido.' });
  }

  try {
    const result = await pool.query<{ id: number }>(
      `DELETE FROM subtasks s
       USING tasks t
       WHERE s.id = $1
         AND s.task_id = t.id
         AND t.user_id = $2
       RETURNING s.id;`,
      [subtaskId, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ erro: 'Subtask não encontrada.' });
    }

    return res.json({ mensagem: 'Subtask removida com sucesso.', id: subtaskId });
  } catch (error) {
    console.error('Erro ao excluir subtask:', error);
    return res.status(500).json({ erro: 'Erro interno ao excluir subtask.' });
  }
};
