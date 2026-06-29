# SQL Playground — Modelo Académico MIT

Playground web para ejecutar consultas SQL **de solo lectura** contra una BD PostgreSQL con modelo académico tipo MIT (13 tablas). Frontend con Monaco, backend con FastAPI + asyncpg, BD en Neon, deploy en Render + Vercel.

---

## Stack

| Capa     | Tecnología                                                |
|----------|-----------------------------------------------------------|
| Frontend | React 18 + Vite + TypeScript + @monaco-editor/react       |
| Backend  | FastAPI + asyncpg + sqlparse + slowapi                    |
| BD       | PostgreSQL 16 en Neon (free tier)                         |
| Deploy   | Backend en Render (Docker, free), Frontend en Vercel      |

---

## Estructura

```
sql-playground/
├── backend/     # API FastAPI
├── frontend/    # React + Vite
├── sql/         # DDL del rol y queries demo
├── docker-compose.yml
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

## Setup local

### Opción A — `uvicorn` + `npm run dev` (recomendado para desarrollo)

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

```bash
cd frontend
npm install
cp .env.example .env
# .env: VITE_API_URL=http://localhost:8000
npm run dev
```

Abre `http://localhost:5173`.

### Opción B — `docker compose up`

Solo levanta el backend en Docker. El frontend sigue con `npm run dev`.

```bash
# en la raíz del repo
echo 'DATABASE_URL=postgresql://mit_readonly:PASS@HOST:5432/academico' > .env
docker compose up --build
# en otra terminal:
cd frontend && npm install && npm run dev
```

---

## Crear el rol `mit_readonly` en tu Postgres local

```bash
# Conéctate como superusuario a tu BD
psql -U postgres -d academico -f sql/create_readonly_role.sql
```

Antes de correr el script edita el password (línea `CREATE ROLE ... PASSWORD '...'`). Verificación:

```bash
psql -U postgres -d academico -c "\du mit_readonly"
psql -U postgres -d academico -c "SELECT has_table_privilege('mit_readonly','estudiante','INSERT');"  # debe ser f
```

Y prueba conectar con el rol restringido:

```bash
psql "postgresql://mit_readonly:TU_PASS@localhost:5432/academico" -c "SELECT count(*) FROM estudiante;"
```

---

## Deploy

### 1. Neon (BD)

1. Crea cuenta en `https://neon.tech` → **New Project** → región más cercana (US East suele tener menor latencia con Render Oregon).
2. Elige Postgres 16 y nombre `academico`.
3. Copia el **connection string** que termina en `?sslmode=require`. Vas a usar dos:
   - El de `postgres` (owner) para cargar el dump y crear el rol.
   - El de `mit_readonly` (que crearás abajo) para el backend.

#### Subir tu BD local a Neon con `pg_dump` / `pg_restore`

```bash
# 1) Dump en formato custom desde tu BD local (sin dueños ni ACLs para evitar conflictos)
pg_dump \
  --host=localhost --port=5432 --username=postgres \
  --format=custom --no-owner --no-acl \
  --file=academico.dump \
  academico

# 2) Restaurar a Neon (usa el connection string del owner postgres)
pg_restore \
  --no-owner --no-acl \
  --dbname="postgresql://USER:PASS@HOST.neon.tech/academico?sslmode=require" \
  academico.dump
```

Si tu BD tiene extensiones, primero créalas en Neon (`CREATE EXTENSION IF NOT EXISTS ...`). Neon soporta la mayoría pero no todas.

#### Crear el rol en Neon

```bash
psql "postgresql://USER:PASS@HOST.neon.tech/academico?sslmode=require" \
     -f sql/create_readonly_role.sql
```

Edita primero el nombre de la BD (`academico`) y el password en el script. Guarda el connection string como:

```
postgresql://mit_readonly:PASS@HOST.neon.tech/academico?sslmode=require
```

### 2. Render (backend)

1. `git push` el repo a GitHub.
2. En Render → **New** → **Blueprint** → conecta tu repo → detecta `backend/render.yaml`.
3. Cuando pida variables:
   - `DATABASE_URL` = el connection string de `mit_readonly` en Neon.
   - `ALLOWED_ORIGIN` = la URL final de Vercel (ej. `https://mi-playground.vercel.app`). Para el primer deploy puedes poner `*` y luego restringirlo.
4. Deploy. Render expone algo como `https://sql-playground-api.onrender.com`.
5. Prueba: `curl https://sql-playground-api.onrender.com/api/health`.

> **Render free** duerme tras inactividad: el primer request después de un rato tarda 30–60s. Para una demo está bien.

### 3. Vercel (frontend)

1. En Vercel → **Add New Project** → importa el repo.
2. **Root Directory**: `frontend`.
3. Framework: Vite (auto-detectado).
4. Build: `npm run build`. Output: `dist`.
5. Environment Variables:
   - `VITE_API_URL` = la URL pública de Render (`https://sql-playground-api.onrender.com`).
6. Deploy.
7. Copia la URL final (`https://...vercel.app`) y actualiza `ALLOWED_ORIGIN` en Render. Redeploy del backend.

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
- **Archivos añadidos no listados en el pedido**: `src/main.tsx`, `src/styles.css`, `tsconfig.json`, `tsconfig.node.json`, `docker-compose.yml`. Son necesarios para que Vite/TSC compilen y para que `docker compose up` funcione.
- **No incluí Dockerfile del frontend**: Vercel buildea directo desde el repo, así que sería peso muerto. Si lo necesitas, agrega uno con `node:20-alpine` + `npm run build` + `nginx`.
- **Pool asyncpg**: `min=1, max=5`. Render free tier no soporta más concurrencia útil que eso.
- **SSL**: el pool detecta `neon.tech` en el DSN y fuerza `ssl="require"`. Para local sin SSL no hace nada extra.

---

## Troubleshooting

- **CORS bloqueado**: verifica que `ALLOWED_ORIGIN` en Render coincida exacto con la URL de Vercel (sin slash al final).
- **`asyncpg.exceptions.InsufficientPrivilegeError`**: te conectaste con un rol distinto a `mit_readonly` o no corriste el script de grants.
- **Query cuelga 5s y devuelve error**: es el `statement_timeout`. Optimiza la consulta o agrega `LIMIT` explícito.
- **"Solo se permite una sentencia"**: estás mandando más de un statement separado por `;`. Manda uno solo.
- **El plan de EXPLAIN modifica datos**: imposible. El rol es SELECT-only y la transacción es read-only.
