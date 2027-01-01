# Proposal

## Why

En HuchApp la barra superior y la navegación por pestañas desaparecen al hacer scroll en listas largas de movimientos, presupuestos o cuentas (debido a un bloqueo CSS en el contenedor raíz), obligando al usuario a volver arriba para cambiar de sección o de perfil. Además, la interfaz solo ofrece paleta clara y carece de un espacio de preferencias personales por usuario que permita elegir entre modo claro, oscuro o del sistema en cada dispositivo.

## What Changes

- **Cabecera superior siempre fija**: se corrige el contenedor principal del shell para que la cabecera (identidad, controles de sesión/ajustes, estado de conectividad y pestañas de sección) permanezca fija en la parte superior al hacer scroll tanto en móvil Android como en escritorio Windows, compactando los controles superiores en pantallas estrechas para maximizar el área útil sin provocar desbordamiento horizontal y manteniendo una jerarquía de capas (`z-index`) coherente bajo modales y diálogos.
- **Modal de ajustes personales por usuario**: se añade un botón accesible en la cabecera fija (cuando existe una sesión activa) que abre un modal de **Ajustes de \<usuario\>** reutilizando el primitivo `Modal`, manteniendo visible la acción directa de `Cambiar usuario` y dejando una base extensible para futuras preferencias personales.
- **Modo claro / oscuro / sistema por usuario y dispositivo**:
  - Cada miembro del hogar puede seleccionar su preferencia de apariencia (`Sistema`, `Claro` u `Oscuro`, con `Sistema` por defecto) guardada localmente por `userId` en `localStorage`.
  - Cuando no hay sesión iniciada (arranque, onboarding o pantalla de acceso por PIN), la aplicación sigue automáticamente el tema del sistema operativo (`prefers-color-scheme`) y aplica la clase correspondiente antes del primer pintado para evitar parpadeos claros en modo oscuro.
  - Al autenticar con PIN o cambiar de usuario, la interfaz aplica de inmediato la preferencia guardada para ese perfil, actualiza `<meta name="theme-color">` y adapta los 18 componentes visuales y diálogos de la aplicación con paleta oscura de contraste adecuado.

### Fuera de alcance

- No se sincronizan las preferencias de usuario en Google Drive ni se modifica el esquema SQLite ni los payloads del motor de sincronización.
- No se añaden otros ajustes personales aparte de la apariencia (tema), aunque la estructura del almacenamiento local y del modal queda preparada para futuras opciones.
- No se traslada la gestión de cambio de PIN fuera de `Miembros del hogar` en la pestaña `Hogar`.
- No se añaden dependencias externas de librerías de componentes ni de gestión de temas.

## Capabilities

### New Capabilities
- `user-preferences-and-theme`: Gestión de preferencias personales locales por usuario y dispositivo accesibles desde la cabecera fija, incluyendo selección y aplicación reactiva del tema visual (`Sistema`, `Claro`, `Oscuro`) en toda la interfaz.

### Modified Capabilities
- `pwa-offline-shell`: Se amplía el shell responsive para garantizar que la barra superior (cabecera y navegación de secciones) permanezca siempre fija durante el scroll sin desbordamiento horizontal y para adaptar dinámicamente el color de tema del navegador (`theme-color`) al tema visual activo.

## Impact

- **Shell y estilos base**: `index.html`, `src/index.css` (activación de variante `dark` por clase en Tailwind CSS v4), `src/app/App.tsx`.
- **Nuevo módulo de preferencias y tema**: almacenamiento local por usuario (`localStorage`), resolución reactiva de `prefers-color-scheme`, sincronización de clase `dark` en `document.documentElement` y `<meta name="theme-color">`, y componente modal `UserSettingsModal`.
- **Componentes UI existentes**: soporte completo de estilos `dark:*` en los 18 componentes en `src/app/`, `src/features/**` y `src/shared/**`.
- **Pruebas automatizadas**: pruebas unitarias en TDD para el gestor de preferencias/tema y `UserSettingsModal`, más pruebas de integración en `src/app/App.test.tsx` sobre cabecera fija, apertura de ajustes, aislamiento por usuario y comportamiento sin sesión.
