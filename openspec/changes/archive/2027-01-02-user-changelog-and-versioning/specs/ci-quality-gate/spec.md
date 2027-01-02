# Spec Delta

## ADDED Requirements

### Requirement: Verificación de changelog consolidado y versión en Pull Requests hacia main
Cuando se crea o actualiza una Pull Request dirigida a `main`, el pipeline de CI SHALL verificar que `CHANGELOG.md` cumple las reglas editoriales para usuarios finales, que su sección `[Unreleased]` está vacía y que la última versión publicada coincide exactamente con el campo `version` de `package.json`.

#### Scenario: Pull Request hacia main con entradas pendientes en Unreleased
- **WHEN** una Pull Request con rama destino `main` contiene entradas sin consolidar bajo `[Unreleased]` en `CHANGELOG.md`
- **THEN** el pipeline de CI falla e impide validar la Pull Request indicando que debe consolidarse la versión antes del merge

#### Scenario: Pull Request hacia main con desajuste entre package.json y CHANGELOG.md
- **WHEN** una Pull Request con rama destino `main` presenta una versión en `package.json` distinta a la última versión publicada en `CHANGELOG.md`
- **THEN** el pipeline de CI falla reportando la discrepancia de versiones

#### Scenario: Pull Request hacia main correctamente consolidada
- **WHEN** una Pull Request con rama destino `main` tiene `[Unreleased]` vacío, `package.json` alineado con la última versión de `CHANGELOG.md` y sin enlaces ni referencias internas de desarrollo
- **THEN** la comprobación del changelog en CI finaliza con éxito

#### Scenario: Pull Request hacia develop con entradas en Unreleased
- **WHEN** una Pull Request con rama destino `develop` añade nuevas entradas de usuario bajo `[Unreleased]` en `CHANGELOG.md`
- **THEN** el pipeline de CI valida el formato y la ausencia de información interna pero permite que `[Unreleased]` tenga contenido pendiente
