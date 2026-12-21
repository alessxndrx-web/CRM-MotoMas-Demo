const flags = process.env;
const issues = [];

if (!flags.DATABASE_URL) issues.push("DATABASE_URL es obligatorio.");
if (!flags.SESSION_SECRET || flags.SESSION_SECRET.length < 32) {
  issues.push("SESSION_SECRET debe tener al menos 32 caracteres.");
}
if (flags.AUTH_SESSION_VERSION_ENABLED !== "true") issues.push("Activa AUTH_SESSION_VERSION_ENABLED.");
if (flags.AUTH_LOGIN_THROTTLE_ENABLED !== "true") issues.push("Activa AUTH_LOGIN_THROTTLE_ENABLED.");
if (!/^[\w-]+$/.test(flags.AUTH_LOGIN_IP_HEADER ?? "")) {
  issues.push("AUTH_LOGIN_IP_HEADER debe identificar la cabecera que el ingreso sobrescribe.");
}
if (flags.NEXT_PUBLIC_ENABLE_LEGACY_OPERATIONAL_PANELS === "true") {
  issues.push("El despliegue ERP debe mantener ocultos los paneles legacy.");
}
if (flags.STORAGE_ADAPTER === "object-mirror") {
  const required = ["STORAGE_OBJECT_ENDPOINT", "STORAGE_OBJECT_BUCKET", "STORAGE_OBJECT_REGION",
    "STORAGE_OBJECT_ACCESS_KEY_ID", "STORAGE_OBJECT_SECRET_ACCESS_KEY"];
  for (const name of required) {
    if (!flags[name]) issues.push(`${name} es obligatorio para object-mirror.`);
  }
  try {
    const endpoint = new URL(flags.STORAGE_OBJECT_ENDPOINT ?? "");
    if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
      issues.push("El endpoint de objetos debe usar HTTPS y carecer de credenciales, consulta y fragmento.");
    }
  } catch {
    issues.push("El endpoint de objetos es inválido.");
  }
} else if (flags.STORAGE_ADAPTER && flags.STORAGE_ADAPTER !== "postgres") {
  issues.push("STORAGE_ADAPTER debe ser postgres u object-mirror.");
}

if (issues.length) {
  for (const issue of issues) console.error(issue);
  process.exitCode = 1;
} else {
  console.log("Configuración local de despliegue ERP válida.");
  if (flags.AUTH_ALLOW_LEGACY_SESSION !== "false") {
    console.log("Cookies heredadas admitidas. Cierra la transición tras la expiración de las últimas cookies anteriores.");
  }
}
