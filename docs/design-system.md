# Guía de estilo y decisiones de diseño — HuchApp

Este documento consolida la identidad visual, la paleta de colores, los tokens de estilo y las decisiones de diseño adoptadas para **HuchApp**.

## 1. Concepto de marca e icono

- **Metáfora visual**: **«Casa Hucha»** — una casa minimalista con tejado a dos aguas y alero en perspectiva isométrica 3/4, con una ranura integrada en la cubierta por la que entra una moneda dorada.
- **Estilo gráfico**: Minimalismo geométrico con volumen sutil (planos limpios, puerta en arco redondeado, sombra suave bajo el alero y ranura con bordes redondeados). Sin texto dentro del isotipo para garantizar legibilidad desde `16×16` px hasta `512×512` px.

### Decisiones de diseño y racional

| Decisión | Alternativa descartada | Motivo |
| --- | --- | --- |
| **Perspectiva isométrica 3/4** | Silueta frontal 2D con círculo superior | En 2D plano la moneda encima del tejado generaba ambigüedad visual; la perspectiva oblicua/isométrica permite ver la superficie del tejado, la ranura y la moneda entrando parcialmente en ella. |
| **Moneda amarilla/dorada (`#fbbf24`)** | Moneda monocromática en teal | Aporta un punto focal cálido que refuerza de inmediato la idea de ahorro/moneda y ofrece alto contraste sobre la cubierta teal `#14b8a6`. |
| **Fondo sólido `#0f766e` con margen de seguridad** | Fondo transparente o borde apretado | Cumple el *safe zone* del 80 % para iconos PWA `maskable` en Android (círculo, *squircle*, gota) y Windows sin recortar el tejado ni la moneda. |
| **Puerta en arco redondeado y alero** | Geometría rígida de ángulos vivos | Aporta cercanía doméstica («hogar») manteniendo la limpieza de una app financiera moderna. |

## 2. Paleta de colores y tokens (`src/index.css`)

Los tokens oficiales están centralizados en [`src/index.css`](../src/index.css) mediante `@theme` de Tailwind CSS v4:

| Token | Hex | Equivalente Tailwind | Uso principal |
| --- | --- | --- | --- |
| `--color-brand-primary` | `#0f766e` | `teal-700` | Fondo del icono, pestaña activa, botones primarios, `theme-color` PWA |
| `--color-brand-primary-dark` | `#115e59` | `teal-800` | Título `HuchApp` en cabecera y estados hover/énfasis |
| `--color-brand-accent` | `#14b8a6` | `teal-500` | Cubierta del icono, barras de progreso y acentos interactivos |
| `--color-brand-mint` | `#5eead4` | `teal-300` | Brillo de arista del tejado y acentos sobre fondos oscuros |
| `--color-brand-mint-soft` | `#ccfbf1` | `teal-100` | Plano lateral sombreado del icono y fondos suaves de marca |
| `--color-brand-coin` | `#fbbf24` | `amber-400` | Moneda del icono y acentos de ahorro / avisos |
| `--color-brand-coin-edge` | `#d97706` | `amber-600` | Canto de la moneda y contraste sobre fondos claros |
| `--color-surface-canvas` | `#f8fafc` | `slate-50` | Fondo general de la aplicación (`background_color` PWA) |
| `--color-surface-card` | `#ffffff` | `white` | Tarjetas, modales y cabecera sticky |
| `--color-border-default` | `#e2e8f0` | `slate-200` | Bordes de tarjetas, separadores y cabecera |
| `--color-ink-primary` | `#0f172a` | `slate-900` | Texto principal e importes |
| `--color-ink-muted` | `#64748b` | `slate-500` | Subtítulos, metadatos y etiquetas secundarias |

## 3. Activos de icono en el repositorio

| Archivo | Tamaño / Formato | Uso |
| --- | --- | --- |
| `public/icons/icon-512.png` | `512×512` PNG | Manifiesto PWA (`any maskable`), pantalla de carga (*splash screen*) |
| `public/icons/icon-192.png` | `192×192` PNG | Manifiesto PWA (`any`), `apple-touch-icon`, cabecera y acceso PIN en UI |
| `public/favicon.svg` | SVG (`viewBox="0 0 512 512"`) | Favicon de pestaña de navegador con esquinas redondeadas (`rx="112"`) |

## 4. Uso del logo en la interfaz

- **Cabecera principal (`src/app/App.tsx`)**: Icono de `40×40` px (`h-10 w-10 rounded-xl shadow-xs ring-1 ring-black/5`) a la izquierda del título `HuchApp` y del nombre del hogar.
- **Pantalla de acceso con PIN (`src/features/auth/PinLoginView.tsx`)**: Icono de `48×48` px (`h-12 w-12 rounded-xl`) acompañando el saludo del hogar para reforzar identidad de marca al abrir la PWA.
- **Tipografía numérica**: Todos los saldos e importes monetarios deben usar cifras tabulares (`tabular-nums`) para mantener alineación vertical en listas y tarjetas.
