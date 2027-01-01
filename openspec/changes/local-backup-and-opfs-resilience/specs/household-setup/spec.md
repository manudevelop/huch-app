# Spec Delta

## MODIFIED Requirements

### Requirement: Configuración inicial obligatoria del hogar y primer miembro
Cuando no existe un hogar configurado en la base de datos local, la aplicación SHALL ofrecer en la pantalla inicial la elección entre crear un hogar nuevo (definiendo nombre, moneda única, clave maestra y primer conviviente con PIN), importar una copia de seguridad local (`.huchbackup`) o unirse a un hogar existente desde Google Drive.

#### Scenario: Creación exitosa del hogar y primer miembro
- **WHEN** el usuario selecciona crear un hogar nuevo e introduce un nombre válido, selecciona una moneda (por defecto `EUR`), establece una clave maestra de al menos 8 caracteres con confirmación coincidente y registra el primer miembro con un PIN válido de 4 a 6 dígitos
- **THEN** el sistema persiste el hogar y el primer miembro de forma atómica en SQLite e inicia automáticamente la sesión con ese miembro

#### Scenario: Rechazo de configuración con datos inválidos
- **WHEN** el usuario intenta crear el hogar con nombre vacío, clave maestra menor a 8 caracteres, confirmación de clave no coincidente o PIN fuera del formato de 4 a 6 dígitos numéricos
- **THEN** el sistema impide la creación y muestra el error de validación correspondiente sin persistir registros parciales

#### Scenario: Selección de importación de copia de seguridad al iniciar sin hogar
- **WHEN** el usuario abre la aplicación sin hogar configurado y elige la opción `Importar copia de seguridad`
- **THEN** la aplicación muestra el formulario para seleccionar un fichero `.huchbackup` e introducir su clave maestra para restaurar el hogar y acceder por PIN
