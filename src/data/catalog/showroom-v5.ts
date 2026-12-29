import { desiredBranches, type DesiredBranchId } from "@/data/operations/leads";
import { motorcycles, type PublicMotorcycle } from "@/data/catalog/motorcycles";

export type ShowroomSegmentId = "all" | "sport" | "street" | "work";

export type ShowroomStageId =
  | "pavilion-light"
  | "studio-dark"
  | "volcanic-road"
  | "tunnel-night";

export type ShowroomStagePreset = {
  id: ShowroomStageId;
  label: string;
  polarity: "light" | "dark";
  src640: string;
  src1080: string;
  src1600: string;
};

export type Motorcycle360ColorSequence = {
  id: string;
  name: string;
  swatchHex: string;
  swatchSecondaryHex?: string;
  frameCount: number;
  width: number;
  height: number;
  /** Initial 0-based frame index showing the signature 3/4 front showroom stance. */
  initialFrameIndex: number;
  /** +1 or -1 so horizontal rightward drag always rotates the turntable consistently. */
  dragSense: 1 | -1;
  /** True when frames are pure floating cutouts without a baked-in floor contact shadow. */
  drawContactShadow: boolean;
  sourceLabel: string;
  frames: string[];
};

export type VerifiedHotspot = {
  id: string;
  xPercent: number;
  yPercent: number;
  title: string;
  description: string;
  detailImage: string;
};

export type GalleryDetailShot = {
  id: string;
  label: string;
  src: string;
  width: number;
  height: number;
};

export type ShowroomV5Model = {
  slug: string;
  name: string;
  shortCode: string;
  segment: Exclude<ShowroomSegmentId, "all">;
  segmentLabel: string;
  displacementClassLabel: string;
  hasVerifiedTechnicalSheet: boolean;
  headlineSummary: string;
  /** Verified key-value pairs strictly derived from src/data/catalog/motorcycles.ts (zero invented specs). */
  ledgerSpecs: ReadonlyArray<readonly [string, string]>;
  /** Cleaned transparent WebP cutout for thumbnails, cards, and static fallback. */
  cutoutFullSrc: string;
  cutoutThumbSrc: string;
  cutoutWidth: number;
  cutoutHeight: number;
  sequences360: Motorcycle360ColorSequence[];
  hotspots: VerifiedHotspot[];
  galleryShots: GalleryDetailShot[];
};

export type HeroCarouselSlide = {
  slug: string;
  backdropWord: string;
  headline: string;
  telemetryLine: string;
  supportingCopy: string;
  sceneSrc640: string;
  sceneSrc1080: string;
  sceneSrc1600: string;
  /** Full-bleed integrated photographic plate when available (e.g. V4 Dominar 250 volcanic road). */
  fullPlateMode?: boolean;
  bikeImageSrc: string;
  bikeImageWidth: number;
  bikeImageHeight: number;
};

export type EngineeringChapter = {
  id: string;
  slug: string;
  modelName: string;
  metricValue: string;
  metricUnit: string;
  chapterTitle: string;
  chapterMeta: string;
  description: string;
  imageSrc: string;
  imageWidth: number;
  imageHeight: number;
};

export type RegionalBranchGroup = {
  region: string;
  regionSummary: string;
  branches: ReadonlyArray<{
    id: DesiredBranchId;
    name: string;
  }>;
};

function buildFrames(folder: string, count: number): string[] {
  return Array.from(
    { length: count },
    (_, idx) => `/showroom/v5/360/${folder}/${String(idx + 1).padStart(2, "0")}.webp`,
  );
}

export const SHOWROOM_STAGES: readonly ShowroomStagePreset[] = [
  {
    id: "pavilion-light",
    label: "Pabellón claro",
    polarity: "light",
    src640: "/showroom/v5/stages/dealership-claro-640.webp",
    src1080: "/showroom/v5/stages/dealership-claro-1080.webp",
    src1600: "/showroom/v5/stages/dealership-claro-1600.webp",
  },
  {
    id: "studio-dark",
    label: "Estudio oscuro",
    polarity: "dark",
    src640: "/showroom/v5/stages/dealership-oscuro-640.webp",
    src1080: "/showroom/v5/stages/dealership-oscuro-1080.webp",
    src1600: "/showroom/v5/stages/dealership-oscuro-1600.webp",
  },
  {
    id: "volcanic-road",
    label: "Ruta volcánica",
    polarity: "dark",
    src640: "/showroom/v5/stages/caldera-scene-640.webp",
    src1080: "/showroom/v5/stages/caldera-scene-1080.webp",
    src1600: "/showroom/v5/stages/caldera-scene-1600.webp",
  },
  {
    id: "tunnel-night",
    label: "Túnel nocturno",
    polarity: "dark",
    src640: "/showroom/v5/stages/tunnel-scene-640.webp",
    src1080: "/showroom/v5/stages/tunnel-scene-1080.webp",
    src1600: "/showroom/v5/stages/tunnel-scene-1600.webp",
  },
] as const;

export const SHOWROOM_SEGMENTS: ReadonlyArray<{
  id: ShowroomSegmentId;
  label: string;
  rangeNote: string;
}> = [
  { id: "all", label: "Todos", rangeNote: "15" },
  { id: "sport", label: "Sport y Ruta", rangeNote: "250–373 cc" },
  { id: "street", label: "Street", rangeNote: "160–200 cc" },
  { id: "work", label: "Diario y Trabajo", rangeNote: "125–150 cc" },
];

const grupoUmaNs200Colors: Record<"roja" | "blanca" | "negra", Motorcycle360ColorSequence> = {
  roja: {
    id: "roja",
    name: "Rojo Racing",
    swatchHex: "#C91F28",
    swatchSecondaryHex: "#181B20",
    frameCount: 16,
    width: 1200,
    height: 1200,
    initialFrameIndex: 2,
    dragSense: -1,
    drawContactShadow: true,
    sourceLabel: "Secuencia oficial Grupo UMA Nicaragua · 16 ángulos (1200×1200)",
    frames: buildFrames("grupo-uma-ns200-fi-abs/roja", 16),
  },
  blanca: {
    id: "blanca",
    name: "Blanco Perla",
    swatchHex: "#F1F4F8",
    swatchSecondaryHex: "#C91F28",
    frameCount: 16,
    width: 1200,
    height: 1200,
    initialFrameIndex: 2,
    dragSense: -1,
    drawContactShadow: true,
    sourceLabel: "Secuencia oficial Grupo UMA Nicaragua · 16 ángulos (1200×1200)",
    frames: buildFrames("grupo-uma-ns200-fi-abs/blanca", 16),
  },
  negra: {
    id: "negra",
    name: "Negro Ébano",
    swatchHex: "#171A21",
    swatchSecondaryHex: "#6F7785",
    frameCount: 16,
    width: 1200,
    height: 1200,
    initialFrameIndex: 2,
    dragSense: -1,
    drawContactShadow: true,
    sourceLabel: "Secuencia oficial Grupo UMA Nicaragua · 16 ángulos (1200×1200)",
    frames: buildFrames("grupo-uma-ns200-fi-abs/negra", 16),
  },
};

