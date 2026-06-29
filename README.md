# SQL Playground — Modelo Académico MIT

Playground web para ejecutar consultas SQL **de solo lectura** contra una BD PostgreSQL con modelo académico tipo MIT (13 tablas). Frontend con Monaco, backend con FastAPI + asyncpg, BD en Postgres local. El backend sirve el build de Vite y se expone con cloudflared para la sustentación.

---

## Stack

| Capa     | Tecnología                                                |
|----------|-----------------------------------------------------------|
| Frontend | React 18 + Vite + TypeScript + @monaco-editor/react       |
| Backend  | FastAPI + asyncpg + sqlparse + slowapi                    |
| BD       | PostgreSQL local (puerto 5433, BD `proyecto_mit`)         |
| Demo     | Backend sirve el front + túnel público con cloudflared    |

---

## Estructura

```
sql-playground/
├── backend/     # API FastAPI
├── frontend/    # React + Vite
├── sql/         # DDL del rol y queries demo
└── README.md
```

---

## Seguridad implementada (`backend/security.py` + `main.py`)

1. **Conexión con `mit_readonly`**: rol con solo `SELECT` sobre `public` (`sql/create_readonly_role.sql`). El backend rechaza arrancar si no hay `DATABASE_URL`.
2. **Whitelist por sqlparse**: tras `strip_comments`, se hace `sqlparse.split`. Si hay >1 statement → 400. El primer keyword debe estar en `{SELECT, WITH, EXPLAIN, SHOW}` para `/api/query` y en `{SELECT, WITH}` para `/api/explain`.
3. **`SET LOCAL statement_timeout = '5s'`** dentro de una transacción `READ ONLY` por cada request.
4. **LIMIT forzado**: si la query no contiene `LIMIT`, se envuelve en `SELECT * FROM (<query>) AS sub LIMIT 1000`. `EXPLAIN` y `SHOW` no se envuelven.
5. **Rate limit**: 30 req/min por IP con slowapi (configurable vía `RATE_LIMIT`).
6. **CORS**: solo `ALLOWED_ORIGIN` (coma-separado si necesitas varios).

---

## Setup local (desarrollo)

Usa **Python 3.12** para el backend (los wheels de `asyncpg`/`pydantic` fijados en `requirements.txt` no compilan en 3.14).

**1. Backend**

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
# Edita .env con tu DATABASE_URL del rol mit_readonly
export $(grep -v '^#' .env | xargs)   # Windows PowerShell: usa $env:NOMBRE=...
uvicorn main:app --reload --port 8000
```

**2. Frontend**

El frontend usa rutas relativas (`/api/...`). Para `npm run dev` (puerto 5173) necesitas un proxy hacia el backend; lo más simple para la demo es buildear y dejar que el backend sirva el front (ver **Demo local con cloudflared**). Para desarrollo con hot-reload, agrega un proxy en `vite.config.ts`:

```bash
cd frontend
npm install
npm run dev   # requiere proxy /api -> http://localhost:8000 en vite.config.ts
```

Abre `http://localhost:5173`.

---

## Crear el rol `mit_readonly` en tu Postgres local

```bash
# Conéctate como superusuario a tu BD
psql -p 5433 -U postgres -d proyecto_mit -f sql/create_readonly_role.sql
```

Antes de correr el script edita el password (línea `CREATE ROLE ... PASSWORD '...'`). Verificación:

```bash
psql -p 5433 -U postgres -d proyecto_mit -c "\du mit_readonly"
psql -p 5433 -U postgres -d proyecto_mit -c "SELECT has_table_privilege('mit_readonly','estudiante','INSERT');"  # debe ser f
```

Y prueba conectar con el rol restringido:

```bash
psql "postgresql://mit_readonly:TU_PASS@localhost:5433/proyecto_mit" -c "SELECT count(*) FROM estudiante;"
```

---

## Demo local con cloudflared

El backend sirve el build estático del frontend, así que solo se expone **un** puerto (8000) con cloudflared.

**Una sola vez (setup):**

```bash
# a. Crear el rol read-only en tu Postgres local
psql -p 5433 -U postgres -d proyecto_mit -f sql/create_readonly_role.sql

# b. Buildear el frontend (genera frontend/dist)
cd frontend && npm install && npm run build && cd ..

# c. Instalar dependencias del backend
cd backend && pip install -r requirements.txt && cd ..
```

Antes del paso (a) edita el password en `sql/create_readonly_role.sql` y deja el mismo en `backend/.env` (`DATABASE_URL`).

**Cada vez que sustentes (dos terminales):**

```bash
# Terminal 1 — backend (sirve API + frontend)
cd backend && uvicorn main:app --port 8000

# Terminal 2 — túnel público
cloudflared tunnel --url http://localhost:8000
```

Copia la URL `https://....trycloudflare.com` que imprime cloudflared y compártela: ahí queda el playground completo (front + API).

---

## Endpoints

| Método | Path           | Body                | Respuesta                                                          |
|--------|----------------|---------------------|--------------------------------------------------------------------|
| GET    | `/api/health`  | —                   | `{ ok: true }`                                                     |
| POST   | `/api/query`   | `{ sql: string }`   | `{ columns, rows, row_count, elapsed_ms, truncated }`              |
| POST   | `/api/explain` | `{ sql: string }`   | `{ plan, elapsed_ms }`                                             |

Errores → HTTP 400 con `{ detail: string }`. Rate limit excedido → 429.

---

## Decisiones que tomé sin consultar

- **Schema asumido para las queries de ejemplo**: las columnas más comunes (`id`, `codigo`, `nombres`, `apellidos`, `nombre`, `puntaje`, `peso`, `estado`, `capacidad`, etc.). Si tus columnas se llaman distinto, ajusta solo `frontend/src/components/ExamplesPanel.tsx` y `sql/sample_queries.sql`.
- **Formato de EXPLAIN**: `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)`. El plan se devuelve como texto plano y se renderiza en `<pre>`.
- **Validación de LIMIT con regex `\blimit\b`**: si escribes literalmente `'limit'` como string en la query, el wrapping no se aplica. Para un playground demo es aceptable.
- **Transacción `read_only`**: además del rol restringido, abrimos la transacción con `readonly=True`. Defensa en profundidad.
- **Archivos añadidos no listados en el pedido**: `src/main.tsx`, `src/styles.css`, `tsconfig.json`, `tsconfig.node.json`. Son necesarios para que Vite/TSC compilen.
- **Pool asyncpg**: `min=1, max=5`. Suficiente para una demo de un solo presentador.
- **SSL**: el pool detecta `neon.tech` en el DSN y fuerza `ssl="require"`. Para local sin SSL no hace nada extra.

---

## Troubleshooting

- **CORS bloqueado**: en la demo el CORS está abierto (`allow_origins=["*"]`). Si lo restringes, asegúrate de incluir la URL `trycloudflare.com`.
- **`asyncpg.exceptions.InsufficientPrivilegeError`**: te conectaste con un rol distinto a `mit_readonly` o no corriste el script de grants.
- **Query cuelga 5s y devuelve error**: es el `statement_timeout`. Optimiza la consulta o agrega `LIMIT` explícito.
- **"Solo se permite una sentencia"**: estás mandando más de un statement separado por `;`. Manda uno solo.
- **El plan de EXPLAIN modifica datos**: imposible. El rol es SELECT-only y la transacción es read-only.
