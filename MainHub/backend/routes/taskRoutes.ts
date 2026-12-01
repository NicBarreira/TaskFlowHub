import { Router } from 'express';
import {
  listTasks,
  createTask,
  reorderTasks,
  updateTask,
  deleteTask,
  addSubtask,
  updateSubtask,
  deleteSubtask,
} from '../controllers/taskController.js';
import { authenticateToken } from '../../../LoginPage/backend/middleware/authMiddleware.js';

export const taskRoutes = Router();

taskRoutes.use(authenticateToken);

taskRoutes.get('/tasks', listTasks);
taskRoutes.post('/tasks', createTask);
taskRoutes.patch('/tasks/reorder', reorderTasks);
taskRoutes.patch('/tasks/:id', updateTask);
taskRoutes.delete('/tasks/:id', deleteTask);

taskRoutes.post('/tasks/:id/subtasks', addSubtask);
taskRoutes.patch('/subtasks/:subtaskId', updateSubtask);
taskRoutes.delete('/subtasks/:subtaskId', deleteSubtask);
