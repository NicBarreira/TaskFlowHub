const API_BASE_URL = '/api';
const LOGIN_PAGE_URL = '/LoginPage/frontend/index.html';

const STATUS_LIST = ['ideias', 'progresso', 'conclusao'];

let tasksState = [];
let editingTaskId = null;
let draggedTaskId = null;

function getToken() {
  return localStorage.getItem('taskflow_token');
}

function redirectToLogin() {
  localStorage.removeItem('taskflow_token');
  localStorage.removeItem('taskflow_user');
  window.location.href = LOGIN_PAGE_URL;
}

async function apiFetch(path, options = {}) {
  const token = getToken();
  if (!token) {
    redirectToLogin();
    throw new Error('Sessão não autenticada.');
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    redirectToLogin();
    throw new Error('Sessão expirada.');
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.erro || data.mensagem || 'Erro na requisição.');
  }

  return data;
}

function showBoardFeedback(message, type = 'error') {
  const banner = document.getElementById('board-feedback');
  const text = document.getElementById('board-feedback-text');
  if (!banner || !text) return;

  text.textContent = message;
  banner.className = `mx-6 mt-4 px-4 py-2.5 rounded-lg text-xs font-medium border flex items-center justify-between shrink-0 ${
    type === 'error'
      ? 'bg-red-500/10 border-red-500/30 text-red-300'
      : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
  }`;
  banner.classList.remove('hidden');
}

function hideBoardFeedback() {
  const banner = document.getElementById('board-feedback');
  if (banner) banner.classList.add('hidden');
}