function buildVerifiedGallery(slug: string, extra: GalleryDetailShot[] = []): GalleryDetailShot[] {
  return [
    ...extra,
    {
      id: `${slug}-estudio`,
      label: "Perfil completo de estudio",
      src: `/showroom/v5/details/${slug}-estudio.webp`,
      width: 960,
      height: 720,
    },
    {
      id: `${slug}-motor`,
      label: "Bloque motor y transmisión",
      src: `/showroom/v5/details/${slug}-motor.webp`,
      width: 960,
      height: 720,
    },
    {
      id: `${slug}-frenos`,
      label: "Frenado y suspensión",
      src: `/showroom/v5/details/${slug}-frenos.webp`,
      width: 960,
      height: 720,
    },
    {
      id: `${slug}-frontal`,
      label: "Óptica y puesto de mando",
      src: `/showroom/v5/details/${slug}-frontal.webp`,
      width: 960,
      height: 720,
    },
  ];
}

const V5_CONFIG_BY_SLUG: Record<
  string,
  Omit<ShowroomV5Model, "slug" | "name">
> = {
  "pulsar-ns400z": {
    shortCode: "NS400Z",
    segment: "sport",
    segmentLabel: "Sport y Ruta",
    displacementClassLabel: "373 cc DOHC",
    hasVerifiedTechnicalSheet: true,
    headlineSummary:
      "Motor DOHC de 373 cc refrigerado por líquido con hasta 43 HP, Ride by Wire, cuatro modos de manejo, control de tracción y quickshifter.",
    ledgerSpecs: [
      ["Motor", "373 cc DOHC · Refrigeración líquida"],
      ["Potencia y par", "Hasta 43 HP · 35 Nm"],
      ["Electrónica", "Ride by Wire · Road, Rain, Sport, Off-road"],
      ["Seguridad y chasis", "ABS doble canal · Horquilla USD · Nitrox"],
      ["Desempeño y tanque", "0–100 km/h aprox. 6.4 s · Tanque 12 L"],
    ],
    cutoutFullSrc: "/showroom/v5/360/pulsar-ns400z/gris-peltre/01.webp",
    cutoutThumbSrc: "/showroom/v5/bikes/pulsar-ns400z-420.webp",
    cutoutWidth: 1600,
    cutoutHeight: 900,
    sequences360: [
      {
        id: "gris-peltre",
        name: "Gris Peltre",
        swatchHex: "#4F555E",
        swatchSecondaryHex: "#C5E816",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("pulsar-ns400z/gris-peltre", 16),
      },
      {
        id: "negro-ebano",
        name: "Negro Ébano",
        swatchHex: "#15181E",
        swatchSecondaryHex: "#D1242B",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("pulsar-ns400z/negro-ebano", 16),
      },
      {
        id: "rojo-racing",
        name: "Rojo Racing",
        swatchHex: "#C81E27",
        swatchSecondaryHex: "#191C22",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("pulsar-ns400z/rojo-racing", 16),
      },
      {
        id: "blanco-perla",
        name: "Blanco Perla",
        swatchHex: "#EEF2F7",
        swatchSecondaryHex: "#20242C",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("pulsar-ns400z/blanco-perla", 16),
      },
    ],
    hotspots: [
      {
        id: "ns400z-motor",
        xPercent: 48,
        yPercent: 60,
        title: "Bloque DOHC 373 cc y Ride by Wire",
        description:
          "Refrigeración líquida, hasta 43 HP y 35 Nm de torque con quickshifter y 4 modos electrónicos.",
        detailImage: "/showroom/v5/details/pulsar-ns400z-motor.webp",
      },
      {
        id: "ns400z-frenos",
        xPercent: 72,
        yPercent: 68,
        title: "Horquilla invertida USD y ABS doble canal",
        description:
          "Suspensión delantera invertida con control de tracción y doble freno de disco asistido.",
        detailImage: "/showroom/v5/details/pulsar-ns400z-frenos.webp",
      },
      {
        id: "ns400z-frontal",
        xPercent: 66,
        yPercent: 34,
        title: "Proyector Full LED y pantalla Bluetooth",
        description:
          "Firma lumínica DRL con proyector LED y pantalla digital con navegación y conectividad.",
        detailImage: "/showroom/v5/details/pulsar-ns400z-frontal.webp",
      },
    ],
    galleryShots: buildVerifiedGallery("pulsar-ns400z"),
  },

  "dominar-250": {
    shortCode: "DOMINAR",
    segment: "sport",
    segmentLabel: "Sport y Ruta",
    displacementClassLabel: "250 cc DOHC",
    hasVerifiedTechnicalSheet: true,
    headlineSummary:
      "Motor DOHC de 4 válvulas con refrigeración líquida, 27 HP a 8,500 rpm, caja de 6 velocidades, chasis perimetral y horquilla USD de 37 mm.",
    ledgerSpecs: [
      ["Motor", "DOHC 4 válvulas · Refrigeración líquida"],
      ["Potencia y par", "27 HP @ 8,500 rpm · 23.5 Nm @ 6,500 rpm"],
      ["Transmisión", "6 velocidades"],
      ["Seguridad y chasis", "ABS doble canal · Horquilla USD 37 mm"],
      ["Autonomía y peso", "Chasis perimetral · 13 L · Aprox. 180 kg"],
    ],
    cutoutFullSrc: "/showroom/v5/360/dominar-250/rojo-canyon/01.webp",
    cutoutThumbSrc: "/showroom/v5/bikes/dominar-250-420.webp",
    cutoutWidth: 1600,
    cutoutHeight: 900,
    sequences360: [
      {
        id: "rojo-canyon",
        name: "Rojo Canyon",
        swatchHex: "#D72828",
        swatchSecondaryHex: "#1E222A",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("dominar-250/rojo-canyon", 16),
      },
      {
        id: "negro-sparkling",
        name: "Negro Sparkling",
        swatchHex: "#181B22",
        swatchSecondaryHex: "#8B93A1",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("dominar-250/negro-sparkling", 16),
      },
      {
        id: "verde-citrus",
        name: "Verde Citrus",
        swatchHex: "#97B82A",
        swatchSecondaryHex: "#232830",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("dominar-250/verde-citrus", 16),
      },
    ],
    hotspots: [
      {
        id: "dom250-motor",
        xPercent: 50,
        yPercent: 60,
        title: "Motor DOHC 4 válvulas refrigerado por líquido",
        description:
          "Entrega 27 HP a 8,500 rpm y 23.5 Nm a 6,500 rpm con transmisión de 6 velocidades.",
        detailImage: "/showroom/v5/dominar-250/details/detail-motor-dohc.webp",
      },
      {
        id: "dom250-usd",
        xPercent: 72,
        yPercent: 64,
        title: "Horquilla USD de 37 mm y ABS doble canal",
        description:
          "Suspensión delantera invertida de 37 mm sobre chasis perimetral de doble viga.",
        detailImage: "/showroom/v5/dominar-250/details/detail-horquilla-usd.webp",
      },
      {
        id: "dom250-optica",
        xPercent: 64,
        yPercent: 34,
        title: "Iluminación Full LED y tanque de 13 L",
        description:
          "Óptica Full LED para ruta abierta y pantalla LCD digital con indicador de marcha.",
        detailImage: "/showroom/v5/dominar-250/details/detail-optica-tanque.webp",
      },
    ],
    galleryShots: [
      {
        id: "dom-v4-studio",
        label: "Estudio industrial oscuro",
        src: "/showroom/v5/dominar-250/dominar-250-studio-dark-1600.webp",
        width: 1344,
        height: 756,
      },
      {
        id: "dom-v4-pavilion",
        label: "Pabellón arquitectónico claro",
        src: "/showroom/v5/dominar-250/dominar-250-pavilion-light-1600.webp",
        width: 1344,
        height: 756,
      },
      {
        id: "dom-v4-volcanic",
        label: "Carretera volcánica nicaragüense",
        src: "/showroom/v5/dominar-250/dominar-250-volcanic-road-1600.webp",
        width: 1344,
        height: 756,
      },
      {
        id: "dom-v4-motor",
        label: "Detalle bloque DOHC 4 válvulas",
        src: "/showroom/v5/dominar-250/details/detail-motor-dohc.webp",
        width: 1080,
        height: 720,
      },
      {
        id: "dom-v4-usd",
        label: "Detalle horquilla USD 37 mm",
        src: "/showroom/v5/dominar-250/details/detail-horquilla-usd.webp",
        width: 1080,
        height: 720,
      },
      {
        id: "dom-v4-escape",
        label: "Escape doble salida y ABS trasero",
        src: "/showroom/v5/dominar-250/details/detail-escape-abs.webp",
        width: 1080,
        height: 720,
      },
    ],
  },

  "bajaj-pulsar-n250-2026": {
    shortCode: "N250",
    segment: "sport",
    segmentLabel: "Sport y Ruta",
    displacementClassLabel: "249 cc",
    hasVerifiedTechnicalSheet: true,
    headlineSummary:
      "Equilibrio entre potencia, tecnología y diseño deportivo con motor de 249 cc, 24.5 HP, 21.5 Nm, ABS de doble canal y tablero Bluetooth.",
    ledgerSpecs: [
      ["Motor", "249 cc de alto rendimiento"],
      ["Potencia y par", "24.5 HP · 21.5 Nm de torque"],
      ["Seguridad", "ABS de doble canal · Iluminación Full LED"],
      ["Conectividad", "Tablero digital con Bluetooth y navegación"],
      ["Autonomía", "Tanque de 14 litros"],
    ],
    cutoutFullSrc: "/showroom/v5/bikes/bajaj-pulsar-n250-2026-full.webp",
    cutoutThumbSrc: "/showroom/v5/bikes/bajaj-pulsar-n250-2026-420.webp",
    cutoutWidth: 942,
    cutoutHeight: 628,
    sequences360: [
      {
        id: "negro-brooklyn",
        name: "Negro Brooklyn",
        swatchHex: "#1F2329",
        swatchSecondaryHex: "#D1262E",
        frameCount: 8,
        width: 1000,
        height: 700,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos (1000×700)",
        frames: buildFrames("bajaj-pulsar-n250-2026/negro-brooklyn", 8),
      },
      {
        id: "rojo-racing",
        name: "Rojo Racing",
        swatchHex: "#C91F28",
        swatchSecondaryHex: "#1B1E24",
        frameCount: 8,
        width: 1000,
        height: 700,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos (1000×700)",
        frames: buildFrames("bajaj-pulsar-n250-2026/rojo-racing", 8),
      },
      {
        id: "azul-caribe",
        name: "Azul Caribe",
        swatchHex: "#1B5FB8",
        swatchSecondaryHex: "#1A1E26",
        frameCount: 8,
        width: 1000,
        height: 700,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos (1000×700)",
        frames: buildFrames("bajaj-pulsar-n250-2026/azul-caribe", 8),
      },
      {
        id: "gris-tecno",
        name: "Gris Tecno",
        swatchHex: "#626973",
        swatchSecondaryHex: "#1F2329",
        frameCount: 8,
        width: 1000,
        height: 700,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos (1000×700)",
        frames: buildFrames("bajaj-pulsar-n250-2026/gris-tecno", 8),
      },
    ],
    hotspots: [
      {
        id: "n250-motor",
        xPercent: 49,
        yPercent: 60,
        title: "Motor 249 cc de 24.5 HP y 21.5 Nm",
        description:
          "Aceleración contundente y conducción suave tanto en ciudad como en carretera.",
        detailImage: "/showroom/v5/details/bajaj-pulsar-n250-2026-motor.webp",
      },
      {
        id: "n250-frenos",
        xPercent: 72,
        yPercent: 68,
        title: "Frenado ABS de doble canal",
        description:
          "Asistencia antibloqueo en ambas ruedas y suspensión deportiva de alta estabilidad.",
        detailImage: "/showroom/v5/details/bajaj-pulsar-n250-2026-frenos.webp",
      },
      {
        id: "n250-frontal",
        xPercent: 66,
        yPercent: 36,
        title: "Óptica Full LED y consola Bluetooth",
        description:
          "Iluminación Full LED y tablero digital con conectividad Bluetooth y navegación.",
        detailImage: "/showroom/v5/details/bajaj-pulsar-n250-2026-frontal.webp",
      },
    ],
    galleryShots: buildVerifiedGallery("bajaj-pulsar-n250-2026"),
  },

  "pulsar-ns200-2027": {
    shortCode: "NS200",
    segment: "street",
    segmentLabel: "Street",
    displacementClassLabel: "200 cc DTS-i",
    hasVerifiedTechnicalSheet: true,
    headlineSummary:
      "Versión UG1 Upgrade con motor 200 cc DTS-i 4 válvulas de 24.5 HP, refrigeración líquida, horquilla delantera invertida y tablero digital conectado.",
    ledgerSpecs: [
      ["Motor", "200 cc DTS-i 4V · Refrigeración líquida"],
      ["Potencia y caja", "24.5 HP · Caja de 6 velocidades"],
      ["Suspensión", "Delantera invertida · Monoshock Nitrox UG1"],
      ["Frenado y luces", "Doble disco · Full LED · Tablero conectado"],
      ["Consumo y tanque", "Aprox. 34 km/L · Tanque de 12 litros"],
    ],
    cutoutFullSrc: "/showroom/v5/360/grupo-uma-ns200-fi-abs/roja/03.webp",
    cutoutThumbSrc: "/showroom/v5/bikes/pulsar-ns200-2027-420.webp",
    cutoutWidth: 1200,
    cutoutHeight: 1200,
    sequences360: [
      grupoUmaNs200Colors.roja,
      grupoUmaNs200Colors.blanca,
      grupoUmaNs200Colors.negra,
    ],
    hotspots: [
      {
        id: "ns200-motor",
        xPercent: 48,
        yPercent: 59,
        title: "Motor 200 cc DTS-i 4V refrigerado por líquido",
        description:
          "Potencia real de 24.5 HP con caja de 6 velocidades y consumo aproximado de 34 km/L.",
        detailImage: "/showroom/v5/details/pulsar-ns200-2027-motor.webp",
      },
      {
        id: "ns200-frenos",
        xPercent: 32,
        yPercent: 68,
        title: "Suspensión invertida UG1 y doble freno de disco",
        description:
          "Horquilla delantera invertida combinada con monoshock trasero Nitrox.",
        detailImage: "/showroom/v5/details/pulsar-ns200-2027-frenos.webp",
      },
      {
        id: "ns200-frontal",
        xPercent: 34,
        yPercent: 34,
        title: "Iluminación Full LED y consola conectada",
        description:
          "Conjunto óptico Full LED y tablero digital con conectividad en la versión UG1.",
        detailImage: "/showroom/v5/details/pulsar-ns200-2027-frontal.webp",
      },
    ],
    galleryShots: buildVerifiedGallery("pulsar-ns200-2027"),
  },

  "pulsar-ns200fi": {
    shortCode: "NS200FI",
    segment: "street",
    segmentLabel: "Street",
    displacementClassLabel: "Serie NS200 FI",
    hasVerifiedTechnicalSheet: false,
    headlineSummary:
      "Configuración Pulsar NS200FI con secuencia oficial 360° de Grupo UMA Nicaragua en tres colores reales. Solicita su ficha completa con tu asesor.",
    ledgerSpecs: [
      ["Modelo", "Pulsar NS200FI"],
      ["Visor oficial", "Grupo UMA Nicaragua · 3 colores en 360°"],
      ["Ficha y opciones", "Consulta directa con asesor de sucursal"],
    ],
    cutoutFullSrc: "/showroom/v5/360/grupo-uma-ns200-fi-abs/blanca/03.webp",
    cutoutThumbSrc: "/showroom/v5/bikes/pulsar-ns200fi-420.webp",
    cutoutWidth: 1200,
    cutoutHeight: 1200,
    sequences360: [
      grupoUmaNs200Colors.blanca,
      grupoUmaNs200Colors.roja,
      grupoUmaNs200Colors.negra,
    ],
    hotspots: [],
    galleryShots: [],
  },

  "bajaj-pulsar-180": {
    shortCode: "PULSAR 180",
    segment: "street",
    segmentLabel: "Street",
    displacementClassLabel: "180 cc",
    hasVerifiedTechnicalSheet: true,
    headlineSummary:
      "Carácter deportivo, gran confiabilidad y conducción ágil para ciudad y carretera con motor de 178 cc, frenos de disco y tanque de 15 litros.",
    ledgerSpecs: [
      ["Motor", "Clase 180 cc (178 cc) de respuesta ágil"],
      ["Frenado", "Frenos de disco para mayor seguridad"],
      ["Suspensión", "Configuración cómoda y estable"],
      ["Enfoque", "Ciudad y carretera con alta economía"],
      ["Autonomía", "Tanque de 15 litros"],
    ],
    cutoutFullSrc: "/showroom/v5/360/bajaj-pulsar-180/gris-grafito/01.webp",
    cutoutThumbSrc: "/showroom/v5/bikes/bajaj-pulsar-180-420.webp",
    cutoutWidth: 1600,
    cutoutHeight: 900,
    sequences360: [
      {
        id: "gris-grafito",
        name: "Gris Grafito",
        swatchHex: "#3C4048",
        swatchSecondaryHex: "#D1262E",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("bajaj-pulsar-180/gris-grafito", 16),
      },
      {
        id: "negro-rojo",
        name: "Negro / Rojo",
        swatchHex: "#16191F",
        swatchSecondaryHex: "#C91F28",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("bajaj-pulsar-180/negro-rojo", 16),
      },
      {
        id: "negro-azul",
        name: "Negro / Azul",
        swatchHex: "#16191F",
        swatchSecondaryHex: "#1D68C4",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("bajaj-pulsar-180/negro-azul", 16),
      },
    ],
    hotspots: [
      {
        id: "p180-motor",
        xPercent: 49,
        yPercent: 59,
        title: "Motor de 178 cc para ciudad y carretera",
        description:
          "Respuesta ágil, economía operativa y desempeño comprobado en uso diario e interurbano.",
        detailImage: "/showroom/v5/details/bajaj-pulsar-180-motor.webp",
      },
      {
        id: "p180-frenos",
        xPercent: 72,
        yPercent: 68,
        title: "Frenos de disco y suspensión estable",
        description:
          "Conjunto de frenado de disco acompañado de suspensión cómoda y firme.",
        detailImage: "/showroom/v5/details/bajaj-pulsar-180-frenos.webp",
      },
      {
        id: "p180-tanque",
        xPercent: 54,
        yPercent: 38,
        title: "Tanque de 15 litros de capacidad",
        description:
          "Autonomía extendida para cubrir jornadas prolongadas sin paradas frecuentes.",
        detailImage: "/showroom/v5/details/bajaj-pulsar-180-frontal.webp",
      },
    ],
    galleryShots: buildVerifiedGallery("bajaj-pulsar-180"),
  },

  "pulsar-n160": {
    shortCode: "N160",
    segment: "street",
    segmentLabel: "Street",
    displacementClassLabel: "Serie N160",
    hasVerifiedTechnicalSheet: false,
    headlineSummary:
      "Explora la Pulsar N160 en rotación 360° oficial y consulta su ficha técnica completa, disponibilidad y opciones de compra en tu sucursal MotoMas.",
    ledgerSpecs: [
      ["Modelo", "Pulsar N160"],
      ["Colores en visor 360°", "Negro Brooklyn, Rojo Racing, Azul Caribe"],
      ["Ficha y opciones", "Consulta directa con asesor en 13 sucursales"],
    ],
    cutoutFullSrc: "/showroom/v5/bikes/pulsar-n160-full.webp",
    cutoutThumbSrc: "/showroom/v5/bikes/pulsar-n160-420.webp",
    cutoutWidth: 1100,
    cutoutHeight: 1000,
    sequences360: [
      {
        id: "negro-brooklyn",
        name: "Negro Brooklyn",
        swatchHex: "#1C2026",
        swatchSecondaryHex: "#C91F28",
        frameCount: 8,
        width: 1000,
        height: 700,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos",
        frames: buildFrames("pulsar-n160/negro-brooklyn", 8),
      },
      {
        id: "rojo-racing",
        name: "Rojo Racing",
        swatchHex: "#C91F28",
        swatchSecondaryHex: "#1C2026",
        frameCount: 8,
        width: 1000,
        height: 700,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos",
        frames: buildFrames("pulsar-n160/rojo-racing", 8),
      },
      {
        id: "azul-caribe",
        name: "Azul Caribe",
        swatchHex: "#1A5FB4",
        swatchSecondaryHex: "#1C2026",
        frameCount: 8,
        width: 1000,
        height: 700,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos",
        frames: buildFrames("pulsar-n160/azul-caribe", 8),
      },
    ],
    hotspots: [],
    galleryShots: [],
  },

  "pulsar-ns160": {
    shortCode: "NS160",
    segment: "street",
    segmentLabel: "Street",
    displacementClassLabel: "Serie NS160",
    hasVerifiedTechnicalSheet: false,
    headlineSummary:
      "Explora la Pulsar NS160 en rotación 360° HD de 16 ángulos en cuatro colores oficiales y solicita asesoría personalizada en tu sucursal.",
    ledgerSpecs: [
      ["Modelo", "Pulsar NS160"],
      ["Colores en visor 360°", "Blanco Perla, Negro Ébano, Rojo Racing, Gris"],
      ["Ficha y opciones", "Consulta directa con asesor en 13 sucursales"],
    ],
    cutoutFullSrc: "/showroom/v5/360/pulsar-ns160/blanco-perla/01.webp",
    cutoutThumbSrc: "/showroom/v5/bikes/pulsar-ns160-420.webp",
    cutoutWidth: 1600,
    cutoutHeight: 900,
    sequences360: [
      {
        id: "blanco-perla",
        name: "Blanco Perla",
        swatchHex: "#F1F4F8",
        swatchSecondaryHex: "#C91F28",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("pulsar-ns160/blanco-perla", 16),
      },
      {
        id: "negro-ebano",
        name: "Negro Ébano",
        swatchHex: "#181B22",
        swatchSecondaryHex: "#C91F28",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("pulsar-ns160/negro-ebano", 16),
      },
      {
        id: "rojo-racing",
        name: "Rojo Racing",
        swatchHex: "#C91F28",
        swatchSecondaryHex: "#181B22",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("pulsar-ns160/rojo-racing", 16),
      },
      {
        id: "gris-peltre",
        name: "Gris Peltre",
        swatchHex: "#5C636E",
        swatchSecondaryHex: "#1E6AD4",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("pulsar-ns160/gris-peltre", 16),
      },
    ],
    hotspots: [],
    galleryShots: [],
  },

  "pulsar-150": {
    shortCode: "PULSAR 150",
    segment: "work",
    segmentLabel: "Diario y Trabajo",
    displacementClassLabel: "Serie 150",
    hasVerifiedTechnicalSheet: false,
    headlineSummary:
      "Explora la Pulsar 150 en rotación 360° oficial con tres combinaciones de color y consulta disponibilidad y opciones de compra en tu sucursal.",
    ledgerSpecs: [
      ["Modelo", "Pulsar 150"],
      ["Colores en visor 360°", "Negro / Plata, Negro / Rojo, Negro / Verde"],
      ["Ficha y opciones", "Consulta directa con asesor en 13 sucursales"],
    ],
    cutoutFullSrc: "/showroom/v5/bikes/pulsar-150-full.webp",
    cutoutThumbSrc: "/showroom/v5/bikes/pulsar-150-420.webp",
    cutoutWidth: 1600,
    cutoutHeight: 1067,
    sequences360: [
      {
        id: "negro-plata",
        name: "Negro / Plata",
        swatchHex: "#1B1E24",
        swatchSecondaryHex: "#AEB6C2",
        frameCount: 8,
        width: 1000,
        height: 700,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos (1000×700)",
        frames: buildFrames("pulsar-150/negro-plata", 8),
      },
      {
        id: "negro-rojo",
        name: "Negro / Rojo",
        swatchHex: "#1B1E24",
        swatchSecondaryHex: "#D1262E",
        frameCount: 8,
        width: 1000,
        height: 700,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos (1000×700)",
        frames: buildFrames("pulsar-150/negro-rojo", 8),
      },
      {
        id: "negro-verde",
        name: "Negro / Verde",
        swatchHex: "#1B1E24",
        swatchSecondaryHex: "#7FB824",
        frameCount: 8,
        width: 1000,
        height: 700,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos (1000×700)",
        frames: buildFrames("pulsar-150/negro-verde", 8),
      },
    ],
    hotspots: [],
    galleryShots: [],
  },

  "pulsar-n150": {
    shortCode: "N150",
    segment: "work",
    segmentLabel: "Diario y Trabajo",
    displacementClassLabel: "Serie N150",
    hasVerifiedTechnicalSheet: false,
    headlineSummary:
      "Explora la Pulsar N150 en rotación 360° oficial en tres colores reales y solicita información personalizada con un asesor de tu sucursal.",
    ledgerSpecs: [
      ["Modelo", "Pulsar N150"],
      ["Colores en visor 360°", "Negro Ébano, Blanco Perla, Rojo Racing"],
      ["Ficha y opciones", "Consulta directa con asesor en 13 sucursales"],
    ],
    cutoutFullSrc: "/showroom/v5/360/pulsar-n150/negro-ebano/02.webp",
    cutoutThumbSrc: "/showroom/v5/bikes/pulsar-n150-420.webp",
    cutoutWidth: 1200,
    cutoutHeight: 840,
    sequences360: [
      {
        id: "negro-ebano",
        name: "Negro Ébano",
        swatchHex: "#191C22",
        swatchSecondaryHex: "#C91F28",
        frameCount: 8,
        width: 1200,
        height: 840,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos (1200×840)",
        frames: buildFrames("pulsar-n150/negro-ebano", 8),
      },
      {
        id: "blanco-perla",
        name: "Blanco Perla",
        swatchHex: "#EFF2F7",
        swatchSecondaryHex: "#191C22",
        frameCount: 8,
        width: 1200,
        height: 840,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos (1200×840)",
        frames: buildFrames("pulsar-n150/blanco-perla", 8),
      },
      {
        id: "rojo-racing",
        name: "Rojo Racing",
        swatchHex: "#C91F28",
        swatchSecondaryHex: "#191C22",
        frameCount: 8,
        width: 1200,
        height: 840,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos (1200×840)",
        frames: buildFrames("pulsar-n150/rojo-racing", 8),
      },
    ],
    hotspots: [],
    galleryShots: [],
  },

  "boxer-150": {
    shortCode: "BOXER 150",
    segment: "work",
    segmentLabel: "Diario y Trabajo",
    displacementClassLabel: "Línea Boxer",
    hasVerifiedTechnicalSheet: false,
    headlineSummary:
      "Explora la Boxer 150 en rotación 360° oficial con cuatro colores disponibles y conversa con un asesor sobre disponibilidad en tu sucursal.",
    ledgerSpecs: [
      ["Modelo", "Boxer 150"],
      ["Colores en visor 360°", "Blanco Ártico, Negro Ébano, Negro / Rojo, Vino"],
      ["Ficha y opciones", "Consulta directa con asesor en 13 sucursales"],
    ],
    cutoutFullSrc: "/showroom/v5/360/boxer-150/blanco-artico/02.webp",
    cutoutThumbSrc: "/showroom/v5/bikes/boxer-150-420.webp",
    cutoutWidth: 1059,
    cutoutHeight: 706,
    sequences360: [
      {
        id: "blanco-artico",
        name: "Blanco Ártico",
        swatchHex: "#F1F4F8",
        swatchSecondaryHex: "#D1262E",
        frameCount: 8,
        width: 1059,
        height: 706,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos (1059×706)",
        frames: buildFrames("boxer-150/blanco-artico", 8),
      },
      {
        id: "negro-ebano",
        name: "Negro Ébano",
        swatchHex: "#181B20",
        swatchSecondaryHex: "#AEB6C2",
        frameCount: 8,
        width: 1059,
        height: 706,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos (1059×706)",
        frames: buildFrames("boxer-150/negro-ebano", 8),
      },
      {
        id: "negro-rojo",
        name: "Negro / Rojo",
        swatchHex: "#181B20",
        swatchSecondaryHex: "#C91F28",
        frameCount: 8,
        width: 1059,
        height: 706,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos (1059×706)",
        frames: buildFrames("boxer-150/negro-rojo", 8),
      },
      {
        id: "vino",
        name: "Rojo Vino",
        swatchHex: "#7A1828",
        swatchSecondaryHex: "#181B20",
        frameCount: 8,
        width: 1059,
        height: 706,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos (1059×706)",
        frames: buildFrames("boxer-150/vino", 8),
      },
    ],
    hotspots: [],
    galleryShots: [],
  },

  "ct-125": {
    shortCode: "CT 125",
    segment: "work",
    segmentLabel: "Diario y Trabajo",
    displacementClassLabel: "Línea CT",
    hasVerifiedTechnicalSheet: false,
    headlineSummary:
      "Fotografía oficial de estudio verificada en MotoMas. Solicita la ficha técnica completa, colores y opciones de adquisición con un asesor.",
    ledgerSpecs: [
      ["Modelo", "CT 125"],
      ["Presentación visual", "Fotografía oficial de estudio con ampliación HD"],
      ["Ficha y opciones", "Consulta directa con asesor en 13 sucursales"],
    ],
    cutoutFullSrc: "/showroom/v5/bikes/ct-125-full.webp",
    cutoutThumbSrc: "/showroom/v5/bikes/ct-125-420.webp",
    cutoutWidth: 1000,
    cutoutHeight: 700,
    sequences360: [],
    hotspots: [],
    galleryShots: [],
  },

  "pulsar-ns125fi": {
    shortCode: "NS125FI",
    segment: "work",
    segmentLabel: "Diario y Trabajo",
    displacementClassLabel: "Serie 125 FI",
    hasVerifiedTechnicalSheet: false,
    headlineSummary:
      "Explora la Pulsar NS125FI en rotación 360° oficial en dos colores y solicita su ficha técnica completa con un asesor de tu sucursal.",
    ledgerSpecs: [
      ["Modelo", "Pulsar NS125FI"],
      ["Colores en visor 360°", "Morado / Negro, Rojo / Negro"],
      ["Ficha y opciones", "Consulta directa con asesor en 13 sucursales"],
    ],
    cutoutFullSrc: "/showroom/v5/bikes/pulsar-ns125fi-full.webp",
    cutoutThumbSrc: "/showroom/v5/bikes/pulsar-ns125fi-420.webp",
    cutoutWidth: 1600,
    cutoutHeight: 1600,
    sequences360: [
      {
        id: "morado-negro",
        name: "Morado / Negro",
        swatchHex: "#5C33A8",
        swatchSecondaryHex: "#191C22",
        frameCount: 8,
        width: 1000,
        height: 700,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos (1000×700)",
        frames: buildFrames("pulsar-ns125fi/morado-negro", 8),
      },
      {
        id: "rojo-negro",
        name: "Rojo / Negro",
        swatchHex: "#C91F28",
        swatchSecondaryHex: "#191C22",
        frameCount: 8,
        width: 1000,
        height: 700,
        initialFrameIndex: 1,
        dragSense: -1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Nicaragua · 8 ángulos (1000×700)",
        frames: buildFrames("pulsar-ns125fi/rojo-negro", 8),
      },
    ],
    hotspots: [],
    galleryShots: [],
  },

  "pulsar-ns125ug": {
    shortCode: "NS125UG",
    segment: "work",
    segmentLabel: "Diario y Trabajo",
    displacementClassLabel: "Serie NS125 UG",
    hasVerifiedTechnicalSheet: false,
    headlineSummary:
      "Explora la Pulsar NS125UG en rotación 360° HD de 16 ángulos en cuatro colores reales y consulta opciones de compra con un asesor.",
    ledgerSpecs: [
      ["Modelo", "Pulsar NS125UG"],
      ["Colores en visor 360°", "Naranja Burnt, Negro / Rojo, Gris, Blanco"],
      ["Ficha y opciones", "Consulta directa con asesor en 13 sucursales"],
    ],
    cutoutFullSrc: "/showroom/v5/360/pulsar-ns125ug/naranja-burnt/01.webp",
    cutoutThumbSrc: "/showroom/v5/bikes/pulsar-ns125ug-420.webp",
    cutoutWidth: 1600,
    cutoutHeight: 900,
    sequences360: [
      {
        id: "naranja-burnt",
        name: "Naranja Burnt",
        swatchHex: "#E85D1A",
        swatchSecondaryHex: "#1A1D24",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("pulsar-ns125ug/naranja-burnt", 16),
      },
      {
        id: "negro-rojo",
        name: "Negro / Rojo",
        swatchHex: "#191C22",
        swatchSecondaryHex: "#C91F28",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("pulsar-ns125ug/negro-rojo", 16),
      },
      {
        id: "gris-peltre",
        name: "Gris Peltre",
        swatchHex: "#5D6470",
        swatchSecondaryHex: "#1C68C7",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("pulsar-ns125ug/gris-peltre", 16),
      },
      {
        id: "blanco-perla",
        name: "Blanco Perla",
        swatchHex: "#EEF2F7",
        swatchSecondaryHex: "#191C22",
        frameCount: 16,
        width: 1600,
        height: 900,
        initialFrameIndex: 0,
        dragSense: 1,
        drawContactShadow: false,
        sourceLabel: "Secuencia oficial Bajaj Auto · 16 ángulos HD (1600×900)",
        frames: buildFrames("pulsar-ns125ug/blanco-perla", 16),
      },
    ],
    hotspots: [],
    galleryShots: [],
  },

  "pulsar-ns125ls": {
    shortCode: "NS125LS",
    segment: "work",
    segmentLabel: "Diario y Trabajo",
    displacementClassLabel: "Serie NS125 LS",
    hasVerifiedTechnicalSheet: false,
    headlineSummary:
      "Fotografía oficial de estudio verificada en MotoMas. Consulta la ficha técnica completa, disponibilidad y opciones de compra en sucursal.",
    ledgerSpecs: [
      ["Modelo", "Pulsar NS125LS"],
      ["Presentación visual", "Fotografía oficial de estudio con ampliación HD"],
      ["Ficha y opciones", "Consulta directa con asesor en 13 sucursales"],
    ],
    cutoutFullSrc: "/showroom/v5/bikes/pulsar-ns125ls-full.webp",
    cutoutThumbSrc: "/showroom/v5/bikes/pulsar-ns125ls-420.webp",
    cutoutWidth: 1000,
    cutoutHeight: 916,
    sequences360: [],
    hotspots: [],
    galleryShots: [],
  },
};

