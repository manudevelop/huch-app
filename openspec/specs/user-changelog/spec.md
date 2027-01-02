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

### Requirement: Extracción determinista de notas de una versión desde CHANGELOG.md
El proyecto SHALL proporcionar una función y comando CLI que extraigan únicamente el bloque de secciones y elementos correspondiente a una versión publicada concreta en `CHANGELOG.md` (usando la versión de `package.json` por defecto), omitiendo `[Unreleased]` y rechazando versiones inexistentes o changelogs inválidos.

#### Scenario: Extracción de notas de una versión publicada existente
- **WHEN** se solicita extraer las notas de una versión presente en `CHANGELOG.md` (por ejemplo `0.1.0`)
- **THEN** el resultado contiene exactamente las secciones (`### ...`) y elementos (`- ...`) de esa versión en orden canónico, sin incluir `[Unreleased]` ni entradas de otras versiones

#### Scenario: Error al solicitar notas de una versión inexistente
- **WHEN** se solicita extraer las notas de una versión que no existe en `CHANGELOG.md`
- **THEN** el proceso falla con un mensaje descriptivo y código de salida distinto de cero

### Requirement: Creación automática e idempotente de tag y GitHub Release al publicar en main
Cuando se integra un cambio en la rama `main`, el flujo automatizado de publicación SHALL comprobar si el tag `v<version>` de `package.json` ya existe y, solo cuando no exista, validar el changelog en modo release y crear el tag `v<version>` junto con una GitHub Release cuyo cuerpo sea exactamente el bloque extraído de `CHANGELOG.md`, sin activar el autogenerador de enlaces a PRs ni provocar un despliegue duplicado en GitHub Pages.

#### Scenario: Publicación de una nueva versión consolidada en main
- **WHEN** entra en `main` una versión `X.Y.Z` cuyo tag `vX.Y.Z` todavía no existe en el repositorio
- **THEN** el workflow valida `CHANGELOG.md` en modo `--release`, extrae el bloque de la versión `X.Y.Z` y crea el tag `vX.Y.Z` con su GitHub Release usando exclusivamente ese bloque como notas

#### Scenario: Push a main sin incremento de versión
- **WHEN** entra en `main` un cambio de mantenimiento cuya versión en `package.json` ya tiene un tag `vX.Y.Z` creado
- **THEN** el workflow finaliza con éxito sin intentar recrear el tag ni duplicar la GitHub Release

#### Scenario: Prevención de despliegue duplicado en GitHub Pages
- **WHEN** se publica automáticamente la GitHub Release tras un push a `main`
- **THEN** el workflow de GitHub Pages se ejecuta una sola vez por el push a `main` y no vuelve a dispararse por el evento `release: published`
