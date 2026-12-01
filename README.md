# TaskFlowHub

Uma plataforma web full-stack para gestão de projetos e tarefas, com interface Kanban interativa e fluxo completo de autenticação JWT e recuperação de senha.

---

## 📌 Visão Geral

O **TaskFlowHub** é composto por uma arquitetura desacoplada servida por uma API Express:
- **Frontend:** Desenvolvido em HTML5, JavaScript Vanilla e estilizado com Tailwind CSS e CSS customizado (efeitos de glassmorphism e spotlight interativo na autenticação, e dashboard Kanban com drag-and-drop e persistência na API).
- **Backend:** Desenvolvido em Node.js com Express e TypeScript (executado via `tsx`), seguindo o padrão MVC com middleware de autenticação JWT.
- **Banco de Dados:** PostgreSQL com pooling de conexões via biblioteca `pg` para usuários, códigos de recuperação OTP, projetos/tarefas e subtasks.
- **Comunicação por E-mail:** Envio de código OTP de 6 dígitos via Nodemailer para redefinição de credenciais.

---

## 📁 Estrutura do Projeto

```
TaskFlowHub/
├── LoginPage/
│   ├── backend/
│   │   ├── config/          # Configuração de banco de dados (db.ts)
│   │   ├── controllers/     # Regras de negócio de autenticação (authController.ts)
│   │   ├── middleware/      # Autenticação JWT (authMiddleware.ts)
│   │   ├── routes/          # Endpoints de autenticação (authRoutes.ts)
│   │   ├── service/         # Serviço de disparo de e-mails (mailService.ts)
│   │   └── server.ts        # Ponto de entrada da API Express + estáticos
│   ├── database/
│   │   └── TaskFlowUser.sql # Scripts DDL do PostgreSQL (usuários e códigos OTP)
│   └── frontend/
│       ├── css/             # Folhas de estilo da autenticação
│       ├── js/              # Lógica da interface, formulários e spotlight
│       └── index.html       # Tela de login, cadastro e recuperação
├── MainHub/
│   ├── backend/
│   │   ├── controllers/     # Regras de negócio do Kanban (taskController.ts)
│   │   └── routes/          # Endpoints do Kanban (taskRoutes.ts)
│   ├── database/
│   │   └── TaskFlowKanban.sql # Scripts DDL do PostgreSQL (tarefas e subtasks)
│   └── frontend/
│       ├── css/             # Folhas de estilo do painel Kanban
│       ├── js/              # Integração com API, drag-and-drop, modal e subtasks (app.js)
│       └── index.html       # Dashboard principal (Kanban)
├── .env.example             # Modelo de variáveis de ambiente
├── package.json             # Dependências e scripts do projeto
├── tsconfig.json            # Configuração do TypeScript
└── README.md                # Documentação do projeto
```

---

## 🚀 Tecnologias Utilizadas

