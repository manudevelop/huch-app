# user-changelog Specification

## Purpose

Gestiona el historial de cambios de HuchApp orientado exclusivamente a usuarios finales, su consolidación previa a cada publicación con versionado SemVer, su publicación en la página estática `/changelog/` y la visualización de la versión instalada junto a su acceso directo en la interfaz de la aplicación.

## Requirements

### Requirement: Fuente única del changelog orientada a usuarios finales
El repositorio SHALL mantener un archivo `CHANGELOG.md` en español como única fuente de verdad del historial de cambios, estructurado con una sección `[Unreleased]` y versiones SemVer publicadas en orden descendente usando únicamente secciones comprensibles para usuarios finales (`Cambios importantes`, `Novedades`, `Mejoras` y `Correcciones`).

#### Scenario: Consulta de versión inicial publicada
- **WHEN** se inspecciona `CHANGELOG.md` tras incorporar esta capacidad
- **THEN** contiene una sección `[Unreleased]` vacía y una versión inicial `0.1.0` redactada en lenguaje cotidiano que resume las capacidades actuales de HuchApp para los usuarios finales

#### Scenario: Rechazo de secciones técnicas o desconocidas
- **WHEN** se valida un `CHANGELOG.md` que contiene encabezados fuera de las secciones permitidas para usuarios finales
- **THEN** el proceso de validación falla indicando qué encabezado no está permitido

### Requirement: Prohibición de información interna de desarrollo y enlaces a PRs
El contenido de `CHANGELOG.md` y de la página publicada `/changelog/` SHALL excluir enlaces a Pull Requests, issues, commits, referencias `#<número>` y hashes de commit, manteniendo redacción exclusiva para usuarios finales.

#### Scenario: Detección de enlace a Pull Request o referencia interna
- **WHEN** se valida un `CHANGELOG.md` que incluye una URL a `/pull/`, `/issues/`, `/commit/`, una referencia `#123` o un hash hexadecimal de commit
- **THEN** la validación falla con un mensaje descriptivo señalando la línea o patrón prohibido

#### Scenario: Validación exitosa de redacción para usuarios finales
- **WHEN** todas las entradas de `CHANGELOG.md` describen cambios en lenguaje cotidiano sin enlaces ni identificadores de desarrollo
- **THEN** la validación de contenido finaliza sin errores

### Requirement: Consolidación previa al merge con cálculo SemVer determinista
El proyecto SHALL proporcionar un comando local de consolidación que calcule el siguiente número SemVer a partir de las secciones presentes en `[Unreleased]` (`Cambios importantes` -> `major`, `Novedades` o `Mejoras` -> `minor`, solo `Correcciones` -> `patch`), permita anular manualmente el nivel (`patch`, `minor` o `major`), mueva `[Unreleased]` a `[X.Y.Z] - YYYY-MM-DD`, deje `[Unreleased]` vacío y actualice la versión en `package.json` y `package-lock.json`.

#### Scenario: Consolidación automática con novedades
- **WHEN** `[Unreleased]` contiene entradas bajo `Novedades` (con o sin `Correcciones`) sobre la versión `0.1.0` y se ejecuta la consolidación sin indicar nivel
- **THEN** se crea la sección `[0.2.0] - <fecha>` con dichas entradas, `[Unreleased]` queda vacío y `package.json` y `package-lock.json` pasan a `0.2.0`

#### Scenario: Consolidación automática solo con correcciones
- **WHEN** `[Unreleased]` contiene únicamente entradas bajo `Correcciones` sobre la versión `0.1.0` y se ejecuta la consolidación sin indicar nivel
- **THEN** se crea la sección `[0.1.1] - <fecha>`, `[Unreleased]` queda vacío y la versión de los manifiestos del paquete pasa a `0.1.1`

#### Scenario: Consolidación con salto SemVer manual
- **WHEN** `[Unreleased]` tiene entradas válidas y se ejecuta la consolidación especificando explícitamente `major`
- **THEN** la nueva versión sube el componente mayor (`1.0.0` desde `0.1.0`) y se actualiza tanto `CHANGELOG.md` como `package.json` y `package-lock.json`

#### Scenario: Intento de consolidación con Unreleased vacío
- **WHEN** se ejecuta el comando de consolidación mientras `[Unreleased]` no tiene entradas
- **THEN** el comando falla sin modificar archivos e informa de que no hay cambios pendientes que publicar

### Requirement: Generación de página pública estática en /changelog/
El proceso de compilación y desarrollo SHALL generar automáticamente la página pública estática `/changelog/` a partir de `CHANGELOG.md`, accesible sin autenticación, coherente con la identidad visual y soporte claro/oscuro de HuchApp, mostrando únicamente las versiones publicadas.

#### Scenario: Renderizado de versiones publicadas sin exponer Unreleased
- **WHEN** se genera `/changelog/index.html` a partir de un `CHANGELOG.md` que contiene tanto `[Unreleased]` con borradores como versiones publicadas
- **THEN** el documento HTML generado muestra todas las versiones publicadas con su fecha y secciones en orden descendente y omite completamente el contenido de `[Unreleased]`

#### Scenario: Acceso público sin sesión ni JavaScript
- **WHEN** cualquier usuario navega a `/changelog/` desde el navegador o desde un enlace directo
- **THEN** recibe un documento HTML estático completo en español, legible en modo claro y oscuro, con enlace de vuelta a la aplicación y sin requerir inicio de sesión

### Requirement: Visibilidad de la versión actual y enlace al changelog en la aplicación
La aplicación SHALL mostrar el número de versión actual (`vX.Y.Z`, sincronizado con `package.json` en compilación) y un enlace directo a `/changelog/` dentro de la pestaña **Hogar**, respetando la ruta base de despliegue y abriendo el historial en una nueva pestaña.

#### Scenario: Consulta de versión y acceso al changelog desde Hogar
- **WHEN** un usuario autenticado abre la pestaña **Hogar**
- **THEN** visualiza la versión actual de HuchApp (`vX.Y.Z`) junto a un enlace accesible a `/changelog/` configurado para abrir en nueva pestaña con `rel="noopener noreferrer"`
