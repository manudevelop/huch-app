# legal-and-branding-pages Specification

## Purpose

Publica las páginas públicas estáticas de Política de privacidad y Condiciones del servicio de HuchApp requeridas para la información de marca OAuth de Google Drive y proporciona acceso directo a ellas desde la interfaz de la aplicación.

## ADDED Requirements

### Requirement: Página pública estática de Política de privacidad
La aplicación SHALL publicar una página HTML estática accesible sin autenticación ni JavaScript en `/privacidad` que identifique al titular (`Manuel David Ruiz Rubio`) y correo de soporte (`manolo.developer@gmail.com`), describa el almacenamiento local y cifrado E2E de HuchApp, declare el cumplimiento de la *Google API Services User Data Policy* (*Limited Use*) y explique cómo desconectar o revocar el acceso a Google Drive.

#### Scenario: Acceso directo a la Política de privacidad sin sesión ni PIN
- **WHEN** un usuario o revisor de Google solicita la ruta pública `/privacidad`
- **THEN** el sistema sirve directamente un documento HTML en español con la Política de privacidad completa, titular, correo de soporte y enlace de vuelta a la aplicación sin requerir inicio de sesión ni ejecución de SQLite WASM

#### Scenario: Declaración de uso de datos de Google Drive y revocación
- **WHEN** un usuario o revisor consulta la Política de privacidad en `/privacidad`
- **THEN** el documento especifica que los datos se cifran de extremo a extremo en el navegador antes de subirse a la carpeta compartida del hogar en Google Drive, que no existe almacenamiento en servidores propios, que se cumple la política *Limited Use* de Google y cómo desconectar o revocar el acceso desde la cuenta de Google

### Requirement: Página pública estática de Condiciones del servicio
La aplicación SHALL publicar una página HTML estática accesible sin autenticación ni JavaScript en `/condiciones` que identifique al titular (`Manuel David Ruiz Rubio`) y correo de soporte (`manolo.developer@gmail.com`) y establezca el alcance doméstico de HuchApp, la responsabilidad del usuario sobre la clave maestra del hogar y sus copias de seguridad, el uso de Google Drive compartido y la provisión del servicio tal cual.

#### Scenario: Acceso directo a las Condiciones del servicio sin sesión ni PIN
- **WHEN** un usuario o revisor de Google solicita la ruta pública `/condiciones`
- **THEN** el sistema sirve directamente un documento HTML en español con las Condiciones del servicio completas, titular, correo de soporte y navegación hacia la aplicación y la Política de privacidad sin requerir autenticación

#### Scenario: Aviso de responsabilidad sobre la clave maestra y alcance doméstico
- **WHEN** un usuario consulta las Condiciones del servicio en `/condiciones`
- **THEN** el documento indica expresamente que HuchApp es una herramienta de economía doméstica sin asesoramiento financiero, que la clave maestra del hogar no es recuperable por el titular si se pierde y que el usuario gestiona los permisos de compartición en su carpeta de Google Drive

### Requirement: Enlaces legales y de marca accesibles desde la interfaz de HuchApp
La aplicación SHALL mostrar enlaces accesibles a la Política de privacidad, las Condiciones del servicio y la página principal oficial (`https://manudev.es/huchapp/`) en el pie de página de la aplicación (tanto sin sesión como autenticado) y ofrecer acceso directo a la documentación legal junto a los controles de conexión con Google Drive, abriéndolos en nueva pestaña para preservar el estado en curso.

#### Scenario: Visualización de enlaces legales en onboarding, acceso por PIN y sesión activa
- **WHEN** el usuario visualiza la pantalla inicial de configuración, la pantalla de acceso por PIN o cualquier pestaña autenticada
- **THEN** el pie de página muestra enlaces visibles y accesibles hacia la Política de privacidad, las Condiciones del servicio y `https://manudev.es/huchapp/` con apertura segura en nueva pestaña

#### Scenario: Acceso a la Política de privacidad antes de conectar Google Drive
- **WHEN** el usuario accede a la tarjeta de sincronización con Google Drive en `Hogar` o al flujo de unión desde Google Drive en el onboarding
- **THEN** la interfaz muestra un enlace directo y accesible a la Política de privacidad y a las Condiciones del servicio junto al flujo de conexión OAuth