- **Runtime & Linguagem:** [Node.js](https://nodejs.org/) (v20+), [TypeScript](https://www.typescriptlang.org/)
- **Servidor Web:** [Express](https://expressjs.com/)
- **Banco de Dados:** [PostgreSQL](https://www.postgresql.org/)
- **Criptografia & Segurança:** [bcrypt](https://www.npmjs.com/package/bcrypt), [jsonwebtoken](https://www.npmjs.com/package/jsonwebtoken), [CORS](https://www.npmjs.com/package/cors)
- **Envio de E-mails:** [Nodemailer](https://nodemailer.com/)
- **Estilização Frontend:** [Tailwind CSS](https://tailwindcss.com/), CSS3 moderno

---

## ⚙️ Pré-requisitos

Antes de iniciar, certifique-se de possuir instalado em sua máquina:
- **Node.js** (versão 20 ou superior)
- **npm** (gerenciador de pacotes integrado ao Node)
- **PostgreSQL** instalado e em execução

---

## 🔧 Configuração e Instalação

1. **Clone o repositório:**
   ```bash
   git clone https://github.com/NicBarreira/TaskFlowHub.git
   cd TaskFlowHub
   ```

2. **Instale as dependências:**
   ```bash
   npm install
   ```

3. **Configure as Variáveis de Ambiente:**
   Copie o arquivo `.env.example` para `.env` na raiz do projeto e preencha suas credenciais:
   ```env
   PORT=3000
   JWT_SECRET=troque_por_uma_chave_secreta_forte_e_aleatoria

   # Banco de Dados PostgreSQL
   DB_USER=seu_usuario
   DB_HOST=localhost
   DB_NAME=TaskFlowHub
   DB_PASSWORD=sua_senha
   DB_PORT=5432

   # Serviço de Envio de E-mail (SMTP)
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=seu_email@gmail.com
   SMTP_PASS=sua_senha_de_aplicativo
   ```

4. **Inicialize o Banco de Dados:**
   Crie o banco `TaskFlowHub` no PostgreSQL e execute os scripts SQL em `LoginPage/database/TaskFlowUser.sql` e `MainHub/database/TaskFlowKanban.sql`:
   ```bash
   createdb -U seu_usuario TaskFlowHub
   psql -U seu_usuario -d TaskFlowHub -f LoginPage/database/TaskFlowUser.sql
   psql -U seu_usuario -d TaskFlowHub -f MainHub/database/TaskFlowKanban.sql
   ```

---

## 🏃 Executando a Aplicação

1. **Inicie o servidor Backend:**
   ```bash
   npm run dev
   ```
   O servidor iniciará em `http://localhost:3000` e servirá tanto a API quanto os arquivos estáticos do frontend.

2. **Acesse as Interfaces:**
   - **Autenticação:** Acesse `http://localhost:3000/` (redireciona para `/LoginPage/frontend/index.html`).
   - **Kanban (MainHub):** Após fazer login, você será redirecionado automaticamente para `/MainHub/frontend/index.html`.

3. **Verificação de tipos TypeScript:**
   ```bash
   npm run typecheck
   ```

---

## 🔌 Endpoints da API

### Autenticação e Usuários

| Método | Endpoint | Auth | Descrição |
|---|---|---|---|
| `POST` | `/api/usuarios` | Pública | Cadastra um novo usuário (nome, e-mail e senha com hash bcrypt). |
| `POST` | `/api/login` | Pública | Realiza a autenticação e retorna um token JWT (validade de 8h). |
| `POST` | `/api/forgot-password` | Pública | Dispara o e-mail com código OTP de 6 dígitos para recuperação de senha. |
| `POST` | `/api/verify-code` | Pública | Valida se o código de 6 dígitos informado é válido e está dentro do prazo. |
| `POST` | `/api/reset-password` | Pública | Redefine a senha do usuário utilizando o código validado. |
| `GET` | `/api/me` | Bearer JWT | Retorna os dados do usuário autenticado. |
| `GET` | `/api/usuarios` | Bearer JWT | Lista os usuários cadastrados (id, nome e e-mail). |

### Kanban (Projetos, Tarefas e Subtasks)

Todos os endpoints abaixo exigem o cabeçalho `Authorization: Bearer <token>`.

| Método | Endpoint | Descrição |
|---|---|---|
| `GET` | `/api/tasks` | Lista todos os projetos/tarefas do usuário autenticado com suas subtasks. |
| `POST` | `/api/tasks` | Cria um novo projeto/tarefa com subtasks opcionais. |
| `PATCH` | `/api/tasks/reorder` | Reordena tarefas dentro ou entre colunas (`ideias`, `progresso`, `conclusao`). |
| `PATCH` | `/api/tasks/:id` | Atualiza título, coluna (`ideias`, `progresso`, `conclusao`), datas, horas ou subtasks. |
| `DELETE` | `/api/tasks/:id` | Exclui um projeto/tarefa do usuário autenticado. |
| `POST` | `/api/tasks/:id/subtasks` | Adiciona uma subtask a uma tarefa existente. |
| `PATCH` | `/api/subtasks/:subtaskId` | Atualiza título ou estado (`completed`) de uma subtask. |
| `DELETE` | `/api/subtasks/:subtaskId` | Remove uma subtask. |

---

## 📄 Licença

Este projeto é open-source e está sob a licença [MIT](LICENSE).