const SHOWROOM_ORDER: readonly string[] = [
  "pulsar-ns200-2027",
  "pulsar-ns400z",
  "dominar-250",
  "bajaj-pulsar-n250-2026",
  "bajaj-pulsar-180",
  "pulsar-ns200fi",
  "pulsar-ns160",
  "pulsar-n160",
  "pulsar-150",
  "pulsar-n150",
  "boxer-150",
  "ct-125",
  "pulsar-ns125ug",
  "pulsar-ns125fi",
  "pulsar-ns125ls",
];

function toShowroomV5Model(motorcycle: PublicMotorcycle): ShowroomV5Model {
  const config = V5_CONFIG_BY_SLUG[motorcycle.slug];
  if (config) {
    return {
      slug: motorcycle.slug,
      name: motorcycle.name,
      ...config,
    };
  }

  return {
    slug: motorcycle.slug,
    name: motorcycle.name,
    shortCode: motorcycle.name.toUpperCase(),
    segment: "work",
    segmentLabel: "Catálogo MotoMas",
    displacementClassLabel: "Catálogo oficial",
    hasVerifiedTechnicalSheet: motorcycle.technicalSpecs.length > 0,
    headlineSummary:
      motorcycle.description ??
      motorcycle.shortDescription ??
      "Consulta la ficha completa de este modelo con un asesor de tu sucursal.",
    ledgerSpecs: [["Modelo", motorcycle.name]],
    cutoutFullSrc: motorcycle.images[0] ?? "",
    cutoutThumbSrc: motorcycle.images[0] ?? "",
    cutoutWidth: 800,
    cutoutHeight: 600,
    sequences360: [],
    hotspots: [],
    galleryShots: [],
  };
}

