# Spec Delta: household-setup

## Purpose

Permite crear y configurar inicialmente el hogar compartido con su nombre, moneda única y clave maestra verificable criptográficamente, preparando la base de cifrado de extremo a extremo sin almacenar nunca la contraseña en texto plano.

## ADDED Requirements

### Requirement: Configuración inicial obligatoria del hogar y primer miembro
Cuando no existe un hogar configurado en la base de datos local, la aplicación SHALL guiar al usuario por un flujo de configuración inicial para definir el nombre del hogar, la moneda única, la clave maestra del hogar y el primer conviviente con su PIN.

#### Scenario: Creación exitosa del hogar y primer miembro
- **WHEN** el usuario introduce un nombre de hogar válido, selecciona una moneda (por defecto `EUR`), establece una clave maestra de al menos 8 caracteres con confirmación coincidente y registra el primer miembro con un PIN válido de 4 a 6 dígitos
- **THEN** el sistema persiste el hogar y el primer miembro de forma atómica en SQLite e inicia automáticamente la sesión con ese miembro

#### Scenario: Rechazo de configuración con datos inválidos
- **WHEN** el usuario intenta crear el hogar con nombre vacío, clave maestra menor a 8 caracteres, confirmación de clave no coincidente o PIN fuera del formato de 4 a 6 dígitos numéricos
- **THEN** el sistema impide la creación y muestra el error de validación correspondiente sin persistir registros parciales

### Requirement: Protección criptográfica de la clave maestra del hogar
El sistema SHALL almacenar únicamente una sal criptográfica y un testigo cifrado derivado de la clave maestra del hogar, nunca la clave maestra en texto plano, permitiendo verificar si una frase ingresada coincide con la del hogar.

#### Scenario: Verificación de clave maestra correcta
- **WHEN** se verifica una frase maestra coincidente contra los metadatos almacenados del hogar
- **THEN** el sistema deriva la clave simétrica y descifra el testigo correctamente confirmando su validez

#### Scenario: Rechazo de clave maestra incorrecta
- **WHEN** se verifica una frase maestra distinta contra los metadatos almacenados del hogar
- **THEN** el sistema falla la verificación del testigo y devuelve resultado inválido sin exponer material secreto

### Requirement: Consulta y edición del nombre del hogar
Una vez autenticado un miembro del hogar, el sistema SHALL mostrar el nombre y la moneda del hogar activo y permitir actualizar el nombre del hogar preservando su identificador y configuración criptográfica.

#### Scenario: Actualización del nombre del hogar
- **WHEN** un miembro autenticado edita el nombre del hogar por un valor no vacío
- **THEN** el sistema persiste el nuevo nombre, incrementa la revisión y actualiza la fecha de modificación sin alterar la moneda ni el testigo de la clave maestra
