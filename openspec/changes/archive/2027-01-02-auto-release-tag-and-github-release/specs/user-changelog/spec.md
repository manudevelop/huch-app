# Spec Delta

## ADDED Requirements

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