export const showroomV5Models: ShowroomV5Model[] = [
  ...SHOWROOM_ORDER.map((slug) => motorcycles.find((m) => m.slug === slug))
    .filter((m): m is PublicMotorcycle => m !== undefined)
    .map(toShowroomV5Model),
  ...motorcycles
    .filter((m) => !SHOWROOM_ORDER.includes(m.slug))
    .map(toShowroomV5Model),
];

export function getShowroomV5ModelBySlug(slug: string): ShowroomV5Model | null {
  return showroomV5Models.find((item) => item.slug === slug) ?? null;
}

export const HERO_CAROUSEL_SLIDES: readonly HeroCarouselSlide[] = [
  {
    slug: "dominar-250",
    backdropWord: "BEYOND",
    headline: "Dominar 250",
    telemetryLine: "250 cc DOHC 4V · 27 HP · Horquilla USD 37 mm · ABS doble canal",
    supportingCopy:
      "Chasis perimetral de doble viga, refrigeración líquida y caja de 6 velocidades para ciudad y carretera abierta.",
    sceneSrc640: "/showroom/v5/dominar-250/dominar-250-volcanic-road-640.webp",
    sceneSrc1080: "/showroom/v5/dominar-250/dominar-250-volcanic-road-1080.webp",
    sceneSrc1600: "/showroom/v5/dominar-250/dominar-250-volcanic-road-1600.webp",
    fullPlateMode: true,
    bikeImageSrc: "/showroom/v5/360/dominar-250/rojo-canyon/01.webp",
    bikeImageWidth: 1600,
    bikeImageHeight: 900,
  },
  {
    slug: "pulsar-ns400z",
    backdropWord: "NS400Z",
    headline: "Pulsar NS400Z",
    telemetryLine: "373 cc DOHC · Hasta 43 HP · Ride by Wire · 4 modos de manejo",
    supportingCopy:
      "Control de tracción, quickshifter, frenos ABS de doble canal y pantalla digital con navegación Bluetooth.",
    sceneSrc640: "/showroom/v5/stages/tunnel-scene-640.webp",
    sceneSrc1080: "/showroom/v5/stages/tunnel-scene-1080.webp",
    sceneSrc1600: "/showroom/v5/stages/tunnel-scene-1600.webp",
    bikeImageSrc: "/showroom/v5/360/pulsar-ns400z/gris-peltre/01.webp",
    bikeImageWidth: 1600,
    bikeImageHeight: 900,
  },
  {
    slug: "pulsar-ns200-2027",
    backdropWord: "NS200",
    headline: "Pulsar NS200 2027",
    telemetryLine: "200 cc DTS-i 4V · 24.5 HP · Versión UG1 · Suspensión invertida",
    supportingCopy:
      "Refrigeración líquida, iluminación Full LED, doble disco y secuencia oficial Grupo UMA en 360°.",
    sceneSrc640: "/showroom/v5/stages/dealership-oscuro-640.webp",
    sceneSrc1080: "/showroom/v5/stages/dealership-oscuro-1080.webp",
    sceneSrc1600: "/showroom/v5/stages/dealership-oscuro-1600.webp",
    bikeImageSrc: "/showroom/v5/360/grupo-uma-ns200-fi-abs/roja/03.webp",
    bikeImageWidth: 1200,
    bikeImageHeight: 1200,
  },
  {
    slug: "bajaj-pulsar-n250-2026",
    backdropWord: "PULSAR",
    headline: "Bajaj Pulsar N250 2026",
    telemetryLine: "249 cc · 24.5 HP · 21.5 Nm · ABS doble canal · Tanque 14 L",
    supportingCopy:
      "Aceleración contundente con iluminación Full LED y tablero digital conectado con navegación.",
    sceneSrc640: "/showroom/v5/stages/coastal-road-640.webp",
    sceneSrc1080: "/showroom/v5/stages/coastal-road-1080.webp",
    sceneSrc1600: "/showroom/v5/stages/coastal-road-1600.webp",
    bikeImageSrc: "/showroom/v5/bikes/bajaj-pulsar-n250-2026-full.webp",
    bikeImageWidth: 942,
    bikeImageHeight: 628,
  },
  {
    slug: "bajaj-pulsar-180",
    backdropWord: "RUTA",
    headline: "Bajaj Pulsar 180",
    telemetryLine: "Clase 180 cc · Frenos de disco · Tanque de 15 litros",
    supportingCopy:
      "Desempeño ágil, suspensión cómoda y gran autonomía para recorridos diarios en ciudad y carretera.",
    sceneSrc640: "/showroom/v5/stages/mountain-road-640.webp",
    sceneSrc1080: "/showroom/v5/stages/mountain-road-1080.webp",
    sceneSrc1600: "/showroom/v5/stages/mountain-road-1600.webp",
    bikeImageSrc: "/showroom/v5/360/bajaj-pulsar-180/gris-grafito/01.webp",
    bikeImageWidth: 1600,
    bikeImageHeight: 900,
  },
];

