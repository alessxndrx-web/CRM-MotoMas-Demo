# Tableros de demostración

En Metabase local, configura un propietario de desarrollo. En **Administración → Bases de datos → Agregar base de datos**, usa PostgreSQL con host interno db, puerto 5432, base marketing_demo y usuario marketing_report. La contraseña de ese rol vive en el archivo ignorado .env.local bajo MI_REPORT_PASSWORD. Sincroniza el esquema reporting. El rol tiene SELECT sobre las tres vistas ficticias.

Crea tres dashboards en una colección **MotoMas Demo**. Agrega una pregunta SQL por archivo de este directorio. En Marketing, grafica CPM, CTR, CPC y costo por conversación en el tiempo y desglosa por campaña. En Ventas, usa filtros por sucursal y asesor y muestra tiempos y pendientes. En Gerencia, agrupa por moneda y clase, con margen, ROAS, ROI y contribución en columnas separadas. Para cambiar la granularidad, recalcula tasas con componentes agregados. Usa el alcance exacto de Meta del periodo. Los campos aún sin fuente incluyen nivel anuncio, fatiga, costo por lead calificado y CAC por vendedor.

Separar las credenciales de metadatos de Metabase de la cuenta de informes. Para datos operativos, aprobar las vistas autorizadas, granularidad, retención y permisos antes de conectar la instancia.

Desde la raíz, con Metabase saludable, ejecuta node marketing-intelligence/scripts/metabase-demo.mjs para configurar la instancia de demostración, crear los tres tableros y ejecutar las consultas de verificación. La credencial local generada se guarda en .runtime/metabase-demo.json, fuera de Git. El script conserva las entidades existentes de su colección y no modifica cuentas de una instancia aprovisionada externamente.
