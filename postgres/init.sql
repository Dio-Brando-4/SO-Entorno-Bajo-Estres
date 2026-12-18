-- ------------------------------------------------------------
-- Inicialización de la base de datos del entorno
-- Se ejecuta automáticamente la primera vez que se crea el
-- volumen de PostgreSQL.
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS metricas (
    id          BIGSERIAL PRIMARY KEY,
    creado_en   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    cpu_pct     NUMERIC(5, 2) NOT NULL,
    memoria_pct NUMERIC(5, 2) NOT NULL,
    disco_pct   NUMERIC(5, 2),
    carga_1m    NUMERIC(8, 2),
    host        TEXT
);

CREATE INDEX IF NOT EXISTS idx_metricas_creado_en
    ON metricas (creado_en DESC);

-- Vista de apoyo para consultas rápidas desde pgAdmin o Jupyter.
CREATE OR REPLACE VIEW resumen_metricas AS
SELECT
    COUNT(*)                       AS total_muestras,
    ROUND(AVG(cpu_pct), 2)         AS cpu_promedio,
    ROUND(AVG(memoria_pct), 2)     AS memoria_promedio,
    ROUND(AVG(disco_pct), 2)       AS disco_promedio,
    MAX(creado_en)                 AS ultima_muestra
FROM metricas;

COMMENT ON TABLE metricas IS 'Muestras de recursos tomadas por la API Node.js';
COMMENT ON VIEW resumen_metricas IS 'Promedios históricos de las muestras guardadas';