export const ENGINEERING_CHAPTERS: readonly EngineeringChapter[] = [
  {
    id: "eng-ns400z",
    slug: "pulsar-ns400z",
    modelName: "Pulsar NS400Z",
    metricValue: "43",
    metricUnit: "HP",
    chapterTitle: "Control electrónico Ride by Wire en 373 cc",
    chapterMeta: "Pulsar NS400Z · 4 modos de manejo y quickshifter",
    description:
      "Bloque DOHC de 373 cc refrigerado por líquido con hasta 43 HP y 35 Nm, cuatro mapas (Road, Rain, Sport y Off-road), control de tracción y ABS de doble canal.",
    imageSrc: "/showroom/v5/360/pulsar-ns400z/gris-peltre/01.webp",
    imageWidth: 1600,
    imageHeight: 900,
  },
  {
    id: "eng-dominar250",
    slug: "dominar-250",
    modelName: "Dominar 250",
    metricValue: "37",
    metricUnit: "MM",
    chapterTitle: "Horquilla invertida USD y chasis perimetral",
    chapterMeta: "Dominar 250 · DOHC 4V · 6 velocidades",
    description:
      "Suspensión delantera invertida USD de 37 mm combinada con chasis perimetral de doble viga, 27 HP a 8,500 rpm y frenado ABS de doble canal.",
    imageSrc: "/showroom/v5/dominar-250/details/detail-horquilla-usd.webp",
    imageWidth: 1080,
    imageHeight: 720,
  },
  {
    id: "eng-n250",
    slug: "bajaj-pulsar-n250-2026",
    modelName: "Bajaj Pulsar N250 2026",
    metricValue: "21.5",
    metricUnit: "NM",
    chapterTitle: "Frenado ABS doble canal y consola Bluetooth",
    chapterMeta: "Pulsar N250 2026 · 249 cc · Tanque de 14 L",
    description:
      "Respuesta progresiva de 24.5 HP y 21.5 Nm de torque acompañada de iluminación Full LED y pantalla digital con conectividad y navegación.",
    imageSrc: "/showroom/v5/360/bajaj-pulsar-n250-2026/negro-brooklyn/02.webp",
    imageWidth: 1000,
    imageHeight: 700,
  },
  {
    id: "eng-p180",
    slug: "bajaj-pulsar-180",
    modelName: "Bajaj Pulsar 180",
    metricValue: "15",
    metricUnit: "L",
    chapterTitle: "Autonomía extendida para ciudad y carretera",
    chapterMeta: "Bajaj Pulsar 180 · 178 cc · Frenos de disco",
    description:
      "Tanque de 15 litros, frenos de disco y suspensión estable diseñados para rendir con confiabilidad y economía en jornadas intensivas.",
    imageSrc: "/showroom/v5/360/bajaj-pulsar-180/gris-grafito/01.webp",
    imageWidth: 1600,
    imageHeight: 900,
  },
];

