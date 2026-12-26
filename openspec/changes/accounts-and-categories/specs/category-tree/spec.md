# Spec Delta: category-tree

## Purpose

Gestiona el árbol compartido de categorías domésticas de exactamente 2 niveles (categoría padre y subcategorías) para clasificar gastos e ingresos de forma uniforme entre todos los miembros del hogar, con catálogo inicial editable y expansión jerárquica padre -> subcategorías.

## ADDED Requirements

### Requirement: Árbol compartido de categorías de exactamente 2 niveles
El sistema SHALL mantener un catálogo de categorías compartido por todos los miembros del hogar con un máximo estricto de 2 niveles: categorías padre (`parent_id` nulo) y subcategorías hijas (`parent_id` apuntando a una categoría padre de nivel 1).

#### Scenario: Creación de categoría padre y subcategoría compartida
- **WHEN** el usuario A crea la categoría padre `"Casa"` (tipo `expense`) y la subcategoría `"Electricidad"` bajo `"Casa"`
- **THEN** ambos registros quedan persistidos y visibles en el árbol compartido para el usuario A y para cualquier otro conviviente del hogar

#### Scenario: Rechazo de un tercer nivel de anidación
- **WHEN** un usuario intenta crear una subcategoría usando como padre una subcategoría ya existente de nivel 2
- **THEN** el sistema rechaza la operación indicando que el árbol admite como máximo 2 niveles

### Requirement: Coherencia de tipo entre categoría padre y subcategorías
Cada categoría padre SHALL declarar su tipo (`expense` o `income`) y todas sus subcategorías SHALL heredar obligatoriamente el mismo tipo que su categoría padre.

#### Scenario: Herencia automática de tipo en subcategoría
- **WHEN** se crea una subcategoría bajo una categoría padre de tipo `income`
- **THEN** la subcategoría se guarda con tipo `income` coherente con su padre

#### Scenario: Rechazo de tipo incompatible al crear subcategoría
- **WHEN** se intenta crear una subcategoría con tipo `income` bajo una categoría padre de tipo `expense`
- **THEN** el sistema rechaza la operación con un error de validación

### Requirement: Catálogo inicial editable de categorías domésticas
Cuando un hogar aún no tiene categorías creadas, el sistema SHALL precargar de forma idempotente un conjunto inicial de categorías y subcategorías domésticas en español (incluyendo `Casa` con alquiler, electricidad, agua y telecomunicaciones) totalmente editable por los miembros del hogar.

#### Scenario: Precarga inicial en hogar sin categorías
- **WHEN** se inicializa o carga por primera vez el catálogo de categorías de un hogar vacío
- **THEN** el sistema crea el catálogo inicial de gastos e ingresos de 2 niveles sin duplicarlo en ejecuciones posteriores

### Requirement: Edición, archivado lógico y expansión padre a subcategorías
El sistema SHALL permitir renombrar y archivar/restaurar categorías o subcategorías sin eliminar registros históricos, y SHALL proveer una resolución jerárquica donde seleccionar una categoría padre incluye automáticamente todas sus subcategorías sin duplicados.

#### Scenario: Archivado lógico de categoría padre
- **WHEN** un miembro archiva una categoría padre que tiene subcategorías
- **THEN** la categoría padre y sus subcategorías pasan a estado archivado conservando sus registros en SQLite

#### Scenario: Expansión jerárquica de categoría padre a subcategorías
- **WHEN** se expande un conjunto de categorías seleccionadas que incluye la categoría padre `"Casa"` (con subcategorías `"Alquiler"`, `"Electricidad"` y `"Telecomunicaciones"`) y opcionalmente alguna de sus hijas
- **THEN** el resultado contiene el identificador de `"Casa"` junto con todos los identificadores de sus subcategorías sin duplicados
