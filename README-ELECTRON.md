# Minecraft Launcher - Electron

Aplicación launcher de Minecraft migrada de Python/Tkinter a Electron.

## Características

- ✅ Interfaz moderna con temas personalizables
- ✅ Gestión de perfiles de usuario
- ✅ Configuración de RAM y resolución
- ✅ Instalación y gestión de mods
- ✅ Gestión de servidores favoritos
- ✅ Sistema de backup automático
- ✅ Tracking de tiempo de juego
- ✅ Estadísticas y logs

## Instalación

1. Instalar dependencias:
```bash
npm install
```

2. Ejecutar la aplicación:
```bash
npm start
```

## Estructura del Proyecto

```
.
├── main.js          # Proceso principal de Electron
├── preload.js       # Script de precarga para IPC seguro
├── index.html       # Interfaz HTML
├── renderer.js       # Lógica del frontend
├── styles.css       # Estilos y temas
├── package.json     # Configuración y dependencias
└── launcher_config.json  # Archivo de configuración (se crea automáticamente)
```

## Dependencias Principales

- **electron**: Framework para aplicaciones de escritorio
- **minecraft-launcher-core**: Biblioteca para lanzar Minecraft (requiere configuración adicional)

## Notas Importantes

### Instalación de Minecraft

La instalación automática de Minecraft requiere la biblioteca `minecraft-launcher-core`. Para funcionalidad completa:

1. Instalar la biblioteca:
```bash
npm install minecraft-launcher-core
```

2. Actualizar `main.js` para usar la biblioteca en las funciones de instalación.

### Funcionalidades Pendientes

Algunas funciones están marcadas como "en desarrollo" y requieren implementación completa:
- Instalación completa de versiones de Minecraft
- Gestión avanzada de mods
- Descarga de mods desde URL
- Verificación de integridad de mods
- Gestión completa de texture packs
- Sistema de backup completo

## Desarrollo

Para desarrollo:
```bash
npm run dev
```

## Construcción

Para crear un ejecutable:
```bash
npm run build
```

## Resetear Aplicación

Para resetear la aplicación a su estado inicial (elimina toda la configuración y datos guardados):

```bash
npm run reset
```

O directamente:
```bash
node reset-app.js
```

**⚠️ Advertencia:** Este comando elimina:
- Configuración del launcher (`launcher_config.json`)
- Sesión de Discord (si estaba iniciada)
- Tokens de autenticación
- Tokens usados y válidos

La aplicación quedará como recién instalada.

## Temas Disponibles

- 🌙 **Oscuro** (por defecto)
- ☀️ **Claro**
- 🔵 **Azul**
- 🟣 **Morado**

## Configuración

La configuración se guarda en `launcher_config.json` en el directorio del proyecto.

## Compatibilidad

- Windows 10/11
- macOS (requiere ajustes menores)
- Linux (requiere ajustes menores)

