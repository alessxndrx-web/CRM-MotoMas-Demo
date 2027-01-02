\set ON_ERROR_STOP on
\getenv n8n_password MI_N8N_PASSWORD
\getenv metabase_password MI_METABASE_PASSWORD
\getenv report_password MI_REPORT_PASSWORD
CREATE ROLE marketing_n8n LOGIN PASSWORD :'n8n_password';
CREATE ROLE marketing_metabase LOGIN PASSWORD :'metabase_password';
CREATE ROLE marketing_report LOGIN PASSWORD :'report_password';
CREATE DATABASE marketing_n8n OWNER marketing_n8n;
CREATE DATABASE marketing_metabase OWNER marketing_metabase;
CREATE DATABASE marketing_demo;
REVOKE CONNECT ON DATABASE marketing_n8n, marketing_metabase, marketing_demo FROM PUBLIC;
GRANT CONNECT ON DATABASE marketing_demo TO marketing_report;

\connect marketing_demo
REVOKE ALL ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA reporting;
GRANT USAGE ON SCHEMA reporting TO marketing_report;
CREATE VIEW reporting.campanas AS
SELECT * FROM (VALUES
  (DATE '2027-01-01', 'Demo A', 'USD', 60.00, 12000, 5400, 120, 45),
  (DATE '2027-01-01', 'Demo B', 'USD', 55.00,  8000, 4000,  80, 21)
) AS f(fecha, campana, moneda, inversion, impresiones, alcance, clics, conversaciones);
CREATE VIEW reporting.operacion AS
SELECT * FROM (VALUES
  (DATE '2027-01-01', 'Sucursal demo', 'Asesor demo', 15, 9, 8, 2, 420, 3, 5, 2),
  (DATE '2027-01-01', 'Sucursal demo', 'Asesora demo', 10, 5, 4, 1, 700, 2, 3, 1)
) AS f(fecha, sucursal, asesor, leads, calificados, cotizaciones, ventas, primera_respuesta_seg, pendientes, seguimientos, financiamiento);
CREATE VIEW reporting.rentabilidad AS
SELECT * FROM (VALUES
  (DATE '2027-01-01', 'Demo A', 'Sucursal demo', 'Asesor demo', 'Modelo demo 1', 'USD', 'determinista', 60.00, 2400.00, 360.00),
  (DATE '2027-01-01', 'Demo B', 'Sucursal demo', 'Asesora demo', 'Modelo demo 2', 'USD', 'estimada', NULL, 1200.00, 140.00),
  (DATE '2027-01-01', NULL, 'Sucursal demo', 'Asesora demo', 'Modelo demo 3', 'USD', 'no_atribuida', NULL, 1100.00, NULL)
) AS f(fecha, campana, sucursal, asesor, modelo, moneda, clase, inversion, ingresos, margen);
GRANT SELECT ON ALL TABLES IN SCHEMA reporting TO marketing_report;
