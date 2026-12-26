# Spec Delta: local-sqlite-storage

## Purpose

Proporciona persistencia relacional local en SQLite dentro del navegador para operar completamente sin conexión, garantizando evolución controlada del esquema mediante migraciones versionadas e idempotentes.

## ADDED Requirements

### Requirement: Inicialización offline de base de datos SQLite local
El sistema SHALL inicializar una base de datos SQLite local en el dispositivo sin requerir conectividad de red ni cabeceras de aislamiento cruzado (COOP/COEP), conservando los datos entre recargas y cierres de la aplicación.

#### Scenario: Arranque offline con datos previos
- **WHEN** el usuario reabre la aplicación sin conexión tras haber guardado información del hogar
- **THEN** el sistema abre la base de datos SQLite persistida en el dispositivo y recupera el estado guardado sin pérdida de datos

#### Scenario: Entorno sin almacenamiento persistente OPFS
- **WHEN** la aplicación se ejecuta en un entorno donde el almacenamiento persistente OPFS no está disponible
- **THEN** el sistema recurre de forma controlada a una instancia SQLite en memoria y notifica que la persistencia en disco no está activa

### Requirement: Ejecución idempotente de migraciones versionadas
El sistema SHALL aplicar en orden ascendente únicamente las migraciones de esquema pendientes y registrar cada versión aplicada para que reabrir la base de datos nunca duplique ni falle sobre migraciones ya ejecutadas.

#### Scenario: Primera inicialización sobre base de datos vacía
- **WHEN** se abre una base de datos nueva sin tabla de migraciones
- **THEN** el sistema crea el registro de migraciones y aplica todas las migraciones definidas en orden secuencial

#### Scenario: Reapertura de base de datos ya migrada
- **WHEN** se reabre una base de datos que ya contiene todas las versiones de migración actuales
- **THEN** el sistema no vuelve a ejecutar las migraciones previas y preserva intactos todos los registros existentes

### Requirement: Integridad referencial y trazabilidad base
El sistema SHALL habilitar la verificación de claves foráneas en SQLite en cada conexión abierta y almacenar identificadores UUID, marcas de tiempo y número de revisión en las entidades de negocio.

#### Scenario: Activación de claves foráneas al abrir conexión
- **WHEN** se inicializa una conexión a la base de datos SQLite local
- **THEN** la restricción de integridad referencial (`foreign_keys`) queda activa antes de ejecutar cualquier consulta de negocio
