-- =========================================================
-- Rol mit_readonly: solo SELECT sobre schema public.
-- Ejecutar como superusuario (postgres) sobre la BD académica.
-- Reemplaza el password y, si tu BD se llama distinto, el nombre.
-- =========================================================

-- 1) Crear el rol con login
CREATE ROLE mit_readonly WITH LOGIN PASSWORD 'CAMBIA_ESTE_PASSWORD';

-- 2) Permiso para conectarse a la base (ajusta el nombre si difiere)
GRANT CONNECT ON DATABASE academico TO mit_readonly;

-- 3) Acceso al schema public
GRANT USAGE ON SCHEMA public TO mit_readonly;

-- 4) SELECT en todas las tablas y vistas existentes del schema public
GRANT SELECT ON ALL TABLES IN SCHEMA public TO mit_readonly;

-- 5) SELECT en todas las secuencias del schema public
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO mit_readonly;

-- 6) Default privileges: cualquier tabla/secuencia futura también será SELECT-only
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT ON TABLES TO mit_readonly;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT ON SEQUENCES TO mit_readonly;

-- 7) Defensa en profundidad: nada de CREATE en public, nada para PUBLIC
REVOKE CREATE ON SCHEMA public FROM mit_readonly;
REVOKE ALL    ON SCHEMA public FROM PUBLIC;
REVOKE ALL    ON DATABASE academico FROM PUBLIC;

-- 8) Verificación rápida
-- \du mit_readonly
-- SELECT has_table_privilege('mit_readonly', 'estudiante', 'SELECT');  -- => t
-- SELECT has_table_privilege('mit_readonly', 'estudiante', 'INSERT');  -- => f
