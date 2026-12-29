# MotoMas — Beyond the Road V5: Síntesis V3 + V4 y Procedencia de Secuencias Oficiales 360°

## 1. Decisiones de Síntesis Arquitectónica (Base V3 + Mejoras Selectivas de V4)

Siguiendo la directriz creativa aprobada para la edición definitiva del portal público de MotoMas (`src/app/(portal)/*` y `src/features/portal/*`):

- **Base estructural conservada de V3 (`Immersive Showroom`):**
  - Alternancia cromática entre superficies oscuras cinematográficas (`#050B18` en portada y `#070B13` en ingeniería) y superficies arquitectónicas claras de concesionario (`#EEF1F5` en showroom y directorio nacional de 13 sucursales).
  - Composición asimétrica `64 / 36` del concesionario virtual con columna técnica suiza, acciones comerciales integradas, puntos interactivos verificados en los 5 modelos con ficha oficial completa y pasarela horizontal de los 15 modelos comercializados.
  - Separación nítida entre la experiencia comercial de adquisición y las herramientas de seguimiento de trámites activos (`/consultar-expediente`, `/mi-credito`, `/mi-reserva`, `/mi-entrega`).
- **Mejoras incorporadas selectivamente desde V4 (`Cinematic Showroom`):**
  - **Sistema tipográfico:** `Unbounded` (titulares monumentales y métricas) + `Hanken Grotesk` (cuerpo técnico, navegación y controles con `tabular-nums` y `text-wrap: balance`), cargado mediante `next/font/google` exclusivamente en `(portal)` sin afectar `/panel/*`.
  - **Corrección de oclusión tipográfica:** Ningún titular, especificación ni llamada a la acción queda oculto detrás del manillar, espejos o silueta de las motocicletas ni en la portada ni en el showroom.
  - **Escenarios cinematográficos del showroom y física anclada al suelo:** Integración de los 4 ambientes de exhibición (`Pabellón claro`, `Estudio oscuro`, `Ruta volcánica` y `Túnel nocturno`) + placas exclusivas de `Dominar 250`, eliminando por completo flotaciones, balanceos artificiales, deformaciones CSS y fundidos entre ángulos 360° que duplicaban visualmente las ruedas.

---

## 2. Comparativa Técnica y Procedencia de Secuencias Oficiales 360° (Grupo UMA y Bajaj Auto)

MotoMas opera como distribuidor autorizado en el canal comercial de **Grupo UMA Nicaragua / Bajaj Auto**. Todos los recursos autorizados se han descargado localmente en `public/showroom/v5/360/` (`40` secuencias cromáticas, `488` fotogramas WebP con canal alfa, `0` dependencias externas en tiempo de ejecución), conservando intactos proporciones, colores, logotipos y componentes originales.

### Hallazgo comparativo sobre las 3 fuentes oficiales inspeccionadas

1. **Visor oficial Grupo UMA Nicaragua (`grupouma.com` — `image-rotator`):**
   - Patrón verificado sobre CDN estático (`cf-mitigated: null`): `/wp-content/uploads/sites/12/2026/11/grupouma-pulsar-ns200-fi-abs-${color}-${1..16}.webp` (numeración entera sin ceros a la izquierda `1..16`).
   - Especificación real: **16 fotogramas por color** (`22.5°` por paso), **`1200×1200 px`**, formato `WebP` con transparencia alfa limpia (`roja`, `blanca` y `negra` = **48 fotogramas**). *(Las páginas HTML bajo `/nicaragua/motos/...` presentan puerta `CF-MITIGATED: challenge`, la cual se respeta sin intento de evasión; únicamente los activos estáticos públicos `HTTP 200` fueron verificados y almacenados localmente).*
2. **Visor oficial Bajaj Auto Nicaragua (`bajajauto.com/en-ni/bikes/*` — `SpriteSpin`):**
   - En la auditoría preliminar de V3 se había estimado una carpeta estándar de 36 fotogramas por la firma del visor `SpriteSpin`. La inspección binaria directa del controlador `changeExteriorSetHandler(el, path, count)` confirmó que el portal regional `/en-ni/` publica **8 fotogramas por color** (`00..07`, `45°` por paso; `4` en `dominar-250`), en `1000×700` a `1200×840 px` con transparencia alfa, pero con **fidelidad exacta de equipamiento regional LATAM/Nicaragua** (por ejemplo, horquilla telescópica en `Pulsar N250`, `Pulsar N160`, `Pulsar 150` clásica de doble amortiguador, `Pulsar N150` y `Boxer BM150` con parrilla de carga).
3. **Visor oficial Bajaj Auto Sitecore Content Hub (`bajajauto.com/bikes/*` — `bau-p-001.sitecorecontenthub.cloud`):**
   - Publica **16 fotogramas por color** (`01..16`, `22.5°` por paso) en alta definición **`1600×900 px`**, `WebP` con transparencia alfa y sombra de contacto de estudio real. Se utiliza únicamente en los modelos cuya configuración física (horquilla, frenos, escape, carenado y gráficos) coincide al 100 % con las unidades comercializadas por MotoMas en Nicaragua.

### Matriz de asignación verificada para los 15 modelos del catálogo MotoMas

