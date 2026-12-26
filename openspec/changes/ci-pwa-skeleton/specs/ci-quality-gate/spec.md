# Spec Delta: ci-quality-gate

## Purpose

Garantiza que toda propuesta de cambio integrada mediante Pull Request en las ramas principales de Git Flow supere automáticamente la validación de tipos, la suite de pruebas TDD y la compilación de producción antes de su fusión.

## ADDED Requirements

### Requirement: Ejecución automática de validaciones en Pull Requests
El flujo de integración continua SHALL ejecutarse automáticamente cada vez que se crea o actualiza una Pull Request dirigida a `develop` o `main`.

#### Scenario: Apertura de Pull Request hacia develop
- **WHEN** se crea o actualiza una Pull Request con rama destino `develop`
- **THEN** el pipeline de CI se dispara automáticamente sobre el commit de la rama propuesta

#### Scenario: Apertura de Pull Request hacia main
- **WHEN** se crea o actualiza una Pull Request con rama destino `main`
- **THEN** el pipeline de CI se dispara automáticamente sobre el commit de la rama propuesta

### Requirement: Puerta de calidad de tipos, tests y build
El pipeline de CI SHALL ejecutar la comprobación estática de tipos, la suite completa de pruebas automatizadas y la compilación de producción, reportando fallo si cualquiera de estas etapas falla.

#### Scenario: Todas las comprobaciones pasan
- **WHEN** la comprobación de tipos, las pruebas automatizadas y la compilación de producción finalizan sin errores
- **THEN** el estado de la verificación de CI se marca como exitoso en la Pull Request

#### Scenario: Fallo en tests automatizados
- **WHEN** al menos una prueba de la suite falla durante la ejecución de CI
- **THEN** el pipeline termina con código de error y marca la Pull Request como fallida

#### Scenario: Fallo de tipos o compilación
- **WHEN** existe un error de tipado estático o un error al generar el paquete de producción
- **THEN** el pipeline termina con código de error y marca la Pull Request como fallida
