# 20 AI ARCHITECT HANDOFF

Usar la carpeta completa CRM-MotoMas-Demo-master. El bundle solo versiona src, prisma, docs y package.json. Recuperar la rama crm2-cloud siguiendo RETOMAR.md. No aplicar los parches encima de la entrega. Leer directiva.txt y el expediente de auditoría antes de continuar.

Entorno usado en la nube con Node 24.24, PostgreSQL 19 y Chromium. Instalar con npm ci --ignore-scripts y ejecutar npx prisma generate. Configurar SESSION_SECRET efímero y una base desechable postgresql://crm@127.0.0.1:55689/crmtest en loopback. Desactivar las integraciones externas. Aplicar npx prisma migrate deploy y sembrar solo datos ficticios. Ejecutar npx tsc --noEmit y npx next build --webpack. Ejecutar los archivos .ts del informe con node --no-warnings --import ./prisma/smoke/register.mjs prisma/smoke/ARCHIVO.ts y los demás con npm run smoke:NOMBRE. Para workspace-browser.ts definir CHROMIUM_PATH si no se usa Chrome. Para las tres pruebas contables usar instancias limpias independientes en 127.0.0.1 puerto 55438 y base motomas_finance_test. Mantener las guardas.

Siguiente bloque de laboratorio con restauración posterior a commit, medición de lotes, navegador con conectividad intermitente y puente Windows. No conectar WhatsApp ni modificar producción.

Para la continuación de traslados de motos sobre bac4c28 leer 22_TRASLADOS_MOTOS.md. El parche desde_bac4c28.patch ya está aplicado.

Continuación sobre 149ebbb con selección de financieras en el capítulo 23. El ZIP completo incluye los traslados y el parche desde_149ebbb.patch ya aplicado.