function formatShortDate(isoDate) {
  if (!isoDate) return null;
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

function formatHours(hours) {
  const numeric = Number(hours) || 0;
  return Number.isInteger(numeric) ? `${numeric}h` : `${numeric}h`;
}

function getTodayIsoDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isTaskOverdue(task) {
  if (!task.dueDate || task.status === 'conclusao') return false;
  return task.dueDate < getTodayIsoDate();
}

function computeProgress(task) {
  const subtasks = task.subtasks || [];
  if (subtasks.length === 0) {
    return task.status === 'conclusao' ? 100 : 0;
  }
  const doneCount = subtasks.filter((sub) => sub.completed).length;
  return Math.round((doneCount / subtasks.length) * 100);
}

function createTaskCardElement(task) {
  const isDone = task.status === 'conclusao';
  const overdue = isTaskOverdue(task);
  const subtasks = task.subtasks || [];
  const completedSubtasks = subtasks.filter((s) => s.completed).length;
  const progress = computeProgress(task);

  const card = document.createElement('div');
  card.className = `task-card bg-[#1c2128] border border-gray-700 rounded-md p-3 hover:border-gray-600 transition-all ${
    isDone ? 'opacity-65 hover:opacity-100' : ''
  }`;
  card.draggable = true;
  card.dataset.taskId = String(task.id);

  card.addEventListener('dragstart', (ev) => {
    draggedTaskId = task.id;
    ev.dataTransfer.setData('text/plain', String(task.id));
    setTimeout(() => card.classList.add('dragging'), 0);
  });

  card.addEventListener('dragend', () => {
    card.classList.remove('dragging');
    draggedTaskId = null;
    document.querySelectorAll('.kanban-column').forEach((col) => {
      col.classList.remove('drag-over');
    });
  });

  // Header row (title + edit/check actions)
  const header = document.createElement('div');
  header.className = 'flex justify-between items-start mb-2 gap-2';

  const title = document.createElement('h3');
  title.className = `text-sm font-medium ${
    isDone ? 'text-gray-400 line-through' : 'text-gray-200'
  }`;
  title.textContent = task.title;

  const actions = document.createElement('div');
  actions.className = 'flex items-center gap-2 shrink-0';

  if (isDone) {
    const checkIcon = document.createElement('span');
    checkIcon.className = 'text-blue-500';
    checkIcon.innerHTML = '<i class="fa-solid fa-check text-xs"></i>';
    actions.appendChild(checkIcon);
  }

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.title = 'Editar ou excluir projeto';
  editBtn.className = 'text-gray-500 hover:text-gray-300 transition-colors px-1';
  editBtn.innerHTML = '<i class="fa-solid fa-ellipsis"></i>';
  editBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    openTaskModal(task);
  });
  actions.appendChild(editBtn);

  header.appendChild(title);
  header.appendChild(actions);
  card.appendChild(header);

  // Overdue badge
  if (overdue) {
    const badgeWrap = document.createElement('div');
    badgeWrap.className = 'mb-2';
    const badge = document.createElement('span');
    badge.className =
      'inline-flex items-center text-[10px] font-medium text-red-400 bg-red-400/10 border border-red-400/20 px-1.5 py-0.5 rounded';
    badge.textContent = 'Atrasado';
    badgeWrap.appendChild(badge);
    card.appendChild(badgeWrap);
  }

  // Dates + hours row
  const metaWrap = document.createElement('div');
  metaWrap.className = `flex justify-between text-xs mb-3 ${
    isDone ? 'text-gray-500' : 'text-gray-400'
  }`;

  const dateSpan = document.createElement('span');
  const startStr = formatShortDate(task.startDate);
  const dueStr = formatShortDate(task.dueDate);

  if (startStr || dueStr) {
    if (startStr) {
      dateSpan.appendChild(document.createTextNode(`${startStr} - `));
    } else {
      dateSpan.appendChild(document.createTextNode('Prazo: '));
    }
    const dueNode = document.createElement('span');
    if (overdue) dueNode.className = 'text-red-400';
    dueNode.textContent = dueStr || 'Sem prazo';
    dateSpan.appendChild(dueNode);
  } else {
    dateSpan.textContent = 'Sem datas';
  }

  const hoursSpan = document.createElement('span');
  hoursSpan.innerHTML = `<i class="fa-solid fa-code ${
    isDone ? 'text-gray-600' : 'text-gray-500'
  } mr-1"></i>`;
  hoursSpan.appendChild(document.createTextNode(formatHours(task.hoursSpent)));

  metaWrap.appendChild(dateSpan);
  metaWrap.appendChild(hoursSpan);
  card.appendChild(metaWrap);

  // Progress bar
  const progressWrap = document.createElement('div');
  progressWrap.className = 'mb-3';

  const progressLabels = document.createElement('div');
  progressLabels.className = 'flex justify-between text-xs mb-1';

  const progressText = document.createElement('span');
  progressText.className = 'text-gray-500';
  progressText.textContent = 'Progresso';

  const progressPct = document.createElement('span');
  progressPct.className = `${isDone ? 'text-blue-500' : 'text-blue-400'} font-medium`;
  progressPct.textContent = `${progress}%`;

  progressLabels.appendChild(progressText);
  progressLabels.appendChild(progressPct);

  const barTrack = document.createElement('div');
  barTrack.className = 'w-full bg-gray-800 rounded-full h-1';

  const barFill = document.createElement('div');
  barFill.className = 'bg-blue-500 h-1 rounded-full transition-all duration-200';
  barFill.style.width = `${progress}%`;

  barTrack.appendChild(barFill);
  progressWrap.appendChild(progressLabels);
  progressWrap.appendChild(barTrack);
  card.appendChild(progressWrap);

  // Subtasks
  if (subtasks.length > 0) {
    const subtasksWrap = document.createElement('div');
    subtasksWrap.className = 'space-y-1';

    const subHeader = document.createElement('p');
    subHeader.className = `text-[11px] mb-1 ${isDone ? 'text-gray-600' : 'text-gray-500'}`;
    subHeader.textContent = `Subtasks (${completedSubtasks}/${subtasks.length})`;
    subtasksWrap.appendChild(subHeader);

    subtasks.forEach((sub) => {
      const label = document.createElement('label');
      label.className = `flex items-center text-xs gap-2 cursor-pointer ${
        sub.completed ? 'text-gray-500 line-through' : 'text-gray-300'
      }`;

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = sub.completed;
      checkbox.className =
        'form-checkbox h-3 w-3 rounded-sm bg-gray-800 border-gray-600 text-blue-500 focus:ring-0 focus:ring-offset-0 cursor-pointer';

      checkbox.addEventListener('change', async () => {
        const nextCompleted = checkbox.checked;
        sub.completed = nextCompleted;
        renderBoard();

        try {
          await apiFetch(`/subtasks/${sub.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ completed: nextCompleted }),
          });
        } catch (error) {
          sub.completed = !nextCompleted;
          renderBoard();
          showBoardFeedback(error.message || 'Não foi possível atualizar a subtask.');
        }
      });

      const subTitle = document.createElement('span');
      subTitle.textContent = sub.title;

      label.appendChild(checkbox);
      label.appendChild(subTitle);
      subtasksWrap.appendChild(label);
    });

    card.appendChild(subtasksWrap);
  }

  return card;
}

function renderBoard() {
  STATUS_LIST.forEach((status) => {
    const listEl = document.getElementById(`col-${status}`);
    const countEl = document.getElementById(`count-${status}`);
    if (!listEl || !countEl) return;

    const columnTasks = tasksState
      .filter((task) => task.status === status)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.id - b.id);
    countEl.textContent = String(columnTasks.length);
    listEl.innerHTML = '';

    if (columnTasks.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'text-xs text-gray-600 text-center py-6 select-none';
      empty.textContent = 'Nenhum projeto nesta coluna';
      listEl.appendChild(empty);
      return;
    }

    columnTasks.forEach((task) => {
      listEl.appendChild(createTaskCardElement(task));
    });
  });
}

function getDragAfterTaskId(listEl, clientY) {
  const draggableCards = [...listEl.querySelectorAll('.task-card:not(.dragging)')];
  let closest = { offset: Number.NEGATIVE_INFINITY, taskId: null };

  for (const card of draggableCards) {
    const box = card.getBoundingClientRect();
    const offset = clientY - box.top - box.height / 2;
    if (offset < 0 && offset > closest.offset) {
      closest = { offset, taskId: Number(card.dataset.taskId) };
    }
  }

  return closest.taskId;
}

function setupDragAndDrop() {
  document.querySelectorAll('.kanban-column').forEach((column) => {
    const targetStatus = column.dataset.status;
    const listEl = column.querySelector('.task-list');

    column.addEventListener('dragover', (ev) => {
      ev.preventDefault();
      column.classList.add('drag-over');
    });

    column.addEventListener('dragleave', () => {
      column.classList.remove('drag-over');
    });

    column.addEventListener('drop', async (ev) => {
      ev.preventDefault();
      column.classList.remove('drag-over');

      const rawId = ev.dataTransfer.getData('text/plain') || String(draggedTaskId || '');
      const taskId = Number(rawId);
      if (!taskId || !targetStatus || !listEl) return;

      const draggedTask = tasksState.find((item) => item.id === taskId);
      if (!draggedTask) return;

      const previousSnapshot = tasksState.map((item) => ({
        id: item.id,
        status: item.status,
        position: item.position,
      }));

      const afterTaskId = getDragAfterTaskId(listEl, ev.clientY);
      const sourceStatus = draggedTask.status;

      const targetColumnTasks = tasksState
        .filter((item) => item.status === targetStatus && item.id !== taskId)
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.id - b.id);

      draggedTask.status = targetStatus;

      if (afterTaskId === null) {
        targetColumnTasks.push(draggedTask);
      } else {
        const insertIndex = targetColumnTasks.findIndex((item) => item.id === afterTaskId);
        if (insertIndex === -1) {
          targetColumnTasks.push(draggedTask);
        } else {
          targetColumnTasks.splice(insertIndex, 0, draggedTask);
        }
      }

      const reorderPayload = [];
      targetColumnTasks.forEach((item, index) => {
        item.position = index;
        reorderPayload.push({ id: item.id, status: targetStatus, position: index });
      });

      if (sourceStatus !== targetStatus) {
        const sourceColumnTasks = tasksState
          .filter((item) => item.status === sourceStatus)
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.id - b.id);

        sourceColumnTasks.forEach((item, index) => {
          item.position = index;
          reorderPayload.push({ id: item.id, status: sourceStatus, position: index });
        });
      }

      renderBoard();

      try {
        await apiFetch('/tasks/reorder', {
          method: 'PATCH',
          body: JSON.stringify({ items: reorderPayload }),
        });
      } catch (error) {
        previousSnapshot.forEach((prev) => {
          const item = tasksState.find((t) => t.id === prev.id);
          if (item) {
            item.status = prev.status;
            item.position = prev.position;
          }
        });
        renderBoard();
        showBoardFeedback(error.message || 'Falha ao reordenar o projeto.');
      }
    });
  });
}

function addSubtaskModalRow(title = '', completed = false) {
  const container = document.getElementById('modal-subtasks-list');
  if (!container) return;

  const row = document.createElement('div');
  row.className = 'flex items-center gap-2 subtask-row';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = completed;
  checkbox.className =
    'subtask-completed form-checkbox h-3.5 w-3.5 rounded-sm bg-[#0f1115] border-gray-600 text-blue-500 focus:ring-0 shrink-0';

  const input = document.createElement('input');
  input.type = 'text';
  input.value = title;
  input.placeholder = 'Descrição da subtask';
  input.className =
    'subtask-title flex-1 px-2.5 py-1.5 bg-[#0f1115] border border-gray-700 rounded-md text-xs text-gray-100 placeholder-gray-500 focus:outline-none focus:border-blue-500';

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.title = 'Remover subtask';
  removeBtn.className = 'text-gray-500 hover:text-red-400 px-1.5 py-1 transition-colors';
  removeBtn.innerHTML = '<i class="fa-solid fa-xmark text-xs"></i>';
  removeBtn.addEventListener('click', () => row.remove());

  row.appendChild(checkbox);
  row.appendChild(input);
  row.appendChild(removeBtn);
  container.appendChild(row);
}

function setModalFeedback(message = '') {
  const box = document.getElementById('modal-feedback');
  if (!box) return;
  if (!message) {
    box.textContent = '';
    box.classList.add('hidden');
    return;
  }
  box.textContent = message;
  box.classList.remove('hidden');
}

function openTaskModal(task = null) {
  const modal = document.getElementById('task-modal');
  const modalTitle = document.getElementById('modal-title');
  const titleInput = document.getElementById('task-title');
  const statusSelect = document.getElementById('task-status');
  const hoursInput = document.getElementById('task-hours');
  const startInput = document.getElementById('task-start-date');
  const dueInput = document.getElementById('task-due-date');
  const subtasksList = document.getElementById('modal-subtasks-list');
  const deleteBtn = document.getElementById('btn-delete-task');

  if (!modal || !titleInput || !statusSelect || !hoursInput || !startInput || !dueInput || !subtasksList) {
    return;
  }

  setModalFeedback('');
  subtasksList.innerHTML = '';

  if (task) {
    editingTaskId = task.id;
    modalTitle.textContent = 'Editar Projeto';
    titleInput.value = task.title;
    statusSelect.value = task.status;
    hoursInput.value = String(task.hoursSpent ?? 0);
    startInput.value = task.startDate || '';
    dueInput.value = task.dueDate || '';
    (task.subtasks || []).forEach((sub) => addSubtaskModalRow(sub.title, sub.completed));
    if (deleteBtn) {
      deleteBtn.dataset.confirm = 'false';
      deleteBtn.innerHTML = '<i class="fa-solid fa-trash mr-1"></i> Excluir Projeto';
      deleteBtn.classList.remove('hidden');
    }
  } else {
    editingTaskId = null;
    modalTitle.textContent = 'Novo Projeto';
    titleInput.value = '';
    statusSelect.value = 'ideias';
    hoursInput.value = '0';
    startInput.value = getTodayIsoDate();
    dueInput.value = '';
    addSubtaskModalRow();
    if (deleteBtn) {
      deleteBtn.dataset.confirm = 'false';
      deleteBtn.classList.add('hidden');
    }
  }

  modal.classList.remove('hidden');
  titleInput.focus();
}

function closeTaskModal() {
  const modal = document.getElementById('task-modal');
  if (modal) modal.classList.add('hidden');
  editingTaskId = null;
}

function collectSubtasksFromModal() {
  const rows = document.querySelectorAll('#modal-subtasks-list .subtask-row');
  const subtasks = [];
  rows.forEach((row) => {
    const titleInput = row.querySelector('.subtask-title');
    const completedInput = row.querySelector('.subtask-completed');
    const title = titleInput?.value.trim() || '';
    if (title) {
      subtasks.push({
        title,
        completed: Boolean(completedInput?.checked),
      });
    }
  });
  return subtasks;
}

async function handleTaskFormSubmit(ev) {
  ev.preventDefault();
  setModalFeedback('');

  const title = document.getElementById('task-title')?.value.trim() || '';
  const status = document.getElementById('task-status')?.value || 'ideias';
  const hoursSpent = Number(document.getElementById('task-hours')?.value || 0);
  const startDate = document.getElementById('task-start-date')?.value || null;
  const dueDate = document.getElementById('task-due-date')?.value || null;
  const subtasks = collectSubtasksFromModal();

  if (!title) {
    setModalFeedback('Informe o título do projeto.');
    return;
  }

  const saveBtn = document.getElementById('btn-save-task');
  if (saveBtn) saveBtn.disabled = true;

  const payload = { title, status, hoursSpent, startDate, dueDate, subtasks };

  try {
    if (editingTaskId !== null) {
      const data = await apiFetch(`/tasks/${editingTaskId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      const idx = tasksState.findIndex((t) => t.id === editingTaskId);
      if (idx !== -1 && data.task) {
        tasksState[idx] = data.task;
      }
    } else {
      const data = await apiFetch('/tasks', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (data.task) {
        tasksState.push(data.task);
      }
    }

    closeTaskModal();
    renderBoard();
  } catch (error) {
    setModalFeedback(error.message || 'Erro ao salvar projeto.');
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
}

async function handleDeleteTask() {
  if (editingTaskId === null) return;
  const deleteBtn = document.getElementById('btn-delete-task');
  if (deleteBtn && deleteBtn.dataset.confirm !== 'true') {
    deleteBtn.dataset.confirm = 'true';
    deleteBtn.innerHTML = '<i class="fa-solid fa-triangle-exclamation mr-1"></i> Confirmar exclusão?';
    return;
  }

  const targetId = editingTaskId;
  if (deleteBtn) deleteBtn.disabled = true;

  try {
    await apiFetch(`/tasks/${targetId}`, { method: 'DELETE' });
    tasksState = tasksState.filter((task) => task.id !== targetId);
    closeTaskModal();
    renderBoard();
  } catch (error) {
    setModalFeedback(error.message || 'Erro ao excluir projeto.');
  } finally {
    if (deleteBtn) {
      deleteBtn.disabled = false;
      deleteBtn.dataset.confirm = 'false';
      deleteBtn.innerHTML = '<i class="fa-solid fa-trash mr-1"></i> Excluir Projeto';
    }
  }
}

function hydrateUserDisplay() {
  const userNameEl = document.getElementById('user-name-display');
  if (!userNameEl) return;

  try {
    const rawUser = localStorage.getItem('taskflow_user');
    if (rawUser) {
      const user = JSON.parse(rawUser);
      if (user?.nameUser) {
        userNameEl.textContent = user.nameUser;
      }
    }
  } catch {
    // Ignora JSON inválido no localStorage
  }
}

async function initMainHub() {
  if (!getToken()) {
    redirectToLogin();
    return;
  }

  hydrateUserDisplay();
  setupDragAndDrop();

  document.getElementById('btn-new-project')?.addEventListener('click', () => openTaskModal());
  document.getElementById('btn-close-modal')?.addEventListener('click', closeTaskModal);
  document.getElementById('btn-cancel-modal')?.addEventListener('click', closeTaskModal);
  document.getElementById('btn-add-subtask-row')?.addEventListener('click', () => addSubtaskModalRow());
  document.getElementById('task-form')?.addEventListener('submit', handleTaskFormSubmit);
  document.getElementById('btn-delete-task')?.addEventListener('click', handleDeleteTask);
  document.getElementById('board-feedback-close')?.addEventListener('click', hideBoardFeedback);
  document.getElementById('btn-logout')?.addEventListener('click', redirectToLogin);

  document.getElementById('task-modal')?.addEventListener('click', (ev) => {
    if (ev.target.id === 'task-modal') closeTaskModal();
  });

  try {
    const [meData, tasksData] = await Promise.all([
      apiFetch('/me'),
      apiFetch('/tasks'),
    ]);

    if (meData.usuario) {
      localStorage.setItem('taskflow_user', JSON.stringify(meData.usuario));
      hydrateUserDisplay();
    }

    tasksState = tasksData.tasks || [];
    renderBoard();
  } catch (error) {
    showBoardFeedback(error.message || 'Não foi possível carregar suas tarefas.');
  }
}

document.addEventListener('DOMContentLoaded', initMainHub);
