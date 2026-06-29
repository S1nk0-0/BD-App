interface Example {
  id: string
  title: string
  sql: string
}

const EXAMPLES: Example[] = [
  {
    id: 'top-cursos',
    title: '1. Top cursos por matrícula',
    sql: `-- Top 10 cursos con más matrículas activas
SELECT c.codigo, c.nombre, COUNT(m.id) AS total_matriculas
FROM curso c
JOIN seccion   s ON s.curso_id = c.id
JOIN matricula m ON m.seccion_id = s.id
WHERE m.estado = 'activo'
GROUP BY c.id, c.codigo, c.nombre
ORDER BY total_matriculas DESC
LIMIT 10;`
  },
  {
    id: 'promedio-carrera',
    title: '2. Promedio de notas por carrera',
    sql: `-- Promedio general de calificaciones por carrera
SELECT car.nombre AS carrera,
       ROUND(AVG(cal.puntaje)::numeric, 2) AS promedio_general,
       COUNT(DISTINCT e.id)                AS estudiantes
FROM carrera     car
JOIN estudiante  e   ON e.carrera_id = car.id
JOIN matricula   m   ON m.estudiante_id = e.id
JOIN calificacion cal ON cal.matricula_id = m.id
GROUP BY car.id, car.nombre
ORDER BY promedio_general DESC;`
  },
  {
    id: 'secciones-llenas',
    title: '3. Secciones llenas con lista de espera',
    sql: `-- Secciones con cupos llenos y estudiantes en cola
SELECT c.codigo AS curso,
       s.id     AS seccion_id,
       a.codigo AS aula,
       a.capacidad,
       COUNT(*) FILTER (WHERE m.estado = 'activo')    AS activos,
       COUNT(*) FILTER (WHERE m.estado = 'en_espera') AS en_espera
FROM seccion   s
JOIN curso     c ON c.id = s.curso_id
JOIN aula      a ON a.id = s.aula_id
JOIN matricula m ON m.seccion_id = s.id
GROUP BY c.codigo, s.id, a.codigo, a.capacidad
HAVING COUNT(*) FILTER (WHERE m.estado = 'en_espera') > 0
ORDER BY en_espera DESC
LIMIT 20;`
  },
  {
    id: 'docentes-secciones',
    title: '4. Docentes con más secciones',
    sql: `-- Top 10 docentes por carga de secciones dictadas
SELECT d.codigo,
       d.nombres || ' ' || d.apellidos AS docente,
       COUNT(s.id) AS total_secciones
FROM docente d
JOIN seccion s ON s.docente_id = d.id
GROUP BY d.id, d.codigo, d.nombres, d.apellidos
ORDER BY total_secciones DESC
LIMIT 10;`
  },
  {
    id: 'ranking-estudiantes',
    title: '5. Ranking por promedio ponderado',
    sql: `-- Top 20 estudiantes por promedio ponderado de evaluaciones
WITH nota_por_curso AS (
  SELECT m.estudiante_id,
         cal.matricula_id,
         SUM(cal.puntaje * ev.peso) AS nota_final
  FROM calificacion cal
  JOIN evaluacion ev ON ev.id = cal.evaluacion_id
  JOIN matricula  m  ON m.id  = cal.matricula_id
  WHERE m.estado IN ('activo', 'completado')
  GROUP BY m.estudiante_id, cal.matricula_id
)
SELECT est.codigo,
       est.nombres || ' ' || est.apellidos      AS estudiante,
       car.nombre                                AS carrera,
       ROUND(AVG(npc.nota_final)::numeric, 2)    AS promedio_ponderado,
       COUNT(*)                                  AS cursos_evaluados
FROM nota_por_curso npc
JOIN estudiante est ON est.id = npc.estudiante_id
JOIN carrera    car ON car.id = est.carrera_id
GROUP BY est.id, est.codigo, est.nombres, est.apellidos, car.nombre
ORDER BY promedio_ponderado DESC
LIMIT 20;`
  }
]

interface Props {
  onSelect: (sql: string) => void
}

export default function ExamplesPanel({ onSelect }: Props) {
  return (
    <aside className="examples">
      <h2>Ejemplos</h2>
      <ul>
        {EXAMPLES.map((ex) => (
          <li key={ex.id}>
            <button onClick={() => onSelect(ex.sql)} className="example-btn">
              {ex.title}
            </button>
          </li>
        ))}
      </ul>
      <p className="hint">Click para cargar al editor.</p>
    </aside>
  )
}
