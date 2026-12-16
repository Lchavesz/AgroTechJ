# AgroTech — Sistema de Telemetria e Irrigação

Arquitetura preparada para hospedagem separada em nuvem:

- **Backend (`backend/`)**: Web Service no **Render** (Docker ou Node.js)
- **Banco de Dados (`agrotech-db`)**: PostgreSQL gerenciado no **Render** (serviço separado vinculado via `DATABASE_URL`)
- **Frontend (`frontend/agrotech-frontend/`)**: Static Site / SPA React + Vite na **Vercel**

---

## 1. Deploy do Backend + PostgreSQL no Render

O arquivo [`render.yaml`](./render.yaml) na raiz já configura os dois serviços via **Render Blueprint**:

1. **`agrotech-db`** (PostgreSQL gerenciado)
2. **`agrotech-backend`** (Web Service usando `backend/Dockerfile`)

### Passos no Render

1. No painel do Render, clique em **New > Blueprint** e conecte este repositório.
2. O Render criará automaticamente o banco `agrotech-db` e o Web Service `agrotech-backend`, injetando `DATABASE_URL` do banco no backend e executando `npx prisma migrate deploy`.
3. Após publicar o frontend na Vercel, atualize a variável `CORS_ORIGIN` no serviço `agrotech-backend` com a URL da Vercel (ex.: `https://agrotech.vercel.app,https://*.vercel.app`).

### Variáveis de ambiente principais do Backend

Consulte [`backend/.env.example`](./backend/.env.example) para referência completa:

- `DATABASE_URL`: string de conexão PostgreSQL (injetada automaticamente pelo Render via `fromDatabase`).
- `CORS_ORIGIN`: origens permitidas separadas por vírgula (ex.: `https://seu-app.vercel.app,https://*.vercel.app`).
- `MQTT_BROKER_URL`: padrão `mqtt://127.0.0.1:1885` (broker Aedes interno) ou URL de um broker MQTT externo em nuvem.
- `BOMBA_VAZAO_LITROS_MINUTO`: vazão nominal da bomba em L/min (padrão `25.0`).
- `APP_TIMEZONE`: fuso horário para agregações (padrão `America/Sao_Paulo`).

---

## 2. Deploy do Frontend na Vercel

O projeto suporta deploy na Vercel tanto apontando para a **raiz do repositório** (via [`vercel.json`](./vercel.json)) quanto definindo o **Root Directory** como `frontend/agrotech-frontend` (via [`frontend/agrotech-frontend/vercel.json`](./frontend/agrotech-frontend/vercel.json)).

### Passos na Vercel

1. Importe este repositório na **Vercel**.
2. Em **Environment Variables**, adicione:
   - `VITE_API_URL` = URL pública do backend no Render (ex.: `https://agrotech-backend.onrender.com`)
3. Faça o deploy.