| # | Slug CRM | Modelo MotoMas | Fuente oficial seleccionada | Fotogramas / Color | Resolución nativa | Colores reales integrados | Justificación de fidelidad física |
| :- | :--- | :--- | :--- | :---: | :---: | :--- | :--- |
| 01 | `pulsar-ns400z` | **Pulsar NS400Z** | Bajaj Auto Official Content Hub | `16` (`64` total) | `1600×900` | Gris Peltre, Negro Ébano, Rojo Racing, Blanco Perla | Coincidencia 100 % con horquilla USD dorada, DRL LED y gráficos `NS` / `400`. |
| 02 | `dominar-250` | **Dominar 250** | Bajaj Auto Official Content Hub + Placas V4 | `16` (`48` total) | `1600×900` | Rojo Canyon, Negro Sparkling, Verde Citrus | Supera los 4 fotogramas de `/en-ni/` con 16 ángulos HD idénticos a la unidad comercializada (USD 37 mm y doble escape). |
| 03 | `bajaj-pulsar-n250-2026` | **Bajaj Pulsar N250 2026** | Bajaj Auto Nicaragua (`/en-ni/`) | `8` (`32` total) | `1000×700` | Negro Brooklyn, Rojo Racing, Azul Caribe, Gris Tecno | Preserva la horquilla telescópica negra y rines oscuros reales del lote Nicaragua (descartando la `N250SS` de rines rojos y horquilla USD dorada de India). |
| 04 | `pulsar-ns200-2027` | **Pulsar NS200 2027** | **Grupo UMA Nicaragua Oficial** | `16` (`48` compartidos) | `1200×1200` | Roja (inicial), Blanca, Negra | Coincidencia exacta con Versión UG1 Upgrade (horquilla invertida oscura, faro Full LED y rines negros). |
| 05 | `pulsar-ns200fi` | **Pulsar NS200FI** | **Grupo UMA Nicaragua Oficial** | `16` (`48` compartidos) | `1200×1200` | Blanca (inicial), Roja, Negra | Coincidencia exacta con la ficha oficial `Pulsar NS200 FI ABS` de Grupo UMA Nicaragua y la foto blanca del catálogo MotoMas. |
| 06 | `bajaj-pulsar-180` | **Bajaj Pulsar 180** | Bajaj Auto Official Content Hub | `16` (`48` total) | `1600×900` | Gris Grafito, Negro / Rojo, Negro / Azul | Doble fluidez (`16` vs `8` ángulos) y resolución HD `1600×900` con idéntica carrocería naked, doble amortiguador Nitrox y gráficos `180`. |
| 07 | `pulsar-n160` | **Pulsar N160** | Bajaj Auto Nicaragua (`/en-ni/`) | `8` (`24` total) | `480×336` + maestro HD | Negro Brooklyn, Rojo Racing, Azul Caribe | Coincidencia exacta con horquilla telescópica y escape sub-chasis del modelo en Nicaragua. |
| 08 | `pulsar-ns160` | **Pulsar NS160** | Bajaj Auto Official Content Hub (`ns160-sc`) | `16` (`64` total) | `1600×900` | Blanco Perla, Negro Ébano, Rojo Racing, Gris Peltre | Se seleccionó específicamente la serie `sc` de horquilla telescópica (no `dc-usd`) para coincidir al 100 % con la unidad MotoMas. |
| 09 | `pulsar-150` | **Pulsar 150** | Bajaj Auto Nicaragua (`/en-ni/`) | `8` (`24` total) | `1000×700` | Negro / Plata, Negro / Rojo, Negro / Verde | Preserva la Pulsar 150 clásica de doble amortiguador comercializada en Nicaragua (descartando la nueva carrocería monoshock de India). |
| 10 | `pulsar-n150` | **Pulsar N150** | Bajaj Auto Nicaragua (`/en-ni/`) | `8` (`24` total) | `1200×840` | Negro Ébano, Blanco Perla, Rojo Racing | Coincidencia exacta con el modelo `N150` del catálogo MotoMas. |
| 11 | `boxer-150` | **Boxer 150** | Bajaj Auto Nicaragua (`/en-ni/`) | `8` (`32` total) | `1059×706` | Blanco Ártico, Negro Ébano, Negro / Rojo, Vino | Coincidencia exacta con `Boxer BM 150` equipada con cúpula frontal, resortes rojos y parrilla trasera de trabajo. |
| 12 | `ct-125` | **CT 125** | Maestro estático MotoMas verificado | Fallback estático | `1000×700` | Negro / Azul (estudio estático) | No existe visor 360° oficial de `CT 125` (se descartó `CT 110X` por rigor de fidelidad). Se presenta en modo estudio estático honesto con zoom HD sin simular 360°. |
| 13 | `pulsar-ns125fi` | **Pulsar NS125FI** | Bajaj Auto Nicaragua (`/en-ni/`) | `8` (`16` total) | `1000×700` | Morado / Negro, Rojo / Negro | Coincidencia exacta con la carrocería morada/negra publicada en el activo oficial de `pulsar-ns125fi` en MotoMas. |
| 14 | `pulsar-ns125ug` | **Pulsar NS125UG** | Bajaj Auto Official Content Hub | `16` (`64` total) | `1600×900` | Naranja Burnt, Negro / Rojo, Gris Peltre, Blanco Perla | Coincidencia exacta en `16` ángulos HD con la carrocería naranja/negra `125` de MotoMas. |
| 15 | `pulsar-ns125ls` | **Pulsar NS125LS** | Maestro estático MotoMas verificado | Fallback estático | `1000×916` | Gris / Rojo (estudio estático) | Carrocería específica versión `LS` sin secuencia 360° oficial disponible; utiliza fallback estático honesto sobre escenarios V4 sin simular rotación. |