const MANAGUA_BRANCH_IDS: readonly DesiredBranchId[] = [
  "central",
  "carretera-masaya",
  "multicentro",
  "bello-horizonte",
  "suburbana",
  "ciudad-sandino",
  "mercedes",
];

const PACIFICO_BRANCH_IDS: readonly DesiredBranchId[] = [
  "masaya",
  "coyotepe",
  "granada",
];

const CARIBE_NACIONAL_BRANCH_IDS: readonly DesiredBranchId[] = [
  "bonanza",
  "rosita",
  "call-center",
];

function pickBranches(ids: readonly DesiredBranchId[]) {
  return ids
    .map((id) => desiredBranches.find((b) => b.id === id))
    .filter((b): b is (typeof desiredBranches)[number] => b !== undefined);
}

export const REGIONAL_BRANCH_GROUPS: readonly RegionalBranchGroup[] = [
  {
    region: "Managua",
    regionSummary: "7 sucursales metropolitanas",
    branches: pickBranches(MANAGUA_BRANCH_IDS),
  },
  {
    region: "Pacífico",
    regionSummary: "Masaya, Coyotepe y Granada",
    branches: pickBranches(PACIFICO_BRANCH_IDS),
  },
  {
    region: "Caribe Norte y Nacional",
    regionSummary: "Bonanza, Rosita y Call Center",
    branches: pickBranches(CARIBE_NACIONAL_BRANCH_IDS),
  },
];
